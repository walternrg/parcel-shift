/* Orthographic triangle renderer, Z up. Input positions and depth are in metres.
   Face order controls lighting only. Append ! to a hex color to skip shading. */
(function () {
  'use strict';

  function cameraFrame({ yaw, pitch, scale, center = [0, 0, 0], offsetX = 0, offsetY = 0 }, w, h) {
    const s = Math.sin(yaw),
      c = Math.cos(yaw),
      t = Math.sin(pitch),
      u = Math.cos(pitch);
    const [x, y, z] = center;
    return [
      c * scale,
      s * scale,
      w / 2 + offsetX - (c * x + s * y) * scale,
      s * t * scale,
      -c * t * scale,
      -u * scale,
      h / 2 + offsetY - (s * t * x - c * t * y - u * z) * scale,
      s * u,
      -c * u,
      t,
      -s * u * x + c * u * y - t * z,
    ];
  }

  function light(a, b, c) {
    const ax = b[0] - a[0],
      ay = b[1] - a[1],
      az = b[2] - a[2];
    const bx = c[0] - a[0],
      by = c[1] - a[1],
      bz = c[2] - a[2];
    const x = ay * bz - by * az,
      y = az * bx - bz * ax,
      z = ax * by - bx * ay;
    const length = Math.sqrt(x * x + y * y + z * z) || 1;
    const sun = Math.max(0, (-0.48 * x - 0.38 * y + 0.85 * z) / length);
    return 0.7 + (0.12 * z) / length + 0.28 * sun;
  }

  // Shared face colors for both renderers. Separate ramps keep steel,
  // cartons, safety clothing and the two route colors legible at low resolution.
  const swatches = [
    0x10132a, 0x1b2540, 0x2b3e57, 0x415974, 0x577088, 0x728da3, 0x8eaabc, 0xa7becd, 0xbecedc, 0xcbd9e6,
    0xd6e2ee, 0xe5edf6, 0xf1f6fa, 0xfffbec, 0xffe4b0, 0xffcd8e, 0x3d2540, 0x643845, 0x8e5149, 0xb1704f,
    0xd09457, 0xe6a86c, 0xf6bf84, 0xffd9ad, 0x74233a, 0xb83238, 0xe5492d, 0xff6822, 0xff9325, 0xffb828,
    0xffdc47, 0xfff097, 0x132d68, 0x173e9b, 0x1c59cc, 0x177aff, 0x469efd, 0x6fc8ff, 0x98deff, 0xcdf6ff,
    0x06394a, 0x09565b, 0x007365, 0x009d7d, 0x0ebd95, 0x2be5bc, 0x6ef5cf, 0xa5ffe6, 0x2f5844, 0x558841,
    0x82aa2e, 0xaace24, 0xe5f139, 0xf4ff88, 0xff716c, 0xffac87,
  ];
  const matched = new Map();
  function retroColor(r, g, b) {
    r = Math.min(255, Math.round(r));
    g = Math.min(255, Math.round(g));
    b = Math.min(255, Math.round(b));
    const key = (r << 16) | (g << 8) | b;
    let result = matched.get(key);
    if (result !== undefined) return result;
    let min = Infinity;
    for (const s of swatches) {
      const d = (r - (s >> 16)) ** 2 + (g - ((s >> 8) & 255)) ** 2 + (b - (s & 255)) ** 2;
      if (d < min) {
        min = d;
        result = s;
      }
    }
    matched.set(key, result);
    return result;
  }

  function webGL(gl) {
    function shader(type, code) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, code);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      return sh;
    }
    const program = gl.createProgram();
    gl.attachShader(
      program,
      shader(
        gl.VERTEX_SHADER,
        `
      attribute vec3 pos;
      attribute vec4 rgba;
      uniform vec2 pixels;
      varying lowp vec4 color;
      void main() {
        gl_Position = vec4(pos.xy * pixels + vec2(-1.,1.), -pos.z / 64., 1.);
        color = rgba;
      }`,
      ),
    );
    gl.attachShader(
      program,
      shader(
        gl.FRAGMENT_SHADER,
        `
      varying lowp vec4 color;
      void main() { gl_FragColor = color; }`,
      ),
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const pixels = gl.getUniformLocation(program, 'pixels');
    const pos = gl.getAttribLocation(program, 'pos'),
      rgba = gl.getAttribLocation(program, 'rgba');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 3, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(rgba);
    gl.vertexAttribPointer(rgba, 4, gl.UNSIGNED_BYTE, true, 16, 12);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    return (data, n, w, h) => {
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!n) return;
      gl.uniform2f(pixels, 2 / w, -2 / h);
      gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 12), gl.STREAM_DRAW);
      gl.drawArrays(gl.TRIANGLES, 0, n * 3);
    };
  }

  // No GPU required. Incremental barycentric rasterization avoids sorting
  // by triangle centroid, which fails for long conveyors and ground slabs.
  function software(ctx) {
    let image, depth, pixels;
    return (data, n, w, h) => {
      if (!image || image.width !== w || image.height !== h) {
        image = ctx.createImageData(w, h);
        depth = new Float32Array(w * h);
        pixels = new Uint32Array(image.data.buffer);
      }
      pixels.fill(0);
      depth.fill(-Infinity);
      const colors = new Uint32Array(data.buffer);
      for (let i = 0; i < 12 * n; i += 12) {
        const ax = data[i],
          ay = data[i + 1],
          az = data[i + 2];
        const bx = data[i + 4],
          by = data[i + 5],
          bz = data[i + 6];
        const cx = data[i + 8],
          cy = data[i + 9],
          cz = data[i + 10];
        const left = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        const top = Math.max(0, Math.floor(Math.min(ay, by, cy)));
        const right = Math.min(w, Math.ceil(Math.max(ax, bx, cx)));
        const bottom = Math.min(h, Math.ceil(Math.max(ay, by, cy)));
        if (left >= right || top >= bottom) continue;
        const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (Math.abs(area) < 1e-6) continue;
        const ux = (cy - ay) / area,
          uy = (ax - cx) / area;
        const vx = (ay - by) / area,
          vy = (bx - ax) / area;
        const color = colors[i + 3];
        for (let y = top; y < bottom; y++) {
          let u = ux * (left + 0.5 - ax) + uy * (y + 0.5 - ay);
          let v = vx * (left + 0.5 - ax) + vy * (y + 0.5 - ay);
          let p = w * y + left;
          for (let x = left; x < right; x++, p++, u += ux, v += vx) {
            if (u < -1e-7 || v < -1e-7 || u + v > 1.0000001) continue;
            const z = az + u * (bz - az) + v * (cz - az);
            if (z < depth[p]) continue;
            pixels[p] = color;
            depth[p] = z;
          }
        }
      }
      ctx.putImageData(image, 0, 0);
    };
  }

  window.createRenderer = function createRenderer(canvas) {
    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      depth: true,
      powerPreference: 'low-power',
    });
    let paint = gl ? webGL(gl) : software(canvas.getContext('2d'));
    const palette = new Map();
    let retro = false;
    const originalSampling = canvas.style?.imageRendering || '';
    function setRetro(enabled) {
      retro = Boolean(enabled);
      if (canvas.style) canvas.style.imageRendering = retro ? 'pixelated' : originalSampling;
    }
    let data = new Float32Array(0),
      bytes,
      last;
    if (gl) {
      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
      canvas.addEventListener('webglcontextrestored', () => {
        paint = webGL(gl);
        if (last) draw(...last);
      });
    }
    function project(p, camera) {
      const f = cameraFrame(camera, canvas.clientWidth, canvas.clientHeight);
      return [
        f[0] * p[0] + f[1] * p[1] + f[2],
        f[3] * p[0] + f[4] * p[1] + f[5] * p[2] + f[6],
        f[7] * p[0] + f[8] * p[1] + f[9] * p[2] + f[10],
      ];
    }
    function draw(mesh, camera) {
      last = [mesh, camera];
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height || (gl && gl.isContextLost())) return;
      const ratio = retro
        ? Math.min(0.75, 480 / width, 272 / height)
        : Math.min(
            window.devicePixelRatio || 1,
            gl ? 3 : 2,
            Math.sqrt((gl ? 6500000 : 2400000) / (width * height)),
          );
      const w = Math.max(1, Math.round(width * ratio)),
        h = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const f = cameraFrame(camera, width, height);
      if (mesh.length * 12 > data.length) {
        data = new Float32Array(Math.ceil(mesh.length * 1.25) * 12);
        bytes = new Uint8ClampedArray(data.buffer);
      }
      let j = 0;
      for (let i = 0; i < mesh.length; i++) {
        const tri = mesh[i],
          key = tri[3];
        let rgb = palette.get(key);
        if (!rgb) {
          const hex = parseInt(key.slice(1, 7), 16);
          rgb = [hex >> 16, (hex >> 8) & 255, hex & 255, key.endsWith('!')];
          palette.set(key, rgb);
        }
        const k = rgb[3] ? 1 : light(tri[0], tri[1], tri[2]);
        const cool = Math.max(0, 1 - k);
        let r = rgb[0] * k,
          g = rgb[1] * (k + 0.03 * cool),
          b = rgb[2] * (k + 0.09 * cool);
        if (retro) {
          const tone = retroColor(r, g, b);
          r = tone >> 16;
          g = (tone >> 8) & 255;
          b = tone & 255;
        }
        for (let m = 0; m < 3; m++) {
          const p = tri[m],
            x = p[0],
            y = p[1],
            z = p[2];
          data[j] = (f[0] * x + f[1] * y + f[2]) * (w / width);
          data[j + 1] = (f[3] * x + f[4] * y + f[5] * z + f[6]) * (h / height);
          data[j + 2] = f[7] * x + f[8] * y + f[9] * z + f[10];
          const q = j * 4 + 12;
          bytes[q] = r;
          bytes[q + 1] = g;
          bytes[q + 2] = b;
          bytes[q + 3] = 255;
          j += 4;
        }
      }
      paint(data, mesh.length, w, h);
    }
    return { draw, project, setRetro };
  };
})();
