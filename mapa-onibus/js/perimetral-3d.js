/* Perimetral Leste (trecho norte que falta nos tiles) + viadutos 3D.
   - data/perimetral/vias-extra.geojson: k=via (trechos novos, desenhados como as avenidas do mapa),
     k=mascara (apaga a pista plana dos tiles sob os vãos), k=sob (vias que passam por baixo, redesenhadas).
   - data/perimetral/estruturas.json: eixo de cada viaduto em metros locais (âncora -54.55,-25.52),
     z por vértice (rampas de ~100 m) e tipo (vao = aberto com pilares, aterro/rampa = maciço).
   - window.__FOZ_ESTRUTURAS__.altura(lng, lat, heading) devolve a altura da pista (m) para os veículos.
   ?perimetral=0 desliga tudo. */
(function () {
  'use strict';
  const BASE = 'data/perimetral/';
  const q = new URLSearchParams(location.search);
  if (q.get('perimetral') === '0') return;
  const ANCHOR = [-54.55, -25.52];
  const PX20 = 14.84;
  const CLS_W = { local: 7, binario: 10, coletora: 10, conectora: 12, especial: 14, arterial: 16, estrutural: 20 };
  const GRASS_DAY = '#7f9752', GRASS_NIGHT = '#27311f';
  const ST = { ready: false, estruturas: [], stats: { tri: 0, postes: 0, vias: 0 } };
  window.__FOZ_ESTRUTURAS__ = ST;
  let map, origin, unit;

  function m2px(m) { return ['interpolate', ['exponential', 2], ['zoom'], 14, m * PX20 / 64, 20, m * PX20, 22, m * PX20 * 4]; }
  const J = (u) => ((window.__jsonMemo = window.__jsonMemo || {})[u] = (window.__jsonMemo[u] || fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); })));
  function nightPhase() { const n = window.__FOZ_NIGHT__; return n && typeof n.phase === 'number' && n.phase > 0 ? Math.min(1, n.phase) : 0; }
  function hex(c) { return [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255]; }
  function parseCss(c) {
    if (typeof c !== 'string') return null;
    if (c[0] === '#') { if (c.length === 4) c = '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]; return hex(c); }
    const m = c.match(/[\d.]+/g); return m ? [m[0] / 255, m[1] / 255, m[2] / 255] : null;
  }
  function mixHex(a, b, t) {
    const A = hex(a), B = hex(b);
    return 'rgb(' + A.map((v, i) => Math.round((v + (B[i] - v) * t) * 255)).join(',') + ')';
  }
  function toLocal(lng, lat) {
    const m = maplibregl.MercatorCoordinate.fromLngLat([lng, lat]);
    return [(m.x - origin.x) / unit, -(m.y - origin.y) / unit];
  }

  // ---------- altura para veículos ----------
  ST.altura = function (lng, lat, heading) {
    if (!ST.ready) return 0;
    const p = toLocal(lng, lat);
    let best = 0;
    const hx = Math.sin((heading || 0) * Math.PI / 180), hy = Math.cos((heading || 0) * Math.PI / 180);
    for (const s of ST.estruturas) {
      const b = s.bb;
      if (p[0] < b[0] || p[0] > b[2] || p[1] < b[1] || p[1] > b[3]) continue;
      const P = s.pts, tol = s.w / 2 + 3.5;
      for (let i = 0; i < P.length - 1; i++) {
        const ax = P[i][0], ay = P[i][1], dx = P[i + 1][0] - ax, dy = P[i + 1][1] - ay, L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2));
        const ex = ax + t * dx - p[0], ey = ay + t * dy - p[1];
        if (ex * ex + ey * ey > tol * tol) continue;
        const L = Math.sqrt(L2);
        if (heading != null && Math.abs((dx * hx + dy * hy) / L) < 0.82) continue; // via que cruza por baixo
        const z = P[i][2] + t * (P[i + 1][2] - P[i][2]);
        if (z > best) best = z;
      }
    }
    return best;
  };

  // ---------- malha ----------
  function buildMesh(estruturas, vias) {
    const V = [];
    const C = {
      conc: hex('#bdb9b0'), concEsc: hex('#a8a49b'), fundo: hex('#97948d'), parapeito: hex('#dcd9d1'),
      aterro: hex('#c6c1b5'), pilar: hex('#aeaaa1'), faixa: hex('#f4f1e8'), amarela: hex('#e8c35a'),
      poste: hex('#80858c'), lum: hex('#e9e6dc')
    };
    // mat: 0 normal, 1 lâmpada (acende), 2 asfalto (cor do mapa)
    function tri(a, b, c, col, mat) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const p of [a, b, c]) V.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], mat || 0);
    }
    function quad(a, b, c, d, col, mat) { tri(a, b, c, col, mat); tri(a, c, d, col, mat); }
    function box(cx, cy, z0, z1, ux, uy, len, wid, col, mat) { // caixa orientada (ux,uy) unitário
      const vx = -uy, vy = ux, l = len / 2, w = wid / 2;
      const P = [[l, w], [-l, w], [-l, -w], [l, -w]].map(([a, b]) => [cx + ux * a + vx * b, cy + uy * a + vy * b]);
      const lo = P.map((p) => [p[0], p[1], z0]), hi = P.map((p) => [p[0], p[1], z1]);
      quad(hi[0], hi[1], hi[2], hi[3], col, mat);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; quad(lo[i], lo[j], hi[j], hi[i], col, mat); }
    }
    let postes = 0;
    function poste(x, y, z, ux, uy) { // (ux,uy) aponta para a pista
      box(x, y, z, z + 8.6, ux, uy, 0.22, 0.22, C.poste, 0);
      box(x + ux * 0.95, y + uy * 0.95, z + 8.35, z + 8.5, ux, uy, 1.9, 0.12, C.poste, 0);
      box(x + ux * 1.85, y + uy * 1.85, z + 8.05, z + 8.5, ux, uy, 0.9, 0.42, C.lum, 1);
      postes++;
      return [x + ux * 2.6, y + uy * 2.6];
    }
    const luzes = [];
    for (const s of estruturas) {
      const P = s.pts, n = P.length, W = s.largura, hw = W / 2;
      // normais à esquerda
      const N = P.map((p, i) => {
        const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        return [-dy / l, dx / l];
      });
      const ed = (i, off, z) => [P[i][0] + N[i][0] * off, P[i][1] + N[i][1] * off, z];
      const TH = 1.15, PH = 0.95, PW = 0.45;
      const CUM = [0];
      for (let j = 1; j < n; j++) CUM.push(CUM[j - 1] + Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
      const zAlong = (d) => {
        if (d <= 0) return P[0][2]; if (d >= CUM[n - 1]) return P[n - 1][2];
        let j = 1; while (CUM[j] < d) j++;
        const t = (d - CUM[j - 1]) / ((CUM[j] - CUM[j - 1]) || 1); return P[j - 1][2] + t * (P[j][2] - P[j - 1][2]);
      };
      let acc = 0, nextPilar = 10, nextPoste = 15, lado = 1;
      for (let i = 0; i < n - 1; i++) {
        const z0 = P[i][2], z1 = P[i + 1][2], k = P[i][3] === 'vao' && P[i + 1][3] === 'vao' ? 'vao' : (P[i][3] === 'vao' ? P[i + 1][3] : P[i][3]);
        const open = k === 'vao';
        const segL = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
        // pista
        quad(ed(i, -hw, z0 + 0.02), ed(i + 1, -hw, z1 + 0.02), ed(i + 1, hw, z1 + 0.02), ed(i, hw, z0 + 0.02), C.conc, 2);
        // faixas de borda
        for (const off of [hw - PW - 0.45, -(hw - PW - 0.45)]) {
          quad(ed(i, off - 0.08, z0 + 0.05), ed(i + 1, off - 0.08, z1 + 0.05), ed(i + 1, off + 0.08, z1 + 0.05), ed(i, off + 0.08, z0 + 0.05), C.faixa, 0);
        }
        // eixo tracejado (pista dupla larga)
        if (W >= 11 && Math.floor(acc / 4) % 2 === 0) {
          quad(ed(i, -0.1, z0 + 0.05), ed(i + 1, -0.1, z1 + 0.05), ed(i + 1, 0.1, z1 + 0.05), ed(i, 0.1, z0 + 0.05), C.amarela, 0);
        }
        const hiAll = Math.max(z0, z1);
        for (const sd of [1, -1]) {
          const o = sd * hw, oi = sd * (hw - PW);
          if (hiAll > 0.25) {
            // guarda-corpo (New Jersey): topo, face interna, face externa (desce até o fundo do tabuleiro ou até o chão)
            quad(ed(i, o, z0 + PH), ed(i + 1, o, z1 + PH), ed(i + 1, oi, z1 + PH), ed(i, oi, z0 + PH), C.parapeito, 0);
            quad(ed(i, oi, z0), ed(i + 1, oi, z1), ed(i + 1, oi, z1 + PH), ed(i, oi, z0 + PH), C.parapeito, 0);
          }
          const b0 = open ? z0 - TH : 0, b1 = open ? z1 - TH : 0;
          const t0 = z0 + (hiAll > 0.25 ? PH : 0.02), t1 = z1 + (hiAll > 0.25 ? PH : 0.02);
          if (t0 - b0 > 0.05 || t1 - b1 > 0.05) quad(ed(i, o, Math.max(0, b0)), ed(i + 1, o, Math.max(0, b1)), ed(i + 1, o, t1), ed(i, o, t0), open ? C.conc : C.aterro, 0);
        }
        if (open) {
          quad(ed(i, hw, z0 - TH), ed(i + 1, hw, z1 - TH), ed(i + 1, -hw, z1 - TH), ed(i, -hw, z0 - TH), C.fundo, 0);
        }
        // fechamento entre trecho maciço e vão (encontro)
        const kn = P[i + 1][3];
        if ((P[i][3] === 'vao') !== (kn === 'vao') && z1 > 0.5) {
          quad(ed(i + 1, -hw, 0), ed(i + 1, hw, 0), ed(i + 1, hw, z1), ed(i + 1, -hw, z1), C.concEsc, 0);
        }
        // pilares a cada ~20 m nos vãos
        if (open && acc + segL >= nextPilar) {
          const t = (nextPilar - acc) / segL;
          const x = P[i][0] + t * (P[i + 1][0] - P[i][0]), y = P[i][1] + t * (P[i + 1][1] - P[i][1]), z = z0 + t * (z1 - z0);
          const ux = (P[i + 1][0] - P[i][0]) / (segL || 1), uy = (P[i + 1][1] - P[i][1]) / (segL || 1);
          const nx = N[i][0], ny = N[i][1];
          box(x, y, z - TH - 0.8, z - TH, nx, ny, W - 1.2, 1.5, C.concEsc, 0); // travessa
          const cols = W >= 11 ? [-W / 4, W / 4] : [0];
          for (const c of cols) box(x + nx * c, y + ny * c, 0, z - TH - 0.8, ux, uy, 1.3, 1.3, C.pilar, 0);
        }
        if (open) { while (nextPilar <= acc + segL) nextPilar += 20; } else nextPilar = acc + segL + 10;
        // postes sobre o guarda-corpo
        if (acc + segL >= nextPoste && Math.max(z0, z1) > 2.5) {
          const sd = lado; lado = -lado;
          const p = ed(i, sd * (hw - PW / 2), z0 + PH);
          poste(p[0], p[1], z0 + PH, -sd * N[i][0], -sd * N[i][1]);
          // poça de luz na pista (acende à noite): leque com fator radial em a_col.r
          const ux = (P[i + 1][0] - P[i][0]) / (segL || 1), uy = (P[i + 1][1] - P[i][1]) / (segL || 1);
          const cx = p[0] - sd * N[i][0] * 2.6, cy = p[1] - sd * N[i][1] * 2.6, cz = z0 + 0.04;
          const ra = 10, rb = Math.max(2, hw - PW - 0.1);
          const ring = [];
          for (let a = 0; a <= 16; a++) {
            const t = a / 16 * Math.PI * 2, ca = Math.cos(t) * ra, cb = Math.sin(t) * rb;
            // fica dentro da pista: limita o deslocamento lateral pelo centro do tabuleiro
            let px = cx + ux * ca + N[i][0] * cb, py = cy + uy * ca + N[i][1] * cb;
            const lat = (px - P[i][0]) * N[i][0] + (py - P[i][1]) * N[i][1], lim = hw - PW - 0.05;
            if (Math.abs(lat) > lim) { const k = (Math.abs(lat) - lim) * Math.sign(lat); px -= N[i][0] * k; py -= N[i][1] * k; }
            ring.push([px, py, zAlong(acc + ca) + 0.04]);
          }
          for (let a = 0; a < 16; a++) {
            V.push(cx, cy, cz, 0, 0, 1, 1, 0, 0, 3);
            V.push(ring[a][0], ring[a][1], ring[a][2], 0, 0, 1, 0, 0, 0, 3);
            V.push(ring[a + 1][0], ring[a + 1][1], ring[a + 1][2], 0, 0, 1, 0, 0, 0, 3);
          }
          nextPoste += 32;
        } else if (acc + segL >= nextPoste) nextPoste += 32;
        acc += segL;
      }
    }
    // postes ao longo dos trechos novos (vias planas)
    for (const f of vias) {
      const cls = f.properties.cls, half = (CLS_W[cls] || 10) / 2 + 1.6;
      const pts = f.geometry.coordinates.map((c) => toLocal(c[0], c[1]));
      let acc = 0, next = 12;
      for (let i = 0; i < pts.length - 1; i++) {
        const dx = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], L = Math.hypot(dx, dy) || 1;
        while (next <= acc + L) {
          const t = (next - acc) / L, nx = -dy / L, ny = dx / L;
          const x = pts[i][0] + dx * t + nx * half, y = pts[i][1] + dy * t + ny * half;
          if (ST.altura(...fromLocal(x, y), null) < 0.3) {
            box(x, y, 0, 0.35, -nx, -ny, 0.34, 0.34, C.pilar, 0);
            luzes.push(poste(x, y, 0, -nx, -ny));
          }
          next += 36;
        }
        acc += L;
      }
    }
    ST.stats.tri = V.length / 30; ST.stats.postes = postes;
    return { data: new Float32Array(V), luzes };
  }
  function fromLocal(x, y) {
    const m = new maplibregl.MercatorCoordinate(origin.x + x * unit, origin.y - y * unit, 0);
    const ll = m.toLngLat(); return [ll.lng, ll.lat];
  }

  // ---------- camada WebGL ----------
  function createLayer(mesh) {
    let gl, prog, buf, loc = {};
    const mat = new Float32Array(16);
    return {
      id: 'estruturas-3d', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const vs = 'precision highp float; attribute vec3 a_pos; attribute vec3 a_nor; attribute vec3 a_col; attribute float a_mat;' +
          'uniform mat4 u_matrix; uniform float u_night; uniform vec3 u_asf; varying vec3 v_c;' +
          'void main(){ vec3 n=normalize(a_nor); if(n.z<0.0 && abs(n.z)>0.9) n=-n;' +
          ' float light=0.66+0.34*max(dot(n,normalize(vec3(-0.45,0.35,0.85))),0.0); if(abs(n.z)<0.3) light=0.62+0.38*abs(dot(n.xy,normalize(vec2(-0.6,0.8))));' +
          ' vec3 c=a_col*light; c=c*mix(1.0,0.30,u_night)*mix(vec3(1.0),vec3(0.82,0.9,1.15),u_night);' +
          ' if(a_mat>1.5) c=u_asf*mix(1.0,0.97,1.0-light);' +
          ' if(a_mat>2.5) c=mix(u_asf, vec3(0.98,0.86,0.6), u_night*0.62*smoothstep(0.0,1.0,a_col.r));' +
          ' if(a_mat>0.5 && a_mat<1.5) c=mix(a_col*light, vec3(1.0,0.93,0.72), u_night);' +
          ' v_c=c; gl_Position=u_matrix*vec4(a_pos.x,-a_pos.y,a_pos.z,1.0);}';
        const fs = 'precision mediump float; varying vec3 v_c; void main(){ gl_FragColor=vec4(v_c,1.0); }';
        function sh(t, s) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; }
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
        ['a_pos', 'a_nor', 'a_col', 'a_mat'].forEach((n) => { loc[n] = gl.getAttribLocation(prog, n); });
        ['u_matrix', 'u_night', 'u_asf'].forEach((n) => { loc[n] = gl.getUniformLocation(prog, n); });
        buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, mesh, gl.STATIC_DRAW);
      },
      render(g, matrix) {
        if (map.getZoom() < 13.5) return;
        gl.useProgram(prog);
        for (let r = 0; r < 4; r++) {
          mat[r] = matrix[r] * unit; mat[4 + r] = matrix[4 + r] * unit; mat[8 + r] = matrix[8 + r] * unit;
          mat[12 + r] = matrix[r] * origin.x + matrix[4 + r] * origin.y + matrix[12 + r];
        }
        gl.uniformMatrix4fv(loc.u_matrix, false, mat);
        gl.uniform1f(loc.u_night, nightPhase());
        const asf = parseCss(map.getPaintProperty('road-asphalt-estrutural', 'line-color')) || hex('#5f5c55');
        gl.uniform3fv(loc.u_asf, asf);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        const sizes = [3, 3, 3, 1], offs = [0, 12, 24, 36];
        ['a_pos', 'a_nor', 'a_col', 'a_mat'].forEach((n, i) => { if (loc[n] < 0) return; gl.enableVertexAttribArray(loc[n]); gl.vertexAttribPointer(loc[n], sizes[i], gl.FLOAT, false, 40, offs[i]); });
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, mesh.length / 10);
        ['a_pos', 'a_nor', 'a_col', 'a_mat'].forEach((n) => { if (loc[n] >= 0) gl.disableVertexAttribArray(loc[n]); });
      },
      onRemove() { if (buf) gl.deleteBuffer(buf); if (prog) gl.deleteProgram(prog); }
    };
  }

  // ---------- camadas 2D (clones das vias do mapa) ----------
  const clones = [];
  function cloneLayer(origId, newId, filter, before) {
    const o = map.getStyle().layers.find((l) => l.id === origId);
    if (!o || map.getLayer(newId)) return;
    const spec = JSON.parse(JSON.stringify(o));
    spec.id = newId; spec.source = 'perimetral-vias'; delete spec['source-layer']; spec.filter = filter;
    // vias "sob" o vão são trechos recortados: com ponta redonda o casing desenhava uma "pílula" creme por cima do asfalto
    // vizinho (corte no meio da pista). Ponta reta emenda o trecho no asfalto original sem sobra.
    if (/-sob$/.test(newId) && spec.layout) spec.layout['line-cap'] = 'butt';
    map.addLayer(spec, before && map.getLayer(before) ? before : undefined);
    clones.push([origId, newId, spec.type]);
  }
  function addRoads(fc) {
    map.addSource('perimetral-vias', { type: 'geojson', data: fc, tolerance: 0.2 });
    const present = new Set(fc.features.filter((f) => f.properties.k !== 'mascara').map((f) => f.properties.cls));
    const kv = ['==', ['get', 'k'], 'via'], ks = ['==', ['get', 'k'], 'sob'];
    // calçadas das vias novas (mesmo desenho do calcadas.js), por baixo do asfalto
    present.forEach((cls) => {
      const f = ['all', kv, ['==', ['get', 'cls'], cls]];
      ['calcada-borda-', 'calcada-', 'calcada-meiofio-'].forEach((p) => cloneLayer(p + cls, p + cls + '-perimetral', f, 'road-asphalt-local'));
    });
    present.forEach((cls) => cloneLayer('road-casing-' + cls, 'road-casing-' + cls + '-perimetral', ['all', kv, ['==', ['get', 'cls'], cls]], 'road-asphalt-local'));
    present.forEach((cls) => cloneLayer('road-asphalt-' + cls, 'road-asphalt-' + cls + '-perimetral', ['all', kv, ['==', ['get', 'cls'], cls]], 'road-centerdash-coletora'));
    present.forEach((cls) => cloneLayer('road-centerdash-' + cls, 'road-centerdash-' + cls + '-perimetral', ['all', kv, ['==', ['get', 'cls'], cls]], 'dam-reference'));
    // máscara sob os vãos + vias de baixo redesenhadas por cima
    map.addLayer({ id: 'perimetral-mascara', type: 'line', source: 'perimetral-vias', filter: ['==', ['get', 'k'], 'mascara'],
      layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': GRASS_DAY, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, ['/', ['*', ['get', 'w'], PX20], 64], 20, ['*', ['get', 'w'], PX20], 22, ['*', ['get', 'w'], PX20 * 4]] } }, 'dam-reference');
    // (sem casing "sob": o contorno creme dos trechos recortados cruzava as pistas vizinhas em faixas/pílulas)
    present.forEach((cls) => {
      const f = ['all', ks, ['==', ['get', 'cls'], cls]];
      cloneLayer('road-asphalt-' + cls, 'road-asphalt-' + cls + '-sob', f, 'dam-reference');
    });
    ST.stats.vias = fc.features.filter((f) => f.properties.k === 'via').length;
  }
  let lastSync = '';
  let lastP = null;
  function syncNight() {
    const p = nightPhase();
    if (p === lastP) return;   // sem mudança de fase: nada de JSON.stringify nem repaint (antes rodava a cada 2,5 s)
    lastP = p;
    const parts = [];
    for (const [o, n, t] of clones) {
      if (!map.getLayer(o) || !map.getLayer(n)) continue;
      const props = t === 'line' ? ['line-color', 'line-opacity'] : [];
      for (const pr of props) {
        const v = map.getPaintProperty(o, pr);
        const s = JSON.stringify(v); parts.push(s);
        if (JSON.stringify(map.getPaintProperty(n, pr)) !== s) map.setPaintProperty(n, pr, v);
      }
    }
    const g = mixHex(GRASS_DAY, GRASS_NIGHT, Math.min(1, p * 1.1));
    if (map.getLayer('perimetral-mascara') && map.getPaintProperty('perimetral-mascara', 'line-color') !== g) map.setPaintProperty('perimetral-mascara', 'line-color', g);
    if (map.getLayer('perimetral-luz')) map.setLayoutProperty('perimetral-luz', 'visibility', p > 0.05 ? 'visible' : 'none');
    map.triggerRepaint();
  }

  async function start(sim) {
    map = sim.map;
    origin = maplibregl.MercatorCoordinate.fromLngLat(ANCHOR);
    unit = origin.meterInMercatorCoordinateUnits();
    const [fc, est] = await Promise.all([J(BASE + 'vias-extra.geojson'), J(BASE + 'estruturas.json')]);
    ST.estruturas = est.estruturas.map((s) => {
      const xs = s.pts.map((p) => p[0]), ys = s.pts.map((p) => p[1]), pad = s.largura;
      return { nome: s.nome, w: s.largura, pts: s.pts, bb: [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad] };
    });
    ST.ready = true;
    addRoads(fc);
    const { data, luzes } = buildMesh(est.estruturas, fc.features.filter((f) => f.properties.k === 'via'));
    map.addSource('perimetral-luz', { type: 'geojson', data: { type: 'FeatureCollection', features: luzes.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: fromLocal(p[0], p[1]) } })) } });
    map.addLayer({ id: 'perimetral-luz', type: 'circle', source: 'perimetral-luz', minzoom: 14.5, layout: { visibility: 'none' },
      paint: { 'circle-radius': m2px(10), 'circle-color': 'rgba(255,232,168,0.8)', 'circle-blur': 0.9, 'circle-pitch-alignment': 'map' } }, 'dam-reference');
    try {
      map.addLayer(createLayer(data), map.getLayer('veg-trees') ? 'veg-trees' : undefined);
    } catch (e) { console.warn('estruturas-3d', e); }
    syncNight();
    setInterval(syncNight, 2500);
  }

  function boot() {
    const sim = window.__FOZ_CITY_SIM__;
    if (!sim || !sim.ready || !sim.map || !sim.map.getLayer('road-asphalt-local') || !window.maplibregl) { setTimeout(boot, 400); return; }
    // espera as calçadas (para clonar o mesmo desenho), no máximo ~6 s
    if (!sim.map.getLayer('calcada-local') && (boot.n = (boot.n || 0) + 1) < 15) { setTimeout(boot, 400); return; }
    start(sim).catch((e) => console.warn('perimetral-3d', e));
  }
  boot();
})();
