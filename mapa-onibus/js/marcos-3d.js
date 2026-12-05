/* Marcos 3D: Usina de Itaipu, Aeroporto Internacional (IGU) e Cataratas do Iguaçu.
   Malha low-poly gerada a partir das geometrias reais do mapa (data/marcos/).
   Camada custom WebGL própria; não altera as outras camadas. */
(function () {
  "use strict";
  const BASE = "data/marcos/";
  const FPS_MS = 33;
  const MIN_ZOOM = 11.2;
  let map, gl, prog, loc = {}, bufOp, bufAl, bufPlane, bufOc, meta, ready = false;
  let t0 = performance.now(), lastFrame = 0, rafOn = false, anyVisible = false;
  const mtx = new Float32Array(16), model = new Float32Array(16);

  function clock() { return window.__MARCOS_T__ != null ? window.__MARCOS_T__ : (performance.now() - t0) / 1000; }
  function night() {
    const n = window.__FOZ_NIGHT__;
    if (!n || typeof n.phase !== "number" || n.phase < 0) return 0;
    return Math.max(0, Math.min(1, n.phase));
  }

  const VS = [
    "precision highp float;",
    "attribute vec3 a_pos; attribute vec3 a_nrm; attribute vec3 a_col; attribute float a_mat; attribute vec2 a_uv;",
    "uniform mat4 u_matrix; uniform mat4 u_model; uniform float u_isModel; uniform float u_time;",
    "uniform vec3 u_right; uniform vec3 u_up;",
    "varying vec3 v_col; varying float v_mat; varying vec2 v_uv; varying float v_light; varying vec3 v_extra;",
    "void main(){",
    " vec3 p=a_pos; vec3 n=a_nrm; v_extra=vec3(0.0);",
    " if(a_mat>2.5&&a_mat<3.5){",          // névoa billboard: a_nrm=(tamanho,fase,alfa)
    "  float s=a_nrm.x*(1.0+0.18*sin(u_time*0.9+a_nrm.y));",
    "  vec3 drift=vec3(0.0,0.0,3.0*sin(u_time*0.6+a_nrm.y*1.7));",
    "  p+=(u_right*a_uv.x+u_up*a_uv.y)*s+drift; v_extra=vec3(a_nrm.z,a_nrm.y,0.0); n=vec3(0.0,0.0,1.0);",
    " }",
    " if(u_isModel>0.5){ p=(u_model*vec4(p,1.0)).xyz; n=(u_model*vec4(n,0.0)).xyz; }",
    " float l=0.60+0.40*max(dot(normalize(n),normalize(vec3(-0.45,-0.30,0.85))),0.0);",
    " v_light=l; v_col=a_col; v_mat=a_mat; v_uv=a_uv;",
    " gl_Position=u_matrix*vec4(p,1.0);",
    "}"
  ].join("\n");

  const FS = [
    "precision highp float;",
    "uniform float u_time; uniform float u_night;",
    "varying vec3 v_col; varying float v_mat; varying vec2 v_uv; varying float v_light; varying vec3 v_extra;",
    "float h(float n){return fract(sin(n)*43758.5453);}",
    "void main(){",
    " float m=floor(v_mat+0.5); vec3 c=v_col; float a=1.0;",
    " float dim=1.0-0.62*u_night;",
    " if(m==0.0||m==7.0){ c=c*v_light*dim; }",
    " else if(m==1.0){ c=mix(c*v_light*0.92, c*1.35+vec3(0.15,0.1,0.0), u_night); }",
    " else if(m==2.0){",                       // água caindo/escorrendo
    "  float lane=floor(v_uv.x/7.0);",
    "  float s=fract(v_uv.y*0.028 - u_time*(0.8+0.6*h(lane)) + h(lane*7.1));",
    "  float st=smoothstep(0.0,0.12,s)*smoothstep(0.7,0.25,s);",
    "  float sp=step(0.985,h(floor(v_uv.x*0.5)+floor(v_uv.y*0.3-u_time*6.0)*17.0));",
    "  c=mix(vec3(0.70,0.85,0.95), vec3(1.0), 0.45+0.55*st)+vec3(0.25)*sp;",
    "  c=min(c,vec3(1.0))*mix(1.0,0.6,u_night);",
    " }",
    " else if(m==3.0){",                        // névoa
    "  float r=dot(v_uv,v_uv); if(r>1.0) discard;",
    "  a=v_extra.x*(1.0-r)*(1.0-r)*(0.75+0.25*sin(u_time*1.3+v_extra.y));",
    "  c=c*mix(1.0,0.55,u_night);",
    " }",
    " else if(m==4.0){",                        // rio animado
    "  float w=sin(v_uv.y*0.09-u_time*2.2)*0.5+0.5; float w2=sin(v_uv.x*0.13+v_uv.y*0.05+u_time*1.3)*0.5+0.5;",
    "  float foam=smoothstep(0.82,1.0,w*w2);",
    "  c=c*(0.82+0.18*w)*dim+vec3(foam*0.35*dim);",
    " }",
    " else if(m==5.0){",                        // arco-íris
    "  float v=clamp(v_uv.y,0.0,1.0);",
    "  vec3 rb=clamp(abs(mod(v*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0);",
    "  c=rb; a=0.36*sin(3.14159*v)*(0.75+0.25*sin(u_time*0.7))*(1.0-u_night);",
    "  if(a<0.01) discard;",
    " }",
    " else if(m==6.0){",                        // luzes em sequência (aproximação)
    "  float on=step(0.86,fract(u_time*0.9-v_uv.x*0.06));",
    "  c=mix(c*0.6, vec3(1.0,1.0,0.95), on)*(0.7+0.6*u_night);",
    " }",
    " else if(m==8.0){",                        // brilho do lago
    "  float g=sin(v_uv.x*0.045+u_time*0.8)*sin(v_uv.y*0.052-u_time*0.6)+0.4*sin((v_uv.x+v_uv.y)*0.11+u_time*1.7);",
    "  a=smoothstep(0.55,1.25,g)*0.42*(1.0-0.5*u_night); c=c*a;",
    "  gl_FragColor=vec4(c,a); return;",
    " }",
    " else if(m==10.0){",                       // face da barragem: iluminação cênica à noite
    "  vec3 day=c*v_light*dim;",
    "  vec3 lit=c*mix(vec3(1.0,0.86,0.62),vec3(0.75,0.85,1.0),v_uv.y)*(0.55+0.45*v_uv.y);",
    "  c=mix(day,lit,u_night*0.9);",
    " }",
    " else if(m==11.0){",                       // rio de cima correndo para a borda (some suave)
    "  float w=sin(v_uv.y*0.10-u_time*2.4+sin(v_uv.x*0.04)*2.0);",
    "  float g=smoothstep(0.90,1.0,w)*0.30;",
    "  a=clamp(1.0+v_uv.y/(2.6*170.0),0.0,1.0); a=a*a*0.9;",
    "  c=(c*(0.94+0.06*w)+vec3(g))*dim;",
    "  gl_FragColor=vec4(c*a,a); return;",
    " }",
    " else if(m==12.0){",                       // rio turbulento: espuma branca
    "  vec2 q=v_uv; float r=length(q)/260.0;",
    "  float n=sin(q.x*0.11+u_time*3.1)*sin(q.y*0.13-u_time*2.7)+0.6*sin((q.x-q.y)*0.07+u_time*1.9)+0.4*sin((q.x+q.y)*0.21-u_time*4.0);",
    "  float f=smoothstep(-0.4,1.3,n)*(1.0-smoothstep(0.35,1.0,r));",
    "  a=f*0.85; c=vec3(1.0)*mix(1.0,0.55,u_night)*a;",
    "  gl_FragColor=vec4(c,a); return;",
    " }",
    " else if(m==9.0){",                        // farol vermelho piscando
    "  float on=step(0.5,fract(u_time*0.5+v_uv.x));",
    "  c=mix(c*0.45, vec3(1.0,0.25,0.15), on);",
    " }",
    " gl_FragColor=vec4(c*a,a);",
    "}"
  ].join("\n");

  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    return s;
  }

  async function loadBin(url) {
    const r = await fetch(url); if (!r.ok) throw Error(url + " " + r.status);
    let ab;
    if (url.split("?")[0].endsWith(".gz") && typeof DecompressionStream !== "undefined") {
      ab = await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    } else ab = await r.arrayBuffer();
    return new Float32Array(ab);
  }

  const layer = {
    id: "foz-marcos-3d", type: "custom", renderingMode: "3d",
    onAdd: function (m, g) {
      gl = g;
      prog = gl.createProgram();
      gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
      gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
      ["a_pos", "a_nrm", "a_col", "a_mat", "a_uv"].forEach(function (n) { loc[n] = gl.getAttribLocation(prog, n); });
      ["u_matrix", "u_model", "u_isModel", "u_time", "u_night", "u_right", "u_up"].forEach(function (n) { loc[n] = gl.getUniformLocation(prog, n); });
    },
    render: function (g, matrix) {
      if (!ready || !gl) return;
      const z = map.getZoom();
      anyVisible = false;
      if (z < MIN_ZOOM) return;
      const b = map.getBounds();
      const tm = clock();
      const nt = night();
      const br = map.getBearing() * Math.PI / 180, pt = map.getPitch() * Math.PI / 180;
      const right = [Math.cos(br), Math.sin(br), 0];
      const fwd = [Math.sin(br), -Math.cos(br), 0];
      const up = [fwd[0] * Math.cos(pt), fwd[1] * Math.cos(pt), Math.sin(pt)];
      gl.useProgram(prog);
      gl.uniform1f(loc.u_time, tm);
      gl.uniform1f(loc.u_night, nt);
      gl.uniform3fv(loc.u_right, right);
      gl.uniform3fv(loc.u_up, up);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
      const groups = meta.groups;
      Object.keys(groups).forEach(function (k) {
        const G = groups[k];
        const bb = G.bbox;
        if (!heavyReq && bb[2] > b.getWest() - 0.006 && bb[0] < b.getEast() + 0.006 && bb[3] > b.getSouth() - 0.006 && bb[1] < b.getNorth() + 0.006) carregaPesado();
        if (bb[2] < b.getWest() || bb[0] > b.getEast() || bb[3] < b.getSouth() || bb[1] > b.getNorth()) return;
        anyVisible = true;
        if (!heavyOk) { carregaPesado(); return; }
        const o = G._origin, u = G._unit;
        for (let r = 0; r < 4; r++) {
          mtx[r] = matrix[r] * u; mtx[4 + r] = matrix[4 + r] * u; mtx[8 + r] = matrix[8 + r] * u;
          mtx[12 + r] = matrix[r] * o.x + matrix[4 + r] * o.y + matrix[12 + r];
        }
        gl.uniformMatrix4fv(loc.u_matrix, false, mtx);
        gl.uniform1f(loc.u_isModel, 0);
        gl.depthMask(true); gl.disable(gl.BLEND);
        if (G.oc && G.oc[1]) {   // chão invisível só na profundidade: esconde o cânion atrás das bordas
          gl.colorMask(false, false, false, false);
          gl.bindBuffer(gl.ARRAY_BUFFER, bufOc);
          gl.enableVertexAttribArray(loc.a_pos); gl.vertexAttribPointer(loc.a_pos, 3, gl.FLOAT, false, 12, 0);
          [loc.a_nrm, loc.a_col, loc.a_uv].forEach(function (a) { gl.vertexAttrib3f(a, 0, 0, 1); });
          gl.vertexAttrib1f(loc.a_mat, 0);
          gl.drawArrays(gl.TRIANGLES, G.oc[0], G.oc[1]);
          gl.disableVertexAttribArray(loc.a_pos);
          gl.colorMask(true, true, true, true);
        }
        if (!window.__MARCOS_NOOP__) draw(bufOp, G.op[0], G.op[1]);
        if (G.plane && G._planeMatrix) {
          gl.uniform1f(loc.u_isModel, 1);
          gl.uniformMatrix4fv(loc.u_model, false, G._planeMatrix);
          draw(bufPlane, 0, meta.planeCount);
          gl.uniform1f(loc.u_isModel, 0);
        }
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        if (!window.__MARCOS_NOALPHA__) draw(bufAl, G.al[0], G.al[1]);
        gl.depthMask(true); gl.disable(gl.BLEND);
      });
      if (anyVisible) { if (window.__MARCOS_PAUSE__) updatePlane(); else kick(); }
    }
  };

  function draw(buf, first, count) {
    if (!count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const S = 48;
    gl.enableVertexAttribArray(loc.a_pos); gl.vertexAttribPointer(loc.a_pos, 3, gl.FLOAT, false, S, 0);
    gl.enableVertexAttribArray(loc.a_nrm); gl.vertexAttribPointer(loc.a_nrm, 3, gl.FLOAT, false, S, 12);
    gl.enableVertexAttribArray(loc.a_col); gl.vertexAttribPointer(loc.a_col, 3, gl.FLOAT, false, S, 24);
    gl.enableVertexAttribArray(loc.a_mat); gl.vertexAttribPointer(loc.a_mat, 1, gl.FLOAT, false, S, 36);
    gl.enableVertexAttribArray(loc.a_uv); gl.vertexAttribPointer(loc.a_uv, 2, gl.FLOAT, false, S, 40);
    gl.drawArrays(gl.TRIANGLES, first, count);
    [loc.a_pos, loc.a_nrm, loc.a_col, loc.a_mat, loc.a_uv].forEach(function (a) { gl.disableVertexAttribArray(a); });
  }

  function kick() {
    if (rafOn) return; rafOn = true;
    requestAnimationFrame(function step(ts) {
      rafOn = false;
      if (!anyVisible || document.hidden || window.__MARCOS_PAUSE__) return;
      if (ts - lastFrame >= FPS_MS) { lastFrame = ts; updatePlane(); map.triggerRepaint(); }
      else kick();
    });
  }

  // ---------- avião pousando/decolando no IGU ----------
  function lerp(a, b, t) { return a + (b - a) * t; }
  function updatePlane() {
    const G = meta.groups.aeroporto; if (!G || !G.plane) return;
    const P = G.plane; // {t15:[x,y], t33:[x,y], cycle}
    const tm = clock();
    const cyc = P.cycle, ph = (tm % cyc) / cyc;
    const ax = P.t33[0] - P.t15[0], ay = P.t33[1] - P.t15[1];
    const Lr = Math.hypot(ax, ay), ux = ax / Lr, uy = ay / Lr;
    let s, zz, pitch = 0, vis = 1;
    const landing = Math.floor(tm / cyc) % 2 === 0;
    if (landing) {
      // aproximação 3° pela cabeceira 15, toque e desaceleração
      if (ph < 0.62) { const k = ph / 0.62; s = lerp(-3600, 320, k); zz = Math.max(0, (320 - s) * Math.tan(3 * Math.PI / 180)) + 0.0; pitch = 0.05; }
      else { const k = (ph - 0.62) / 0.38; const e = 1 - (1 - k) * (1 - k); s = lerp(320, 2150, e); zz = 0; pitch = 0; vis = k > 0.93 ? (1 - k) / 0.07 : 1; }
    } else {
      // decolagem da 15 rumo sudeste
      if (ph < 0.45) { const k = ph / 0.45; s = lerp(60, 1700, k * k); zz = 0; pitch = 0; }
      else { const k = (ph - 0.45) / 0.55; s = lerp(1700, 6200, k); zz = Math.pow(k, 1.15) * 420; pitch = 0.16; vis = k > 0.9 ? (1 - k) / 0.1 : 1; }
    }
    const x = P.t15[0] + ux * s, y = P.t15[1] + uy * s, z = zz * 1.0 + 0.4;
    // matriz modelo: eixo local +X = direção da pista
    const c = Math.cos(pitch), sn = Math.sin(pitch), sc = Math.max(0.001, vis) * 2.2; // exagero de escala, como os veículos do mapa
    const M = G._planeMatrix || (G._planeMatrix = new Float32Array(16));
    // colunas: X'=(ux,uy,0)*cosP + z*sinP ; Y'=(-uy,ux,0) ; Z'=-(ux,uy)*sinP + z*cosP
    M[0] = ux * c * sc; M[1] = uy * c * sc; M[2] = sn * sc; M[3] = 0;
    M[4] = -uy * sc; M[5] = ux * sc; M[6] = 0; M[7] = 0;
    M[8] = -ux * sn * sc; M[9] = -uy * sn * sc; M[10] = c * sc; M[11] = 0;
    M[12] = x; M[13] = y; M[14] = z; M[15] = 1;
  }

  // ---------- rótulos e cartões ----------
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  let card = null, current = null;
  function openCard(key) {
    const G = meta.groups[key]; if (!G || !G.card) return;
    current = key;
    if (!card) {
      card = el("div", "marco-card");
      card.addEventListener("click", function (e) { if (e.target.closest(".marco-x")) closeCard(); });
      document.body.appendChild(card);
    }
    const C = G.card;
    card.innerHTML = '<button class="marco-x" aria-label="Fechar">×</button>' +
      '<div class="marco-kicker">' + C.kicker + '</div><h3>' + C.title + '</h3>' +
      '<p class="marco-sub">' + C.sub + '</p><div class="marco-grid">' +
      C.stats.map(function (s) { return '<div class="marco-stat"><b>' + s[0] + '</b><span>' + s[1] + '</span></div>'; }).join("") +
      '</div><p class="marco-fonte">' + C.fonte + '</p>';
    card.classList.remove("on"); void card.offsetWidth; card.classList.add("on");
    const wide = window.innerWidth > 700;
    map.flyTo(Object.assign({ duration: 2600, essential: true, curve: 1.6,
      offset: wide ? [-170, 30] : [0, -110] }, G.camera));
  }
  function closeCard() { if (card) card.classList.remove("on"); current = null; }

  function pointInPoly(pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if (((a[1] > pt[1]) !== (b[1] > pt[1])) && (pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0])) c = !c;
    }
    return c;
  }

  let heavyReq = false, heavyOk = false;
  function carregaPesado() {
    if (heavyReq) return; heavyReq = true;
    Promise.all([loadBin(BASE + "marcos-op.bin.gz?v=marcos-v3"), loadBin(BASE + "marcos-al.bin.gz?v=marcos-v3"), loadBin(BASE + "marcos-oc.bin.gz?v=marcos-v3")]).then(function (r) {
      gl.useProgram(prog);
      bufOp = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufOp); gl.bufferData(gl.ARRAY_BUFFER, r[0], gl.STATIC_DRAW);
      bufAl = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufAl); gl.bufferData(gl.ARRAY_BUFFER, r[1], gl.STATIC_DRAW);
      bufOc = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufOc); gl.bufferData(gl.ARRAY_BUFFER, r[2], gl.STATIC_DRAW);
      heavyOk = true; map.triggerRepaint();
    }).catch(function (e) { heavyReq = false; console.warn("marcos-3d pesado:", e); });
  }

  function install(m) {
    map = m;
    // Leve: só o json (5 KB) e o avião (2 KB) no boot; as malhas pesadas (~0,85 MB gz) só quando a vista chega perto de algum marco.
    Promise.all([
      fetch(BASE + "marcos.json?v=marcos-v3").then(function (r) { return r.json(); }),
      loadBin(BASE + "aviao.bin.gz?v=marcos-v3")
    ]).then(function (res) {
      meta = res[0];
      const ml = window.maplibregl;
      Object.keys(meta.groups).forEach(function (k) {
        const G = meta.groups[k];
        G._origin = ml.MercatorCoordinate.fromLngLat(G.anchor);
        G._unit = G._origin.meterInMercatorCoordinateUnits();
        const tag = el("button", "marco-tag marco-" + k, '<i>' + G.icon + '</i><span>' + G.label + '</span>');
        tag.type = "button";
        tag.addEventListener("click", function (e) { e.stopPropagation(); openCard(k); });
        G._marker = new ml.Marker({ element: tag, anchor: "bottom", offset: [0, -6] }).setLngLat(G.labelAt).addTo(map);
        G._names = (G.names || []).map(function (n) {
          const e = el("div", "marco-nome" + (n.k ? " marco-nome-" + n.k : ""), n.t);
          return new ml.Marker({ element: e, anchor: "bottom" }).setLngLat(n.ll).addTo(map);
        });
      });
      meta.planeCount = res[1].length / 12;
      gl.useProgram(prog);
      bufPlane = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufPlane); gl.bufferData(gl.ARRAY_BUFFER, res[1], gl.STATIC_DRAW);
      ready = true;
      updateTags();
      updatePlane();
      window.__FOZ_MARCOS__ = { open: openCard, close: closeCard, meta: meta, layer: layer };
      map.triggerRepaint();
    }).catch(function (e) { console.warn("marcos-3d:", e); });
    const before = map.getLayer("footprints-flat") ? "footprints-flat" : undefined;
    map.addLayer(layer, before);
    map.on("zoom", updateTags);
    map.on("click", function (e) {
      if (!ready || map.getZoom() < 12.5) return;
      const p = [e.lngLat.lng, e.lngLat.lat];
      Object.keys(meta.groups).forEach(function (k) {
        const G = meta.groups[k];
        if (G.hit && pointInPoly(p, G.hit)) openCard(k);
      });
    });
  }
  function updateTags() {
    if (!meta) return;
    const z = map.getZoom();
    Object.keys(meta.groups).forEach(function (k) {
      const e = meta.groups[k]._marker && meta.groups[k]._marker.getElement();
      if (e) e.classList.toggle("hide", z < 11.0);
      (meta.groups[k]._names || []).forEach(function (mk) { mk.getElement().classList.toggle("hide", z < 16.3); });
    });
  }

  function boot() {
    const sim = window.__FOZ_CITY_SIM__;
    if (!sim || !sim.map || !sim.ready || !window.maplibregl) { setTimeout(boot, 300); return; }
    const m = sim.map;
    if (!m.getLayer("footprints-flat") && !m.isStyleLoaded()) { setTimeout(boot, 400); return; }
    try { install(m); } catch (e) { console.warn("marcos-3d:", e); }
  }
  boot();
})();
