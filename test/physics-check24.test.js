'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const M=require('../kit/machine.js'),P=require('../kit/physics-check.js');

test('Actual steady zone effort reproduces the Interroll example at published precision',()=>{
  const printed=P.reference().checks.slice(0,3);
  const F=30*9.81*.04;
  assert.deepEqual(printed.map(c=>c.expected),[11.8,.3,5.9]);
  assert.deepEqual(printed.map(c=>c.unit),['N','N·m','W']);
  assert.deepEqual(printed.map(c=>c.actual.toFixed(1)),[F,F*.025,F*.5].map(v=>v.toFixed(1)));
  assert.ok(printed.every(c=>c.ok&&c.tolerance===.05));
  // No rounding until display. Using g = 9.80665 gives slightly different raw results.
  assert.ok(Math.abs(printed[0].actual-30*9.80665*.04)<1e-7);
});

test('Independent startup, braking, impact and support equations hold for every integration step',()=>{
  for(const step of [1,2,4]){
    const r=P.reference(step);
    assert.equal(r.ok,true,JSON.stringify(r.checks.filter(c=>!c.ok)));
    assert.equal(new Set(r.checks.map(c=>c.name)).size,17);
    assert.ok(r.checks.every(c=>c.ok&&Math.abs(c.actual-c.expected)<=c.tolerance));
    const brake=r.checks.find(c=>c.name==='Brake travel');
    assert.ok(Math.abs(brake.actual-.5**2/(2*1.2))<3e-6);
  }
  assert.throws(()=>P.reference(3));
});

test('A corrupted simulation, unit conversion or missing stop cannot pass the browser check',()=>{
  // Perturb the production results exposed to the independent checker only.
  const injected={...M,
    simulate(c,step){
      const r=M.simulate(c,step);
      return {...r,summary:{...r.summary,braking:null,impact:r.summary.impact*2},
        sample(t){
          const f=structuredClone(r.sample(t));
          if(t===1000)f.zones[1].force*=1000;
          if(t===96)f.boxes[0].v*=.98;
          return f;
        }};
    },
    support(body){
      const r=M.support(body);
      // Swap the two sides. Weight is conserved but moment is incorrect.
      [r.loads[1],r.loads[2]]=[r.loads[2],r.loads[1]];
      return r;
    }
  };
  const ctx={ShiftMachine:injected};
  vm.runInNewContext(fs.readFileSync(require.resolve('../kit/physics-check.js'),'utf8'),ctx);
  const result=ctx.ShiftPhysicsCheck.reference();
  assert.equal(result.ok,false);
  const bad=result.checks.filter(c=>!c.ok).map(c=>c.name);
  for(const name of ['Interroll · rolling force','Interroll · roller torque','Interroll · mechanical power',
    'Torque limit · speed','Ramp limit · speed','Grip limit · speed','Brake travel','Rigid stop · incident energy',
    'Trailing roller reaction'])assert.ok(bad.includes(name),name);
  assert.ok(!bad.includes('Vertical reactions'));
});
