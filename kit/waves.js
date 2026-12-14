/* Bring order lines and opening inventory into the existing fulfillment floor.
 * This CSV dialect only accepts cells representable by the project schema. */
(function(root,make){
  if(typeof module==='object'&&module.exports)module.exports=make(require('./fulfillment.js'));
  else root.ShiftWaves=make(root.ShiftFulfillment);
})(globalThis,function(F){
  'use strict';
  const orderHeader='id,at_ms,due_ms,sku,units',stockHeader='sku,stock';

  // Permit spreadsheet quoting. IDs, SKU codes and whole numbers cannot
  // contain embedded commas, quotes or newlines. Bound even malformed input.
  function* records(text,kind,header,maxLength,maxRows){
    if(typeof text!=='string')throw TypeError('Supply '+kind+' CSV text.');
    if(text.length>maxLength)throw RangeError(kind+' CSV exceeds '+maxLength+' characters.');
    const body=text.replace(/^\uFEFF/,'');
    if(/[^\x20-\x7e\r\n]/.test(body))throw Error('Use plain ASCII in the '+kind+' CSV.');
    const rows=body.split(/\r\n|\n|\r/,maxRows+3);
    if(rows.at(-1)==='')rows.pop();
    const width=header.split(',').length;
    function cells(line){
      return line.split(',',width+1).map(raw=>{
        const s=raw.trim();
        return s.length>1&&s.startsWith('"')&&s.endsWith('"')?s.slice(1,-1):s;
      });
    }
    if(cells(rows[0]||'').join(',')!==header)throw Error('Use the '+kind+' header '+header+'.');
    if(rows.length<2||rows.length>maxRows+1)throw RangeError('Supply 1–'+maxRows+' '+kind+' rows.');
    for(let i=1;i<rows.length;i++){
      const row=cells(rows[i]),where=kind+' line '+(i+1);
      if(row.length!==width)throw Error(where+' needs exactly '+width+' columns.');
      yield {row,where};
    }
  }
  function number(s,min,max,where,name){
    const n=Number(s);
    if(!/^\d+$/.test(s)||!Number.isSafeInteger(n)||n<min||n>max)
      throw RangeError(where+' needs '+name+' from '+min+' to '+max+' in whole numbers.');
    return n;
  }
  function code(s,where,name){
    if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,23}$/.test(s))
      throw Error(where+' needs a valid '+name+' of 1–24 characters starting with a letter or digit.');
  }
  function demand(text,project){
    const orders=new Map(),skus=new Set((project.bins||[]).map(b=>b.sku));
    const end=(project.minutes??120)*60000,limit=project.cartUnits??20;
    for(const {row,where} of records(text,'order',orderHeader,6000000,50000)){
      const [id,release,deadline,sku,quantity]=row;
      code(id,where,'order ID');code(sku,where,'SKU');
      if(!skus.has(sku))throw Error(where+' references a SKU missing from the floor.');
      const at=number(release,0,end,where,'at_ms');
      const due=number(deadline,at,86400000*30,where,'due_ms');
      const units=number(quantity,1,limit,where,'units');
      let order=orders.get(id);
      if(!order){
        if(orders.size>=10000)throw RangeError('Supply at most 10,000 orders.');
        order={id,at,due,lines:[]};orders.set(id,order);
      }
      if(order.at!==at||order.due!==due)throw Error(where+' changes the release or deadline for an existing order.');
      if(order.lines.some(l=>l.sku===sku))throw Error(where+' duplicates a SKU on the same order. Combine the units.');
      if(order.lines.length>=20)throw RangeError(where+' exceeds 20 lines per order.');
      if(order.lines.reduce((sum,l)=>sum+l.units,units)>limit)throw RangeError(where+' exceeds the cart capacity.');
      order.lines.push({sku,units});
    }
    return [...orders.values()];
  }
  function read(project,orderLinesCsv,inventoryCsv){
    if(orderLinesCsv==null&&inventoryCsv==null)throw Error('Supply order lines, opening inventory or both.');
    const next=F.normalize(orderLinesCsv==null?project:{...project,orders:demand(orderLinesCsv,project)});
    if(inventoryCsv!=null){
      const bySku=new Map(next.bins.map(b=>[b.sku,b]));
      const seen=new Set();
      for(const {row,where} of records(inventoryCsv,'inventory',stockHeader,64000,256)){
        const [sku,value]=row;
        code(sku,where,'SKU');
        const bin=bySku.get(sku);
        if(!bin)throw Error(where+' references a SKU missing from the floor.');
        if(seen.has(sku))throw Error(where+' duplicates an opening stock row.');
        seen.add(sku);
        bin.stock=number(value,0,bin.capacity,where,'stock');
      }
    }
    return next;
  }
  function orders(project){
    const rows=[orderHeader];
    for(const o of F.normalize(project).orders){
      for(const l of o.lines)rows.push([o.id,o.at,o.due,l.sku,l.units].join(','));
    }
    return rows.join('\n')+'\n';
  }
  function stock(project){
    const rows=[stockHeader];
    for(const b of F.normalize(project).bins)rows.push([b.sku,b.stock].join(','));
    return rows.join('\n')+'\n';
  }
  return Object.freeze({read,orders,stock});
});
