/* Pássaros: bandos pequenos voando em círculo, batendo asa (tudo calculado no shader, 0 KB a baixar).
   - Três bandos fixos (rio Paraná perto da Ponte da Amizade, Marco das Três Fronteiras, Parque das Aves)
     e dois que acompanham a vista (reposicionados quando a câmera vai para longe).
   - Só de dia e sem chuva; aparecem a partir do zoom 15,5 ou no voo.
   - Tamanho exagerado (envergadura ~5 m), no estilo do resto do mapa, senão um pássaro some em 1 pixel.
   Para desligar: ?passaros=0 na URL. */
(function () {
  'use strict';
  if (/[?&]passaros=0\b/.test(location.search)) return;
  const MIN_Z = 15.5, POR_BANDO = 9, DEG = Math.PI / 180;
  const ANCORA = [-54.57, -25.53];
  const FIXOS = [[-54.5925, -25.5085, 70, 160], [-54.5895, -25.5915, 55, 120], [-54.4838, -25.6146, 45, 140]];   // lon, lat, altura, raio da volta
  const S = { bandos: 0, aves: 0, desenhando: false };
  window.__PASSAROS__ = S;
  let map = null;

  // asa em V: corpo + duas asas (6 vértices: 2 triângulos por asa + corpo fino). a_q = (x lateral -1..1, y frente, lado da asa)
  const FORMA = new Float32Array([
    // asa esquerda (lado -1)
    0, 0.25, 0, -1, -0.1, -1, 0, -0.25, 0,
    // asa direita
    0, 0.25, 0, 1, -0.1, 1, 0, -0.25, 0,
    // corpo/cauda
    -0.08, 0.45, 0, 0.08, 0.45, 0, 0, -0.6, 0
  ]);
  const VS = '#version 300 es\nin vec3 a_q;in vec4 a_b;in vec4 a_o;uniform mat4 u_m;uniform float u_t;uniform float u_env;' +
    // a_b = centro da volta (x,y), raio, fase/sentido; a_o = deslocamento no bando (x,y,z), semente
    'void main(){float sent=a_b.w>=0.0?1.0:-1.0;float w=sent*(4.0/max(a_b.z,20.0));float ang=abs(a_b.w)+u_t*w;' +
    'float s=a_o.w;vec2 osc=vec2(sin(u_t*0.7+s*6.3),cos(u_t*0.53+s*4.1))*3.0;' +
    'vec2 c=a_b.xy+vec2(cos(ang),sin(ang))*(a_b.z+a_o.x)+osc;float z=a_o.z+sin(u_t*0.9+s*9.0)*2.0;' +
    'vec2 fr=normalize(vec2(-sin(ang),cos(ang))*sent);vec2 la=vec2(fr.y,-fr.x);' +
    'float bat=sin(u_t*(9.0+3.0*s)+s*20.0);' +
    'vec3 q=a_q;float lado=abs(q.x)*u_env*0.5;vec2 p=c+la*q.x*u_env*0.5+fr*(q.y*u_env*0.5+a_o.y);' +
    'float zz=z+lado*0.55*bat;gl_Position=u_m*vec4(p,zz,1.0);}';
  const FS = '#version 300 es\nprecision mediump float;uniform vec3 u_cor;out vec4 o;void main(){o=vec4(u_cor,1.0);}';

  function camada() {
    let gl, prog, vao, bufQ, bufI, loc = {}, origem, u, nInst = 0, ult = 0, ultCentro = null;
    const M = new Float32Array(16), t0 = performance.now();
    function local(ll) { const m = window.maplibregl.MercatorCoordinate.fromLngLat(ll, 0); return [(m.x - origem.x) / u, -(m.y - origem.y) / u]; }
    function monta() {
      const c = map.getCenter(), bandos = FIXOS.map((f) => ({ ll: [f[0], f[1]], z: f[2], r: f[3] }));
      // dois bandos perto da vista, deslocados ~250 m (posição estável pelo lugar)
      const kx = Math.round(c.lng * 200), ky = Math.round(c.lat * 200);
      for (let i = 0; i < 2; i++) {
        const h = Math.abs(Math.sin(kx * 12.9898 + ky * 78.233 + i * 3.1) * 43758.5453) % 1;
        bandos.push({ ll: [kx / 200 + (h - 0.5) * 0.005, ky / 200 + (i ? 0.002 : -0.002)], z: 40 + 30 * h, r: 90 + 80 * h });
      }
      const inst = new Float32Array(bandos.length * POR_BANDO * 8);
      let n = 0;
      bandos.forEach((b, bi) => {
        const p = local(b.ll), fase = bi * 1.7 + 0.3, sentido = bi % 2 ? -1 : 1;
        for (let i = 0; i < POR_BANDO; i++) {
          const s = ((Math.sin((bi * 31 + i) * 91.7) * 43758.5453) % 1 + 1) % 1, k = n * 8;
          inst[k] = p[0]; inst[k + 1] = p[1]; inst[k + 2] = b.r; inst[k + 3] = sentido * (fase + 0.001);
          // formação solta em V atrás do líder
          const fila = Math.ceil(i / 2), lado = i % 2 ? 1 : -1;
          inst[k + 4] = lado * fila * 4 + (s - 0.5) * 3; inst[k + 5] = -fila * 5 + (s - 0.5) * 2; inst[k + 6] = b.z + (s - 0.5) * 6; inst[k + 7] = s;
          n++;
        }
      });
      gl.bindBuffer(gl.ARRAY_BUFFER, bufI); gl.bufferData(gl.ARRAY_BUFFER, inst, gl.STATIC_DRAW);
      nInst = n; S.bandos = bandos.length; S.aves = n; ultCentro = [c.lng, c.lat];
    }
    return {
      id: 'passaros', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        ['u_m', 'u_t', 'u_env', 'u_cor'].forEach((k) => { loc[k] = gl.getUniformLocation(prog, k); });
        origem = window.maplibregl.MercatorCoordinate.fromLngLat(ANCORA, 0); u = origem.meterInMercatorCoordinateUnits();
        vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        bufQ = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufQ); gl.bufferData(gl.ARRAY_BUFFER, FORMA, gl.STATIC_DRAW);
        let l = gl.getAttribLocation(prog, 'a_q'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 12, 0);
        bufI = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufI);
        l = gl.getAttribLocation(prog, 'a_b'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(l, 1);
        l = gl.getAttribLocation(prog, 'a_o'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(l, 1);
        gl.bindVertexArray(null);
      },
      render(g, mat) {
        const voo = !!(window.__VOO__ && window.__VOO__.ativo);
        const nf = window.__FOZ_NIGHT__, noite = nf && typeof nf.phase === 'number' ? nf.phase : 0;
        const cl = window.__FOZ_CLIMA__, chuva = cl && (cl.mode === 'chuva' || cl.mode === 'tempestade');
        S.desenhando = false;
        if (noite > 0.6 || chuva || (!voo && map.getZoom() < MIN_Z)) return;
        const c = map.getCenter();
        if (!ultCentro || Math.hypot((c.lng - ultCentro[0]) * 100000, (c.lat - ultCentro[1]) * 110000) > 1200) monta();
        for (let r = 0; r < 4; r++) { M[r] = mat[r] * u; M[4 + r] = -mat[4 + r] * u; M[8 + r] = mat[8 + r] * u; M[12 + r] = mat[r] * origem.x + mat[4 + r] * origem.y + mat[12 + r]; }
        const t = (window.__PASSAROS_T__ != null ? window.__PASSAROS_T__ : (performance.now() - t0) / 1000);
        gl.useProgram(prog); gl.bindVertexArray(vao);
        gl.uniformMatrix4fv(loc.u_m, false, M); gl.uniform1f(loc.u_t, t); gl.uniform1f(loc.u_env, voo ? 6 : 5);
        const crep = Math.max(0, Math.min(1, noite / 0.6));
        gl.uniform3f(loc.u_cor, 0.17 - 0.08 * crep, 0.16 - 0.08 * crep, 0.18 - 0.06 * crep);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 9, nInst);
        gl.bindVertexArray(null);
        S.desenhando = true;
        // anima a ~12 fps fora do voo (no voo o mapa já redesenha todo quadro)
        const agora = performance.now();
        if (!voo && !document.hidden) { if (agora - ult > 75) { ult = agora; setTimeout(() => map.triggerRepaint(), 80); } }
      }
    };
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 300); return; }
    map = s.map;
    try {
      const L = map.getStyle().layers, sym = L.find((l) => l.type === 'symbol');
      map.addLayer(camada(), sym ? sym.id : undefined);
    } catch (e) { console.warn('passaros', e); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
