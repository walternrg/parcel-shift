// Match independent observations to the complete intake manifest. A missing
// observation row is an import failure, never evidence of unfinished work.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./shift-input.js'));
  else root.ShiftReplayInput=make(root.ShiftInput);
})(globalThis,function(I){
  'use strict';
  const manifestHeader='shift,'+I.header,observationHeader='shift,ref,intake_s,bay_s';
  const code=/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
  const seconds=/^(?:[0-9]+(?:\.[0-9]{1,3})?|\.[0-9]{1,3})$/;
  const maxRows=250000,maxShifts=100,maxPerShift=100000;
  const unquote=s=>s.length>=2&&s[0]==='"'&&s.at(-1)==='"'?s.slice(1,-1):s;

  function read(csv,header,label){
    if(typeof csv!=='string')throw TypeError('Supply the '+label+' CSV as text.');
    const text=csv.charCodeAt(0)===0xfeff?csv.slice(1):csv;
    if(text.length>48000000)throw RangeError('Limit each CSV to 48,000,000 characters.');
    if(/[^\x20-\x7e\r\n]/.test(text))throw Error('Use printable ASCII in the '+label+' CSV.');
    const lines=text.split(/\r\n|\n|\r/,maxRows+3);
    if(lines.at(-1)==='')lines.pop();
    if(!lines.length||lines[0].split(',',10).map(unquote).join(',')!==header)
      throw Error('Use the '+label+' header '+header+'.');
    if(lines.length>maxRows+1)throw RangeError('Limit each CSV to 250,000 records.');
    return lines;
  }
  function checkShift(value,where){
    if(typeof value!=='string'||!code.test(value))
      throw Error(where+' needs a 1–40 character anonymous shift code starting with a letter or digit. Use letters, digits, underscores or hyphens.');
  }
  function arrivals(text,minutes){
    const lines=read(text,manifestHeader,'manifest'),groups=new Map();
    if(lines.length===1)throw RangeError('Supply at least one manifest row.');
    for(let i=1;i<lines.length;i++){
      const line=lines[i],comma=line.indexOf(',');
      if(comma<0||comma===line.length-1)throw Error('Manifest line '+(i+1)+' needs nine columns.');
      const shift=unquote(line.slice(0,comma));
      checkShift(shift,'Manifest line '+(i+1));
      if(!groups.has(shift)){
        if(groups.size>=maxShifts)throw RangeError('Supply at most 100 shifts.');
        groups.set(shift,{input:[I.header],numbers:[]});
      }
      const group=groups.get(shift);
      if(group.numbers.length>=maxPerShift)throw RangeError('Limit each shift to 100,000 rows.');
      group.input.push(line.slice(comma+1));
      group.numbers.push(i+1);
    }
    // Keep the existing precision, dimensional checks and stable sequence for
    // ties. Remap a subfile error to its original line even if days interleave.
    for(const [shift,{input,numbers}] of groups){
      let rows;
      try{rows=I.parse(input.join('\n'),minutes);}
      catch(e){
        throw Error(e.message.replace(/^Shift line (\d+)/,(_,n)=>'Manifest line '+numbers[Number(n)-2]));
      }
      const positions=new Map(rows.map((row,j)=>[row.ref,j]));
      groups.set(shift,{shift,rows,positions,actual:Array(rows.length)});
    }
    return groups;
  }
  function manifest(csv,minutes=480){
    return Array.from(arrivals(csv,minutes).values(),({shift,rows})=>({shift,rows}));
  }
  function timestamp(s,at,end,where){
    if(s===''||s==='UNKNOWN')return 'UNKNOWN';
    if(s==='OPEN')return null;
    const ms=Math.round(Number(s)*1000);
    if(!seconds.test(s)||!Number.isSafeInteger(ms)||ms<at||ms>end)
      throw RangeError(where+' needs seconds from arrival through cutoff (up to three decimals), OPEN or UNKNOWN.');
    return ms;
  }
  function parse(manifestCsv,observationsCsv,minutes=480){
    const groups=arrivals(manifestCsv,minutes),end=minutes*60000;
    const lines=read(observationsCsv,observationHeader,'observations');
    for(let i=1;i<lines.length;i++){
      const cells=lines[i].split(',',5),where='Observation line '+(i+1);
      if(cells.length!==4)throw Error(where+' needs exactly four columns.');
      const [shift,ref,a,b]=cells.map(unquote);
      const day=groups.get(shift),j=day?.positions.get(ref);
      if(j===undefined)throw Error(where+' has an unknown shift or reference.');
      if(day.actual[j])throw Error(where+' repeats a shift and reference.');
      const at=day.rows[j].at;
      const intake=timestamp(a,at,end,where+' intake'),bay=timestamp(b,at,end,where+' bay');
      if(typeof bay==='number'&&(intake===null||typeof intake==='number'&&bay<intake))
        throw Error(where+' cannot reach the bay before intake or with intake still OPEN.');
      day.actual[j]={ref,intake,bay};
    }
    const results=[];
    for(const {shift,rows,actual} of groups.values()){
      if(actual.includes(undefined))throw Error('Missing observation rows. Supply one row per manifest item, including unknown outcomes.');
      results.push({shift,rows,actual});
    }
    return results;
  }
  function templates(days,minutes=480){
    if(!Array.isArray(days)||!days.length||days.length>maxShifts)
      throw RangeError('Supply 1–100 shifts.');
    const manifest=[manifestHeader],observations=[observationHeader],seen=new Set();
    let count=0;
    for(const day of days){
      const {shift,rows}=day||{};
      checkShift(shift,'Each shift');
      if(seen.has(shift))throw Error('Duplicate shift in the template.');
      seen.add(shift);
      if(!Array.isArray(rows)||!rows.length||rows.length>maxPerShift)throw RangeError('Supply 1–100,000 rows per shift.');
      count+=rows.length;
      if(count>maxRows)throw RangeError('Limit each CSV to 250,000 records.');
      const input=I.stringify(rows,minutes).split('\n');
      rows.forEach((row,i)=>{
        manifest.push(shift+','+input[i+1]);
        observations.push(shift+','+row.ref+',UNKNOWN,UNKNOWN');
      });
    }
    return {manifest:manifest.join('\n')+'\n',observations:observations.join('\n')+'\n'};
  }
  return Object.freeze({manifestHeader,observationHeader,manifest,parse,templates});
});
