// Render the README illustration from the configurable project floor using the CPU fallback.
// Node 22.2+ supplies crc32 in the zlib module.
'use strict';
const { deflateSync, crc32 } = require('node:zlib');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name), data]);
  return Buffer.concat([u32(data.length), body, u32(crc32(body))]);
}
function exportPNG({ width, height, data }) {
  // Reproduce the floor viewport's dot grid and soft shadow at 2x resolution.
  const mask = new Float32Array(width * height);
  const tmp = new Float32Array(mask.length);
  for (let i = 28 * width; i < mask.length; i++) {
    mask[i] = data[(i - 28 * width) * 4 + 3] / 255;
  }
  function blur(src, dest, rows, cols, dx, dy) {
    for (let j = 0; j < rows; j++) {
      const base = j * dy;
      let sum = 0;
      for (let i = -17; i < cols; i++) {
        if (i + 17 < cols) sum += src[base + (i + 17) * dx];
        if (i >= 18) sum -= src[base + (i - 18) * dx];
        if (i >= 0) dest[base + i * dx] = sum / 35;
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    blur(mask, tmp, height, width, 1, width);
    blur(tmp, mask, width, height, width, 1);
  }
  const dot = [206, 221, 217], start = [250, 251, 248], end = [234, 240, 239];
  const shadow = [25, 44, 64];
  for (let y = 0; y < height; y++) {
    const bg = start.map((c, i) => c + (end[i] - c) * y / height);
    for (let x = 0; x < width; x++) {
      const p = 4 * (y * width + x);
      if (data[p + 3]) continue;
      const d = Math.hypot((x - width / 2 + 36 * 80) % 36 - 18, (y - height / 2 + 36 * 80) % 36 - 18);
      const face = Math.max(0, Math.min(1, 2.25 - d));
      const alpha = .11 * mask[p / 4];
      for (let j = 0; j < 3; j++) {
        const c = face * dot[j] + (1 - face) * bg[j];
        data[p+j] = c + (shadow[j] - c) * alpha;
      }
      data[p+3] = 255;
    }
  }
  const scanlines = [];
  const pixels = Buffer.from(data.buffer);
  for (let y = 0; y < height; y++) {
    scanlines.push(Buffer.from([0]), pixels.subarray(y * width * 4, (y + 1) * width * 4));
  }
  const hdr = Buffer.concat([u32(width), u32(height), Buffer.from([8, 6, 0, 0, 0])]);
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', hdr),
    chunk('IDAT', deflateSync(Buffer.concat(scanlines))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(join(__dirname, '../docs/kit.png'), png);
}
global.window = global;
global.devicePixelRatio = 2;
global.ResizeObserver = class {
  observe() {}
};
require('../floor/src/render.js');
require('../kit/scene.js');
const canvas = {
  clientWidth: 860,
  clientHeight: 536,
  addEventListener() {},
  getContext: (type) =>
    type === '2d'
      ? {
          createImageData: (width, height) => ({
            width,
            height,
            data: new Uint8ClampedArray(width * height * 4),
          }),
          putImageData: exportPNG,
        }
      : null,
};
// Every moving feature in this frame samples the model's 331-second state.
const {Model}=require('../kit/engine.js');
const {preset}=require('../kit/config.js');
const scene=window.ShiftScene.create(canvas);
const model=new Model(preset('parcel'));
scene.draw(model.advance(331000).view(),{selected:'deskA',paths:true,labels:true});
