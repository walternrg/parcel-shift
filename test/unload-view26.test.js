'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {svg}=require('../kit/unload-view.js');
const scene={distance:.90,gap:.02,blades:[.48,.60,.72,.84,.96],boxes:[
  {key:'A',x:1.9,length:.68,width:.46,mass:45,offset:.07},
  {key:'B',x:.8,length:.60,width:.32,mass:5,offset:-.08}
]};
const near=(x,y)=>assert.ok(Math.abs(x-y)<.001,x+' vs '+y);
const render=(y,lift=1)=>svg(scene,{y,v:.2,a:.4,lift});

test('Cross transfer keeps the actual longitudinal stops, bases and mass offsets while crossing the seam',()=>{
  const s=278/1.52;
  for(const y of [0,.31,.32,.33,.45,.9]){
    const out=render(y),boxes=[...out.matchAll(/<g transform="translate\(([-.\d]+) ([-.\d]+)\)"><title>([AB]) · ([.\d]+) kg<\/title>(.*?)<g transform="translate\(([-.\d]+) 0\)">/g)];
    assert.equal(boxes.length,2);
    for(const [,x,v,k,m,shape,offset] of boxes){
      const b=scene.boxes.find(b=>b.key===k);
      near(+x,400+(b.x-1.2)*s);near(+v,160+(y-.45)*s);near(+offset,b.offset*s);
      near(+m,b.mass);
      const [,w,h]=shape.match(/width="([.\d]+)" height="([.\d]+)"/);
      near(+w,b.length*s);near(+h,b.width*s);
    }
    assert.doesNotMatch(out,/NaN|Infinity|undefined/);
  }
  assert.match(render(0,0),/Belts down/);
  assert.match(render(.45),/Belts raised/);
});

test('Offline and Node transfer drawings agree, rewind exactly and contain no executable markup',()=>{
  const root={};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/unload-view.js'),'utf8'),root);
  const frame={y:.31,lift:1},view=root.ShiftUnloadView;
  const before=view.svg(scene,frame);
  assert.equal(before,render(.31));
  assert.notEqual(view.svg(scene,{...frame,y:.49}),before);
  assert.equal(view.svg(scene,frame),before);
  const unsafe={...scene,boxes:scene.boxes.map(b=>({...b,key:'<script>',mass:'<script>'}))};
  assert.doesNotMatch(svg(unsafe,frame),/<script|onload=|onclick=/);
});
