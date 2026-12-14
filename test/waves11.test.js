'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const F=require('../kit/fulfillment.js');
const W=require('../kit/waves.js');
const header='id,at_ms,due_ms,sku,units\n',inventory='sku,stock\n';
const one=header+'X1,101,20000,S05,1\n';

test('order lines and inventory recreate a multi-wave simulation exactly',()=>{
  const p=F.demo(),orders=W.orders(p),stock=W.stock(p);
  assert(orders.startsWith(header));
  assert(stock.startsWith(inventory));
  assert.equal(stock.trim().split('\n').length,p.bins.length+1);
  const imported=W.read(p,orders,stock);
  assert.deepEqual(imported,F.normalize(p));
  assert.deepEqual(F.run(imported).summary,F.run(p).summary);
  assert.equal(W.orders(imported),orders);
  assert.equal(W.stock(imported),stock);
});

test('a partial inventory patch preserves receipts and all other stock, even when a delivery no longer fits',()=>{
  const p=F.demo(),before=structuredClone(p);
  const changed=W.read(p,one,inventory+'S05,360\nS01,0');
  assert.equal(changed.orders.length,1);
  assert.deepEqual(changed.receipts,p.receipts);
  assert.deepEqual(changed.breaks,p.breaks);
  assert.equal(changed.bins[4].stock,360);
  assert.equal(changed.bins[0].stock,0);
  assert.equal(changed.bins[1].stock,p.bins[1].stock);
  const sim=F.run(changed);
  assert.equal(sim.receipts[0].accepted,1);
  assert.equal(sim.receipts[0].rejected,199);
  const stockOnly=W.read(p,undefined,inventory+'S20,33');
  assert.deepEqual(stockOnly.orders,p.orders);
  assert.equal(stockOnly.bins.at(-1).stock,33);
  assert.deepEqual(W.read(p,one).bins,p.bins);
  assert.deepEqual(p,before);
});

test('quoted headers, byte order mark, CRLF and separated rows preserve order ties and SKU line order',()=>{
  const csv='\uFEFF"id","at_ms","due_ms","sku","units"\r\n'+
    '"002",100,200,"S05",1\r\nB,0,20000,S11,2\r\nC,100,200,S12,1\r\n002,100,200,S07,3';
  const p=W.read(F.demo(),csv,'sku,stock\r"S05","002"\r');
  assert.deepEqual(p.orders.map(o=>o.id),['B','002','C']);
  assert.deepEqual(p.orders[1].lines,[{sku:'S05',units:1},{sku:'S07',units:3}]);
  assert.equal(p.bins[4].stock,2);
  assert.deepEqual(W.read(p,W.orders(p),W.stock(p)),p);
});

test('malformed or ambiguous demand fails before changing the floor',()=>{
  const p=F.demo(),before=structuredClone(p);
  for(const [csv,reason] of [
    ['',/header/],[header,/rows/],[one+'\n',/columns/],[one+'X1,101,20000,S05,2',/duplicates/],
    [one+'X1,101,20001,S02,2',/deadline/],[one+'X1,102,20000,S02,2',/release/],
    [one+'X1,101,20000,S02,20',/cart capacity/],[header+'A,0,1,S01,0',/units/],
    [header+'X,0,1,S02,2,',/columns/],[header+'X,0,1,S02,2.5',/units/],
    [header+'X,11,10,S01,1',/due_ms/],[header+'X,7200001,8000000,S01,1',/at_ms/],
    [header+'X,1,2592000001,S01,1',/due_ms/],[header+'X,1,3,S99,1',/missing/],
    [header+'=cmd,0,1,S01,1',/ID/],[header+'X,1e5,1,S01,1',/at_ms/],
    [header+'X,0,1,☃,1',/ASCII/],[header+'X,0,1,"S01,1',/SKU/],
    [' '.repeat(6000001),/exceeds/],[12,/text/]
  ])assert.throws(()=>W.read(p,csv),reason);
  assert.throws(()=>W.read(p),/Supply/);
  assert.deepEqual(p,before);
});

test('invalid stock rows fail atomically and leave the original project untouched',()=>{
  const p=F.demo(),before=structuredClone(p);
  for(const [csv,reason] of [
    [inventory+'S01,0\nS02,0\nS01,1',/inventory line 4.*duplicates/],
    [inventory+'S01,-1',/stock/],[inventory+'S01,361',/stock/],
    [inventory+'S01,',/stock/],[inventory+'S99,0',/missing/],
    ['sku,stock,capacity\nS01,1,1',/header/],[inventory+'S01,1\n'.repeat(257),/rows/],
    [' '.repeat(64001),/exceeds/]
  ])assert.throws(()=>W.read(p,one,csv),reason);
  assert.deepEqual(p,before);
});

test('ten thousand orders and fifty thousand lines fit the schema bounds',()=>{
  const p=F.demo();
  const rows=Array.from({length:10000},(_,i)=>'R'+i+',0,7200000,S01,1\n');
  const bulk=header+rows.map(line=>[1,2,3,4,5].map(k=>line.replace('S01','S0'+k)).join('')).join('');
  const parsed=W.read(p,bulk);
  assert.equal(parsed.orders.length,10000);
  assert.equal(parsed.orders.at(-1).lines.length,5);
  assert.equal(W.orders(parsed),bulk);
  assert.throws(()=>W.read(p,bulk+'Extra,0,5000,S01,1'),/rows/);
  assert.throws(()=>W.read(p,header+rows.join('')+'Extra,0,5000,S01,1'),/10,000 orders/);
});

test('standalone browser and Node produce identical CSV',()=>{
  const ctx=vm.createContext({});
  for(const name of ['fulfillment','waves']){
    vm.runInContext(fs.readFileSync(require.resolve('../kit/'+name+'.js'),'utf8'),ctx);
  }
  const p=F.demo();
  assert.equal(ctx.ShiftWaves.orders(p),W.orders(p));
  assert.equal(ctx.ShiftWaves.stock(p),W.stock(p));
  assert.equal(JSON.stringify(ctx.ShiftWaves.read(p,one)),JSON.stringify(W.read(p,one)));
});
