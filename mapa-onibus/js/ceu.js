/* Céu, névoa do horizonte, nuvens e estrelas (código próprio, sem textura e sem arquivo extra).
   1) Céu nativo do MapLibre 4.7 (map.setSky): degradê céu -> horizonte que acompanha o dia, o entardecer,
      a noite (__FOZ_NIGHT__.phase) e o tempo (__FOZ_CLIMA__.mode). Custo: 0 KB, já vem no maplibre-gl.js.
   2) Névoa do horizonte: uma passada de tela cheia logo antes dos rótulos. Escurece/clareia em direção à cor
      do horizonte só perto da linha do horizonte (mesma conta que o MapLibre usa para o céu), mais forte
      no voo do avião. Os prédios e árvores longe "somem" no ar, em vez de terminar num corte seco.
   3) Nuvens (ruído procedural que anda com o vento e gira com a câmera) e estrelas à noite, só na faixa de
      céu acima do horizonte e só onde nada foi desenhado (profundidade = 1), então prédios altos ficam na frente.
   Desligar: ?ceu=0 (tudo) ou ?nevoa=0 (só a névoa). */
(function () {
  'use strict';
  if (/[?&]ceu=0\b/.test(location.search)) return;
  const SEM_NEVOA = /[?&]nevoa=0\b/.test(location.search);
  let map = null, ultimaChave = '', pend = false;
  const S = { ceu: null, nevoa: 0 };
  window.__CEU__ = S;

  function hex(c) { return [parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255]; }
  function mix(a, b, t) { return a.map((v, i) => v + (b[i] - v) * t); }
  function toHex(c) { return '#' + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join(''); }
  const DIA = { ceu: hex('#5fa8e6'), hor: hex('#d9ebf6') };
  const ENT = { ceu: hex('#55709e'), hor: hex('#f4ae72') };
  const NOI = { ceu: hex('#08112b'), hor: hex('#26365e') };
  const NUB = { ceu: hex('#8c9aa8'), hor: hex('#ccd3d9') };
  function fase() { const n = window.__FOZ_NIGHT__; return n && typeof n.phase === 'number' && n.phase > 0 ? Math.min(1, n.phase) : 0; }
  function clima() { const c = window.__FOZ_CLIMA__; return (c && c.mode) || 'sol'; }
  function voando() { const v = window.__VOO__; return !!(v && v.ativo); }

  /* cores do momento: dia -> entardecer (fase ~0,4) -> noite (fase 1); tempo fechado puxa para o cinza */
  function cores() {
    const p = fase();
    let ceu, hor;
    if (p < 0.4) { const t = p / 0.4; ceu = mix(DIA.ceu, ENT.ceu, t); hor = mix(DIA.hor, ENT.hor, t); }
    else { const t = Math.min(1, (p - 0.4) / 0.6); ceu = mix(ENT.ceu, NOI.ceu, t); hor = mix(ENT.hor, NOI.hor, t); }
    const m = clima(), cinza = m === 'tempestade' ? 0.75 : m === 'chuva' ? 0.6 : m === 'nublado' ? 0.4 : m === 'neblina' ? 0.55 : 0;
    if (cinza) { const k = cinza * (1 - 0.7 * p); ceu = mix(ceu, mix(NUB.ceu, NOI.ceu, p), k); hor = mix(hor, mix(NUB.hor, NOI.hor, p), k); }
    return { ceu, hor, p, m };
  }

  function aplicaCeu() {
    if (!map) return;
    const c = cores();
    const chave = toHex(c.ceu) + toHex(c.hor);
    if (chave === ultimaChave) return;
    ultimaChave = chave;
    try {
      map.setSky({ 'sky-color': toHex(c.ceu), 'horizon-color': toHex(c.hor), 'sky-horizon-blend': 0.6, 'fog-color': toHex(c.hor), 'horizon-fog-blend': 0.5, 'fog-ground-blend': 0.6, 'atmosphere-blend': 0 });
      S.ceu = chave;
    } catch (e) { console.warn('ceu', e); }
  }

  const VS = 'attribute vec2 a_p;void main(){gl_Position=vec4(a_p,1.0,1.0);}';
  // névoa: sobe de 0 (longe do horizonte, perto da câmera) até u_forca na linha do horizonte;
  // um segundo termo, bem estreito, apaga a quina dura onde o chão termina e começa o céu
  const FS_NEVOA = 'precision mediump float;uniform float u_hor;uniform float u_faixa;uniform float u_forca;uniform vec3 u_cor;' +
    'void main(){float d=u_hor-gl_FragCoord.y;if(d<0.0)discard;float a=min(0.95,u_forca*exp(-d/u_faixa)+0.38*exp(-d/(u_faixa*0.18)));if(a<0.004)discard;gl_FragColor=vec4(u_cor*a,a);}';
  // nuvens + estrelas: só acima do horizonte; posição no céu = tela + rumo da câmera (giram junto)
  const FS_CEU = 'precision mediump float;uniform float u_hor;uniform vec2 u_tela;uniform float u_rumo;uniform float u_t;uniform float u_noite;uniform float u_nuv;uniform vec3 u_cn;' +
    'float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}' +
    'float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}' +
    'float fbm(vec2 p){float v=0.0,a=0.5;for(int k=0;k<4;k++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=0.5;}return v;}' +
    'void main(){float y=gl_FragCoord.y-u_hor;if(y<=0.0)discard;float alt=y/u_tela.y;' +
    'vec2 q=vec2(gl_FragCoord.x/u_tela.y+u_rumo*2.2,alt);' +
    // perspectiva: perto do horizonte as nuvens ficam achatadas e menores
    'vec2 c=vec2(q.x*(1.2+3.0*alt)/(0.25+alt),1.0/(0.06+alt))*0.9+vec2(u_t*0.012,0.0);' +
    'float d=fbm(c*0.9);float cob=smoothstep(0.62-0.32*u_nuv,0.92-0.2*u_nuv,d)*smoothstep(0.0,0.06,alt);' +
    'vec3 cor=mix(vec3(1.0,0.99,0.97),vec3(0.80,0.82,0.86),smoothstep(0.55,0.95,d));cor=mix(cor,u_cn,u_noite*0.85);' +
    'float a=cob*(0.85-0.45*u_noite);' +
    'vec2 g=floor(vec2(gl_FragCoord.x+u_rumo*u_tela.y*4.4,y)/2.5);float s=h(g);' +
    'float st=step(0.9965,s)*u_noite*smoothstep(0.03,0.2,alt)*(0.55+0.45*sin(u_t*2.0+s*80.0))*(1.0-cob);' +
    'vec3 o=cor*a+vec3(st);float oa=max(a,st);if(oa<0.004)discard;gl_FragColor=vec4(o,oa);}';

  function camada() {
    let gl, pN, pC, buf; const lN = {}, lC = {};
    const t0 = performance.now();
    function prog(fs, L, nomes) {
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      gl.bindAttribLocation(p, 0, 'a_p'); gl.linkProgram(p);
      nomes.forEach((k) => { L[k] = gl.getUniformLocation(p, k); });
      return p;
    }
    return {
      id: 'ceu-nevoa', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        pN = prog(FS_NEVOA, lN, ['u_hor', 'u_faixa', 'u_forca', 'u_cor']);
        pC = prog(FS_CEU, lC, ['u_hor', 'u_tela', 'u_rumo', 'u_t', 'u_noite', 'u_nuv', 'u_cn']);
        buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      },
      render() {
        const tr = map.transform, pr = map.getPixelRatio ? map.getPixelRatio() : (window.devicePixelRatio || 1);
        const H = gl.drawingBufferHeight, W = gl.drawingBufferWidth;
        const hor = (tr.height / 2 + tr.getHorizon()) * pr;      // mesma linha do céu do MapLibre (px de baixo)
        if (hor < -H * 0.5 || hor > H * 1.6) return;               // horizonte bem fora da tela: nada a fazer
        const c = cores(), voo = voando();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
        // 3) nuvens e estrelas: só onde o fundo ficou vazio (profundidade 1)
        if (hor < H) {
          gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
          gl.useProgram(pC);
          gl.uniform1f(lC.u_hor, hor); gl.uniform2f(lC.u_tela, W, H); gl.uniform1f(lC.u_rumo, map.getBearing() / 360);
          gl.uniform1f(lC.u_t, (performance.now() - t0) / 1000); gl.uniform1f(lC.u_noite, c.p);
          gl.uniform1f(lC.u_nuv, c.m === 'tempestade' ? 1 : c.m === 'chuva' ? 0.85 : c.m === 'nublado' ? 0.7 : c.m === 'neblina' ? 0.5 : 0.15);
          gl.uniform3fv(lC.u_cn, mix(c.ceu, c.hor, 0.35));
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        // 2) névoa por cima do que já foi desenhado, sem teste de profundidade
        if (!SEM_NEVOA) {
          gl.disable(gl.DEPTH_TEST);
          const neb = c.m === 'neblina' ? 1.6 : c.m === 'chuva' || c.m === 'tempestade' ? 1.3 : 1;
          const forca = Math.min(0.9, (voo ? 0.62 : 0.4) * neb);
          const faixa = (voo ? 0.16 : 0.1) * H * neb;
          gl.useProgram(pN);
          gl.uniform1f(lN.u_hor, hor); gl.uniform1f(lN.u_faixa, faixa); gl.uniform1f(lN.u_forca, forca);
          gl.uniform3fv(lN.u_cor, c.hor);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          S.nevoa = forca;
        }
        gl.depthMask(true); gl.disable(gl.BLEND);
        // nuvens andando / estrelas piscando: no máximo ~8 quadros/s fora do voo (o voo já redesenha sempre)
        if (!voo && !pend && hor < H) { pend = true; setTimeout(() => { pend = false; map.triggerRepaint(); }, 125); }
      }
    };
  }

  function primeiroSimbolo() {
    const ls = map.getStyle().layers;
    for (const l of ls) if (l.type === 'symbol') return l.id;
    return undefined;
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map)) { setTimeout(boot, 200); return; }
    if (map) return;
    map = s.map;
    aplicaCeu();
    try { map.addLayer(camada(), primeiroSimbolo()); } catch (e) { console.warn('ceu', e); }
    setInterval(aplicaCeu, 1500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
