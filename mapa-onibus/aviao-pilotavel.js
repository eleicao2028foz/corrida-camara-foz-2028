/*  ✈  AVIÃO PILOTÁVEL — kit para colocar em qualquer mapa feito com MapLibre
    ----------------------------------------------------------------------------
    Como instalar (o jeito fácil): coloque este arquivo e o "instalar-aviao.bat" na
    pasta do mapa e dê dois cliques no .bat.  Ou, à mão, coloque esta linha antes de
    </body> no HTML do mapa:   <script src="aviao-pilotavel.js"></script>

    O que vem junto:
      • avião 3D pilotável (sai da pista do Aeroporto IGU), câmera de trás e da cabine,
        teclado (setas, W/S, C, R, Esc) e controle na tela do celular;
      • árvores em 3D durante o voo (não ficam mais na frente dos prédios nem no céu);
      • modo leve no voo (esconde nomes e detalhes pequenos) e chão verde enquanto carrega;
      • carregamento melhor (guarda mais pedaços do mapa na memória e prepara a grama e
        as árvores da cidade com menos detalhe) e tela "Carregando a cidade…";
      • tira o aviãozinho da faixa e o avião que decola sozinho no aeroporto;
      • botão "Pilotar avião" (na barra de baixo, se o mapa tiver; senão, no canto).

    Ajustes opcionais: antes desta linha, coloque por exemplo
      <script>window.AVIAO_CONFIG = { tirarAvioesDaCidade: false, telaCarregando: false };</script>
*/
(function (root) {
  'use strict';
  if (root.__AVIAO_KIT__) return; root.__AVIAO_KIT__ = true;
  const CFG = root.__AVIAO_CFG__ = Object.assign({
    pista: { cabeceira: [-54.479029, -25.602265], fim: [-54.500065, -25.585912] }, // Aeroporto IGU, cabeceira 33
    tamanho: 1.6,
    botao: true,
    telaCarregando: true,
    tirarAvioesDaCidade: true,
    melhorarCarregamento: true,
    fonteArvores: 'vegetation',
    esconderNoVoo: ['street-labels', 'district-labels', 'place-labels', 'place-markers', 'veg-bushes', 'retro-architecture', 'veg-trees', 'sc-arvores']
  }, root.AVIAO_CONFIG || {});

  /* ---------- visual (CSS) ---------- */
  const estilo = document.createElement('style');
  estilo.textContent = "/* Avi\u00e3o pilot\u00e1vel */\nbody.voo-ativo #sec-bar, body.voo-ativo #sc-ficha, body.voo-ativo #sc-passeio{display:none !important}\nbody.voo-ativo{overflow:hidden;background:#cfe3f2}\n#voo-ui{position:fixed;inset:0;z-index:50;pointer-events:none;font-family:system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif}\n#voo-ui[hidden]{display:none}\n#voo-ui .voo-hud{position:absolute;z-index:3;left:14px;top:14px;display:flex;gap:8px;pointer-events:none}\n#voo-ui .voo-hud>div{background:rgba(20,26,34,.78);color:#fff;border-radius:12px;padding:7px 12px 8px;min-width:84px;box-shadow:0 4px 12px rgba(0,0,0,.25)}\n#voo-ui .voo-hud span{display:block;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#9fb3c8}\n#voo-ui .voo-hud b{font:600 24px/1.1 Oswald,system-ui,sans-serif;margin-right:3px}\n#voo-ui .voo-hud i{font-style:normal;font-size:11px;color:#c9d6e2}\n#voo-ui .voo-msg{position:absolute;left:50%;top:84px;z-index:3;transform:translateX(-50%);max-width:min(640px,80vw);background:rgba(255,255,255,.95);color:#1f2a35;\n  border-radius:12px;padding:10px 16px;font-weight:600;font-size:14px;text-align:center;box-shadow:0 6px 18px rgba(0,0,0,.25);opacity:0;transition:opacity .3s}\n#voo-ui .voo-msg.on{opacity:1}\n#voo-ui .voo-msg:empty{display:none}\n#voo-ui .voo-botoes{position:absolute;z-index:3;right:14px;top:14px;display:flex;gap:8px;pointer-events:auto}\n#voo-ui .voo-botoes button{border:0;border-radius:999px;background:rgba(255,255,255,.95);color:#1f2a35;font:700 13px system-ui,sans-serif;padding:9px 14px;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.25)}\n#voo-ui .voo-botoes button[data-a=\"sair\"]{background:#c4513a;color:#fff}\n#voo-ui .voo-ajuda{position:absolute;z-index:3;left:50%;bottom:14px;transform:translateX(-50%);background:rgba(20,26,34,.72);color:#e6edf3;border-radius:999px;padding:8px 16px;font-size:12px;white-space:nowrap}\n#voo-ui .voo-ajuda b{color:#ffd34d}\n#voo-ui .voo-cabine{display:none;position:absolute;inset:0;z-index:1}\n#voo-ui.cabine .voo-cabine{display:block}\n#voo-ui .voo-cabine .moldura{position:absolute;inset:0;width:100%;height:100%}\n#voo-ui .voo-cabine .painel{position:absolute;left:0;right:0;bottom:0;height:24%;min-height:130px;background:linear-gradient(180deg,#2d3238,#1a1d21);\n  border-top:3px solid #3c434b;display:flex;justify-content:center;align-items:center;gap:4%;padding-bottom:34px;box-sizing:border-box}\n#voo-ui .voo-cabine .ins{height:78%;max-height:150px}\n#voo-ui.cabine .voo-ajuda{bottom:6px;background:none}\n#voo-ui .voo-toque{display:none}\n@media (pointer:coarse),(max-width:900px){\n  #voo-ui .voo-toque{display:block}\n  #voo-ui .voo-ajuda{display:none}\n  #voo-ui .voo-hud>div{min-width:64px;padding:5px 9px}\n  #voo-ui .voo-hud b{font-size:18px}\n  #voo-ui .voo-hud .voo-bus{display:none}\n  #voo-ui .voo-botoes{top:66px;right:8px;left:8px;justify-content:flex-end}\n  #voo-ui .voo-botoes button{padding:7px 11px;font-size:12px}\n  #voo-ui .voo-msg{top:112px;font-size:13px}\n}\n#voo-ui .manche{position:absolute;left:22px;bottom:30px;width:150px;height:150px;border-radius:50%;background:rgba(20,26,34,.45);border:2px solid rgba(255,255,255,.6);pointer-events:auto;touch-action:none}\n#voo-ui .manche .bola{position:absolute;left:50%;top:50%;width:62px;height:62px;margin:-31px 0 0 -31px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fff,#c8d2dc);box-shadow:0 4px 10px rgba(0,0,0,.35)}\n#voo-ui .motor{position:absolute;right:22px;bottom:30px;display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:auto}\n#voo-ui .motor button{width:70px;height:70px;border-radius:50%;border:0;background:rgba(255,255,255,.92);font:700 30px system-ui;color:#1f2a35;box-shadow:0 4px 12px rgba(0,0,0,.3);touch-action:none}\n#voo-ui .motor span{color:#fff;font-weight:700;font-size:12px;text-shadow:0 1px 3px #000}\n\n/* no voo, esconde etiquetas soltas (ficavam boiando no c\u00e9u) */\nbody.voo-ativo .maplibregl-marker{display:none !important}\n" + (CFG.tirarAvioesDaCidade ? '\n#foz-aviao-overlay{display:none !important}' : '') +
    '\n#aviao-botao{position:fixed;right:16px;bottom:16px;z-index:40;border:0;border-radius:999px;background:#2f8fd8;color:#fff;font:700 15px system-ui,sans-serif;padding:12px 18px;box-shadow:0 6px 16px rgba(0,0,0,.3);cursor:pointer}' +
    '\nbody.voo-ativo #aviao-botao{display:none}' +
    '\n#aviao-carregando{position:fixed;inset:0;z-index:100;display:grid;place-items:center;background:radial-gradient(circle at 50% 40%,#e8efe0,#c9d8c0);transition:opacity .6s;font-family:system-ui,sans-serif;color:#2a3138;text-align:center}' +
    '\n#aviao-carregando.sai{opacity:0;pointer-events:none}#aviao-carregando b{display:block;font:600 30px/1 Oswald,system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;color:#b5561b}' +
    '\n#aviao-carregando span{display:block;margin:10px 0 16px;font-weight:600;font-size:14px;color:#5a646c}#aviao-carregando i{display:block;width:240px;height:8px;border-radius:4px;background:rgba(255,255,255,.7);overflow:hidden;margin:0 auto;position:relative}' +
    '\n#aviao-carregando i:after{content:"";position:absolute;left:0;top:0;height:100%;width:30%;border-radius:4px;background:#c8702e;animation:aviao-anda 1.2s ease-in-out infinite}@keyframes aviao-anda{0%{transform:translateX(-110%)}100%{transform:translateX(360%)}}' +
    '\nbody.voo-ativo .maplibregl-ctrl{display:none !important}' +
    '\n#voo-ui .voo-botoes{flex-wrap:wrap;justify-content:flex-end}' +
    '\n#voo-ui .voo-botoes button[data-a="pontos"]{background:#1f3d5c;color:#fff}' +
    '\n#voo-ui .voo-botoes button[data-a="pontos"][aria-pressed="true"]{background:#c8702e}' +
    '\n#voo-pontos{display:none;position:absolute;z-index:4;right:14px;top:62px;width:min(320px,calc(100vw - 28px));max-height:min(60vh,420px);overflow:auto;pointer-events:auto;' +
    'background:rgba(20,26,34,.94);color:#e6edf3;border-radius:16px;padding:10px 10px 8px;box-shadow:0 8px 24px rgba(0,0,0,.4)}' +
    '\n#voo-pontos.on{display:block}' +
    '\n#voo-pontos h2{margin:0 0 8px;font:800 15px system-ui,sans-serif}' +
    '\n#voo-pontos button.voo-pt{display:grid;grid-template-columns:26px 1fr;gap:0 8px;width:100%;text-align:left;border:0;cursor:pointer;' +
    'background:transparent;color:inherit;font:inherit;padding:9px 8px;border-radius:10px}' +
    '\n#voo-pontos button.voo-pt:hover,#voo-pontos button.voo-pt:focus-visible{background:rgba(255,255,255,.1);outline:none}' +
    '\n#voo-pontos .voo-pt b{display:block;font:700 13px/1.25 system-ui,sans-serif}' +
    '\n#voo-pontos .voo-pt i{display:block;font-style:normal;font-size:11px;color:#9fb3c8;margin-top:1px}' +
    '\n#voo-pontos .voo-pt-ico{font-size:16px;line-height:1.4}' +
    '\n@media (pointer:coarse),(max-width:900px){#voo-pontos{top:114px;right:8px;left:auto}}';
  (document.head || document.documentElement).appendChild(estilo);

  /* ---------- tela de carregamento ---------- */
  let tela = null;
  if (CFG.telaCarregando && !document.getElementById('carregando')) {
    const poe = () => { if (tela || !document.body) return; tela = document.createElement('div'); tela.id = 'aviao-carregando'; tela.innerHTML = '<div><b>Carregando o mapa…</b><span>preparando a cidade</span><i></i></div>'; document.body.appendChild(tela); };
    if (document.body) poe(); else document.addEventListener('DOMContentLoaded', poe);
  }
  function tiraTela() { if (!tela) return; tela.classList.add('sai'); const t = tela; tela = null; setTimeout(() => t.remove(), 700); }

  /* ======================= avião (voo) ======================= */
/* Avião pilotável — sai da pista do Aeroporto IGU e voa pela cidade.
   Peça separada: funciona em qualquer mapa MapLibre com FozVoo.criar(map).
   Teclado: setas pilotam, W/S acelera/desacelera, C troca a câmera, R recomeça, Esc sai.
   Celular: manche na tela (esquerda) e botões de motor (direita). */
(function (root) {
  'use strict';

  const CFG = root.__AVIAO_CFG__;
  const PISTA = CFG.pista;
  const ESCALA = CFG.tamanho;         // tamanho do avião em relação ao real (fica mais visível)
  const VR = 33;                      // velocidade de decolagem (m/s ≈ 120 km/h)
  const ESTOL = 24;                   // abaixo disso, perde sustentação no ar
  const DEG = Math.PI / 180;

  /* ---------------- modelo 3D ---------------- */
  function malha() {
    const corpo = [], helice = [], sombra = [];
    let alvo = corpo;
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
    function face(pts, cor, centro) {
      const a = pts[0], u = pts[1].map((v, i) => v - a[i]), w = pts[2].map((v, i) => v - a[i]);
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const c = centro || [0, 0, 1.3];
      const m = pts.reduce((acc, q) => acc.map((x, i) => x + q[i] / pts.length), [0, 0, 0]);
      if ((m[0] - c[0]) * n[0] + (m[1] - c[1]) * n[1] + (m[2] - c[2]) * n[2] < 0) n = n.map(x => -x);
      const L = Math.hypot(n[0], n[1], n[2]) || 1; n = n.map(x => x / L);
      const k = rgb(cor);
      for (let i = 1; i < pts.length - 1; i++) [pts[0], pts[i], pts[i + 1]].forEach(q => alvo.push(q[0], q[1], q[2], n[0], n[1], n[2], k[0], k[1], k[2]));
    }
    function caixa(x, y, z, w, l, h, cor) {
      const a = x - w / 2, b = x + w / 2, d = y - l / 2, e = y + l / 2, f = z + h, c = [x, y, z + h / 2];
      face([[a, d, z], [a, e, z], [b, e, z], [b, d, z]], cor, c); face([[a, d, f], [b, d, f], [b, e, f], [a, e, f]], cor, c);
      face([[a, d, z], [b, d, z], [b, d, f], [a, d, f]], cor, c); face([[b, e, z], [a, e, z], [a, e, f], [b, e, f]], cor, c);
      face([[a, e, z], [a, d, z], [a, d, f], [a, e, f]], cor, c); face([[b, d, z], [b, e, z], [b, e, f], [b, d, f]], cor, c);
    }
    // fuselagem: seções (y, largura, altura, centro z)
    const S = [[-4.3, .22, .3, 1.62], [-2.6, .72, .82, 1.38], [-0.6, 1.12, 1.36, 1.18], [1.3, 1.16, 1.3, 1.12], [2.6, .96, .92, 1.02], [3.25, .56, .56, 1.0]];
    const BR = '#f6f4ee', LAR = '#e8742a', VID = '#2d4e63', ESC = '#2a2d31';
    const pontos = s => { const [y, w, h, zc] = s; return [[-w / 2, y, zc - h / 2], [w / 2, y, zc - h / 2], [w / 2, y, zc + h / 2], [-w / 2, y, zc + h / 2]]; };
    for (let i = 0; i < S.length - 1; i++) {
      const A = pontos(S[i]), B = pontos(S[i + 1]);
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        let cor = BR;
        if (k === 2 && i === 3) cor = VID;            // para-brisa
        if (k === 0) cor = '#d9d6ce';                 // barriga
        face([A[k], A[k2], B[k2], B[k]], cor, [0, (S[i][0] + S[i + 1][0]) / 2, (S[i][3] + S[i + 1][3]) / 2]);
      }
    }
    face(pontos(S[0]), BR, [0, 0, 1.3]); face(pontos(S[S.length - 1]), LAR, [0, 0, 1.3]);
    // janelas laterais e faixa laranja
    [-1, 1].forEach(sd => {
      const x = sd * 0.59;
      face([[x, -0.45, 1.36], [x, 1.2, 1.36], [x, 1.2, 1.72], [x, -0.35, 1.78]], VID, [0, 0.4, 1.2]);
      for (let i = 0; i < S.length - 1; i++) {
        const [y1, w1, , z1] = S[i], [y2, w2, , z2] = S[i + 1];
        face([[sd * (w1 / 2 + .012), y1, z1 - .14], [sd * (w2 / 2 + .012), y2, z2 - .14], [sd * (w2 / 2 + .012), y2, z2 + .02], [sd * (w1 / 2 + .012), y1, z1 + .02]], LAR, [0, (y1 + y2) / 2, 1.2]);
      }
    });
    // asa alta com pontas laranja
    caixa(0, 0.55, 1.86, 9.0, 1.55, 0.14, BR);
    caixa(5.0, 0.55, 1.86, 1.0, 1.5, 0.14, LAR); caixa(-5.0, 0.55, 1.86, 1.0, 1.5, 0.14, LAR);
    caixa(0, 0.0, 1.84, 9.0, 0.08, 0.1, '#d6d3cb');
    // escoras da asa
    [-1, 1].forEach(sd => { for (let t = 0; t < 6; t++) caixa(sd * (0.6 + t * 0.42), 0.6, 0.98 + t * 0.15, 0.42, 0.08, 0.08, '#9aa0a6'); });
    // empenagem
    caixa(0, -3.95, 1.52, 3.6, 0.85, 0.08, BR);
    caixa(1.6, -3.95, 1.52, 0.4, 0.85, 0.08, LAR); caixa(-1.6, -3.95, 1.52, 0.4, 0.85, 0.08, LAR);
    face([[0.05, -4.35, 1.62], [0.05, -3.2, 1.62], [0.05, -3.95, 3.05], [0.05, -4.45, 3.05]], LAR, [-1, -3.9, 2.2]);
    face([[-0.05, -4.35, 1.62], [-0.05, -3.2, 1.62], [-0.05, -3.95, 3.05], [-0.05, -4.45, 3.05]], LAR, [1, -3.9, 2.2]);
    caixa(0, -4.2, 3.0, 0.1, 0.5, 0.06, LAR);
    // trem de pouso
    [-1, 1].forEach(sd => {
      caixa(sd * 0.75, 0.35, 0.36, 0.55, 0.12, 0.08, '#9aa0a6');
      caixa(sd * 1.15, 0.35, 0.02, 0.2, 0.6, 0.6, ESC); caixa(sd * 1.15, 0.35, 0.14, 0.23, 0.34, 0.34, '#c9ced4');
    });
    caixa(0, 2.55, 0.35, 0.08, 0.08, 0.35, '#9aa0a6'); caixa(0, 2.55, 0.02, 0.16, 0.45, 0.45, ESC);
    // hélice (gira em volta do eixo do nariz)
    alvo = helice;
    caixa(0, 3.38, 1.0 - 0.95, 0.16, 0.05, 1.9, '#2b2e33');
    caixa(0, 3.38, 0.94, 1.9, 0.05, 0.12, '#2b2e33');
    caixa(0, 3.42, 0.9, 0.22, 0.25, 0.22, LAR);
    // sombra no chão
    alvo = sombra;
    const n = 18;
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * Math.PI, b = (i + 1) / n * 2 * Math.PI;
      face([[0, 0, 0], [Math.cos(a) * 5.2, Math.sin(a) * 2.6, 0], [Math.cos(b) * 5.2, Math.sin(b) * 2.6, 0]], '#000000', [0, 0, -1]);
    }
    return { corpo: new Float32Array(corpo), helice: new Float32Array(helice), sombra: new Float32Array(sombra) };
  }

  /* ---------------- matemática ---------------- */
  function rotacao(h, p, r) { // ENU: x leste, y norte, z cima. Nariz = +y local.
    const ch = Math.cos(h), sh = Math.sin(h), cp = Math.cos(p), sp = Math.sin(p), cr = Math.cos(r), sr = Math.sin(r);
    const Rz = [[ch, sh, 0], [-sh, ch, 0], [0, 0, 1]];
    const Rx = [[1, 0, 0], [0, cp, -sp], [0, sp, cp]];
    const Ry = [[cr, 0, sr], [0, 1, 0], [-sr, 0, cr]];
    const mul = (A, B) => A.map((row, i) => [0, 1, 2].map(j => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
    return mul(mul(Rz, Rx), Ry);
  }
  function modelo(R, tx, ty, tz, s, extra) { // matriz coluna (WebGL), y do mercator aponta para o sul
    let M = R;
    if (extra) M = M.map((row, i) => [0, 1, 2].map(j => row[0] * extra[0][j] + row[1] * extra[1][j] + row[2] * extra[2][j]));
    const F = [M[0], M[1].map(v => -v), M[2]];
    return new Float32Array([F[0][0] * s, F[1][0] * s, F[2][0] * s, 0, F[0][1] * s, F[1][1] * s, F[2][1] * s, 0, F[0][2] * s, F[1][2] * s, F[2][2] * s, 0, tx, ty, tz, 1]);
  }
  const normalM = R => new Float32Array([R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2]]);
  const giroY = a => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
  const ident = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const ang = (a, b, k) => { const d = ((b - a) % 360 + 540) % 360 - 180; return a + d * k; };
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------------- camada 3D ---------------- */
  function camada(map, E) {
    const M = malha();
    let gl, prog, bufs = {}, loc = {};
    return {
      id: 'voo-aviao', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'precision highp float;attribute vec3 a_pos;attribute vec3 a_normal;attribute vec3 a_color;uniform mat4 u_matrix;uniform mat4 u_model;uniform mat3 u_rot;uniform float u_luz;varying vec3 v_color;void main(){vec3 n=normalize(u_rot*a_normal);float l=0.58+0.42*max(dot(n,normalize(vec3(-0.45,0.3,0.86))),0.0);v_color=a_color*mix(1.0,l,u_luz);gl_Position=u_matrix*(u_model*vec4(a_pos,1.0));}'));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec3 v_color;uniform float u_alpha;void main(){gl_FragColor=vec4(v_color*u_alpha,u_alpha);}'));
        gl.linkProgram(prog);
        ['a_pos', 'a_normal', 'a_color'].forEach(n => { loc[n] = gl.getAttribLocation(prog, n); });
        ['u_matrix', 'u_model', 'u_rot', 'u_alpha', 'u_luz'].forEach(n => { loc[n] = gl.getUniformLocation(prog, n); });
        Object.keys(M).forEach(k => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, M[k], gl.STATIC_DRAW); bufs[k] = { b, n: M[k].length / 9 }; });
      },
      render(g, matrix) {
        const s = E.estado; if (!s || !E.ativo) return;
        const p = root.maplibregl.MercatorCoordinate.fromLngLat([s.lon, s.lat], 0), u = p.meterInMercatorCoordinateUnits();
        const P = new Float32Array(16);
        for (let r = 0; r < 4; r++) {
          P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u;
          P[12 + r] = matrix[r] * p.x + matrix[4 + r] * p.y + matrix[12 + r];
        }
        gl.useProgram(prog);
        gl.uniformMatrix4fv(loc.u_matrix, false, P);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        const R = rotacao(s.rumo * DEG, s.arfagem * DEG, s.rolagem * DEG);
        const desenha = (k, mod, rot, alpha, luz) => {
          const b = bufs[k]; gl.bindBuffer(gl.ARRAY_BUFFER, b.b);
          ['a_pos', 'a_normal', 'a_color'].forEach((n, i) => { gl.enableVertexAttribArray(loc[n]); gl.vertexAttribPointer(loc[n], 3, gl.FLOAT, false, 36, i * 12); });
          gl.uniformMatrix4fv(loc.u_model, false, mod); gl.uniformMatrix3fv(loc.u_rot, false, rot);
          gl.uniform1f(loc.u_alpha, alpha); gl.uniform1f(loc.u_luz, luz);
          gl.drawArrays(gl.TRIANGLES, 0, b.n);
        };
        // sombra (some quando o avião sobe muito)
        const sa = lim(0.34 - s.alt / 900, 0.06, 0.34);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        desenha('sombra', modelo(rotacao(s.rumo * DEG, 0, 0), 0, 0, 0.15, ESCALA, null), normalM(ident), sa, 0);
        gl.depthMask(true); gl.disable(gl.BLEND);
        if (E.camera === 'cabine') return;
        const z = s.alt;
        desenha('corpo', modelo(R, 0, 0, z, ESCALA, null), normalM(R), 1, 1);
        // hélice: gira em volta do eixo do nariz (y local), ancorada no nariz
        const Rh = R.map(row => [0, 1, 2].map(j => row[0] * giroY(s.helice)[0][j] + row[1] * giroY(s.helice)[1][j] + row[2] * giroY(s.helice)[2][j]));
        const nz = [0, 3.38 * ESCALA, 0.94 * ESCALA], off = [0, 1, 2].map(i => R[i][0] * nz[0] + R[i][1] * nz[1] + R[i][2] * nz[2]);
        const offH = [0, 1, 2].map(i => Rh[i][0] * nz[0] + Rh[i][1] * nz[1] + Rh[i][2] * nz[2]);
        desenha('helice', modelo(Rh, off[0] - offH[0], -(off[1] - offH[1]), z + off[2] - offH[2], ESCALA, null), normalM(Rh), 1, 1);
        if (E.ativo) map.triggerRepaint();
      }
    };
  }


  /* ---------------- árvores 3D do voo ----------------
     As árvores normais do mapa são "adesivos" desenhados por cima de tudo (por isso apareciam na
     frente dos prédios e boiando no céu). No voo trocamos por árvores de verdade no espaço 3D:
     ficam atrás dos prédios quando devem e só aparecem perto do avião. */
  function camadaArvores(map, E) {
    let gl, prog, buf, tex, loc = {}, n = 0, atlas = null, origem = null, ultimoMonte = 0, ultimoPos = null, dadosRef = null;
    const RAIO = 1300, CEL = 250;
    function imagens(nomes) {
      const cols = 8, W = 96, H = 128, rows = Math.ceil(nomes.length / cols);
      const px = new Uint8Array(cols * W * rows * H * 4), uv = {};
      nomes.forEach((nm, i) => {
        const im = map.style.getImage(nm); if (!im) return;
        const d = im.data, cx = (i % cols) * W, cy = Math.floor(i / cols) * H, w = Math.min(W, d.width), h = Math.min(H, d.height);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const a = (y * d.width + x) * 4, b = ((cy + y) * cols * W + cx + x) * 4;
          px[b] = d.data[a]; px[b + 1] = d.data[a + 1]; px[b + 2] = d.data[a + 2]; px[b + 3] = d.data[a + 3];
        }
        uv[nm] = [cx / (cols * W), cy / (rows * H), (cx + w) / (cols * W), (cy + h) / (rows * H)];
      });
      return { px, w: cols * W, h: rows * H, uv };
    }
    function listaArvores() {
      const out = [];
      const v = map.getSource(CFG.fonteArvores); const d = v && v._data;
      if (d && d.features) d.features.forEach(f => { if (f.properties && f.properties.kind === 'tree') out.push([f.geometry.coordinates[0], f.geometry.coordinates[1], f.properties.icon, f.properties.scale || 1]); });
      const L = window.LOTEAMENTO; if (L && L.arvores) L.arvores.features.forEach(f => out.push([f.geometry.coordinates[0], f.geometry.coordinates[1], 'retro-tree-' + f.properties.i, f.properties.s || 1]));
      return out;
    }
    let todas = [], grade = {};
    function indexa() {
      todas = listaArvores(); grade = {};
      const nomes = [...new Set(todas.map(t => t[2]))].filter(nm => map.style.getImage(nm));
      atlas = imagens(nomes);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlas.w, atlas.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.px);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      const mx = 111320 * Math.cos(-25.54 * DEG), MY = 110574;
      todas.forEach((t, i) => { if (!atlas.uv[t[2]]) return; const k = Math.floor(t[0] * mx / CEL) + ':' + Math.floor(t[1] * MY / CEL); (grade[k] = grade[k] || []).push(i); });
    }
    function monta(s) {
      const v = map.getSource(CFG.fonteArvores); const d = v && v._data;
      if (d !== dadosRef) { dadosRef = d; indexa(); }
      origem = root.maplibregl.MercatorCoordinate.fromLngLat([s.lon, s.lat], 0);
      const u = origem.meterInMercatorCoordinateUnits();
      const mx = 111320 * Math.cos(-25.54 * DEG), MY = 110574, cx = Math.floor(s.lon * mx / CEL), cy = Math.floor(s.lat * MY / CEL), r = Math.ceil(RAIO / CEL);
      const V = [];
      for (let gx = cx - r; gx <= cx + r; gx++) for (let gy = cy - r; gy <= cy + r; gy++) {
        const lst = grade[gx + ':' + gy]; if (!lst) continue;
        lst.forEach(i => {
          const t = todas[i], m = root.maplibregl.MercatorCoordinate.fromLngLat([t[0], t[1]], 0);
          const x = (m.x - origem.x) / u, y = (m.y - origem.y) / u; if (x * x + y * y > RAIO * RAIO) return;
          const h = 10.5 * t[3], w = h * 0.75, q = atlas.uv[t[2]];
          [[-.5, 0], [.5, 0], [.5, 1], [-.5, 0], [.5, 1], [-.5, 1]].forEach(c => V.push(x, y, c[0], c[1], q[0], q[1], q[2], q[3], w, h));
        });
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.DYNAMIC_DRAW); n = V.length / 10;
      ultimoPos = [s.lon, s.lat]; ultimoMonte = performance.now();
    }
    return {
      id: 'voo-arvores', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'precision highp float;attribute vec2 a_c;attribute vec2 a_q;attribute vec4 a_uv;attribute vec2 a_s;uniform mat4 u_matrix;uniform vec2 u_dir;varying vec2 v_uv;void main(){vec3 p=vec3(a_c.x+u_dir.x*a_q.x*a_s.x,a_c.y+u_dir.y*a_q.x*a_s.x,a_q.y*a_s.y);v_uv=mix(a_uv.xy,a_uv.zw,vec2(a_q.x+0.5,1.0-a_q.y));gl_Position=u_matrix*vec4(p,1.0);}'));
        gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v_uv;uniform sampler2D u_tex;uniform float u_luz;void main(){vec4 c=texture2D(u_tex,v_uv);if(c.a<0.45)discard;gl_FragColor=vec4(c.rgb*u_luz,1.0);}'));
        gl.linkProgram(prog);
        ['a_c', 'a_q', 'a_uv', 'a_s'].forEach(k => { loc[k] = gl.getAttribLocation(prog, k); });
        ['u_matrix', 'u_dir', 'u_tex', 'u_luz'].forEach(k => { loc[k] = gl.getUniformLocation(prog, k); });
        buf = gl.createBuffer(); tex = gl.createTexture();
      },
      render(g, matrix) {
        const s = E.estado; if (!s || !E.ativo) return;
        const mexeu = !ultimoPos || Math.hypot((s.lon - ultimoPos[0]) * 100000, (s.lat - ultimoPos[1]) * 110000) > 120;
        if (mexeu || performance.now() - ultimoMonte > 2500) monta(s);
        if (!n) return;
        const u = origem.meterInMercatorCoordinateUnits(), P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const b = map.getBearing() * DEG;
        gl.useProgram(prog);
        gl.uniformMatrix4fv(loc.u_matrix, false, P);
        gl.uniform2f(loc.u_dir, Math.cos(b), Math.sin(b));
        gl.uniform1f(loc.u_luz, window.__FOZ_NIGHT__ && window.__FOZ_NIGHT__.night ? 0.5 : 1.0);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc.u_tex, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        const st = 40; [['a_c', 2, 0], ['a_q', 2, 8], ['a_uv', 4, 16], ['a_s', 2, 32]].forEach(([k, sz, of]) => { gl.enableVertexAttribArray(loc[k]); gl.vertexAttribPointer(loc[k], sz, gl.FLOAT, false, st, of); });
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        gl.drawArrays(gl.TRIANGLES, 0, n);
      },
      recarregar() { dadosRef = null; ultimoPos = null; }
    };
  }

  /* ---------------- interface ---------------- */
  function interfaceHTML() {
    const d = document.createElement('div'); d.id = 'voo-ui'; d.hidden = true;
    d.innerHTML =
      '<div class="voo-hud"><div><span>Velocidade</span><b id="voo-vel">0</b><i>km/h</i></div><div><span>Altitude</span><b id="voo-alt">0</b><i>m</i></div><div><span>Motor</span><b id="voo-mot">0</b><i>%</i></div><div class="voo-bus"><span>Rumo</span><b id="voo-rumo">N</b></div></div>' +
      '<div class="voo-msg" id="voo-msg"></div>' +
      '<div class="voo-botoes"><button type="button" data-a="pontos" aria-pressed="false">📍 Pontos</button><button type="button" data-a="camera">🎥 Câmera</button><button type="button" data-a="recomecar">↺ Recomeçar</button><button type="button" data-a="sair">✕ Sair</button></div>' +
      '<div class="voo-pontos" id="voo-pontos" hidden></div>' +
      '<div class="voo-ajuda" id="voo-ajuda"><b>Setas</b> pilotam (↑ sobe · ↓ desce · ← → curva) · <b>W / S</b> acelera e reduz · <b>C</b> câmera · <b>R</b> recomeça · <b>Esc</b> sai · <span style="opacity:.6">v. 04/12 14h50</span></div>' +
      '<div class="voo-cabine" id="voo-cabine"><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" class="moldura"><path d="M0 0 L120 0 L60 1000 L0 1000Z M1000 0 L880 0 L940 1000 L1000 1000Z" fill="#23272d"/><path d="M0 0 H1000 V22 C700 46 300 46 0 22Z" fill="#23272d"/></svg>' +
      '<div class="painel"><svg viewBox="0 0 120 120" class="ins"><circle cx="60" cy="60" r="56" fill="#111" stroke="#555" stroke-width="3"/><text x="60" y="92" fill="#ccc" font-size="11" text-anchor="middle">km/h</text><g id="voo-pv"><line x1="60" y1="60" x2="60" y2="14" stroke="#ffd34d" stroke-width="4" stroke-linecap="round"/></g><circle cx="60" cy="60" r="5" fill="#ddd"/></svg>' +
      '<svg viewBox="0 0 120 120" class="ins"><defs><clipPath id="voo-cl"><circle cx="60" cy="60" r="54"/></clipPath></defs><g clip-path="url(#voo-cl)"><g id="voo-hz"><rect x="-80" y="-140" width="280" height="200" fill="#3b8fd8"/><rect x="-80" y="60" width="280" height="200" fill="#8a5a2b"/><line x1="-80" y1="60" x2="200" y2="60" stroke="#fff" stroke-width="2"/></g></g><circle cx="60" cy="60" r="56" fill="none" stroke="#555" stroke-width="3"/><path d="M30 62 H52 L60 70 L68 62 H90" stroke="#ffd34d" stroke-width="4" fill="none"/></svg>' +
      '<svg viewBox="0 0 120 120" class="ins"><circle cx="60" cy="60" r="56" fill="#111" stroke="#555" stroke-width="3"/><text x="60" y="92" fill="#ccc" font-size="11" text-anchor="middle">altitude</text><g id="voo-pa"><line x1="60" y1="60" x2="60" y2="14" stroke="#fff" stroke-width="4" stroke-linecap="round"/></g><circle cx="60" cy="60" r="5" fill="#ddd"/></svg></div></div>' +
      '<div class="voo-toque" id="voo-toque"><div class="manche" id="voo-manche"><div class="bola"></div></div><div class="motor"><button type="button" data-m="1">＋</button><span>motor</span><button type="button" data-m="-1">－</button></div></div>';
    document.body.appendChild(d);
    return d;
  }

  /* ---------------- voo ---------------- */
  function criar(map, opcoes) {
    opcoes = opcoes || {};
    const E = { ativo: false, camera: 'tras', estado: null };
    const ui = interfaceHTML();
    const $ = id => document.getElementById(id);
    const teclas = {}; const toque = { x: 0, y: 0, motor: 0 };
    let camAdd = false, arvores3d = null, raf = 0, ult = 0, guardado = null, msgAte = 0;
    const mx = lat => 111320 * Math.cos(lat * DEG), MY = 110574;
    const rumoPista = (() => { const a = PISTA.cabeceira, b = PISTA.fim; return (Math.atan2((b[0] - a[0]) * mx(a[1]), (b[1] - a[1]) * MY) / DEG + 360) % 360; })();

    function zerar() {
      const a = PISTA.cabeceira, h = rumoPista * DEG, d = 60;
      E.estado = { lon: a[0] + Math.sin(h) * d / mx(a[1]), lat: a[1] + Math.cos(h) * d / MY, alt: 0, rumo: rumoPista, arfagem: 0, rolagem: 0, vel: 0, motor: 0, noChao: true, batido: false, helice: 0, camRumo: rumoPista };
      msg('Na pista do Aeroporto IGU. Segure W (ou ＋) para acelerar. Passando de 120 km/h, aperte ↑ para decolar.', 9000);
    }
    function msg(t, ms) { $('voo-msg').textContent = t; $('voo-msg').classList.toggle('on', !!t); msgAte = t ? performance.now() + (ms || 3500) : 0; }

    function fisica(dt) {
      const s = E.estado; if (s.batido) return;
      const k = teclas;
      const sobe = (k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0) + toque.y;
      const vira = (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0) + toque.x;
      const acel = (k.w || k.W || k.Shift ? 1 : 0) - (k.s || k.S || k.Control ? 1 : 0) + toque.motor;
      s.motor = lim(s.motor + acel * 0.55 * dt, 0, 1);
      // velocidade: empuxo - arrasto - atrito no chão - componente do peso na subida
      const empuxo = s.motor * 22.5, arrasto = 0.00193 * s.vel * s.vel + (s.noChao ? 0.6 + (s.motor < 0.05 ? 3 : 0) : 0);
      s.vel = Math.max(0, s.vel + (empuxo - arrasto - 9.8 * Math.sin(s.arfagem * DEG)) * dt);
      s.helice += (6 + s.motor * 60) * dt;
      if (s.noChao) {
        s.rolagem = ang(s.rolagem, 0, Math.min(1, dt * 4));
        s.rumo = (s.rumo + vira * 22 * dt * Math.min(1, s.vel / 8) + 360) % 360;
        if (s.vel > VR && sobe > 0) { s.noChao = false; s.arfagem = 6; msg('Decolou! Use as setas para voar pela cidade.', 4000); }
        else s.arfagem = ang(s.arfagem, 0, Math.min(1, dt * 3));
      } else {
        // arfagem e rolagem com retorno automático quando solta o comando
        const alvoP = sobe ? lim(s.arfagem + sobe * 38 * dt, -28, 28) : ang(s.arfagem, 0, Math.min(1, dt * 0.9));
        s.arfagem = alvoP;
        if (vira) s.rolagem = lim(s.rolagem + vira * 85 * dt, -50, 50); else s.rolagem = ang(s.rolagem, 0, Math.min(1, dt * 1.8));
        s.rumo = (s.rumo + 3.1 * Math.tan(s.rolagem * DEG) * 9.8 / Math.max(18, s.vel) / DEG * dt + 360) % 360;
        if (s.vel < ESTOL) { s.arfagem = ang(s.arfagem, -18, Math.min(1, dt * 1.2)); if (performance.now() > msgAte) msg('Muito devagar! Acelere (W) para não cair.', 1500); }
      }
      // movimento
      const h = s.rumo * DEG, p = s.arfagem * DEG, horiz = s.vel * Math.cos(p);
      s.lon += Math.sin(h) * horiz * dt / mx(s.lat); s.lat += Math.cos(h) * horiz * dt / MY;
      if (!s.noChao) {
        s.alt += (s.vel * Math.sin(p) - (s.vel < ESTOL ? (ESTOL - s.vel) * 0.6 : 0)) * dt;
        s.alt = Math.min(s.alt, 900);
        if (s.alt <= 0) {
          const vv = s.vel * Math.sin(p);
          s.alt = 0;
          if (vv < -6 || Math.abs(s.rolagem) > 25) { s.batido = true; s.vel = 0; s.motor = 0; msg('Bateu no chão! Aperte R (ou Recomeçar) para voltar à pista.', 60000); }
          else { s.noChao = true; s.arfagem = 0; msg('Pousou! Reduza o motor (S) para parar.', 4000); }
        } else if (s.alt < 18 && performance.now() > msgAte) msg('Cuidado: muito baixo!', 1200);
      }
      if (msgAte && performance.now() > msgAte) msg('');
    }

    /* A câmera do MapLibre mira sempre um ponto no chão: seguimos o raio (câmera → alvo) até o chão. */
    function mira(lon, lat, alt, dE, dN, dU, minDesce) {
      let L = Math.hypot(dE, dN, dU); dE /= L; dN /= L; dU /= L;
      const hz = Math.hypot(dE, dN) || 1e-6, minU = -Math.sin((minDesce || 5) * DEG);
      if (dU > minU) { const k = Math.cos(Math.asin(-minU)) / hz; dE *= k; dN *= k; dU = minU; }
      const t = Math.max(1, alt) / -dU;
      const g = [lon + dE * t / mx(lat), lat + dN * t / MY];
      return map.calculateCameraOptionsFromTo(new root.maplibregl.LngLat(lon, lat), Math.max(1, alt), new root.maplibregl.LngLat(g[0], g[1]), 0);
    }
    function camera(dt) {
      const s = E.estado, h = s.rumo * DEG;
      let o;
      if (E.camera === 'cabine') {
        const p = s.arfagem * DEG, frente = 2.6 * ESCALA, olho = s.alt + 1.7 * ESCALA;
        const lon = s.lon + Math.sin(h) * frente / mx(s.lat), lat = s.lat + Math.cos(h) * frente / MY;
        o = mira(lon, lat, olho, Math.sin(h) * Math.cos(p), Math.cos(h) * Math.cos(p), Math.sin(p - 7 * DEG), 5);
        map.getContainer().style.transform = 'rotate(' + (-s.rolagem).toFixed(2) + 'deg) scale(1.35)';
      } else {
        s.camRumo = ang(s.camRumo, s.rumo, Math.min(1, dt * 2.4));
        const estreito = map.getContainer().clientWidth < 700 ? 1.8 : 1;
        const c = s.camRumo * DEG, atras = 30 * ESCALA * estreito, cima = (7.5 * ESCALA + 2) * estreito, frente = 14 * ESCALA;
        const cE = -Math.sin(c) * atras, cN = -Math.cos(c) * atras, tE = Math.sin(h) * frente, tN = Math.cos(h) * frente;
        const lon = s.lon + cE / mx(s.lat), lat = s.lat + cN / MY;
        o = mira(lon, lat, s.alt + cima, tE - cE, tN - cN, (s.alt + 1.5 * ESCALA) - (s.alt + cima), 4);
        map.getContainer().style.transform = '';
      }
      map.jumpTo(o);
    }

    function painel() {
      const s = E.estado, kmh = s.vel * 3.6;
      $('voo-vel').textContent = Math.round(kmh); $('voo-alt').textContent = Math.round(s.alt); $('voo-mot').textContent = Math.round(s.motor * 100);
      const pts = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO']; $('voo-rumo').textContent = pts[Math.round(s.rumo / 45) % 8] + ' ' + Math.round(s.rumo) + '°';
      if (E.camera === 'cabine') {
        $('voo-pv').setAttribute('transform', 'rotate(' + lim(kmh / 300 * 300 - 150, -150, 150).toFixed(1) + ' 60 60)');
        $('voo-pa').setAttribute('transform', 'rotate(' + ((s.alt % 1000) / 1000 * 360).toFixed(1) + ' 60 60)');
        $('voo-hz').setAttribute('transform', 'rotate(' + (-s.rolagem).toFixed(1) + ' 60 60) translate(0 ' + (s.arfagem * 1.6).toFixed(1) + ')');
      }
    }

    const ESCONDER = CFG.esconderNoVoo;
    // o mapa da cidade liga as árvores sozinho conforme o zoom; no voo mantemos desligadas
    function esconde() {
      ESCONDER.forEach(id => {
        if (!map.getLayer(id) || map.getLayoutProperty(id, 'visibility') === 'none') return;
        if (guardado.ocultas.indexOf(id) < 0) guardado.ocultas.push(id);
        map.setLayoutProperty(id, 'visibility', 'none');
      });
    }
    let contaQuadro = 0;
    function quadro(ts) {
      if (E.ativo && (++contaQuadro % 20 === 0)) esconde();
      if (!E.ativo) return;
      const dt = Math.min(0.06, (ts - (ult || ts)) / 1000); ult = ts;
      fisica(dt); camera(dt); painel();
      map.triggerRepaint();
      raf = requestAnimationFrame(quadro);
    }

    function teclaDown(e) {
      if (!E.ativo) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (e.key === 'c' || e.key === 'C') { trocaCamera(); return; }
      if (e.key === 'r' || e.key === 'R') { zerar(); return; }
      if (e.key === 'Escape') { parar(); return; }
      teclas[e.key] = true;
    }
    function teclaUp(e) { teclas[e.key] = false; }
    function trocaCamera() { E.camera = E.camera === 'tras' ? 'cabine' : 'tras'; ui.classList.toggle('cabine', E.camera === 'cabine'); map.triggerRepaint(); }

    // manche na tela
    const manche = ui.querySelector('#voo-manche'), bola = manche.querySelector('.bola');
    function mexe(ev) {
      const r = manche.getBoundingClientRect(), t = ev.touches ? ev.touches[0] : ev;
      const dx = lim((t.clientX - r.left - r.width / 2) / (r.width / 2), -1, 1), dy = lim((t.clientY - r.top - r.height / 2) / (r.height / 2), -1, 1);
      toque.x = dx; toque.y = -dy; bola.style.transform = 'translate(' + (dx * 38) + 'px,' + (dy * 38) + 'px)'; ev.preventDefault();
    }
    function solta() { toque.x = 0; toque.y = 0; bola.style.transform = ''; }
    manche.addEventListener('pointerdown', e => { manche.setPointerCapture(e.pointerId); mexe(e); });
    manche.addEventListener('pointermove', e => { if (manche.hasPointerCapture(e.pointerId)) mexe(e); });
    manche.addEventListener('pointerup', solta); manche.addEventListener('pointercancel', solta);
    ui.querySelectorAll('[data-m]').forEach(b => {
      const v = +b.dataset.m;
      b.addEventListener('pointerdown', e => { e.preventDefault(); toque.motor = v; });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => { toque.motor = 0; }));
    });
    ui.querySelector('[data-a="camera"]').addEventListener('click', trocaCamera);
    ui.querySelector('[data-a="recomecar"]').addEventListener('click', zerar);
    ui.querySelector('[data-a="sair"]').addEventListener('click', () => parar());

    const menuPts = ui.querySelector('#voo-pontos');
    const btnPts = ui.querySelector('[data-a="pontos"]');
    function fechaMenuPts() {
      menuPts.classList.remove('on'); menuPts.hidden = true;
      btnPts.setAttribute('aria-pressed', 'false');
    }
    function montaMenuPts() {
      const L = (root.__PONTOS_TURISTICOS__ && root.__PONTOS_TURISTICOS__.lista) || [];
      menuPts.innerHTML = '<h2>Pontos turísticos</h2>';
      L.forEach(p => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'voo-pt'; b.dataset.id = p.id;
        b.innerHTML = '<span class="voo-pt-ico" aria-hidden="true">' + p.icon + '</span><span><b>' + p.nome + '</b><i>' + p.sub + '</i></span>';
        b.addEventListener('click', () => { teleportar(p.id); fechaMenuPts(); });
        menuPts.appendChild(b);
      });
    }
    montaMenuPts();
    btnPts.addEventListener('click', () => {
      const abre = menuPts.hidden || !menuPts.classList.contains('on');
      if (abre) { menuPts.hidden = false; menuPts.classList.add('on'); btnPts.setAttribute('aria-pressed', 'true'); }
      else fechaMenuPts();
    });

    function teleportar(id) {
      const P = root.__PONTOS_TURISTICOS__;
      const p = P && P.ponto ? P.ponto(id) : null;
      if (!p || !E.ativo) return false;
      const rumo = ((p.voo && p.voo.rumo != null ? p.voo.rumo : p.camera.bearing) + 360) % 360;
      const dist = (p.voo && p.voo.dist) || 500;
      const alt = (p.voo && p.voo.alt) || 180;
      const h = rumo * DEG;
      const motor = 0.8, vel = Math.sqrt(motor * 22.5 / 0.00193);
      E.estado = {
        lon: p.ll[0] - Math.sin(h) * dist / mx(p.ll[1]),
        lat: p.ll[1] - Math.cos(h) * dist / MY,
        alt, rumo, arfagem: 0, rolagem: 0, vel, motor,
        noChao: false, batido: false, helice: 0, camRumo: rumo
      };
      msg('Em voo rumo a ' + p.nome + '.', 3500);
      fechaMenuPts();
      camera(1); painel(); map.triggerRepaint();
      return true;
    }

    function iniciar() {
      if (E.ativo) return;
      if (!camAdd) { if (CFG.arvoresVoo !== false) { arvores3d = camadaArvores(map, E); map.addLayer(arvores3d); } map.addLayer(camada(map, E)); camAdd = true; }   // arvoresVoo:false = árvores do voo ficam com o arvores-3d.js
      else if (arvores3d) arvores3d.recarregar();
      guardado = { maxPitch: map.getMaxPitch(), maxZoom: map.getMaxZoom(), cam: { center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing() } };
      ['dragPan', 'scrollZoom', 'boxZoom', 'dragRotate', 'keyboard', 'doubleClickZoom', 'touchZoomRotate', 'touchPitch'].forEach(h => map[h] && map[h].disable());
      map.setMaxPitch(85); map.setMaxZoom(22);
      // modo leve no voo: menos coisas para montar enquanto o avião anda
      guardado.ocultas = [];
      esconde();
      guardado.pr = map.getPixelRatio ? map.getPixelRatio() : null;
      if (map.setPixelRatio && (window.devicePixelRatio || 1) > 1) map.setPixelRatio(1);
      // no voo, o chão que ainda está carregando fica da cor da grama (em vez de branco)
      guardado.cores = [];
      const grama = map.getLayer('urban-grass') ? map.getPaintProperty('urban-grass', 'fill-color') : '#a1b866';
      [['paper', 'background-color'], ['cartographic-land', 'fill-color'], ['cartographic-rural', 'fill-color']].forEach(([id, prop]) => {
        if (!map.getLayer(id)) return;
        guardado.cores.push([id, prop, map.getPaintProperty(id, prop)]);
        map.setPaintProperty(id, prop, grama);
      });
      zerar(); E.ativo = true; E.camera = 'tras'; ui.classList.remove('cabine');
      ui.hidden = false; document.body.classList.add('voo-ativo');
      window.addEventListener('keydown', teclaDown, true); window.addEventListener('keyup', teclaUp, true);
      ult = 0; raf = requestAnimationFrame(quadro);
      if (opcoes.aoMudar) opcoes.aoMudar(true);
    }
    function parar() {
      if (!E.ativo) return;
      fechaMenuPts();
      E.ativo = false; cancelAnimationFrame(raf);
      window.removeEventListener('keydown', teclaDown, true); window.removeEventListener('keyup', teclaUp, true);
      Object.keys(teclas).forEach(k => { teclas[k] = false; });
      ui.hidden = true; document.body.classList.remove('voo-ativo'); map.getContainer().style.transform = '';
      ['dragPan', 'scrollZoom', 'boxZoom', 'dragRotate', 'keyboard', 'doubleClickZoom', 'touchZoomRotate', 'touchPitch'].forEach(h => map[h] && map[h].enable());
      (guardado.ocultas || []).forEach(id => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'visible'); });
      if (guardado.pr && map.setPixelRatio) map.setPixelRatio(guardado.pr);
      (guardado.cores || []).forEach(([id, prop, v]) => { if (map.getLayer(id)) map.setPaintProperty(id, prop, v); });
      map.setMaxZoom(guardado.maxZoom); map.setMaxPitch(guardado.maxPitch);
      map.jumpTo(Object.assign({}, guardado.cam, { pitch: Math.min(guardado.cam.pitch, guardado.maxPitch) }));
      map.triggerRepaint();
      if (opcoes.aoMudar) opcoes.aoMudar(false);
    }
    return { iniciar, parar, teleportar, get ativo() { return E.ativo; }, estado: () => E.estado, teclas };
  }

  root.FozVoo = { criar };
})(window);

  /* ---------- achar o mapa da página ---------- */
  let mapa = null;
  function pega(m) { if (!mapa && m && m.getStyle) { mapa = m; } }
  function ganchos() {
    const ml = root.maplibregl; if (!ml || !ml.Map || ml.Map.__aviaoGancho) return;
    ml.Map.__aviaoGancho = true;
    const P = ml.Map.prototype, orig = P.triggerRepaint;
    P.triggerRepaint = function () { pega(this); return orig.apply(this, arguments); };
  }
  function procura() {
    ganchos();
    const s = root.__FOZ_CITY_SIM__; if (s && s.map) pega(s.map);
    if (!mapa && root.map && root.map.getStyle) pega(root.map);
    if (!mapa) return setTimeout(procura, 200);
    const vai = () => setTimeout(preparar, 300);
    if (mapa.isStyleLoaded && mapa.isStyleLoaded()) vai(); else mapa.once('load', vai);
  }

  /* ---------- ajustes no mapa e botão ---------- */
  function preparar() {
    const map = mapa;
    if (CFG.melhorarCarregamento) {
      try { if (!map._maxTileCacheSize || map._maxTileCacheSize < 320) map._maxTileCacheSize = 320; } catch (e) {}
      ['vegetation', 'urban'].forEach(id => {
        const src = map.getSource(id); if (!src || src.type !== 'geojson') return;
        try {
          src.maxzoom = Math.min(src.maxzoom || 18, 15);
          const o = src.workerOptions && src.workerOptions.geojsonVtOptions; if (o) o.maxZoom = Math.min(o.maxZoom || 18, 15);
          if (src._data && src._data.features && src._data.features.length) src.setData(src._data);
        } catch (e) {}
      });
    }
    if (CFG.tirarAvioesDaCidade) {
      let tent = 0;
      (function semAviaoAeroporto() {
        const M = root.__FOZ_MARCOS__, g = M && M.meta && M.meta.groups && M.meta.groups.aeroporto;
        if (g) { g.plane = null; map.triggerRepaint(); return; }
        if (tent++ < 150) setTimeout(semAviaoAeroporto, 400);
      })();
    }
    const voo = root.FozVoo.criar(map, {});
    root.__VOO__ = voo;
    if (CFG.botao && !document.querySelector('[data-id="pilotar"]')) {
      const barra = document.querySelector('#sec-bar .sec-btns');
      if (barra) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'sec-item'; b.dataset.id = 'pilotar';
        b.setAttribute('aria-label', 'Pilotar o avião pela cidade'); b.dataset.tooltip = 'Entrar no avião e pilotar pela cidade';
        b.innerHTML = '<div class="sec-ring" style="--ring:#2f8fd8"><div class="sec-btn"><svg viewBox="0 0 48 48" class="ico" aria-hidden="true"><path d="M24 6c1.6 0 2.4 2 2.4 4.5V19l14 8v3.5l-14-4.2V35l4.5 3.2V41L24 39.4 19.1 41v-2.8l4.5-3.2v-8.7l-14 4.2V27l14-8v-8.5C23.6 8 22.4 6 24 6z"/></svg></div></div><span class="sec-label">Pilotar avião</span>';
        b.addEventListener('click', () => voo.iniciar());
        barra.appendChild(b);
      } else {
        const b = document.createElement('button'); b.id = 'aviao-botao'; b.type = 'button'; b.textContent = '✈ Pilotar avião';
        b.addEventListener('click', () => voo.iniciar()); document.body.appendChild(b);
      }
    } else {
      const b = document.querySelector('[data-id="pilotar"]');
      if (b && !b.__aviao) { b.__aviao = true; b.addEventListener('click', () => voo.iniciar()); }
    }
    // some com a tela de carregamento quando o mapa terminar de montar (ou em 15 s)
    const t0 = Date.now();
    (function ve() { if (!tela) return; if (Date.now() - t0 > 15000 || (map.loaded() && map.areTilesLoaded())) return setTimeout(tiraTela, 250); setTimeout(ve, 200); })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', procura); else procura();
})(window);
