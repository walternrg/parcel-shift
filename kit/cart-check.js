// Verify a JSON cart ledger without running either scheduling engine.
// The only shared calculations are floor reconciliation and cart mechanics.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./shift-check.js'),require('./cart-motion.js'));
  else root.ShiftCartCheck=make(root.ShiftCellCheck,root.ShiftCartMotion);
})(globalThis,function(F,M){
  'use strict';
  class Violation extends Error{}
  function expect(ok,message){if(!ok)throw new Violation(message);}
  const milli=v=>Math.round(v*1000);
  const measure=(v,lo,hi)=>Number.isFinite(v)&&v>=lo&&v<=hi&&milli(v)/1000===v;
  function validate(p,minutes){
    const c=M.normalize(p);
    expect(Object.keys(p).length===Object.keys(c).length+9&&
      Object.keys(c).every(k=>Object.hasOwn(p,k)&&p[k]===c[k])&&
      measure(p.capacity,.1,500)&&(p.batch===1||p.batch===2)&&
      Number.isInteger(p.spaces)&&p.spaces>=2&&p.spaces<=200&&
      Number.isInteger(p.breakAt)&&p.breakAt>=0&&Number.isInteger(p.pause)&&p.pause>=0&&p.breakAt+p.pause<=minutes&&
      measure(p.wait,0,180)&&measure(p.load,1,120)&&measure(p.unload,1,120)&&measure(p.turn,2,120),
      'Invalid cart settings.');
  }

  function audit(report){
    const {floor,plan:p,trips,items,summary}=report||{};
    expect(F.check(floor,true).ok,'Upstream shift ledger is inconsistent.');
    validate(p,floor.plan.minutes);
    const {rows}=floor,n=rows.length,cutoff=floor.plan.minutes*60000;
    expect(Array.isArray(trips)&&trips.length<=n&&Array.isArray(items)&&items.length===n&&summary,
      'Expected one cart record per arrival and a list of trips.');
    // Cache durations by integer grams. Never trust saved motion samples.
    const cache=new Map();
    function leg(g){
      if(!cache.has(g)){
        const {reason,duration}=M.run(p,g/1000);
        cache.set(g,{reason,duration});
      }
      return cache.get(g);
    }
    const empty=leg(0),max=milli(p.capacity);
    function diversion(r){
      if(r.length>1.56||r.width>.72||r.height>.8)return 'size';
      if(milli(r.mass)>max)return 'weight';
      if(empty.reason)return 'return';
      return leg(milli(r.mass)).reason;
    }
    const totals={offered:n,upstream:0,special:0,staged:0,riding:0,delivered:0,
      onTime:0,late:0,unfinished:0,trips:trips.length,paired:0,peakStaged:0,peakAt:0};
    const queue=[],reasons=new Map();
    for(let j=0;j<n;j++){
      const item=items[j],exit=floor.items[j],row=rows[j];
      const finish=exit.visits[2]?.finish??null;
      const why=finish===null?'':diversion(row);
      expect(item?.ref===row.ref&&item.reason===why,'Missing, reordered or misrouted cart record.');
      if(why){
        expect(exit.end===finish,'A special load must leave dispatch immediately.');
        totals.special++;reasons.set(why,(reasons.get(why)||0)+1);
      }
      if(exit.end===null)totals.upstream++;
      if(why||exit.end===null)expect(item.trip===null&&item.end===null,'Unavailable load placed on a trip.');
      if(!why&&finish!==null)queue.push({j,finish,release:exit.end??Infinity});
    }
    queue.sort((a,b)=>a.finish-b.finish||a.j-b.j);

    // Treat each trip start as one withdrawal per occupied slot. In FIFO
    // order, the kth carton can enter only after withdrawal k - spaces.
    const removed=[];
    let previous=-1;
    for(const t of trips){
      expect(Number.isSafeInteger(t.start)&&t.start>previous&&t.start<=cutoff&&
        Array.isArray(t.indices)&&t.indices.length>=1&&t.indices.length<=p.batch,
        'Invalid trip start or batch size.');
      previous=t.start;
      for(const j of t.indices){
        expect(queue[removed.length]?.j===j&&Number.isInteger(j),'Trip does not follow dispatch order.');
        removed.push(t.start);
      }
    }
    let boarded=0;
    for(let i=0;i<queue.length;i++){
      const {finish,release}=queue[i];
      const room=i<p.spaces?0:(removed[i-p.spaces]??Infinity);
      expect(release===Math.max(finish,room),'Staging capacity or dispatch hold is inconsistent.');
      if(release===Infinity)continue;
      // Sample after all simultaneous withdrawals, including a direct load.
      while(boarded<removed.length&&removed[boarded]<=release)boarded++;
      if(i+1-boarded>totals.peakStaged){totals.peakStaged=i+1-boarded;totals.peakAt=release;}
    }

    // The earliest legal start depends on availability of the cart and
    // the first two FIFO entries. The wait timer starts at admission.
    let cursor=0,ready=0,restAt=p.breakAt*60000;
    const pause=p.pause*60000;
    for(let k=0;k<=trips.length;k++){
      const first=queue[cursor],second=queue[cursor+1];
      let start=Infinity,slots=1,grams=0;
      if(first){
        const r=rows[first.j];
        grams=milli(r.mass);
        start=Math.max(ready,first.release);
        const join=p.batch===2&&r.length<=.78&&grams<max;
        const other=second?.release??Infinity;
        if(join)start=Math.max(ready,Math.min(first.release+milli(p.wait),other));
        // Waiting continues during rest. Recheck whether the second
        // carton has arrived by the first actual loading opportunity.
        if(pause&&start>=restAt)start=Math.max(start,restAt+pause);
        if(join&&other<=start&&start<=cutoff){
          const s=rows[second.j],both=grams+milli(s.mass);
          if(s.length<=.78&&both<=max&&!leg(both).reason){slots=2;grams=both;}
        }
      }
      if(k===trips.length){
        expect(start>cutoff,'Missing trip before shift cutoff.');
        break;
      }
      const t=trips[k];
      expect(t.start===start&&t.indices.length===slots,'Trip start or pairing disagrees with the queue.');
      expect(t.mass===grams/1000,'Trip payload disagrees with the manifest.');
      if(slots===2)totals.paired++;
      const depart=start+milli(p.load),arrive=depart+leg(grams).duration;
      const delivered=arrive+milli(p.unload),back=delivered+milli(p.turn),home=back+empty.duration;
      ready=home+milli(p.turn);
      // A cycle that already started defers the entire break through
      // the final turnaround, even if the operator returns after cutoff.
      if(pause&&start<restAt&&ready>restAt)restAt=ready;
      expect(t.depart===depart&&t.arrive===arrive&&t.delivered===delivered&&
        t.back===back&&t.home===home&&t.ready===ready,'Cart phase clock is inconsistent.');
      for(const j of t.indices){
        const end=delivered<=cutoff?delivered:null;
        expect(items[j].trip===k&&items[j].end===end,'Item custody or delivery clock is inconsistent.');
        if(end===null)totals.riding++;
        else{
          totals.delivered++;
          if(end<=rows[j].due)totals.onTime++;
          else totals.late++;
        }
      }
      cursor+=slots;
    }
    expect(pause?report.rest?.start===restAt&&report.rest?.end===restAt+pause:report.rest===null,
      'Incorrect operator break.');
    for(;cursor<queue.length;cursor++){
      const {j,release}=queue[cursor];
      expect(items[j].trip===null&&items[j].end===null,'Unloaded item assigned to a trip.');
      if(release<=cutoff)totals.staged++;
    }
    totals.unfinished=totals.upstream+totals.special+totals.staged+totals.riding;
    expect(totals.delivered+totals.unfinished===n,'Unbalanced cart inventory.');
    expect(summary.reasons&&typeof summary.reasons==='object'&&!Array.isArray(summary.reasons)&&
      reasons.size===Object.keys(summary.reasons).length&&
      [...reasons].every(([k,v])=>summary.reasons[k]===v),'Incorrect diversion counts.');
    for(const key of Object.keys(totals))
      expect(summary[key]===totals[key],'Incorrect cart total for '+key+'.');
  }
  function check(report){
    try{audit(report);return {ok:true,errors:[]};}
    catch(e){
      return {ok:false,errors:[e instanceof Violation?e.message:'Unreadable cart records.']};
    }
  }
  return Object.freeze({check});
});
