// Exact FIFO waiting counts and equipment stops on a shared shift clock.
// No animation state is kept here. Seeking backward redraws the same ledger.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftSolvePlot=make();
})(globalThis,function(){
  'use strict';
  const old='#b74a20',next='#006f65',ink='#193a49',muted='#4d6470',grid='#d7e2e4';
  const left=108,right=622,top=39,bottom=158;
  const label=(x,y,value,anchor='start',color=muted)=>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="${color}">${value}</text>`;
  const line=(d,color,width,extra='')=>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" vector-effect="non-scaling-stroke"${extra}/>`;
  const round=n=>+n.toFixed(6);
  function time(t,seconds=false){
    const two=v=>String(Math.floor(v)%60).padStart(2,'0');
    return Math.floor(t/3600000)+':'+two(t/60000)+(seconds?':'+two(t/1000):'');
  }

  // Intake counts change only at ready and admission events. Merge *all*
  // events at the same time before drawing or sampling the resulting step.
  function trace(pairs,rows,cutoff,at,x,y){
    let i=0,j=0;
    while(pairs[i]?.at===0)i++;
    while(rows[j]?.start===0)j++;
    let q=2*(i-j),waiting=q,d='M'+left+' '+y(q);
    for(;;){
      const t=Math.min(pairs[i]?.at??Infinity,rows[j]?.start??Infinity);
      if(t>cutoff)break;
      while(pairs[i]?.at===t)i++;
      while(rows[j]?.start===t)j++;
      if(q===2*(i-j))continue;
      q=2*(i-j);
      d+='H'+x(t)+'V'+y(q);
      if(t<=at)waiting=q;
    }
    return {waiting,d:d+'H'+right};
  }
  function windows(events,cutoff){
    const spans=[];
    for(const {at,ms} of events.slice().sort((a,b)=>a.at-b.at)){
      const start=Math.max(0,at),end=Math.min(cutoff,at+ms);
      if(!(start<end))continue;
      const prior=spans.at(-1);
      if(prior&&start<=prior.end)prior.end=Math.max(prior.end,end);
      else spans.push({start,end});
    }
    return spans;
  }
  function tracks(c,run){
    return [
      windows(c.stationStops||[],c.cutoff),
      windows(c.stops??[{at:c.jamAt,ms:c.jamMs}],c.cutoff),
      windows([{at:run.summary.stop,ms:c.breakMs}],c.cutoff)
    ];
  }
  function plot(day,a,b,before,after,at){
    const {cutoff}=a;
    if(!Number.isSafeInteger(cutoff)||cutoff<=0||b.cutoff!==cutoff||!Number.isFinite(at)||at<0||at>cutoff)
      throw RangeError('Use a replay time inside the same shift.');
    if(![a.queueLimit,b.queueLimit].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000))
      throw RangeError('Use a valid intake capacity.');
    const paired=before!==after;
    const max=Math.max(2,a.queueLimit,before.summary.peak,paired?Math.max(b.queueLimit,after.summary.peak):0);
    const x=t=>round(left+(right-left)*t/cutoff),y=n=>round(bottom-(bottom-top)*n/max);
    const baseline=trace(day.pairs,before.rows,cutoff,at,x,y);
    const revised=paired?trace(day.pairs,after.rows,cutoff,at,x,y):null;
    const lanes=[{name:'Current',color:old,intervals:tracks(a,before),limit:a.queueLimit,curve:baseline}];
    if(paired)lanes.push({name:'Plan',color:next,intervals:tracks(b,after),limit:b.queueLimit,curve:revised});
    const bands=['Loader','Receiver','Break'];
    const clock=time(at,true)+(Math.floor(at)%1000?'.'+String(Math.floor(at)%1000).padStart(3,'0'):'');
    const alt='Waiting cartons at '+clock+'. '+lanes.map(({name,intervals,limit,curve})=>{
      const counts=intervals.map((stops,i)=>bands[i]+' '+stops.length+
        (stops.some(s=>s.start<=at&&at<s.end)?' (active)':''));
      return name+' '+curve.waiting+' of '+limit+'. Intervals in shift. '+counts.join(', ')+'.';
    }).join(' ');
    let g=`<svg xmlns="http://www.w3.org/2000/svg" class="solvePlot" role="img" aria-label="${alt}" width="100%" viewBox="0 0 640 300" style="display:block" font-size="12" font-weight="550">`;
    g+=label(0,20,'Waiting cartons','start',ink);
    const ticks=cutoff<2?1:cutoff<10000?2:4;
    for(let i=0;i<=ticks;i++){
      const t=Math.round(i*cutoff/ticks),u=x(t);
      const stamp=cutoff<10000?t/1000+' s':time(t,cutoff%(ticks*60000)!==0);
      g+=line(`M${u} ${top}V${bottom}`,grid,.7);
      g+=label(u,183,stamp,i===0?'start':i===ticks?'end':'middle');
    }
    for(const q of [0,Math.floor(max/2),max]){
      const v=y(q);
      g+=line(`M${left} ${v}H${right}`,grid,.8)+label(left-12,v+5,q,'end');
    }
    const split=paired&&a.queueLimit!==b.queueLimit;
    for(const [i,{color,limit}] of lanes.entries()){
      if(i&&!split)continue;
      const hue=split?color:ink,v=y(limit),u=split&&!i?270:458;
      const dash=i?' stroke-dasharray="2 3"':' stroke-dasharray="5 4"';
      g+=line(`M${u} 14h30M${left} ${v}H${right}`,hue,1.25,dash);
      g+=label(u+39,20,'Limit '+limit,'start',hue);
    }
    for(const {color,curve} of lanes)g+=line(curve.d,color,color===old?2.1:1.8,' stroke-linejoin="round"');

    // Thin vertical start ticks keep a brief interruption visible even
    // when its true width on the full-shift axis is less than one pixel.
    g+=label(0,210,'Downtime','start',ink);
    g+=label(right,210,paired?'Current above · plan below':'Current line','end');
    for(const [j,band] of bands.entries()){
      const center=227+j*28;
      g+=label(left-12,center+6,band,'end',ink);
      for(const [i,{intervals,color}] of lanes.entries()){
        const v=center+(paired?(i?5:-5):0);
        g+=`<rect x="${left}" y="${v-3.5}" width="${right-left}" height="7" fill="#e6eeef" rx="2"/>`;
        for(const {start,end} of intervals[j]){
          const l=x(start),w=round(x(end)-l);
          g+=`<rect x="${l}" y="${v-3.5}" width="${w}" height="7" fill="${color}"/>`;
          if(w<3)g+=line(`M${l} ${v-4}v8`,color,1.3);
        }
      }
    }
    const u=x(at);
    g+=line(`M${u} ${top-6}V${bottom+5}M${u} 216V296`,ink,1.3);
    g+=`<circle cx="${u}" cy="${y(baseline.waiting)}" r="6" fill="${old}" stroke="white" stroke-width="1.6"/>`;
    if(paired)g+=`<rect x="${round(u-3.5)}" y="${round(y(revised.waiting)-3.5)}" width="7" height="7" fill="${next}" stroke="white" stroke-width="1.3"/>`;
    return g+'</svg>';
  }
  return Object.freeze({plot});
});
