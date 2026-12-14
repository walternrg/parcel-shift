'use strict';
const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
const modules=['floor/src/render','kit/config','kit/routes','kit/arrivals','kit/engine','kit/check',
  'kit/design','kit/compare','kit/scene','kit/flow','kit/ui'];
const js=modules.map(m=>read(m+'.js')).join('\n;\n'),css=read('kit/style.css'),license=read('LICENSE').trim();
if(/<\/script/i.test(js+license)||/<\/style/i.test(css))throw Error('Unexpected closing tag in source.');
const html=read('kit/page.html').replaceAll('/*LICENSE*/',()=>license)
  .replace('/*CSS*/',()=>css).replace('/*APP*/',()=>js);
fs.writeFileSync(path.join(__dirname,'Parcel-Shift-0.9.html'),html);
