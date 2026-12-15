// Random access to a finished ledger. Every interval is half-open, so the
// same reference never occupies both sides of a handoff at the same time.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftCellReplay=make();
})(globalThis,function(){
  'use strict';
  const order=(a,b)=>a-b;
  function count(a,t,start=x=>x){
    let l=0,h=a.length;
    while(l<h){
      const c=(l+h)>>>1;
      if(start(a[c])<=t)l=c+1;else h=c;
    }
    return l;
  }
  function create(run){
    const {plan:p,rows,items}=run,end=p.minutes*60000;
    const w=p.outage,a=w.start*60000,b=a+w.duration*60000;
    const arrivals=rows.map(r=>r.at),done=[],timely=[];
    const desks=run.stations.map(({id,servers})=>({id,servers,entered:[],start:[],slots:Array.from({length:servers},()=>[])}));
    const byId=Object.fromEntries(desks.map(x=>[x.id,x]));
    const midpoint=v=>{
      if(v.start===null)return v.entered;
      const mid=v.start+Math.floor(v.work / 2);
      return Math.min(end,mid+(v.station===w.station&&v.start<a&&mid>=a?b-a:0));
    };
    let best=Infinity,focus=0;
    const target=(w.duration?a:end*.4)-15000;
    items.forEach(({visits,end:exit},j)=>{
      if(exit!==null){done.push(exit);if(exit<=rows[j].due)timely.push(exit);}
      for(const v of visits){
        const desk=byId[v.station];desk.entered.push(v.entered);
        if(v.start===null)continue;
        desk.start.push(v.start);desk.slots[v.slot].push({v,j});
        const at=midpoint(v),score=(v.station==='transfer'?0:end*2)+Math.abs(at-target);
        if(score<best){best=score;focus=at;}
      }
    });
    done.sort(order);timely.sort(order);
    for(const d of desks){
      d.entered.sort(order);d.start.sort(order);
      for(const slot of d.slots)slot.sort((x,y)=>x.v.start-y.v.start);
    }
    function totals(t){
      const arrived=count(arrivals,t),completed=count(done,t);
      return {arrived,completed,onTime:count(timely,t),open:arrived-completed,outside:arrived-count(desks[0].entered,t)};
    }
    function sample(t){
      if(!Number.isInteger(t)||t<0||t>end)throw RangeError('Time outside shift.');
      let machine=null;
      const stations=desks.map(({id,servers,slots,entered,start})=>{
        const down=id===w.station&&a<=t&&t<b;
        const s={id,servers,active:0,held:0,waiting:count(entered,t)-count(start,t),down,progress:[],pieces:[],refs:[]};
        for(const slot of slots){
          const x=slot[count(slot,t,q=>q.v.start)-1];
          if(!x||x.v.left!==null&&t>=x.v.left){
            s.progress.push(null);s.pieces.push(null);s.refs.push(null);continue;
          }
          const {v,j}=x,held=v.finish!==null&&t>=v.finish;
          const paused=id===w.station?Math.max(0,Math.min(t,b)-Math.max(v.start,a)):0;
          const elapsed=Math.min(v.work,t-v.start-paused);
          s.active++;if(held)s.held++;
          s.progress.push(elapsed/v.work);s.pieces.push(rows[j]);s.refs.push(rows[j].ref);
          if(id==='transfer'&&p.automated){
            const clip=run.clip(j);
            const motion=Math.max(0,Math.min(clip.summary.duration,elapsed-Math.floor((v.work-clip.summary.duration)/2)));
            machine=clip.sample(motion);
          }
        }
        return s;
      });
      return {automated:p.automated,machine,stations,...totals(t)};
    }
    return {sample,totals,midpoint,focus,end};
  }
  return Object.freeze({create});
});
