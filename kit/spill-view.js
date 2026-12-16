// Replay the audited FIFO ledger in either direction. No interpolation
// between counts. A reservation occupies a place until the receiver exits.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftSpillView=make();
})(globalThis,function(){
  'use strict';
  function count(list,key,t){
    let l=0,h=list.length;
    while(l<h){
      const m=(l+h)>>>1;
      if(list[m][key]<=t)l=m+1;else h=m;
    }
    return l;
  }
  function frame(day,cfg,{rows,summary},at){
    if(!Number.isFinite(at)||at<0||at>cfg.cutoff)throw RangeError('Time outside the shift.');
    const started=count(rows,'start',at),sent=count(rows,'exit',at);
    const r=rows[started-1],next=rows[sent];
    const down=cfg.jamAt<=at&&at<cfg.jamAt+cfg.jamMs;
    const blocked=!!r&&r.stationary<=at&&at<r.reserve;
    let station='Idle',receiver=down?'Stopped':'Idle';
    if(summary.stop<=at&&at<summary.stop+cfg.breakMs)station='Break';
    else if(r&&at<r.free){
      if(at>=r.done)station='Reset';
      else station=(at<r.motion?'Loading':at<r.stationary?'Rolling':blocked?'Blocked':'Transferring')+' · '+r.id;
    }
    if(next&&at>=next.serviceStart)receiver=(down?'Paused':'Processing')+' · '+next.id;
    else if(next&&at>=next.done)receiver='Stopped · '+next.id+' queued';
    return {waiting:2*(count(day.pairs,'at',at)-started),occupied:count(rows,'reserve',at)-sent,
      blocked,down,exited:2*sent,station,receiver};
  }

  const orange='#b84b19',teal='#007369',ink='#193c4c',muted='#4e6570',stop='#ffdfac';
  const minute=60000,round=v=>+v.toFixed(3);
  const label=(x,y,s,anchor='start',fill=muted)=>`<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${fill}">${s}</text>`;
  const path=(d,color,width,extra='')=>`<path d="${d}" stroke="${color}" stroke-width="${width}" fill="none" vector-effect="non-scaling-stroke"${extra}/>`;
  function clock(t){
    const two=v=>String(Math.floor(v)%60).padStart(2,'0');
    return Math.floor(t/3600000)+':'+two(t/minute)+':'+two(t/1000)+
      (t%1000?'.'+String(t%1000).padStart(3,'0'):'');
  }
  // Merge admissions and arrivals at the same instant before drawing the
  // vertical step. Thin spikes must survive even when two events share a pixel.
  function stairs(pairs,rows,from,to,x,y){
    let i=count(pairs,'at',from),j=count(rows,'start',from),q=2*(i-j);
    let d='M'+x(from)+' '+y(q);
    for(;;){
      const t=Math.min(pairs[i]?.at??Infinity,rows[j]?.start??Infinity);
      if(t>to)break;
      while(pairs[i]?.at===t)i++;
      while(rows[j]?.start===t)j++;
      if(2*(i-j)!==q){
        q=2*(i-j);
        d+='H'+x(t)+'V'+y(q);
      }
    }
    return d+'H'+x(to);
  }

  function plot(day,cfg,run,other,at,revisedLimit=cfg.queueLimit){
    const a=frame(day,cfg,run,at).waiting,b=frame(day,cfg,other,at).waiting;
    const {cutoff,queueLimit,jamAt,jamMs}=cfg;
    // Keep a stable scale while scrubbing the stop and the following
    // backlog. Outside that window, show the entire shift.
    const begin=Math.max(0,Math.min(cutoff-45*minute,jamAt-5*minute));
    const end=Math.min(cutoff,Math.max(begin+45*minute,jamAt+jamMs+35*minute));
    const zoom=jamMs>0&&jamAt<cutoff&&at>=begin&&at<=end&&(begin>0||end<cutoff);
    const from=zoom?begin:0,to=zoom?end:cutoff,span=to-from;
    const left=68,right=579,top=39,bottom=157;
    const max=Math.max(2,run.summary.peak,other.summary.peak,queueLimit);
    const x=t=>round(left+(right-left)*(t-from)/span),y=q=>round(bottom-(bottom-top)*q/max);
    const alt=`Waiting cartons at ${clock(Math.floor(at))}. Original ${a}, revised ${b}, limit ${queueLimit}. `+
      (jamMs?`Receiver stops at ${clock(jamAt)} for ${jamMs/1000} seconds. `:'No receiver stop. ')+
      (revisedLimit===queueLimit?'':'Revised limit '+revisedLimit+'. ')+
      `Showing ${clock(from)} to ${clock(to)} from shift opening.`;
    let g=`<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${alt}" class="spPlot" font-size="12" font-weight="550" width="100%" style="display:block" viewBox="0 0 600 224">`;
    g+=label(8,19,'Waiting cartons','start',ink);
    if(jamMs>0){
      g+=`<rect x="207" y="6" width="16" height="13" rx="2" fill="${stop}"/>`+label(230,19,'Receiver stop');
      if(jamAt<to&&jamAt+jamMs>from){
        const l=x(Math.max(from,jamAt)),r=x(Math.min(to,jamAt+jamMs));
        g+=`<rect x="${l}" y="30" width="${round(r-l)}" height="${bottom-30}" fill="${stop}"/>`;
        g+=path(`M${l} 30V${bottom}`,'#aa6727',1);
      }
    }
    g+=path('M418 13H446',ink,1.3,' stroke-dasharray="5 3"')+label(453,19,'Limit '+queueLimit,'start',ink);
    const ticks=span<4000?2:4;
    for(let i=0;i<=ticks;i++){
      const t=from+Math.round(i*span/ticks),u=x(t);
      const stamp=span<4000?t/1000+' s':clock(t).split('.')[0];
      g+=path(`M${u} 30V${bottom}`,'#d6e2e3',.7);
      g+=label(u,182,stamp,i===0?'start':i===ticks?'end':'middle');
    }
    for(const q of [0,Math.floor(max/2),max]){
      const v=y(q);
      if(Math.abs(v-y(queueLimit))<21)continue;
      g+=path(`M${left} ${v}H${right}`,'#d6e2e3',.8)+label(left-10,v+6,q,'end');
    }
    g+=path(stairs(day.pairs,run.rows,from,to,x,y),orange,2.1);
    g+=path(stairs(day.pairs,other.rows,from,to,x,y),teal,1.9);
    g+=path(`M${left} ${y(queueLimit)}H${right}`,ink,1.2,' stroke-dasharray="5 4"')+label(left-10,y(queueLimit)+6,queueLimit,'end',ink);
    if(revisedLimit!==queueLimit)
      g+=path(`M${left} ${y(revisedLimit)}H${right}`,teal,1.5,' stroke-dasharray="2 3"');
    g+=path(`M${x(at)} 29V${bottom+5}`,ink,1.4);
    // A circle for the original and a square for the revision remain
    // distinguishable even where both queues contain the same count.
    g+=`<circle cx="${x(at)}" cy="${y(a)}" r="6" fill="${orange}" stroke="white" stroke-width="1.7"/>`;
    g+=`<rect x="${round(x(at)-3.5)}" y="${round(y(b)-3.5)}" width="7" height="7" fill="${teal}" stroke="white" stroke-width="1.3"/>`;
    // The lower strip always represents the whole shift. Its outline
    // identifies the interval magnified above.
    const pos=t=>round(left+(right-left)*t/cutoff);
    g+=label(left-10,212,'Shift','end')+`<rect x="${left}" y="200" width="${right-left}" height="12" rx="3" fill="#e0e9eb"/>`;
    g+=`<rect x="${pos(from)}" y="199" width="${round(pos(to)-pos(from))}" height="14" rx="3" fill="#b0d8d4" stroke="#517981"/>`;
    if(jamMs>0&&jamAt<cutoff)g+=path(`M${pos(jamAt)} 206H${pos(Math.min(cutoff,jamAt+jamMs))}`,'#b67632',5,' stroke-linecap="round"');
    g+=path(`M${pos(at)} 195V217`,ink,2);
    return g+'</svg>';
  }
  return Object.freeze({frame,plot});
});
