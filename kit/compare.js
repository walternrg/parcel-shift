/* A clean shift on each candidate. Match completions by original ID. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./engine.js'),require('./design.js'));
  else root.ShiftCompare=make(root.ShiftEngine,root.ShiftDesign);
})(globalThis,function(E,D){
  'use strict';
  function run(config){
    const outcomes=new Array(config.volume);
    const m=new E.Model(config,{onEvent:e=>{
      if(e.type==='offer')outcomes[e.id-1]={id:e.id,at:e.at,kind:e.kind,status:'unfinished',end:null};
      if(e.type==='handoff'||e.type==='refuse'){
        const r=outcomes[e.id-1]; r.status=e.type;r.end=e.at;
      }
    }});
    m.advance(m.end);
    return {summary:m.summary(),outcomes,resources:D.totals(m.config)};
  }
  function pair(a,b){
    const same=D.sameInput(a,b);
    const reference=run(a),proposal=run(b);
    let gained=0,lost=0;
    if(same)for(const [i,r] of reference.outcomes.entries()){
      const p=proposal.outcomes[i];
      if(r.at!==p.at||r.kind!==p.kind)throw Error('Arrival pairing failed.');
      if(r.status!=='handoff'&&p.status==='handoff')gained++;
      if(r.status==='handoff'&&p.status!=='handoff')lost++;
    }
    return {same,reference,proposal,gained:same?gained:null,lost:same?lost:null};
  }
  function csv(result){
    const out=['variant,id,arrival_ms,kind,status,end_ms'];
    for(const k of ['reference','proposal'])for(const r of result[k].outcomes){
      out.push([k,r.id,r.at,r.kind,r.status,r.end??''].join(','));
    }
    return out.join('\n')+'\n';
  }
  function addUnit(config,id){
    const p=D.clone(config),s=D.locate(p,id);
    if(!s||s.type!=='process'||s.servers>=64)throw Error('Choose a processing station below 64 units.');
    s.servers++;s.capacity=Math.max(s.servers,s.capacity);return p;
  }
  return {pair,run,csv,addUnit};
});
