/* A deterministic timetable sensitivity study. Rows are possible delays,
 * columns are one fixed scheduling decision applied to every row. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./network.js'));
  else root.ShiftStress=make(root.ShiftNetwork);
})(globalThis,function(N){
  'use strict';
  const defaults=[0,30,45,60,75,90,105], maxMinute=43200, maxRows=12, maxRuns=120;
  function schedules(cfg,requested){
    const routes=new Set();
    for(const {route} of cfg.services)
      for(let i=2;i<route.length;i++)routes.add(route.slice(i-2,i+1).join('/'));
    const pairs=[];
    for(const a of cfg.legs){
      if(a.cancelled||requested&&requested.upstream!==a.id)continue;
      for(const b of cfg.legs){
        if(b.cancelled||requested&&requested.connection!==b.id||a.to!==b.from||
           b.depart<=a.depart||b.depart+5>maxMinute)continue;
        if(routes.has([a.from,a.to,b.to].join('/')))pairs.push({upstream:a.id,connection:b.id});
      }
    }
    return pairs;
  }
  function pairs(network){return schedules(N.normalize(network));}
  function summary(matrix,change,index){
    const cells=matrix.map(row=>row[index]);
    const sum=key=>cells.reduce((n,cell)=>n+cell[key],0);
    return {change,worst:Math.min(...cells.map(c=>c.onTime)),minNet:Math.min(...cells.map(c=>c.net)),
      totalOnTime:sum('onTime'),gained:sum('gained'),lost:sum('lost')};
  }
  function* steps(network,upstream,connection,delays=defaults){
    if(!Array.isArray(delays)||delays.length<2||delays.length>maxRows||
      new Set(delays).size!==delays.length||
      !Array.from(delays).every(v=>Number.isSafeInteger(v)&&v>=0&&v<=maxMinute))
      throw RangeError('Choose 2–12 distinct delays in whole minutes from 0 to 43,200.');
    const times=delays.slice().sort((a,b)=>a-b);
    const cfg=N.normalize(network);
    if(!schedules(cfg,{upstream,connection}).length)
      throw RangeError('Select two active departures on successive links of one service, with a later connection that can move at least five minutes.');
    const first=cfg.legs.find(t=>t.id===upstream),second=cfg.legs.find(t=>t.id===connection);
    const offered=cfg.services.reduce((n,s)=>n+s.volume,0);
    const changes=[];
    for(let i=0;i<=45&&second.depart+i<=maxMinute;i+=5)changes.push(i);
    const total=times.length*changes.length;
    if(total>maxRuns)throw RangeError('Limit the study to 120 network runs.');
    const matrix=[];
    let done=0;
    for(const delay of times){
      // N.steps recomputes the reference in each row. Upstream delay changes
      // travel timing only. Rescheduling the connection also moves its cutoff.
      first.delay=delay;
      const row=[];
      for(const cell of N.steps(cfg,connection)){
        if(cell.change!==changes[row.length]||done>=total)throw Error('Unexpected timetable step.');
        const net=cell.gained-cell.lost;
        if(cell.onTime!==(row[0]?.onTime??cell.onTime)+net)throw Error('Network comparison failed to reconcile.');
        row.push({delay,...cell,net});
        yield {done:++done,total,delay,change:cell.change};
      }
      if(row.length!==changes.length)throw Error('Incomplete timetable sweep.');
      matrix.push(row);
    }
    const ranking=changes.map((change,i)=>summary(matrix,change,i));
    const baseline=ranking[0];
    ranking.sort((a,b)=>b.worst-a.worst||a.lost-b.lost||b.totalOnTime-a.totalOnTime||a.change-b.change);
    const best=ranking[0],index=changes.indexOf(best.change),rows=matrix.map(row=>row[index]);
    return {upstream,connection,delays:times,changes,matrix,ranking,best,baseline,rows,offered};
  }
  function run(...args){
    const job=steps(...args);
    let step;
    do{step=job.next();}while(!step.done);
    return step.value;
  }
  function csv(result){
    const lines=['upstream,connection,delay_min,change_min,offered,baseline_on_time,on_time,gained,lost,net,selected'];
    for(const row of result.matrix)for(const c of row)
      lines.push([result.upstream,result.connection,c.delay,c.change,result.offered,row[0].onTime,c.onTime,
        c.gained,c.lost,c.net,Number(c.change===result.best.change)].join(','));
    return lines.join('\n')+'\n';
  }
  return Object.freeze({pairs,steps,run,csv});
});
