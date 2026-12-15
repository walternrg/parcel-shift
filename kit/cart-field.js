// Fit just the speed cap on a separate subset of anonymous, timed trips.
// Never feed holdout times to the cap search or return uploaded rows.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./cart-motion.js'));
  else root.ShiftCartField=make(root.ShiftCartMotion);
})(globalThis,function(M){
  'use strict';
  const header='distance_m,payload_kg,observed_s,split';
  const sample=header+'\n'+
    '12,0,12.650,fit\n6,12,6.750,fit\n20,24,20.210,fit\n12,40,12.420,fit\n'+
    '25,54,25.240,fit\n18,7,18.470,fit\n8,0,8.750,fit\n10,15,10.910,fit\n'+
    '12,0,12.350,check\n8,20,9.020,check\n16,36,17.130,check\n24,54,24.600,check\n10,19,10.770,check\n';
  const decimal=/^(?:[0-9]+(?:\.[0-9]{1,3})?|\.[0-9]{1,3})$/;
  const cells=line=>line.split(',',5).map(s=>s.length>1&&s.startsWith('"')&&s.endsWith('"')?s.slice(1,-1):s);

  function parse(csv){
    if(typeof csv!=='string')throw TypeError('Supply cart observation CSV text.');
    if(csv.length>32768)throw RangeError('Limit the observation CSV to 32,768 characters.');
    const text=csv.charCodeAt(0)===0xfeff?csv.slice(1):csv;
    if(/[^\x20-\x7e\r\n]/.test(text))throw Error('Use printable ASCII in the observation CSV.');
    const lines=text.split(/\r\n|\r|\n/);
    if(lines.at(-1)==='')lines.pop();
    if(cells(lines.shift()||'').join(',')!==header)throw Error('Use only the four columns '+header+'.');
    if(lines.length<2||lines.length>256)throw RangeError('Supply 2–256 observations.');
    const groups={fit:[],check:[]};
    for(let i=0;i<lines.length;i++){
      const row=cells(lines[i]),at='Observation line '+(i+2);
      if(row.length!==4)throw Error(at+' needs exactly four columns.');
      const [d,w,t,split]=row;
      if(![d,w,t].every(x=>decimal.test(x)))
        throw Error(at+' needs unsigned numbers with up to three decimal places.');
      const distance=Number(d),payload=Number(w),ms=Math.round(Number(t)*1000);
      if(distance<3||distance>40)throw RangeError(at+' needs 3–40 metres of travel.');
      if(payload>2000000)throw RangeError(at+' exceeds the payload input range.');
      if(ms<1||ms>86400000)throw RangeError(at+' needs 0.001–86,400 observed seconds.');
      if(split!=='fit'&&split!=='check')throw Error(at+' needs a split of fit or check.');
      groups[split].push({distance,payload,ms,line:i+2});
    }
    if(!groups.fit.length||!groups.check.length)throw Error('Use at least one fit row and one independent check row.');
    return groups;
  }
  function score(rows,plan,speed){
    let total=0,signed=0,worstMs=-1,worstLine=0;
    const times=new Map();
    for(const {distance,payload,ms,line} of rows){
      const key=distance+'/'+payload;
      if(!times.has(key)){
        const trip=M.run({...plan,distance,speed},payload);
        if(!trip.ok)throw Error('Observation line '+line+' has no completed trip under the model. Check force, resistance and load.');
        times.set(key,trip.duration);
      }
      const error=times.get(key)-ms,abs=Math.abs(error);
      total+=abs;signed+=error;
      if(abs>worstMs){worstMs=abs;worstLine=line;}
    }
    const n=rows.length;
    return {total,stats:{n,maeMs:total/n,biasMs:signed/n,worstMs,worstLine}};
  }
  function analyze(csv,plan=M.defaults){
    const {fit,check}=parse(csv);
    const p=M.normalize(plan),original=score(fit,p,p.speed);
    // Compare exact integer sums, then prefer the entered cap and the nearest
    // grid point. Ascending iteration resolves a remaining tie to the lower cap.
    let best=original,speed=p.speed,ties=1;
    for(let i=2;i<=50;i++){
      const cap=i/20;
      if(cap===p.speed)continue;
      const next=score(fit,p,cap);
      if(next.total>best.total)continue;
      if(next.total===best.total){
        ties++;
        if(Math.abs(cap-p.speed)>=Math.abs(speed-p.speed)-1e-12)continue;
      }else ties=1;
      best=next;speed=cap;
    }
    const before=score(check,p,p.speed),after=score(check,p,speed);
    const entered={speed:p.speed,fit:original.stats,check:before.stats};
    const fitted={speed,fit:best.stats,check:after.stats};
    return {count:fit.length+check.length,entered,fitted,checkGainMs:(before.total-after.total)/check.length,ties};
  }
  return Object.freeze({analyze,example:()=>sample});
});
