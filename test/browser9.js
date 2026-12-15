'use strict';
// Exercise the actual offline bundle. Only the DOM, clock, download link
// and canvas surface are test doubles. Simulation and rasterization are real.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { join } = require('node:path');
const { check } = require('../kit/check.js');
const { reproduce } = require('../kit/engine.js');
const read = file => fs.readFileSync(join(__dirname,'..',file),'utf8');
const html = read('docs/index.html');
const entities = {'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"};
const decode = text => String(text).replace(/&(amp|lt|gt|quot|#39);/g,s=>entities[s]);

function page(paint=false, options={}) {
  const ids = new Map(), urls = new Map(), downloads = [], filenames = [], frames = new Map();
  let time = 0, serial = 0, pixels;
  const el = id => { assert(ids.has(id),'Missing #'+id); return ids.get(id); };
  function forget(id) {
    for(const child of ids.get(id)?.nested||[])forget(child);
    ids.delete(id);
  }
  function node(tag, attrs='') {
    const props = Object.create(null);
    for (const [,name,value=''] of attrs.matchAll(/\s([\w:-]+)(?:="([^"]*)")?/g)) props[name] = decode(value);
    const classes = new Set((props.class || '').split(' '));
    const dataset = Object.fromEntries(Object.entries(props).filter(([k])=>k.startsWith('data-')).map(
      ([key,v])=>[key.slice(5).replace(/-([a-z])/g,(_,s)=>s.toUpperCase()),v]));
    const element = {
      id:props.id || '', tagName:tag.toUpperCase(), style:{}, _value:props.value ?? '',
      get value(){return this._value;},
      set value(v){this._value=String(v);},
      hidden:'hidden' in props, disabled:'disabled' in props, checked:'checked' in props,
      open:false, textContent:'', dataset, scrollTop:0, files:[],
      get className(){return [...classes].join(' ');},
      set className(v){classes.clear();for(const name of v.split(' ')) classes.add(name);},
      classList:{
        add:c => classes.add(c), remove:c => classes.delete(c), contains:c => classes.has(c),
        toggle(c,on=!classes.has(c)) { if(on) classes.add(c); else classes.delete(c); return on; }
      },
      getAttribute:key => props[key] ?? null,
      setAttribute(key,v) { props[key] = String(v); },
      addEventListener(key,fn) { this['on'+key] = fn; },
      set innerHTML(markup) {
        for (const id of this.nested || []) forget(id);
        this.html = markup;
        this.textContent = decode(markup.replace(/<[^>]*>/g,''));
        this.nested = register(markup);
      },
      get innerHTML() { return this.html || ''; },
      showModal() { this.open = true; },
      close() { this.open = false; this.onclose?.(); },
      appendChild() {}, focus() {}, remove() {}, setPointerCapture() {}, releasePointerCapture() {},
      click() {
        assert(!this.disabled,(this.id || tag)+' disabled');
        if (tag === 'a') {downloads.push(urls.get(this.href)); filenames.push(this.download);}
        else return this.onclick({target:this,currentTarget:this,preventDefault(){}});
      }
    };
    if (element.id) ids.set(element.id,element);
    return element;
  }
  function register(markup) {
    const nested = [];
    for (const [,tag,attrs] of markup.matchAll(/<(\w+)([^>]*?\sid="[^"]+"[^>]*)>/g)) {
      nested.push(node(tag,attrs).id);
    }
    for (const [,id,items] of markup.matchAll(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
      const choices = [...items.matchAll(/<option value="([^"]+)"([^>]*)>/g)];
      if (choices.length) el(id).value = decode((choices.find(c => /selected/.test(c[2])) || choices[0])[1]);
    }
    return nested;
  }
  const document = {
    body:node('body'), hidden:false, getElementById:id => ids.get(id) ?? null,
    createElement:tag => node(tag), addEventListener(key,fn) { this['on'+key] = fn; }
  };
  register(html.split('<body>')[1].split('<script')[0]);
  for (const canvas of [el('world'),el('pickWorld'),el('rcHubCanvas'),el('rcGlobeCanvas'),el('mcWorld'),el('scWorld'),el('ctWorld')])
  Object.assign(canvas,{
    clientWidth:paint ? 520 : 0, clientHeight:paint ? 360 : 0,
    getBoundingClientRect:() => ({left:0,top:0,width:canvas.clientWidth,height:canvas.clientHeight}),
    getContext:key => key === '2d' ? {
      createImageData:(width,height) => ({width,height,data:new Uint8ClampedArray(width*height*4)}),
      putImageData(image) { pixels = image; }
    } : null
  });
  const ctx = vm.createContext({
    document, location:{hash:'#floor'}, performance:{now:() => time}, devicePixelRatio:1,
    Blob, URL:{
      createObjectURL(blob) { const key = 'blob:'+(++serial); urls.set(key,blob); return key; },
      revokeObjectURL:key => urls.delete(key)
    },
    requestAnimationFrame(fn) { frames.set(++serial,fn); return serial; },
    cancelAnimationFrame:id => frames.delete(id),
    setTimeout(fn,ms) { if (ms < 1000) return setTimeout(fn,0); },
    clearTimeout, addEventListener() {}, scrollTo() {}, matchMedia:() => ({matches:false}),
    TextDecoder, TextEncoder, atob, structuredClone, ...options
  });
  ctx.window = ctx;
  for (const [,attrs,body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (attrs.includes('text/plain')) node('script',attrs,document.body).textContent = body;
    else vm.runInContext(body,ctx,{filename:'docs/index.html'});
  }
  return {
    el, find:id=>ids.get(id)??null, click:id => el(id).click(), downloads, filenames, pixels:() => pixels,
    frame(ms) {
      time += ms;
      const current = [...frames.values()];
      frames.clear();
      for (const fn of current) fn(time);
    },
    count:id => Number(String(el(id).textContent).replaceAll(',','')),
    change(id,value) { const target = el(id); target.value = value; return target.onchange?.({target,currentTarget:target}); }
  };
}

// Parse and replay a browser download in a fresh Node model.
async function report(h) {
  const before=h.downloads.length;
  h.click('files');
  await h.click('saveShift');
  assert.equal(h.downloads.length,before+1,h.el('error').textContent);
  if(h.el('modal').open)h.click('close');
  const r=JSON.parse(await h.downloads.at(-1).text());
  assert(check(r).ok);
  assert.deepEqual(reproduce(r).report(),r);
  const c=r.summary.counts;
  assert.equal(h.count('arrived'),c.offered);
  assert.equal(h.count('handed'),c.handed);
  assert.equal(h.count('refused'),c.refused);
  assert.equal(h.count('inside'),c.offered-c.handed-c.refused);
  return r;
}

async function upload(h,id,blob) {
  const input = h.el(id);
  input.files = [blob];
  await input.onchange({target:input});
}

module.exports = {page,report,read,upload};
