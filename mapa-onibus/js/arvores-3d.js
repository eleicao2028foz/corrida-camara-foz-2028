/* Árvores 3D com profundidade de verdade (camada custom do MapLibre).
   Antes: a camada de símbolos "veg-trees" desenhava as árvores como adesivos por cima de TUDO
   (símbolo não usa o buffer de profundidade), então a copa aparecia na frente de prédios,
   passava por cima de fachadas e boiava no céu. Agora cada árvore é um cartaz vertical no espaço 3D,
   testado contra o depth buffer dos prédios (fill-extrusion e modelos 3D): fica atrás do prédio
   quando está atrás, e na frente quando está na frente.
   - Mesmos dados (fonte "vegetation"), mesmos sprites (retro-tree-N), mesmo filtro civico (within).
   - Uma chamada instanciada (16 bytes por árvore). Sem tarefa por quadro além do desenho.
   - A camada de símbolos "veg-trees" continua no estilo (âncora de ordem, filtros do civic e opacidade
     da noite), só não é mais desenhada: o zoom dela vai para 24 e o worker nem monta os símbolos.
   - Respeita o liga/desliga do modo (visibilidade de "veg-trees"), que o voo também usa. */
(function () {
  'use strict';
  const ID = 'arvores-3d';
  const ALTURA_BUSH_M = 4.6;         // altura da CÉLULA do arbusto (o desenho ocupa ~metade: arbusto de ~2 m)
  const VOO_RAIO_MIN = 1300, VOO_RAIO_MAX = 3800, VOO_MAX_CEL = 70;   // voo: raio das árvores cresce com a altitude
  const ALTURA_M = 15;               // altura média de uma árvore (x escala do dado, ~0,85 a 1,3): parecida com o tamanho que o adesivo tinha em zoom 17
  const LOD_M = 650;                 // além disso (escala com o zoom) a árvore vira impostor simples: sem sombra nem borda suave
  const COLS = 8, CW = 96, CH = 128; // célula do atlas = tamanho do sprite (48x64 @2x)
  const ANCORA = [-54.55, -25.52];   // origem local (precisão de float32)
  const DEG = Math.PI / 180;
  const S = { arvores: 0, ms: 0, atlas: 0, civic: 0 };
  window.__ARVORES3D__ = S;
  let map = null;
  const semVoo = /[?&]arvoresvoo=0\b/.test(location.search);   // teste: desliga as árvores do voo daqui

  /* ---- filtro civico: pontos dentro de polígonos "within" do filtro de veg-trees ---- */
  function achaWithin(f, out) {
    if (!Array.isArray(f)) return;
    if (f[0] === 'within' && f[1] && f[1].coordinates) {
      const c = f[1].type === 'Polygon' ? [f[1].coordinates] : f[1].coordinates;
      c.forEach((poly) => out.push(poly));
      return;
    }
    f.forEach((x) => achaWithin(x, out));
  }
  function dentroDoAnel(x, y, ring) {
    let d = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d;
    }
    return d;
  }
  function criaExclusao() {
    const polys = [];
    try { achaWithin(map.getFilter('veg-trees'), polys); } catch (e) { /* sem filtro */ }
    const box = polys.map((p) => {
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
      p[0].forEach((q) => { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; });
      return [a, b, c, d];
    });
    S.civic = polys.length;
    return (x, y) => {
      for (let i = 0; i < polys.length; i++) {
        const b = box[i];
        if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
        if (dentroDoAnel(x, y, polys[i][0]) && !polys[i].slice(1).some((r) => dentroDoAnel(x, y, r))) return true;
      }
      return false;
    };
  }

  function camada() {
    let gl, prog1, prog2, prog3, vao, bufQ, bufI, tex, origem = null;
    let dadosRef = null, faltaArb = true, nInst = 0, nomes = [], atlasN = -1, ultimaTentativa = 0, filtroTxt = null, ultimoFiltro = 0, rows = 3;
    const loc1 = {}, loc2 = {}, loc3 = {};

    const HASH = 'float hh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}';
    // cada árvore: espelho (50%), tom próprio (±8% de brilho, leve deriva de matiz) e altura +-10%
    // LOD: longe do centro da vista (> u_lod m) a árvore vira impostor simples: sem sombra e sem a passada da borda suave
    const VS = 'attribute vec2 a_q;attribute vec4 a_i;uniform mat4 u_matrix;uniform vec2 u_dir;uniform float u_rows;uniform vec3 u_cen;uniform float u_lod;varying vec2 v_uv;varying vec3 v_tint;varying float v_far;' + HASH +
      'void main(){v_far=step(u_lod,distance(a_i.xy,u_cen.xy));float hr=hh(a_i.xy),hq=fract(hr*7.31);float h=a_i.z*(0.92+0.16*hq),w=h*0.75;float qx=hr>0.5?-a_q.x:a_q.x;' +
      'v_tint=vec3(0.92+0.16*hq,0.94+0.12*fract(hr*3.7),0.92+0.14*fract(hr*11.3));' +
      'vec3 p=vec3(a_i.x+u_dir.x*a_q.x*w,a_i.y+u_dir.y*a_q.x*w,a_q.y*h);' +
      'vec2 l=vec2(qx+0.5,1.0-a_q.y);l=mix(vec2(0.5/' + CW + '.0,0.5/' + CH + '.0),vec2(1.0-0.5/' + CW + '.0,1.0-0.5/' + CH + '.0),l);' +
      'float c=mod(a_i.w,' + COLS + '.0),r=floor(a_i.w/' + COLS + '.0);v_uv=vec2(c+l.x,r+l.y)/vec2(' + COLS + '.0,u_rows);' +
      'gl_Position=u_matrix*vec4(p,1.0);if(u_cen.z>0.5&&v_far>0.5)gl_Position=vec4(0.0,0.0,2.0,1.0);}';
    // passo 1: miolo opaco, escreve profundidade. passo 2: borda suave, mistura sem escrever profundidade.
    const FS1 = 'precision mediump float;varying vec2 v_uv;varying vec3 v_tint;varying float v_far;uniform sampler2D u_tex;uniform float u_luz;' +
      'void main(){vec4 c=texture2D(u_tex,v_uv);if(c.a<mix(0.8,0.45,v_far))discard;gl_FragColor=vec4(c.rgb/c.a*v_tint*u_luz,1.0);}';
    const FS2 = 'precision mediump float;varying vec2 v_uv;varying vec3 v_tint;uniform sampler2D u_tex;uniform float u_luz;' +
      'void main(){vec4 c=texture2D(u_tex,v_uv);if(c.a>=0.8||c.a<0.03)discard;gl_FragColor=vec4(c.rgb*v_tint*u_luz,c.a);}';
    // sombra: elipse escura no chão, deslocada para longe do sol (luz vem de oeste/norte), só alfa
    const VSS = 'attribute vec2 a_q;attribute vec4 a_i;uniform mat4 u_matrix;uniform vec2 u_dir;uniform float u_rows;uniform vec3 u_cen;uniform float u_lod;varying vec2 v_e;' + HASH +
      'void main(){float r2=fract(hh(a_i.xy)*7.31);float h=a_i.z*(0.92+0.16*r2);vec2 e=vec2(a_q.x*2.0,a_q.y*2.0-1.0);v_e=e;' +
      'gl_Position=u_matrix*vec4(a_i.x+0.22*h+e.x*0.36*h,a_i.y+0.12*h+e.y*0.2*h,0.04,1.0);if(distance(a_i.xy,u_cen.xy)>u_lod)gl_Position=vec4(0.0,0.0,2.0,1.0);}';
    const FSS = 'precision mediump float;varying vec2 v_e;uniform float u_luz;' +
      'void main(){float d=length(v_e);if(d>1.0)discard;float a=0.34*(1.0-smoothstep(0.35,1.0,d))*u_luz;gl_FragColor=vec4(0.04,0.09,0.03,1.0)*a;}';

    function programa(fs, loc, vs) {
      const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, vs || VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.bindAttribLocation(p, 0, 'a_q'); gl.bindAttribLocation(p, 1, 'a_i');
      gl.linkProgram(p);
      ['u_matrix', 'u_dir', 'u_rows', 'u_tex', 'u_luz', 'u_cen', 'u_lod'].forEach((k) => { loc[k] = gl.getUniformLocation(p, k); });
      return p;
    }

    /* espécies extras desenhadas no mesmo estilo dos sprites do mapa (sem arquivo, sem licença):
       sibipiruna = copa larga em guarda-chuva com tronco ramificado e flores amarelas. */
    function desenhaSibipiruna(variante) {
      const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d');
      g.scale(1.5, 1.6);
      const el = (x, y, rx, ry, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
      const blob = (x, y, r, col) => { el(x, y, r, r * 0.62, '#284e35'); el(x - 1, y - 1.5, r * 0.94, r * 0.55, col); el(x - r * 0.25, y - r * 0.28, r * 0.55, r * 0.3, '#b6cd7142'); };
      const poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); };
      poly([[30, 74], [34, 74], [33, 46], [31, 46]], '#6b5238');                 // tronco
      poly([[32, 48], [33, 48], [18, 34], [16, 36]], '#6b5238'); poly([[32, 48], [34, 48], [47, 33], [49, 35]], '#6b5238');   // galhos
      const cor = variante ? '#6f9a45' : '#4a7c3d';
      [[10, 36, 11], [22, 29, 14], [34, 25, 15], [47, 29, 14], [56, 36, 10], [32, 36, 17]].forEach((b) => blob(b[0], b[1], b[2], cor));
      for (let j = 0; j < (variante ? 26 : 12); j++) { const x = 8 + (j * 19 + variante * 5) % 50, y = 20 + (j * 13) % 22; g.fillStyle = '#f2cf3fcc'; g.fillRect(x, y, 2.2, 1.8); }
      return g.getImageData(0, 0, CW, CH);
    }
    /* ipê (roxo e amarelo, copa florida arredondada) e araucária (tronco alto e copa em taça, em andares) */
    function desenhaIpe(cor) {
      const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d');
      g.scale(1.5, 1.6);
      const el = (x, y, rx, ry, col) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); };
      const poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); };
      poly([[30, 74], [34, 74], [33.5, 44], [30.5, 44]], '#5d4632');
      poly([[31, 50], [32.5, 50], [22, 36], [20, 38]], '#5d4632'); poly([[32, 48], [34, 48], [44, 34], [46, 36]], '#5d4632');
      const [esc, med, cla] = cor === 'roxo' ? ['#8a3f7e', '#c75aa8', '#efa3d6'] : ['#b88a12', '#e8b923', '#ffe27a'];
      const bl = (x, y, r) => { el(x, y + 1, r, r * 0.8, esc); el(x - 1, y - 0.5, r * 0.9, r * 0.72, med); el(x - r * 0.3, y - r * 0.3, r * 0.45, r * 0.32, cla); };
      [[18, 34, 10], [44, 34, 10], [24, 26, 12], [40, 26, 12], [32, 20, 12], [32, 32, 13]].forEach((b) => bl(b[0], b[1], b[2]));
      for (let j = 0; j < 22; j++) { g.fillStyle = cla + 'cc'; g.fillRect(12 + (j * 17) % 40, 14 + (j * 11) % 26, 1.8, 1.6); }
      for (let j = 0; j < 6; j++) { g.fillStyle = '#4f7a3a99'; g.fillRect(14 + (j * 23) % 36, 24 + (j * 7) % 16, 3, 2); }
      return g.getImageData(0, 0, CW, CH);
    }
    function desenhaAraucaria() {
      const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d');
      g.scale(1.5, 1.6);
      const poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.fill(); };
      poly([[31, 76], [33, 76], [32.6, 14], [31.4, 14]], '#6a5440');
      // andares da copa: galhos que sobem nas pontas (taça), verde-escuro
      const andar = (y, w, t) => {
        poly([[32 - w, y - 3], [32 - w + 3, y + 1], [32, y + 2 + t], [32 + w - 3, y + 1], [32 + w, y - 3], [32 + w - 2, y + 3.5], [32, y + 5 + t], [32 - w + 2, y + 3.5]], '#1f4a2e');
        poly([[32 - w, y - 3], [32 - w + 2.5, y - 0.5], [32, y + 1 + t], [32 + w - 2.5, y - 0.5], [32 + w, y - 3], [32 + w - 1, y], [32, y + 2.5 + t], [32 - w + 1, y]], '#356b3f');
      };
      andar(12, 25, 1.5); andar(17, 22, 1); andar(22, 17, 0.5); andar(27, 11, 0);
      return g.getImageData(0, 0, CW, CH);
    }
    function montaAtlas() {
      const achados = [];
      for (let i = 0; i < 64; i++) { const nm = 'retro-tree-' + i; if (map.style.getImage(nm)) achados.push(nm); }
      if (!achados.length) return false;
      const extras = { 'extra-sibipiruna-0': desenhaSibipiruna(0), 'extra-sibipiruna-1': desenhaSibipiruna(1), 'extra-ipe-roxo': desenhaIpe('roxo'), 'extra-ipe-amarelo': desenhaIpe('amarelo'), 'extra-araucaria': desenhaAraucaria() };
      // arbustos (bush-wide/bush-small, 48x48): entram por último, ampliados 2x e encostados no pé da célula
      const arbustos = ['bush-wide', 'bush-small'].filter((nm) => map.style.getImage(nm));
      faltaArb = arbustos.length < 2;
      nomes = achados.concat(Object.keys(extras), arbustos); rows = Math.ceil(nomes.length / COLS);
      const W = COLS * CW, px = new Uint8Array(W * rows * CH * 4);
      nomes.forEach((nm, i) => {
        const im = extras[nm] ? { data: extras[nm] } : map.style.getImage(nm), d = im.data, cx = (i % COLS) * CW, cy = Math.floor(i / COLS) * CH, w = Math.min(CW, d.width), h = Math.min(CH, d.height);
        if (arbustos.includes(nm)) {
          const e = Math.max(1, Math.floor(Math.min(CW / d.width, CH / d.height))), ox = cx + ((CW - d.width * e) >> 1), oy = cy + CH - d.height * e;
          for (let y = 0; y < d.height * e; y++) for (let x = 0; x < d.width * e; x++) {
            const a = (Math.floor(y / e) * d.width + Math.floor(x / e)) * 4, b = ((oy + y) * W + ox + x) * 4, al = d.data[a + 3] / 255;
            px[b] = d.data[a] * al; px[b + 1] = d.data[a + 1] * al; px[b + 2] = d.data[a + 2] * al; px[b + 3] = d.data[a + 3];
          }
          return;
        }
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const a = (y * d.width + x) * 4, b = ((cy + y) * W + cx + x) * 4, al = d.data[a + 3] / 255;
          // sombra pintada na base do sprite (elipse vertical): sai, agora a sombra é no chão
          if (!extras[nm] && y > 108 && d.data[a + 3] < 90) { px[b] = px[b + 1] = px[b + 2] = px[b + 3] = 0; continue; }
          px[b] = d.data[a] * al; px[b + 1] = d.data[a + 1] * al; px[b + 2] = d.data[a + 2] * al; px[b + 3] = d.data[a + 3];   // pré-multiplicado
        }
      });
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, rows * CH, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.generateMipmap(gl.TEXTURE_2D);   // as células (96x128) alinham até o nível 5: sem vazar entre sprites
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      atlasN = nomes.length; S.atlas = atlasN;
      return true;
    }

    // espécie final de uma árvore (sibipiruna, ipês, araucária), estável pela posição. Devolve [índice no atlas, fator de altura]
    function escolhe(idxOf, icon, lon, lat) {
      let k = idxOf[icon]; if (k === undefined) return null;
      // copas largas (retro-tree-1/3/8/10): parte vira sibipiruna, escolhida pela posição (estável)
      if ((icon === 'retro-tree-1' || icon === 'retro-tree-8' || icon === 'retro-tree-10' || icon === 'retro-tree-3') && idxOf['extra-sibipiruna-0'] !== undefined) {
        const hv = Math.abs(Math.sin(lon * 91823.7 + lat * 12379.3) * 43758.5453) % 1;
        if (hv < 0.22) k = idxOf['extra-sibipiruna-' + (hv < 0.11 ? 0 : 1)];
      }
      // espécies locais: ~9% ipês (roxo e amarelo) e ~3% araucárias (mais altas), também pela posição
      let alto = 1;
      if (idxOf['extra-ipe-roxo'] !== undefined && k < idxOf['extra-sibipiruna-0']) {
        const hw = Math.abs(Math.sin(lon * 37711.3 + lat * 91121.9) * 24634.6345) % 1;
        if (hw < 0.05) k = idxOf['extra-ipe-roxo'];
        else if (hw < 0.09) k = idxOf['extra-ipe-amarelo'];
        else if (hw < 0.12) { k = idxOf['extra-araucaria']; alto = 1.45; }
      }
      return [k, alto];
    }

    /* ---- voo: árvores em volta do avião, sem depender da fonte "vegetation" (que só enche com zoom >= 14,2,
       por isso as árvores sumiam acima de ~400 m). Células data/veg/*.gz em volta do ponto à frente do avião,
       raio que cresce com a altitude; descompactadas e convertidas no worker de fundo (js/decod.js). ---- */
    const vooCel = new Map();          // chave -> {inst: Float32Array (4 por árvore), n} | null (falhou) | 'carregando'
    let vooChaves = '', vooUlt = 0, vooN = 0, vooAtivoAntes = false;
    function vooLigado() { const V = window.__VOO__; return !!(V && V.ativo); }
    function celulaVoo(k) {
      if (vooCel.has(k)) return;
      vooCel.set(k, 'carregando');
      const url = new URL('data/veg/' + k + '.gz', location.href).href, D = window.__DECOD__;
      const pronto = (r) => {
        const idxOf = {}; nomes.forEach((nm, i) => { idxOf[nm] = i; });
        const excl = criaExclusao(), tab = r.nomes.map((nm) => idxOf[nm]);
        const inst = new Float32Array((r.dados.length / 5) * 4); let n = 0;
        for (let i = 0; i < r.dados.length / 5; i++) {
          const o = i * 5, lon = r.ll[i * 2], lat = r.ll[i * 2 + 1];
          if (excl(lon, lat)) continue;
          let k2, h;
          if (r.dados[o + 4] > 0.5) { k2 = tab[r.dados[o + 3]]; if (k2 === undefined) continue; h = ALTURA_BUSH_M * r.dados[o + 2]; }
          else { const ek = escolhe(idxOf, r.nomes[r.dados[o + 3]], lon, lat); if (!ek) continue; k2 = ek[0]; h = ALTURA_M * r.dados[o + 2] * ek[1]; }
          const b = n * 4; inst[b] = r.dados[o]; inst[b + 1] = r.dados[o + 1]; inst[b + 2] = h; inst[b + 3] = k2; n++;
        }
        vooCel.set(k, { inst: inst.subarray(0, n * 4), n }); vooChaves = ''; map.triggerRepaint();
      };
      const p = D ? D.pede({ tipo: 'veg', url, ancora: ANCORA })
        : fetch(url).then((x) => { if (!x.ok) throw Error(url); return new Response(x.body.pipeThrough(new DecompressionStream('gzip'))).json(); }).then(converteNaThread);
      p.then(pronto, () => vooCel.set(k, null));
    }
    // sem worker: mesma conversão na thread principal
    function converteNaThread(fs) {
      const nm = [], ix = new Map(), dados = [], ll = [];
      const o0 = window.maplibregl.MercatorCoordinate.fromLngLat(ANCORA, 0), u = o0.meterInMercatorCoordinateUnits();
      for (const f of fs) {
        const p = f.properties; if (!p || !f.geometry || (p.kind !== 'tree' && p.kind !== 'bush')) continue;
        let k = ix.get(p.icon); if (k === undefined) { k = nm.length; nm.push(p.icon); ix.set(p.icon, k); }
        const c = f.geometry.coordinates, m = window.maplibregl.MercatorCoordinate.fromLngLat(c, 0);
        dados.push((m.x - o0.x) / u, (m.y - o0.y) / u, p.scale || 1, k, p.kind === 'bush' ? 1 : 0); ll.push(c[0], c[1]);
      }
      return { dados: new Float32Array(dados), ll: new Float64Array(ll), nomes: nm };
    }
    function vooAtualiza(agora) {
      const V = window.__VOO__, s = V && V.estado && V.estado(); if (!s) return;
      if (agora - vooUlt > 700) {
        vooUlt = agora;
        const alt = Math.max(0, s.alt || 0), raio = Math.min(VOO_RAIO_MAX, VOO_RAIO_MIN + alt * 5);
        const adiante = Math.min(2000, 200 + alt * 2.5), h = (s.rumo || 0) * DEG;
        const mx = 111320 * Math.cos(s.lat * DEG), MY = 110574;
        const fx = s.lon + Math.sin(h) * adiante / mx, fy = s.lat + Math.cos(h) * adiante / MY;
        const K = (typeof VEG_KEYS !== 'undefined') ? VEG_KEYS : null;   // índice das células (app-usuario.js)
        const r = Math.ceil(raio / 1000) + 1, c0 = Math.floor(fx * 100), r0 = Math.floor(fy * 100), quer = [];
        for (let i = c0 - r; i <= c0 + r; i++) for (let j = r0 - r; j <= r0 + r; j++) {
          const k = i + ',' + j; if (K && !K.has(k)) continue;
          const d = Math.hypot(((i + 0.5) / 100 - fx) * mx, ((j + 0.5) / 100 - fy) * MY);
          if (d < raio + 750) quer.push([d, k]);
        }
        quer.sort((a, b) => a[0] - b[0]);
        const ks = quer.slice(0, VOO_MAX_CEL).map((q) => q[1]);
        ks.slice(0, 12).forEach(celulaVoo); ks.forEach(celulaVoo);   // as mais perto entram primeiro na fila
        const prontas = ks.filter((k) => { const c = vooCel.get(k); return c && c !== 'carregando'; });
        const chave = prontas.join('|');
        if (chave !== vooChaves) {
          vooChaves = chave;
          let tot = 0; prontas.forEach((k) => { tot += vooCel.get(k).n; });
          const buf = new Float32Array(tot * 4); let o = 0;
          prontas.forEach((k) => { const c = vooCel.get(k); buf.set(c.inst, o); o += c.inst.length; });
          if (!origem) origem = window.maplibregl.MercatorCoordinate.fromLngLat(ANCORA, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, bufI); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
          vooN = tot; S.voo = { celulas: prontas.length, arvores: tot, raio: Math.round(raio) };
        }
        // memória: esquece células bem longe
        if (vooCel.size > VOO_MAX_CEL * 2) for (const k of [...vooCel.keys()]) if (!ks.includes(k) && vooCel.get(k) !== 'carregando') vooCel.delete(k);
      }
    }

    function reconstroi(d) {
      const t0 = performance.now();
      const excl = criaExclusao();
      const idxOf = {}; nomes.forEach((n, i) => { idxOf[n] = i; });
      const mc0 = window.maplibregl.MercatorCoordinate.fromLngLat(ANCORA, 0), u = mc0.meterInMercatorCoordinateUnits();
      origem = mc0;
      const fs = (d && d.features) || [], tmp = new Float32Array(fs.length * 4);
      let n = 0;
      const MC = window.maplibregl.MercatorCoordinate;
      for (const f of fs) {
        const p = f.properties; if (!p || !f.geometry) continue;
        if (p.kind === 'bush') {
          // arbusto: cartaz baixo com profundidade (antes era símbolo e aparecia por cima dos prédios)
          const kb = idxOf[p.icon]; if (kb === undefined) continue;
          const cb = f.geometry.coordinates; if (excl(cb[0], cb[1])) continue;
          const mb = MC.fromLngLat([cb[0], cb[1]], 0), bb = n * 4;
          tmp[bb] = (mb.x - origem.x) / u; tmp[bb + 1] = (mb.y - origem.y) / u; tmp[bb + 2] = ALTURA_BUSH_M * (p.scale || 1); tmp[bb + 3] = kb;
          n++; continue;
        }
        if (p.kind !== 'tree') continue;
        const c = f.geometry.coordinates; if (excl(c[0], c[1])) continue;
        const ek = escolhe(idxOf, p.icon, c[0], c[1]); if (!ek) continue;
        const k = ek[0], alto = ek[1];
        const m = MC.fromLngLat([c[0], c[1]], 0), b = n * 4;
        tmp[b] = (m.x - origem.x) / u; tmp[b + 1] = (m.y - origem.y) / u; tmp[b + 2] = ALTURA_M * (p.scale || 1) * alto; tmp[b + 3] = k;
        n++;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, bufI); gl.bufferData(gl.ARRAY_BUFFER, tmp.subarray(0, n * 4), gl.DYNAMIC_DRAW);
      nInst = n; S.arvores = n; S.ms = Math.round((performance.now() - t0) * 10) / 10;
    }

    function atualizaFiltro() {
      // refaz se o filtro civico mudou (o civic.js aplica depois que o mapa abre)
      const agora = performance.now(); if (agora - ultimoFiltro < 1500) return;
      ultimoFiltro = agora;
      let txt = ''; try { txt = JSON.stringify(map.getFilter('veg-trees')); } catch (e) { /* ignora */ }
      if (filtroTxt !== null && txt !== filtroTxt) dadosRef = null;
      filtroTxt = txt;
    }

    return {
      id: ID, type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        prog1 = programa(FS1, loc1); prog2 = programa(FS2, loc2); prog3 = programa(FSS, loc3, VSS);
        vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        bufQ = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufQ);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-.5, 0, .5, 0, .5, 1, -.5, 0, .5, 1, -.5, 1]), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0); gl.vertexAttribDivisor(0, 0);
        bufI = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bufI);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(1, 1);
        gl.bindVertexArray(null);
        tex = gl.createTexture();
      },
      render(g, matrix) {
        const voo = vooLigado() && !semVoo;
        if (voo !== vooAtivoAntes) { vooAtivoAntes = voo; dadosRef = null; vooChaves = ''; }
        if (!voo && map.getLayoutProperty('veg-trees', 'visibility') === 'none') return;
        const v = map.getSource('vegetation'); const d = v && v._data;
        if (!voo && (!d || !d.features || !d.features.length)) return;
        const agora = performance.now();
        if (atlasN < 0 && agora - ultimaTentativa > 700) { ultimaTentativa = agora; if (montaAtlas()) { dadosRef = null; vooCel.clear(); vooChaves = ''; } }
        if (atlasN < 0) { map.triggerRepaint(); return; }
        // arbustos que carregaram depois do atlas: refaz uma vez
        if (faltaArb && agora - ultimaTentativa > 2000) { ultimaTentativa = agora; if (['bush-wide', 'bush-small'].some((nm) => map.style.getImage(nm) && !nomes.includes(nm))) { if (montaAtlas()) { dadosRef = null; vooCel.clear(); vooChaves = ''; } } }
        atualizaFiltro();
        if (voo) { vooAtualiza(agora); nInst = vooN; }
        else if (d !== dadosRef) { dadosRef = d; reconstroi(d); }
        if (!nInst) return;
        if (!origem) origem = window.maplibregl.MercatorCoordinate.fromLngLat(ANCORA, 0);
        const u = origem.meterInMercatorCoordinateUnits(), P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const b = map.getBearing() * DEG, n = window.__FOZ_NIGHT__, fase = n && typeof n.phase === 'number' ? Math.max(0, Math.min(1, n.phase)) : 0;
        gl.bindVertexArray(vao);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        const cm = window.maplibregl.MercatorCoordinate.fromLngLat(map.getCenter(), 0), cx = (cm.x - origem.x) / u, cy = (cm.y - origem.y) / u;
        const lod = LOD_M * Math.max(1, Math.pow(2, 16.5 - map.getZoom()) * 0.5);
        const uni = (p, L, pula) => { gl.useProgram(p); gl.uniformMatrix4fv(L.u_matrix, false, P); gl.uniform2f(L.u_dir, Math.cos(b), Math.sin(b)); gl.uniform1f(L.u_rows, rows); gl.uniform1i(L.u_tex, 0); gl.uniform1f(L.u_luz, 1 - 0.5 * fase); gl.uniform3f(L.u_cen, cx, cy, pula ? 1 : 0); gl.uniform1f(L.u_lod, lod); };
        // 0) sombra no chão (mistura, sem escrever profundidade)
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); uni(prog3, loc3);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nInst);
        gl.disable(gl.BLEND); gl.depthMask(true); uni(prog1, loc1);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nInst);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); uni(prog2, loc2, true);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nInst);
        gl.depthMask(true); gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
      },
      onRemove() { gl.deleteBuffer(bufQ); gl.deleteBuffer(bufI); gl.deleteTexture(tex); gl.deleteProgram(prog1); gl.deleteProgram(prog2); gl.deleteProgram(prog3); gl.deleteVertexArray(vao); },
      refazer() { dadosRef = null; filtroTxt = null; }
    };
  }

  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && s.map.getLayer('veg-trees') && window.maplibregl)) { setTimeout(boot, 200); return; }
    if (map) return;
    map = s.map;
    try {
      const c = camada();
      map.addLayer(c, 'veg-trees');
      // a camada de símbolos deixa de ser desenhada (zoom fora do alcance: o worker nem monta os símbolos)
      map.setLayerZoomRange('veg-trees', 24, 24);
      // arbustos também passam a ser cartazes com profundidade aqui (o símbolo ficava por cima dos prédios)
      if (map.getLayer('veg-bushes')) map.setLayerZoomRange('veg-bushes', 24, 24);
      S.camada = c;
    } catch (e) { console.warn('arvores-3d', e); map = null; }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
