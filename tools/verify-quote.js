#!/usr/bin/env node
// Reproduce the bundled demonstration without using cached simulation output.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const T=require('../kit/quote-trials.js'),R=require('../kit/quote-risk.js');
const name=path.resolve(__dirname,'../examples/quote-cases.json');
const results=[false,true].map(validation=>{
  const trials=T.run(T.example(),R.sampleDays(validation));
  console.log(trials.shifts+' synthetic shifts, '+trials.offered+' arrivals, '+trials.checks+' checked ledgers');
  return trials;
});
if(process.argv[2]==='--write')fs.writeFileSync(name,JSON.stringify(results)+'\n');
else{
  assert.deepEqual(results,JSON.parse(fs.readFileSync(name,'utf8')));
  console.log('Both samples match the published example, including every plan on every shift.');
}
