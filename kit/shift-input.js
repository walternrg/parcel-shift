// One private warehouse shift. Keep anonymous references and file order intact.
// Physical eligibility belongs to routing, so even off-line freight is counted.
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make();
  else root.ShiftInput=make();
})(globalThis,function(){
  'use strict';
  const header='ref,arrival_s,due_s,kg,length_mm,width_mm,height_mm,review';
  const fields=['ref','at','due','mass','length','width','height','review'];
  const refPattern=/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
  const decimal=/^(?:[0-9]+(?:\.[0-9]{1,3})?|\.[0-9]{1,3})$/;
  const whole=/^[0-9]+$/;
  const unquote=s=>s.length>=2&&s[0]==='"'&&s.at(-1)==='"'?s.slice(1,-1):s;
  const cells=line=>line.split(',',9).map(unquote);
  const milli=n=>Math.round(n*1000);
  // Compare after reversing the conversion. For example 1.001 * 1000 in
  // binary floating point can be slightly less than the integer 1001.
  const measure=(n,max)=>Number.isFinite(n)&&n>=.001&&n<=max&&milli(n)/1000===n;

  function decode(line,where){
    const parts=cells(line);
    if(parts.length!==8)throw Error(where+' needs exactly eight columns.');
    const [ref,arrival,deadline,kg,l,w,h,flag]=parts;
    if(!decimal.test(arrival)||!decimal.test(deadline)||!decimal.test(kg))
      throw Error(where+' needs unsigned seconds and kg with up to three decimal places.');
    if(!whole.test(l)||!whole.test(w)||!whole.test(h))
      throw Error(where+' needs whole millimetres for all three dimensions.');
    if(flag!=='0'&&flag!=='1')throw Error(where+' needs review set to 0 or 1.');
    return {ref,at:milli(Number(arrival)),due:milli(Number(deadline)),mass:Number(kg),
      length:Number(l)/1000,width:Number(w)/1000,height:Number(h)/1000,review:flag==='1'};
  }

  function check(input,minutes,csv){
    if(!Number.isInteger(minutes)||minutes<1||minutes>1440)
      throw RangeError('Use a whole shift length from 1 to 1,440 minutes.');
    if(!Array.isArray(input)||input.length<1||input.length>100000)
      throw RangeError('Supply 1–100,000 shift rows.');
    const rows=[],seen=new Set(),end=minutes*60000;
    let last=0;
    for(let i=0;i<input.length;i++){
      const where=csv?'Shift line '+(i+2):'Shift row '+(i+1);
      const r=csv?decode(input[i],where):input[i];
      if(!csv&&(!r||typeof r!=='object'||Array.isArray(r)||
        Object.keys(r).length!==fields.length||!fields.every(key=>Object.hasOwn(r,key))))
        throw TypeError(where+' needs exactly the eight shift fields.');
      const {ref,at,due,mass,length,width,height,review}=r;
      if(typeof ref!=='string'||!refPattern.test(ref))
        throw Error(where+' needs an anonymous reference of 1–40 letters, digits, underscores or hyphens starting with a letter or digit.');
      if(seen.has(ref))throw Error(where+' repeats a reference.');
      if(!Number.isSafeInteger(at)||at<0||at>end)
        throw RangeError(where+(csv?' needs arrival_s within the shift.':' needs an arrival within the shift in whole milliseconds.'));
      if(at<last)throw RangeError(where+' arrives before the previous row. Sort by arrival time.');
      if(!Number.isSafeInteger(due)||due<at||due>end)
        throw RangeError(where+' needs a deadline from arrival through shift end'+(csv?' in due_s.':' in whole milliseconds.'));
      if(!measure(mass,1000000))
        throw RangeError(where+' needs 0.001–1,000,000 kg in whole grams.');
      if(!measure(length,1000)||!measure(width,1000)||!measure(height,1000))
        throw RangeError(where+' needs each dimension from 1 to 1,000,000 mm in whole millimetres.');
      if(typeof review!=='boolean')throw TypeError(where+' needs a boolean review flag.');
      seen.add(ref);
      last=at;
      rows.push({ref,at,due,mass,length,width,height,review});
    }
    return rows;
  }

  function parse(csv,minutes=480){
    if(typeof csv!=='string')throw TypeError('Supply a shift CSV string.');
    const text=csv.charCodeAt(0)===0xfeff?csv.slice(1):csv;
    if(text.length>16000000)throw RangeError('Limit the shift CSV to 16,000,000 characters.');
    if(/[^\x20-\x7e\r\n]/.test(text))throw Error('Use printable ASCII in the shift CSV.');
    // Retain one surplus row after an optional final newline to detect overflow.
    const lines=text.split(/\r\n|\n|\r/,100003);
    if(lines.at(-1)==='')lines.pop();
    if(!lines.length||cells(lines.shift()).join(',')!==header)
      throw Error('Use the shift header '+header+'.');
    return check(lines,minutes,true);
  }
  function validate(rows,minutes=480){
    return check(rows,minutes,false);
  }
  function stringify(rows,minutes=480){
    const lines=[header];
    for(const r of validate(rows,minutes)){
      lines.push([r.ref,r.at/1000,r.due/1000,r.mass,milli(r.length),milli(r.width),milli(r.height),Number(r.review)].join(','));
    }
    return lines.join('\n')+'\n';
  }

  return Object.freeze({header,parse,validate,stringify});
});
