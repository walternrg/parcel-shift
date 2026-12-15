// Synthetic demand only. A change to the exception mix leaves each unit's
// identity, arrival and service promise intact for paired comparisons.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftExamples=make();
})(globalThis,function(){
  'use strict';
  // Station order throughout: intake, transfer, exceptions, dispatch.
  // At a powered transfer the time allowance covers loading and unloading.
  const presets=[
    {id:'parcel',name:'Parcel cross-dock',automated:true,
      description:'Three trailer loads feed one roller line. Outbound scanning pauses during the busiest unload.',
      minutes:480,volume:2000,seed:5721,staff:[2,0,1,1],seconds:[8,5,68,16],buffers:[160,42,24,36],
      labels:['Receive and scan','Roller transfer','Resolve exceptions','Scan to route'],
      outage:{station:'dispatch',start:200,duration:18},reviewPct:11,bulkyPct:3},
    {id:'orders',name:'Order fulfillment',automated:false,
      description:'Packing pauses as a batch of orders arrives. Priority orders need to catch an early carrier pickup.',
      minutes:420,volume:860,seed:9312,staff:[3,2,1,1],seconds:[62,51,105,19],buffers:[140,30,12,36],
      labels:['Pick order','Pack order','Fix packing issue','Label and ship'],
      outage:{station:'transfer',start:152,duration:16},reviewPct:9,bulkyPct:3},
    {id:'returns',name:'Returns inspection',automated:false,
      description:'Store returns arrive in cages. A pause at the grading desk delays damaged goods ahead of the next restock wave.',
      minutes:360,volume:510,seed:3184,staff:[1,2,1,1],seconds:[25,66,138,21],buffers:[92,22,18,32],
      labels:['Check in','Inspect item','Grade damage','Route to stock'],
      outage:{station:'exceptions',start:172,duration:24},reviewPct:24,bulkyPct:6},
    {id:'wholesale',name:'Wholesale cases',automated:true,
      description:'Heavy cases move in store batches. A conveyor stop coincides with a bulk delivery before the afternoon truck.',
      minutes:540,volume:1750,seed:8456,staff:[2,0,1,2],seconds:[18,9,112,25],buffers:[130,36,16,28],
      labels:['Count cases','Powered rollers','Check special loads','Stage for truck'],
      outage:{station:'transfer',start:255,duration:22},reviewPct:5,bulkyPct:7}
  ];
  for(const p of presets){
    for(const key of ['staff','seconds','buffers','labels','outage'])Object.freeze(p[key]);
    Object.freeze(p);
  }
  Object.freeze(presets);

  // Each wave specifies a cumulative share of units, release interval and
  // two promised cutoffs. All five numbers are percentages. Time fractions
  // scale with the shift. A narrow interval inside a wave models the burst.
  const waves={
    parcel:[[22,0,12,20,35],[36,12,26,35,52],[48,32,41,52,70],
      [65,41,46,59,76],[81,53,66,76,88],[100,68,83,90,100]],
    orders:[[18,0,7,22,38],[32,12,23,35,56],[58,35,39,51,70],
      [73,45,56,70,86],[88,59,70,81,100],[100,73,84,94,100]],
    returns:[[16,0,9,28,42],[35,16,26,42,60],[47,35,44,58,72],
      [71,46,52,66,85],[87,61,70,81,97],[100,73,83,93,100]],
    wholesale:[[24,0,13,23,39],[38,19,31,42,59],[53,34,45,56,72],
      [73,46,52,63,84],[90,61,75,88,100],[100,78,86,95,100]]
  };
  // Five ordinary profiles per operation. Fields are kg, length, width and
  // height in metres. Cumulative weights vary the share of heavy cases.
  const stock={
    parcel:{prefix:'PK',weights:[32,62,86,96,100],sizes:[
      [3,.60,.32,.19],[7,.60,.38,.26],[12,.62,.40,.32],[19,.65,.44,.35],[36,.69,.48,.38]]},
    orders:{prefix:'OR',weights:[26,60,82,95,100],sizes:[
      [.4,.25,.17,.10],[1.8,.32,.24,.14],[3.6,.40,.29,.22],[6.4,.48,.36,.26],[11,.56,.42,.31]]},
    returns:{prefix:'RT',weights:[22,48,73,92,100],sizes:[
      [.8,.27,.19,.12],[2.3,.36,.26,.17],[4.5,.43,.31,.24],[7,.51,.38,.28],[14,.57,.45,.33]]},
    wholesale:{prefix:'CS',weights:[12,32,62,87,100],sizes:[
      [8,.60,.40,.25],[15,.62,.42,.28],[23,.64,.46,.33],[34,.68,.50,.38],[45,.72,.56,.44]]}
  };
  // Powered special-handling cohort: too wide, over mass, or too short
  // for this roller pitch. Manual special loads go directly to review.
  const special=[[14,.68,.65,.40],[54,.72,.54,.42],[4,.42,.35,.24]];
  const manual=[[9,.78,.63,.34],[15,.92,.66,.36]];

  function randomStream(seed){
    let state=seed;
    return ()=>{
      state=(state+0x6d2b79f5)>>>0;
      let a=Math.imul(state^(state>>>15),state|1);
      a^=a+Math.imul(a^(a>>>7),a|61);
      return ((a^(a>>>14))>>>0)/4294967296;
    };
  }
  function generate(id,options={}){
    const p=presets.find(item=>item.id===id);
    if(!p)throw RangeError('Choose a shift example.');
    if(!options||typeof options!=='object'||Array.isArray(options))throw TypeError('Expected shift example settings.');
    const {minutes=p.minutes,volume=p.volume,seed=p.seed,reviewPct=p.reviewPct,bulkyPct=p.bulkyPct}=options;
    if(!Number.isInteger(minutes)||minutes<30||minutes>1440)throw RangeError('Use 30–1,440 whole minutes.');
    if(!Number.isInteger(volume)||volume<1||volume>100000)throw RangeError('Use 1–100,000 whole units.');
    if(!Number.isInteger(seed)||seed<1||seed>1e9)throw RangeError('Use a whole seed from 1 to 1,000,000,000.');
    if(!Number.isFinite(reviewPct)||!Number.isFinite(bulkyPct)||reviewPct<0||bulkyPct<0||reviewPct+bulkyPct>100)
      throw RangeError('Review and bulky percentages must be nonnegative and total at most 100.');

    const random=randomStream(seed),rows=[],span=minutes*60000/100;
    const {prefix,weights,sizes}=stock[id],other=p.automated?special:manual;
    // Rank a shuffled set once. Round cumulative counts to avoid assigning a
    // vanishingly small cohort twice when percentages sum to 100.
    const ranks=Uint32Array.from({length:volume},(_,i)=>i);
    for(let i=volume-1;i>0;i--){
      const j=Math.floor(random()*(i+1)),v=ranks[i];
      ranks[i]=ranks[j];ranks[j]=v;
    }
    const bulky=Math.round(volume*bulkyPct/100),flagged=Math.round(volume*(bulkyPct+reviewPct)/100);
    for(const [share,from,to,early,late] of waves[id]){
      const stop=Math.round(volume*share/100);
      while(rows.length<stop){
        const i=rows.length,rank=ranks[i],offLine=rank<bulky;
        const at=Math.floor((from+random()*(to-from))*span),due=(random()<.35?early:late)*span;
        const draw=random(),profile=offLine?other[Math.floor(draw*other.length)]:sizes[weights.findIndex(w=>draw*100<w)];
        const [mass,length,width,height]=profile;
        const ref=prefix+'-'+String(i+1).padStart(6,'0');
        rows.push({ref,at,due,mass,length,width,height,review:offLine?!p.automated:rank<flagged});
      }
    }
    return rows.sort((a,b)=>a.at-b.at);
  }
  return Object.freeze({presets,generate});
});
