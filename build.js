'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const modules=['floor/src/render','kit/config','kit/routes','kit/arrivals','kit/engine','kit/check',
  'kit/design','kit/compare','kit/field','kit/field-ui','kit/trials','kit/trials-ui',
  'kit/network','kit/stress','kit/stress-ui','kit/network-ui','kit/scene','kit/flow',
  'kit/fulfillment','kit/rescue','kit/actuals','kit/slotting','kit/waves','kit/dispatch','kit/receipt-study','kit/dispatch-ui','kit/custody',
  'kit/custody-ui','kit/pick-scene','kit/warehouse',
  'kit/international','kit/recovery','kit/target','kit/manifest','kit/dock','kit/hub-scene','kit/dock-audit','kit/globe','kit/incident','kit/desk','kit/machine','kit/machine-network','kit/machine-scene','kit/physics-check','kit/physics','kit/cell-input','kit/cell-check','kit/cell','kit/unload-check','kit/unload','kit/unload-view','kit/spill-check','kit/spill','kit/receiver','kit/spill-view','kit/solve','kit/solve-plot','kit/promise-audit','kit/promise-ui','kit/solve-ui','kit/receiver-ui','kit/unload-ui','kit/cell-ui','kit/physics-ui','kit/machine-ui',
  'kit/shift-examples','kit/shift-input','kit/shift','kit/shift-check','kit/shift-stress','kit/shift-replay','kit/shift-scene','kit/shift-ui',
  'kit/cart-motion','kit/cart','kit/cart-check','kit/cart-field','kit/cart-replay','kit/cart-scene','kit/purchase-cost','kit/purchase','kit/outside-queue','kit/space-study','kit/space-ui',
  'kit/replay-input','kit/replay-queue','kit/backtest','kit/backtest-ui',
  'kit/quote-trials','kit/quote-risk','kit/quote-ui','kit/plan-search','kit/continuity','kit/appointment','kit/appointment-ui','kit/continuity-ui','kit/plan-ui','kit/purchase-ui','kit/cart-ui','kit/ui'];
const scale=JSON.stringify(JSON.parse(read('examples/network-scale.json')));
const samples=JSON.stringify(JSON.parse(read('examples/quote-cases.json')));
const search=JSON.stringify(JSON.parse(read('examples/plan-search.json')));
const continuity=JSON.stringify(JSON.parse(read('examples/continuity.json')));
const audit=JSON.stringify(JSON.parse(read('examples/continuity-audit.json')));
const worker=['machine','shift-examples','shift-input','shift','shift-check','cart-motion','cart','cart-check',
  'purchase-cost','purchase','outside-queue','quote-trials','plan-search','continuity','appointment','continuity-worker']
  .map(m=>read('kit/'+m+'.js')).join('\n;\n');
const appointment=JSON.stringify(JSON.parse(read('examples/appointment.json')));
const extended=JSON.stringify(JSON.parse(read('examples/appointment-extended.json')));
const proof=JSON.stringify(JSON.parse(read('examples/appointment-proof.json')));
const physics=JSON.stringify(JSON.parse(read('examples/physics.json')));
const cellStress=JSON.stringify(JSON.parse(read('examples/cell-stress.json')));
const unloadStress=JSON.stringify(JSON.parse(read('examples/unload-stress.json')));
const receiverStress=JSON.stringify(JSON.parse(read('examples/receiver-stress.json')));
const solveWorker=['machine','physics-check','physics','cell-input','cell-check','cell','unload-check','unload',
  'spill-check','spill','receiver','solve','solve-worker'].map(m=>read('kit/'+m+'.js')).join('\n;\n');
const solve=JSON.stringify(JSON.parse(read('examples/solve.json'))),longSolve=JSON.stringify(JSON.parse(read('examples/solve-stress.json')));
const protect=JSON.stringify(JSON.parse(read('examples/protect.json'))),longProtect=JSON.stringify(JSON.parse(read('examples/protect-stress.json')));
const js='globalThis.ShiftProtectExample='+protect+';\n'+'globalThis.ShiftProtectStress='+longProtect+';\n'+'globalThis.ShiftSolveExample='+solve+';\n'+'globalThis.ShiftSolveStress='+longSolve+';\n'+'globalThis.ShiftReceiverStress='+receiverStress+';\n'+'globalThis.ShiftUnloadStress='+unloadStress+';\n'+'globalThis.ShiftTransferChallenge='+cellStress+';\n'+'globalThis.ShiftPhysicsExample='+physics+';\n'+'globalThis.ShiftAppointmentExtended='+extended+';\n'+'globalThis.ShiftAppointmentExample='+appointment+';\n'+'globalThis.ShiftAppointmentProof='+proof+';\n'+'globalThis.ShiftContinuityAudit='+audit+';\n'+'globalThis.ShiftContinuityExample='+continuity+';\n'+'globalThis.ShiftSearchExample='+search+';\n'+'globalThis.ShiftQuoteSamples='+samples+';\n'+'globalThis.ShiftScale='+scale+';\n'+modules.map(m=>read(m+'.js')).join('\n;\n'),css=read('kit/style.css')+read('kit/warehouse.css')+read('kit/desk.css')+read('kit/machine.css')+read('kit/physics.css')+read('kit/cell.css')+read('kit/unload.css')+read('kit/spill.css')+read('kit/solve.css')+read('kit/shift.css')+read('kit/cart.css')+read('kit/purchase.css')+read('kit/space.css')+read('kit/backtest.css')+read('kit/quote.css')+read('kit/plan.css')+read('kit/continuity.css')+read('kit/appointment.css'),license=read('LICENSE').trim();
// Reject scripts pasted into styles before packaging the offline page.
if(/(?:^|\n)\s*(?:\(function\s*\(|(?:const|let|var)\s+\w+\s*=)/.test(css))
  throw Error('Unexpected JavaScript in a stylesheet.');
if(/<\/script/i.test(js+worker+solveWorker+license)||/<\/style/i.test(css))throw Error('Unexpected closing tag in source.');
const html=read('kit/page.html').replaceAll('/*LICENSE*/',()=>license)
  .replace('/*SOLVEWORKER*/',()=>solveWorker).replace('/*WORKER*/',()=>worker).replace('/*CSS*/',()=>css).replace('/*APP*/',()=>js);
if(process.argv.includes('--check')){
  if(html!==read('docs/index.html'))throw Error('The offline page is stale. Run npm run build and include docs/index.html.');
  console.log('Offline HTML matches the source modules.');
}else fs.writeFileSync(path.join(__dirname,'docs/index.html'),html);
