/* Minimal glTF (.glb) viewer for the voxel models.
   One mesh, POSITION float32 + COLOR_0 uint8, uint32 indices.
   Normals are derived per pixel, so the voxel faces stay crisp. */
(function () {
  'use strict';

  function readGlb(buf) {
    var dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
    var jsonLen = dv.getUint32(12, true);
    var json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
    var binStart = 20 + jsonLen + 8;
    var bin = new Uint8Array(buf, binStart);
    var prim = json.meshes[0].primitives[0];
    var acc = function (i) { return json.accessors[i]; };
    var view = function (i) { return json.bufferViews[i]; };
    function slice(accessorIndex, bytesPerItem) {
      var a = acc(accessorIndex);
      var v = view(a.bufferView);
      var off = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0);
      return bin.buffer.slice(off, off + a.count * bytesPerItem);
    }
    var posA = acc(prim.attributes.POSITION);
    var pos = new Float32Array(slice(prim.attributes.POSITION, 12));
    var col = new Uint8Array(slice(prim.attributes.COLOR_0, 4));
    var idx = new Uint32Array(slice(prim.indices, 4));
    return { pos: pos, col: col, idx: idx, min: posA.min, max: posA.max };
  }

  function mat4Mul(a, b) {
    var o = new Float32Array(16);
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
      var s = 0;
      for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      o[i * 4 + j] = s;
    }
    return o;
  }
  function perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function lookAt(eye, center, up) {
    var z = [eye[0] - center[0], eye[1] - center[1], eye[2] - center[2]];
    var zl = Math.hypot(z[0], z[1], z[2]);
    z[0] /= zl; z[1] /= zl; z[2] /= zl;
    var x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]];
    var xl = Math.hypot(x[0], x[1], x[2]);
    x[0] /= xl; x[1] /= xl; x[2] /= xl;
    var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return new Float32Array([
      x[0], y[0], z[0], 0,
      x[1], y[1], z[1], 0,
      x[2], y[2], z[2], 0,
      -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]),
      -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]),
      -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]), 1
    ]);
  }

  var VS = [
    '#version 300 es',
    'in vec3 aPos; in vec4 aCol;',
    'uniform mat4 uMVP; uniform vec3 uCenter; uniform float uScale;',
    'out vec4 vCol; out vec3 vPos;',
    'void main() {',
    '  vec3 p = (aPos - uCenter) * uScale;',
    '  vPos = aPos; vCol = aCol;',
    '  gl_Position = uMVP * vec4(p, 1.0);',
    '}'
  ].join('\n');

  var FS = [
    '#version 300 es',
    'precision highp float;',
    'in vec4 vCol; in vec3 vPos;',
    'out vec4 outColor;',
    'void main() {',
    '  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));',
    '  vec3 L1 = normalize(vec3(-0.42, 0.86, 0.36));',
    '  vec3 L2 = normalize(vec3(0.66, 0.18, -0.52));',
    '  float d1 = max(dot(n, L1), 0.0);',
    '  float d2 = max(dot(n, L2), 0.0);',
    '  float shade = 0.46 + 0.38 * d1 + 0.16 * d2;',
    '  vec3 cell = floor(vPos);',
    '  float h = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);',
    '  outColor = vec4(vCol.rgb * shade * (0.95 + 0.1 * h), 1.0);',
    '}'
  ].join('\n');

  function start(root) {
    if (root.dataset.started === '1') return;
    root.dataset.started = '1';
    var canvas = root.querySelector('canvas');
    var veil = root.querySelector('.m3d-veil');
    var poster = root.querySelector('.m3d-poster');
    var slug = root.dataset.model;
    var spinBtn = root.querySelector('[data-act="spin"]');
    var gl = canvas.getContext('webgl2', { antialias: true });
    if (poster) poster.hidden = true;
    if (veil) veil.hidden = false;
    if (!gl) {
      if (veil) veil.textContent = 'المتصفح ما قدرش يشغّل العارض ثلاثي الأبعاد.';
      return;
    }
    function say(msg) { if (veil) { veil.hidden = false; veil.textContent = msg; } }

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
      return s;
    }

    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      say('المتصفح ما قدرش يشغّل العارض ثلاثي الأبعاد.');
      return;
    }
    gl.useProgram(prog);
    var aPos = gl.getAttribLocation(prog, 'aPos');
    var aCol = gl.getAttribLocation(prog, 'aCol');
    var uMVP = gl.getUniformLocation(prog, 'uMVP');
    var uCenter = gl.getUniformLocation(prog, 'uCenter');
    var uScale = gl.getUniformLocation(prog, 'uScale');

    var mesh = null, vao = null, count = 0;
    var startYaw = 35;
    var hostEl = document.querySelector('.m3d-viewer');
    if (hostEl && hostEl.getAttribute('data-yaw')) {
      var ya = parseFloat(hostEl.getAttribute('data-yaw'));
      if (!isNaN(ya)) startYaw = ya;
    }
    var st = { yaw: startYaw, pitch: 22, dist: 1, spin: true, dragging: false, lx: 0, ly: 0 };

    fetch(slug + '-viewer.glb').then(function (r) {
      if (!r.ok) throw new Error('http ' + r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      mesh = readGlb(buf);
      count = mesh.idx.length;
      vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      var pb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pb);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
      var cb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cb);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.col, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(aCol);
      gl.vertexAttribPointer(aCol, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      var ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      var size = [mesh.max[0] - mesh.min[0], mesh.max[1] - mesh.min[1], mesh.max[2] - mesh.min[2]];
      mesh.center = [mesh.min[0] + size[0] / 2, mesh.min[1] + size[1] / 2, mesh.min[2] + size[2] / 2];
      mesh.radius = Math.hypot(size[0], size[1], size[2]) / 2;
      if (veil) veil.hidden = true;
    }).catch(function () {
      say('ملف المجسم مش بيحمّل. جرّب تحديث الصفحة.');
    });

    var raf = 0;
    function draw() {
      raf = requestAnimationFrame(draw);
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.051, 0.071, 0.125, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!mesh || !vao) return;
      if (st.spin && !st.dragging) st.yaw += 0.18;
      var dist = 2.7 / st.dist;
      var cp = Math.cos(st.pitch * Math.PI / 180);
      var eye = [
        dist * cp * Math.sin(st.yaw * Math.PI / 180),
        dist * Math.sin(st.pitch * Math.PI / 180),
        dist * cp * Math.cos(st.yaw * Math.PI / 180)
      ];
      var proj = perspective(38 * Math.PI / 180, w / Math.max(h, 1), 0.05, 40);
      var view = lookAt(eye, [0, 0, 0], [0, 1, 0]);
      gl.useProgram(prog);
      gl.uniformMatrix4fv(uMVP, false, mat4Mul(proj, view));
      gl.uniform3fv(uCenter, mesh.center);
      gl.uniform1f(uScale, 1 / mesh.radius);
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
    }
    raf = requestAnimationFrame(draw);

    canvas.addEventListener('pointerdown', function (e) {
      st.dragging = true; st.lx = e.clientX; st.ly = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!st.dragging) return;
      st.yaw += (e.clientX - st.lx) * 0.5;
      st.pitch = Math.max(-80, Math.min(85, st.pitch + (e.clientY - st.ly) * 0.4));
      st.lx = e.clientX; st.ly = e.clientY;
    });
    function endDrag() { st.dragging = false; }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      st.dist = Math.max(0.45, Math.min(3.2, st.dist * (e.deltaY > 0 ? 0.92 : 1.08)));
    }, { passive: false });

    root.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var act = btn.getAttribute('data-act');
        if (act === 'in') st.dist = Math.max(0.45, Math.min(3.2, st.dist * 1.18));
        if (act === 'out') st.dist = Math.max(0.45, Math.min(3.2, st.dist * 0.85));
        if (act === 'spin') {
          st.spin = !st.spin;
          btn.classList.toggle('is-on', st.spin);
        }
      });
    });
    if (spinBtn) spinBtn.classList.toggle('is-on', st.spin);
    window.addEventListener('pagehide', function () { cancelAnimationFrame(raf); });
  }

  function boot() {
    document.querySelectorAll('.m3d-viewer').forEach(function (root) {
      var poster = root.querySelector('.m3d-poster');
      if (poster) {
        poster.addEventListener('click', function () { start(root); });
      } else {
        start(root);
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
