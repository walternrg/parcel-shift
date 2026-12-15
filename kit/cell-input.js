// Each ready pair has a fixed front and rear carton. Preserve file order
// for ties, including when a carrier hands off several pairs at once.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftCellInput=make();
})(globalThis,function(){
  'use strict';
  const header='day,pair,ready_s,due_front_s,due_rear_s,order';
  const ref=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(x);
  const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
  const exact=(r,keys)=>r&&typeof r==='object'&&!Array.isArray(r)&&
    Object.keys(r).length===keys.length&&keys.every(k=>Object.hasOwn(r,k));
  const ids='Use 1–40 letters, digits, underscores or hyphens beginning with a letter or digit.';

  function normalize(days,fromCSV){
    if(!Array.isArray(days)||!int(days.length,1,100))throw Error('Supply 1–100 days.');
    const result=[],seen=new Set();
    let total=0;
    for(const day of days){
      const label='Day '+(result.length+1);
      if(!exact(day,['id','pairs'])||!ref(day.id))throw Error(label+' needs a day ID and pairs. '+ids);
      if(seen.has(day.id))throw Error(label+' repeats a day ID. Keep each day in one block.');
      seen.add(day.id);
      if(!Array.isArray(day.pairs)||!int(day.pairs.length,1,5000))throw Error(label+' needs 1–5,000 pairs.');
      if(total+day.pairs.length>100000)throw RangeError('Supply up to 100,000 pairs across all days.');
      const pairs=[],used=new Set();
      let last=0;
      for(const p of day.pairs){
        const where=fromCSV?'Pair CSV line '+(total+2):label+', pair '+(pairs.length+1);
        if(!exact(p,['id','at','front','rear','order'])||!ref(p.id))
          throw Error(where+' needs the five pair fields including an anonymous pair ID. '+ids);
        if(used.has(p.id))throw Error(where+' repeats a pair ID within the day.');
        if(!int(p.at,0,86400000)||!int(p.front,p.at,86400000)||!int(p.rear,p.at,86400000))
          throw RangeError(where+' needs both deadlines at or after readiness. All times must be within 24 hours in '+
            (fromCSV?'seconds.':'whole milliseconds.'));
        if(p.at<last)throw Error(where+' is out of order. Sort each day by readiness.');
        if(typeof p.order!=='string'||!/^[AB]{2}$/.test(p.order))throw Error(where+' needs AA, AB, BA or BB.');
        pairs.push({id:p.id,at:p.at,front:p.front,rear:p.rear,order:p.order});
        used.add(p.id);
        last=p.at;
        total++;
      }
      result.push({id:day.id,pairs});
    }
    return result;
  }
  const validate=days=>normalize(days,false);
  const cells=line=>line.split(',',7).map(x=>x.length>=2&&x.startsWith('"')&&x.endsWith('"')?x.slice(1,-1):x);
  const seconds=/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/;
  const ms=x=>Math.round(Number(x)*1000);
  function parse(text){
    if(typeof text!=='string')throw TypeError('Supply a pair CSV string.');
    if(text.charCodeAt(0)===0xfeff)text=text.slice(1);
    if(text.length>16000000)throw RangeError('Limit the pair CSV to 16,000,000 characters.');
    if(/[^\x20-\x7e\r\n]/.test(text))throw Error('Use printable ASCII in the pair CSV.');
    const lines=text.split(/\r\n|\n|\r/,100003);
    if(lines.at(-1)==='')lines.pop();
    if(!lines.length||cells(lines[0]).join(',')!==header)throw Error('Use the pair header '+header+'.');
    if(lines.length>100001)throw RangeError('Supply up to 100,000 pairs across all days.');
    const days=[];
    for(let i=1;i<lines.length;i++){
      const row=cells(lines[i]),[day,id,at,front,rear,order]=row;
      if(row.length!==6)throw Error('Pair CSV line '+(i+1)+' needs exactly six fields.');
      if(!seconds.test(at)||!seconds.test(front)||!seconds.test(rear))
        throw Error('Pair CSV line '+(i+1)+' needs unsigned seconds with up to three decimal places.');
      if(days.at(-1)?.id!==day)days.push({id:day,pairs:[]});
      if(days.length>100)throw Error('Supply up to 100 days. Keep each day in one block.');
      if(days.at(-1).pairs.length>=5000)throw Error('Supply up to 5,000 pairs per day.');
      days.at(-1).pairs.push({id,at:ms(at),front:ms(front),rear:ms(rear),order});
    }
    return normalize(days,true);
  }
  function csv(days){
    const lines=[header];
    for(const d of validate(days))for(const p of d.pairs)
      lines.push([d.id,p.id,p.at/1000,p.front/1000,p.rear/1000,p.order].join(','));
    return lines.join('\n')+'\n';
  }

  // Seed each synthetic day separately, so slicing a study into two input
  // files leaves every arrival, load order and promise exactly as generated.
  function generate(n){
    let state=n;
    function random(){
      state=(state+0x6d2b79f5)>>>0;
      let a=Math.imul(state^(state>>>15),state|1);
      a^=a+Math.imul(a^(a>>>7),a|61);
      return ((a^(a>>>14))>>>0)/4294967296;
    }
    const pick=(min,max)=>min+Math.floor(random()*(max-min+1));
    const share=pick(35,65)/100,load=()=>random()<share?'A':'B',pairs=[];
    function wave(count,from,to){
      for(let i=0;i<count;i++){
        const at=pick(from*60,to*60-1)*1000;
        const due=()=>Math.min(480*60000,at+pick(35*60,65*60)*1000);
        pairs.push({id:'P'+String(pairs.length+1).padStart(4,'0'),at,front:due(),rear:due(),order:load()+load()});
      }
    }
    // One extra batch arrives during the second wave. A much lighter
    // interval follows before the final inbound wave.
    const second=pick(147,153),lull=pick(242,248),last=pick(307,313),burst=pick(172,182);
    wave(350,0,second);
    wave(236,second,lull);
    wave(54,burst,burst+pick(10,18));
    wave(30,lull,last);
    wave(330,last,430);
    return {id:'D'+String(n).padStart(3,'0'),pairs:pairs.sort((a,b)=>a.at-b.at)};
  }
  function sample(start=1,count=8){
    if(!int(start,1,1000000000)||!int(count,1,100)||start+count-1>1000000000)
      throw RangeError('Choose 1–100 synthetic days numbered from 1 to 1,000,000,000.');
    return Array.from({length:count},(_,i)=>generate(start+i));
  }
  return Object.freeze({validate,parse,csv,sample});
});
