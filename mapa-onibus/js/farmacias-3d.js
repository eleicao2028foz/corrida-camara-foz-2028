/* Farmácias 3D: todas as farmácias de Foz com coordenada conferida (lista do mapa FARMAIS).
   - Dados: data/farmacias/farmacias.json.gz (~5 KB, gerado por data/gen_farmacias.py).
   - As 4 FARMAIS em destaque: nas que ficam dentro de mercado (Max Atacadista JK e Consalter) um anexo encostado na
     fachada do mercado, com faixa azul e vermelha, vitrine, marquise, letreiro FARMAIS grande no telhado do mercado
     e totem; na de rua e na do posto, prédio próprio no lote (com o posto ao lado). Letreiros acendem à noite.
   - Demais farmácias: prédio pequeno low-poly no lote, faixa e letreiro na cor da rede (só nome e cor, sem logo
     copiado), vitrine e cruz verde saliente (acesa à noite). Quando o lote cai dentro de prédio grande, só o totem.
   - Malhas desenhadas em código, letreiros num canvas; uma camada WebGL, um buffer, desenhada por blocos de 1,5 km
     perto do centro da tela. Só baixa a partir do zoom 13,5 (ou no voo); desenha a partir do 14.
   Para desligar: ?farmacias=0 na URL. */
(function () {
  'use strict';
  if (/[?&]farmacias=0\b/.test(location.search)) return;
  const URL_DADOS = 'data/farmacias/farmacias.json.gz?v=farmacias-v1', Z_LOAD = 13.5, Z_DRAW = 14, ID = 'farmacias-3d';
  const BLOCO = 1500, LONGE = 4000;
  const S = { farmais: 0, farmacias: 0, totens: 0, tris: 0, blocos: 0, desenhados: 0, escondidos: 0, erro: null }; window.__FARMACIAS3D__ = S;
  let map = null, pedido = false;

  const REDE = {
    coperfarma: ['COPERFARMA', '#0b7a3e', '#ffffff'], preco_justo: ['PREÇO JUSTO', '#ffd400', '#c8102e'], nissei: ['NISSEI', '#e30613', '#ffffff'],
    sao_joao: ['SÃO JOÃO', '#0a3d91', '#ffffff'], mini_preco: ['MINI PREÇO', '#e4002b', '#ffe600'], brava: ['BRAVA', '#5c2d91', '#ffffff'],
    drogasil: ['DROGASIL', '#d71920', '#ffffff'], droga_raia: ['DROGA RAIA', '#f26522', '#ffffff'], panvel: ['PANVEL', '#004b93', '#ffffff'],
    ultra_popular: ['ULTRA POPULAR', '#ffcc00', '#003a8c'], preco_popular: ['PREÇO POPULAR', '#e2231a', '#ffffff'] };
  const IND = [['#1b8a4b', '#ffffff'], ['#0f6e8c', '#ffffff'], ['#2e7d32', '#ffffff'], ['#c62828', '#ffffff'], ['#1565c0', '#ffffff'], ['#00897b', '#ffffff']];
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const C = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  function letreiro(nome, rede) {   // -> [linha de cima, linha principal, fundo, letra]
    const R = REDE[rede]; if (R) return ['', R[0], R[1], R[2]];
    let s = nome.replace(/\s+(ltda|me|eireli|epp)\b.*$/i, '').replace(/\s+filial\b.*$/i, '').replace(/\s+[-–]\s+.*$/, '').trim();
    let top = 'FARMÁCIA';
    const m = s.match(/^(farm[aá]cias?|drogarias?|drogaria)\s+(.+)$/i);
    if (m) { top = /^drog/i.test(m[1]) ? 'DROGARIA' : 'FARMÁCIA'; s = m[2]; }
    else if (/^(farm[aá]cia|drogaria)s?$/i.test(s)) s = '';
    s = s.replace(/^(de|da|do)\s+/i, '').toUpperCase();
    if (!s) { s = top; top = ''; }
    const c = IND[hash(nome) % IND.length];
    return [top, s.length > 22 ? s.slice(0, 21) + '…' : s, c[0], c[1]];
  }

  /* ---------- atlas 1024 x 2048: logo FARMAIS (512 x 180) no alto, letreiros 256 x 56 (4 por linha) embaixo ---------- */
  const AW = 1024, AH = 2048, LY = 192, CW = 256, CH = 56, CAP = Math.floor((AH - LY) / CH) * 4;
  const F = (px) => '800 ' + px + 'px "Nunito", "Arial Black", Arial, sans-serif';
  function cruz(g, cx, cy, r, cor) { g.fillStyle = cor; g.fillRect(cx - r * 0.32, cy - r, r * 0.64, r * 2); g.fillRect(cx - r, cy - r * 0.32, r * 2, r * 0.64); }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function logo(g) {   // desenho próprio no estilo da marca: fundo azul, círculo vermelho com cruz branca, "Far" + "mais"
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 180);
    g.fillStyle = '#003f8f'; rr(g, 4, 4, 504, 172, 70); g.fill();
    g.fillStyle = '#e1251b'; g.beginPath(); g.arc(92, 90, 62, 0, 7); g.fill();
    cruz(g, 92, 90, 44, '#ffffff');
    g.strokeStyle = '#003f8f'; g.lineWidth = 3; g.beginPath(); g.arc(92, 94, 12, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
    g.fillStyle = '#003f8f'; g.fillRect(84, 74, 4, 7); g.fillRect(97, 74, 4, 7);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = F(74);
    g.fillStyle = '#ffffff'; g.fillText('Far', 166, 94);
    const wf = g.measureText('Far').width, x2 = 166 + wf + 6, wm = g.measureText('mais').width;
    g.fillStyle = '#e1251b'; rr(g, x2 - 6, 46, wm + 20, 92, 12); g.fill();
    g.fillStyle = '#ffffff'; g.fillText('mais', x2 + 4, 94);
  }
  const UVL = [2 / AW, 2 / AH, 510 / AW, 178 / AH];
  function atlas(sinais) {
    const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH;
    const g = cv.getContext('2d'); logo(g);
    for (const [k, i] of sinais) {
      const [top, txt, bg, fg] = k.split('|');
      const x = (i % 4) * CW, y = LY + Math.floor(i / 4) * CH;
      g.fillStyle = bg; g.fillRect(x, y, CW, CH);
      g.fillStyle = fg; g.globalAlpha = 0.85; g.fillRect(x + 4, y + CH - 7, CW - 8, 2); g.globalAlpha = 1;
      g.fillStyle = '#ffffff'; g.fillRect(x + 6, y + 8, 38, 38); cruz(g, x + 25, y + 27, 14, bg === '#ffffff' ? '#1b8a4b' : (bg === '#ffd400' || bg === '#ffcc00') ? fg : bg);
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      const cx = x + 50 + (CW - 56) / 2, mw = CW - 62;
      if (top) {
        g.font = F(12); g.fillText(top, cx, y + 13);
        let fs = 28; g.font = F(fs); while (g.measureText(txt).width > mw && fs > 11) { fs -= 1; g.font = F(fs); }
        g.fillText(txt, cx, y + 35);
      } else {
        let fs = 34; g.font = F(fs); while (g.measureText(txt).width > mw && fs > 11) { fs -= 1; g.font = F(fs); }
        g.fillText(txt, cx, y + 29);
      }
    }
    return cv;
  }
  const UV = (i) => { const x = (i % 4) * CW, y = LY + Math.floor(i / 4) * CH; return [(x + 1) / AW, (y + 1) / AH, (x + CW - 1) / AW, (y + CH - 1) / AH]; };

  /* ---------- malha: x leste, y norte, z cima (metros); mat: 0 parede 1 vidro 2 faixa 3 letreiro 4 telhado 6 liso 7 luz ---------- */
  function Malha() { this.v = []; }
  Malha.prototype.tri = function (a, b, c, col, mat, ua, ub, uc) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const uvs = [ua || [0, 0], ub || [0, 0], uc || [0, 0]];
    [a, b, c].forEach((p, k) => this.v.push(p[0], p[1], p[2], nx, ny, nz, col[0], col[1], col[2], mat, uvs[k][0], uvs[k][1]));
  };
  Malha.prototype.quad = function (a, b, c, d, col, mat, uv) {
    const q = uv || [0, 0, 0, 0];
    this.tri(a, b, c, col, mat, [q[0], q[3]], [q[2], q[3]], [q[2], q[1]]);
    this.tri(a, c, d, col, mat, [q[0], q[3]], [q[2], q[1]], [q[0], q[1]]);
  };
  // caixa orientada: centro (x,y), eixo (ex,ey) ao longo (largura w), frente para (ey,-ex) (prof. d), z0..z1; uv nas faces da frente e de trás
  Malha.prototype.caixa = function (x, y, ex, ey, w, d, z0, z1, col, mat, uv, semBase) {
    const nx = ey, ny = -ex, hw = w / 2, hd = d / 2;
    const P = (s, t) => [x + ex * s + nx * t, y + ey * s + ny * t];
    const a = P(-hw, hd), b = P(hw, hd), c = P(hw, -hd), e = P(-hw, -hd);
    const Z = (p, z) => [p[0], p[1], z];
    this.quad(Z(a, z0), Z(b, z0), Z(b, z1), Z(a, z1), col, uv ? 3 : mat, uv);
    this.quad(Z(c, z0), Z(e, z0), Z(e, z1), Z(c, z1), col, uv ? 3 : mat, uv);
    this.quad(Z(b, z0), Z(c, z0), Z(c, z1), Z(b, z1), col, mat);
    this.quad(Z(e, z0), Z(a, z0), Z(a, z1), Z(e, z1), col, mat);
    this.quad(Z(a, z1), Z(b, z1), Z(c, z1), Z(e, z1), col, mat === 0 ? 4 : mat);
  };
  // referencial da fachada: origem (x0,y0), eixo e ao longo, n para a rua
  function Ref(x0, y0, ex, ey) {
    const nx = ey, ny = -ex;
    return { ex, ey, nx, ny, at: (s, t) => [x0 + ex * s + nx * t, y0 + ey * s + ny * t] };
  }
  const deFrente = (ang) => { const a = ang * Math.PI / 180, nx = Math.cos(a), ny = Math.sin(a); return [-ny, nx]; };   // (ex,ey) com (ey,-ex) = n

  const BRANCO = C('#f3f4f2'), TELHADO = C('#c4c8cb'), MAQ = C('#9ea4a8'), VIDRO = C('#5f7f8f'), ACO = C('#5c6166'), LUZ = C('#fff3c4'),
    VERDE = C('#14a650'), AZUL = C('#003f8f'), VERM = C('#e1251b'), PISO = C('#b9bab3'), CONCRETO = C('#d9d8d2');
  const PAREDES = ['#f1ebdd', '#f5f5f2', '#e6e2da', '#f3e7c9', '#e9eef0', '#efe1d3'].map(C);

  // cruz de farmácia saliente: plano (n, z), centro (x,y,z)
  function cruzSaliente(M, x, y, nx, ny, z, r, col) {
    M.caixa(x, y, nx, ny, r * 0.62, 0.22, z - r, z + r, col, 7);
    M.caixa(x, y, nx, ny, r * 2, 0.22, z - r * 0.31, z + r * 0.31, col, 7);
  }
  // totem: poste, painel de duas faces com o letreiro (lendo para a rua) e cruz acesa no alto
  function totem(M, x, y, ex, ey, uv, bg, alto, larg) {
    const lw = larg || 2.6, lh = lw * CH / CW, top = alto || 4.6;
    M.caixa(x, y, ex, ey, 0.28, 0.28, 0, top - lh, ACO, 6);
    M.caixa(x, y, ex, ey, lw + 0.16, 0.36, top - lh - 0.08, top + 0.08, bg, 6);
    M.caixa(x, y, ex, ey, lw, 0.42, top - lh, top, bg, 6, uv);
    cruzSaliente(M, x, y, ex, ey, top + 0.75, 0.55, VERDE);
  }

  /* ---------- farmácia comum ---------- */
  function farmacia(M, s, ox, oy, sinal) {
    const [, , ang, W, D, , rede, modo, recuo] = s;
    const [ex, ey] = deFrente(ang), R = Ref(ox, oy, ex, ey);
    const bg = C(sinal.bg), uv = UV(sinal.cel), hs = hash(sinal.nome + ox.toFixed(0));
    if (modo === 1) { const p = R.at(0, D / 2 + Math.max(0.5, recuo - 0.8)); totem(M, p[0], p[1], R.nx, R.ny, uv, bg); return 1; }
    const cadeia = !!REDE[rede], dois = !cadeia && hs % 4 === 0;
    const H = cadeia ? 5.2 : dois ? 6.9 : 4.3, parede = cadeia ? BRANCO : PAREDES[hs % PAREDES.length];
    const c0 = R.at(0, 0), f = D / 2;
    M.caixa(c0[0], c0[1], ex, ey, W, D, 0, H, parede, 0);
    M.caixa(c0[0], c0[1], ex, ey, W - 0.7, D - 0.7, H, H + 0.06, TELHADO, 4);
    const q = R.at(-W * 0.18 + ((hs >>> 3) % 3) * 0.6, -D * 0.12); M.caixa(q[0], q[1], ex, ey, 1.6, 1.1, H, H + 0.9, MAQ, 6);
    // vitrine
    const g0 = R.at(-W / 2 + 0.6, f + 0.04), g1 = R.at(W / 2 - 0.6, f + 0.04);
    M.quad([g0[0], g0[1], 0.3], [g1[0], g1[1], 0.3], [g1[0], g1[1], 2.65], [g0[0], g0[1], 2.65], VIDRO, 1);
    if (dois) for (let k = 0; k < 2; k++) {   // janelas do andar de cima
      const a = R.at(-W / 2 + 0.9 + k * (W / 2), f + 0.04), b = R.at(-W / 2 + W / 2 - 0.4 + k * (W / 2), f + 0.04);
      M.quad([a[0], a[1], 4.6], [b[0], b[1], 4.6], [b[0], b[1], 6.0], [a[0], a[1], 6.0], VIDRO, 1);
    }
    // faixa na cor da rede e letreiro
    const zf = 2.85, zt = dois ? 4.25 : H + 0.25, fc = R.at(0, f + 0.15);
    M.caixa(fc[0], fc[1], ex, ey, W + 0.2, 0.5, zf, zt, bg, 2);
    const lw = Math.min(W * 0.78, 9.5), lh = Math.min(lw * CH / CW, zt - zf + (dois ? 0.2 : 0.6)), lc = R.at(0, f + 0.47);
    M.caixa(lc[0], lc[1], ex, ey, lh * CW / CH, 0.16, zf + 0.05, zf + 0.05 + lh, bg, 6, uv);
    // toldo/marquise
    const tc = R.at(0, f + 0.75); M.caixa(tc[0], tc[1], ex, ey, W - 1.0, 1.3, 2.68, 2.82, cadeia ? BRANCO : bg, 6);
    // cruz verde saliente no canto
    const cc = R.at(W / 2 - 0.45, f + 0.55), zc = Math.max(zt, H) + 1.35;   // no canto, passando do telhado: vista de longe
    M.caixa(cc[0], cc[1], R.nx, R.ny, 0.16, 0.16, Math.max(zt, H) - 0.6, zc - 0.8, ACO, 6);
    cruzSaliente(M, cc[0], cc[1], R.nx, R.ny, zc, 1.05, VERDE);
    return 0;
  }

  /* ---------- FARMAIS ---------- */
  function faixaFarmais(M, x, y, ex, ey, w, d, z0, z1) {   // faixa azul com fio vermelho embaixo, em volta do prédio
    M.caixa(x, y, ex, ey, w + 0.3, d + 0.3, z0, z1, AZUL, 2);
    M.caixa(x, y, ex, ey, w + 0.32, d + 0.32, z0 - 0.28, z0, VERM, 2);
  }
  function logoPlaca(M, x, y, ex, ey, w, z0, prof) {   // placa com o logo (duas faces), moldura branca
    const h = w * 178 / 508;
    M.caixa(x, y, ex, ey, w + 0.3, (prof || 0.3) - 0.06, z0 - 0.15, z0 + h + 0.15, BRANCO, 6);
    M.caixa(x, y, ex, ey, w, prof || 0.3, z0, z0 + h, AZUL, 6, UVL);
    return h;
  }
  function pilone(M, x, y, ex, ey, alto) {   // totem alto FARMAIS: coluna azul, logo no alto, cruz acesa
    const lw = 3.6, lh = lw * 178 / 508;
    M.caixa(x, y, ex, ey, 1.6, 0.7, 0, alto - lh, AZUL, 2);
    M.caixa(x, y, ex, ey, 1.64, 0.72, 0.9, 1.25, VERM, 2);
    logoPlaca(M, x, y, ex, ey, lw, alto - lh, 0.8);
    const p = [x, y]; cruzSaliente(M, p[0], p[1], ey, -ex, alto + 1.25, 0.8, VERM);
  }
  function placaTelhado(M, R, s, t, zb, w) {   // letreiro grande no telhado: estrutura de aço, logo, luminárias
    const p = R.at(s, t), h = w * 178 / 508;
    for (const f of [-0.36, 0.36]) { const q = R.at(s + w * f, t); M.caixa(q[0], q[1], R.ex, R.ey, 0.35, 1.6, zb, zb + 1.3, ACO, 6); }
    M.caixa(p[0], p[1], R.ex, R.ey, w * 0.9, 0.3, zb + 0.9, zb + 1.3, ACO, 6);
    logoPlaca(M, p[0], p[1], R.ex, R.ey, w, zb + 1.3, 0.5);
    const nl = Math.round(w / 3);
    for (let k = 0; k < nl; k++) for (const side of [-1, 1]) {
      const q = R.at(s + w * ((k + 0.5) / nl - 0.5), t + side * 0.7); M.caixa(q[0], q[1], R.ex, R.ey, 0.5, 0.3, zb + 1.3 + h + 0.2, zb + 1.3 + h + 0.4, LUZ, 7);
    }
  }
  function lojaFarmais(M, R, s0, t0, W, D, H, opt) {   // prédio FARMAIS no referencial R; fachada em t0 + D
    const c = R.at(s0 + W / 2, t0 + D / 2), f = t0 + D;
    M.caixa(c[0], c[1], R.ex, R.ey, W, D, 0, H, BRANCO, 0);
    M.caixa(c[0], c[1], R.ex, R.ey, W - 0.8, D - 0.8, H + 0.2, H + 0.26, TELHADO, 4);
    faixaFarmais(M, c[0], c[1], R.ex, R.ey, W, D, H - 1.9, H + 0.3);
    const g0 = R.at(s0 + 0.9, f + 0.05), g1 = R.at(s0 + W - 0.9, f + 0.05);
    M.quad([g0[0], g0[1], 0.3], [g1[0], g1[1], 0.3], [g1[0], g1[1], 3.3], [g0[0], g0[1], 3.3], VIDRO, 1);
    if (opt && opt.lado) {   // vitrine também na lateral (lado s0 + W)
      const a = R.at(s0 + W + 0.05, f - 0.8), b = R.at(s0 + W + 0.05, Math.max(t0 + 1, f - D + 1.5));
      M.quad([a[0], a[1], 0.3], [b[0], b[1], 0.3], [b[0], b[1], 3.3], [a[0], a[1], 3.3], VIDRO, 1);
    }
    // marquise azul com duas colunas
    const mc = R.at(s0 + W / 2, f + 1.1); M.caixa(mc[0], mc[1], R.ex, R.ey, W * 0.62, 2.2, 3.45, 3.75, AZUL, 6);
    for (const k of [-1, 1]) { const q = R.at(s0 + W / 2 + k * W * 0.28, f + 2.0); M.caixa(q[0], q[1], R.ex, R.ey, 0.3, 0.3, 0, 3.45, BRANCO, 6); }
    // logo grande na fachada, passando da platibanda
    const lc = R.at(s0 + W / 2, f + 0.3); logoPlaca(M, lc[0], lc[1], R.ex, R.ey, Math.min(W * 0.62, 10), H - 1.7, 0.3);
    // cruz vermelha acesa saliente no canto
    const cc = R.at(s0 + 0.4, f + 0.9);
    cruzSaliente(M, cc[0], cc[1], R.nx, R.ny, H - 0.9, 0.85, VERM);
    // casas de máquina
    for (const k of [0.25, 0.7]) { const q = R.at(s0 + W * k, t0 + D * 0.35); M.caixa(q[0], q[1], R.ex, R.ey, 1.8, 1.2, H + 0.26, H + 1.2, MAQ, 6); }
  }
  function farmais(M, it, oxy) {
    if (it.t === 'merc') {   // anexo encostado na fachada do mercado
      const [ox, oy] = oxy(it.hc), [a, b] = it.hf, fa = [ox + a[0], oy + a[1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const R = Ref(fa[0], fa[1], (b[0] - a[0]) / L, (b[1] - a[1]) / L), WA = it.wa, DA = 9, HA = Math.min(6.4, it.h - 2.4);
      lojaFarmais(M, R, it.sa, -0.4, WA, DA + 0.4, HA, { lado: true });
      placaTelhado(M, R, it.sa + WA / 2, -3.2, it.h, 15);
      const tp = Math.min(Math.max(it.dv - 3, DA + 3), DA + 6); const p = R.at(it.sa - 2.2, tp);   // ao lado do anexo, sem tapar a entrada
      pilone(M, p[0], p[1], R.ex, R.ey, 9);
      return;
    }
    const [ox, oy] = oxy(it.c), [ex, ey] = deFrente(it.a), R = Ref(ox, oy, ex, ey);
    if (it.t === 'rua') {
      const W = 16, D = 13;
      lojaFarmais(M, R, -W / 2, -D / 2, W, D, 7.4, {});
      const ga = R.at(-W / 2 + 1, D / 2 + 0.05), gb = R.at(W / 2 - 1, D / 2 + 0.05);   // janelas do andar de cima (atrás do logo, nas pontas)
      for (const [s1, s2] of [[-W / 2 + 0.8, -W / 2 + 2.6], [W / 2 - 2.6, W / 2 - 0.8]]) {
        const p = R.at(s1, D / 2 + 0.05), q = R.at(s2, D / 2 + 0.05);
        M.quad([p[0], p[1], 4.3], [q[0], q[1], 4.3], [q[0], q[1], 5.2], [p[0], p[1], 5.2], VIDRO, 1);
      }
      void ga; void gb;
      const pc = R.at(W / 2 + 1.2, D / 2 + 2.6); pilone(M, pc[0], pc[1], ex, ey, 7.5);
      const pz = R.at(0, 0.5); M.caixa(pz[0], pz[1], ex, ey, 19.5, 18.5, 0.02, 0.1, CONCRETO, 6);
      return;
    }
    // posto: lote 30 x 20 com loja FARMAIS à esquerda e cobertura das bombas à direita
    const pz = R.at(0, 0); M.caixa(pz[0], pz[1], ex, ey, 30, 20, 0.02, 0.1, PISO, 6);
    lojaFarmais(M, R, -14.5, -9, 12, 12, 5.8, { lado: true });
    const cob = R.at(6.5, 1.5);
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const q = R.at(6.5 + i * 4.5, 1.5 + j * 3.2); M.caixa(q[0], q[1], ex, ey, 0.5, 0.5, 0, 5.2, BRANCO, 6); }
    M.caixa(cob[0], cob[1], ex, ey, 15, 11, 5.2, 6.1, BRANCO, 6);
    M.caixa(cob[0], cob[1], ex, ey, 15.06, 11.06, 5.55, 5.8, C('#7b8a94'), 2);
    for (const j of [-1, 1]) {
      const q = R.at(6.5, 1.5 + j * 2.4); M.caixa(q[0], q[1], ex, ey, 7, 1.1, 0.1, 0.35, CONCRETO, 6);
      for (const i of [-1, 1]) { const b2 = R.at(6.5 + i * 2.0, 1.5 + j * 2.4); M.caixa(b2[0], b2[1], ex, ey, 0.9, 0.6, 0.35, 2.0, C('#e8e8e4'), 6); M.caixa(b2[0], b2[1], ex, ey, 0.92, 0.62, 1.55, 1.9, C('#7b8a94'), 6); }
    }
    const pc = R.at(-14, 9.2); pilone(M, pc[0], pc[1], ex, ey, 8.5);
  }

  /* ---------- shaders (mesmos do mercados-3d.js, + material 7 luz) ---------- */
  const VS = 'precision highp float;attribute vec3 a_p;attribute vec3 a_n;attribute vec3 a_c;attribute float a_m;attribute vec2 a_u;' +
    'uniform mat4 u_m;varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;' +
    'void main(){v_c=a_c;v_m=a_m;v_u=a_u;v_p=a_p;' +
    'v_l=0.70+0.34*max(dot(a_n,normalize(vec3(-0.45,0.55,0.9))),0.0)-0.05*max(dot(a_n,normalize(vec3(0.5,-0.6,0.2))),0.0);' +
    'gl_Position=u_m*vec4(a_p.x,-a_p.y,a_p.z,1.0);}';
  const FS = 'precision mediump float;uniform sampler2D u_t;uniform float u_n;' +
    'varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;' +
    'void main(){vec3 c=v_c;float em=0.0;' +
    'if(v_m>0.5&&v_m<1.5){float m=fract((v_p.x+v_p.y)/1.8);c=mix(c*0.55,mix(c,vec3(0.78,0.86,0.9),smoothstep(0.3,3.0,v_p.z)),step(0.07,m));em=0.85*step(0.07,m);}' +
    'else if(v_m>1.5&&v_m<2.5){em=0.4;}' +
    'else if(v_m>2.5&&v_m<3.5){c=texture2D(u_t,v_u).rgb;em=0.9;}' +
    'else if(v_m>3.5&&v_m<4.5){c*=0.93+0.07*step(0.5,fract((v_p.x*0.37+v_p.y*0.93)*1.25));}' +
    'else if(v_m>6.5){em=1.0;}' +
    'else if(v_m<0.5){c*=mix(0.8,1.0,smoothstep(0.0,1.2,v_p.z));}' +
    'vec3 d=c*(v_m>2.5&&v_m<3.5||v_m>6.5?max(v_l,0.97):v_l);vec3 col=mix(d,d*vec3(0.34,0.37,0.5),u_n);' +
    'if(em>0.0){vec3 glow=v_m>0.5&&v_m<1.5?vec3(1.0,0.9,0.66):c*1.3;col=mix(col,glow,u_n*em);}' +
    'gl_FragColor=vec4(col,1.0);}';

  function camada(dados) {
    let gl, prog, vbo, tex, origem, u; const L = {}, blocos = [];
    return {
      id: ID, type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        try {
          gl = g;
          const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
          prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
          ['a_p', 'a_n', 'a_c', 'a_m', 'a_u'].forEach((k) => { L[k] = gl.getAttribLocation(prog, k); });
          ['u_m', 'u_t', 'u_n'].forEach((k) => { L[k] = gl.getUniformLocation(prog, k); });
          const MC = window.maplibregl.MercatorCoordinate;
          origem = MC.fromLngLat([-54.58, -25.53]); u = origem.meterInMercatorCoordinateUnits();
          const oxy = (ll) => { const p = MC.fromLngLat(ll); return [(p.x - origem.x) / u, -(p.y - origem.y) / u]; };
          // letreiros (células do atlas)
          const cel = new Map(), sinais = dados.s.map((s) => {
            const nome = dados.nomes[s[5]], [top, txt, bg, fg] = letreiro(nome, s[6]), k = [top, txt, bg, fg].join('|');
            if (!cel.has(k) && cel.size < CAP) cel.set(k, cel.size);
            return { nome, bg, cel: cel.has(k) ? cel.get(k) : 0 };
          });
          const cv = atlas(cel);
          // malhas por bloco de 1,5 km
          const porBloco = new Map(), bloco = (x, y) => {
            const k = Math.floor(x / BLOCO) + ',' + Math.floor(y / BLOCO);
            if (!porBloco.has(k)) porBloco.set(k, { M: new Malha(), x: (Math.floor(x / BLOCO) + 0.5) * BLOCO, y: (Math.floor(y / BLOCO) + 0.5) * BLOCO });
            return porBloco.get(k).M;
          };
          dados.s.forEach((s, i) => { const [ox, oy] = oxy([s[0], s[1]]); S.totens += farmacia(bloco(ox, oy), s, ox, oy, sinais[i]); });
          for (const it of dados.farmais) { const [ox, oy] = oxy(it.hc || it.c); farmais(bloco(ox, oy), it, oxy); }
          let tot = 0; const partes = [];
          for (const b of porBloco.values()) { blocos.push({ x: b.x, y: b.y, v0: tot / 12, n: b.M.v.length / 12 }); tot += b.M.v.length; partes.push(b.M.v); }
          const vd = new Float32Array(tot); let o = 0; for (const p of partes) { vd.set(p, o); o += p.length; }
          S.tris = tot / 36; S.blocos = blocos.length;
          vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, vd, gl.STATIC_DRAW);
          tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        } catch (e) { S.erro = String(e); console.warn('farmacias-3d', e); blocos.length = 0; }
      },
      render(g, matrix) {
        if (!blocos.length) return;
        const V = window.__VOO__, voo = !!(V && V.ativo); if (map.getZoom() < Z_DRAW && !voo) return;
        const P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const cc = window.maplibregl.MercatorCoordinate.fromLngLat(map.getCenter()), cx = (cc.x - origem.x) / u, cy = -(cc.y - origem.y) / u;
        const nf = window.__FOZ_NIGHT__, fase = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) gl.bindVertexArray(null);
        gl.useProgram(prog); gl.uniformMatrix4fv(L.u_m, false, P); gl.uniform1f(L.u_n, fase);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(L.u_t, 0);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        [['a_p', 3, 0], ['a_n', 3, 12], ['a_c', 3, 24], ['a_m', 1, 36], ['a_u', 2, 40]].forEach(([k, n, o]) => {
          if (L[k] < 0) return; gl.enableVertexAttribArray(L[k]); gl.vertexAttribPointer(L[k], n, gl.FLOAT, false, 48, o);
          if (gl.vertexAttribDivisor) gl.vertexAttribDivisor(L[k], 0); });
        let n = 0;
        for (const b of blocos) {
          if (Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy)) > LONGE + BLOCO / 2) continue;
          gl.drawArrays(gl.TRIANGLES, b.v0, b.n); n++;
        }
        S.desenhados = n;
        ['a_p', 'a_n', 'a_c', 'a_m', 'a_u'].forEach((k) => { if (L[k] >= 0) gl.disableVertexAttribArray(L[k]); });
      },
      onRemove() { if (gl) { gl.deleteBuffer(vbo); gl.deleteTexture(tex); gl.deleteProgram(prog); } }
    };
  }

  /* ---------- tira o bloco genérico embaixo dos prédios novos (por id); convive com o filtro do mercados-3d.js ---------- */
  const CAMADAS_PREDIO = ['footprints-walls', 'footprints-roofs'];
  function instalaFiltro(ids) {
    if (!ids.length) return;
    const EXCL = ['!', ['in', ['id'], ['literal', ids]]], MARCA = JSON.stringify(EXCL);
    const orig = map.setFilter.bind(map);
    const junta = (f) => (!f ? EXCL : JSON.stringify(f).indexOf(MARCA) >= 0 ? f : ['all', f, EXCL]);
    map.setFilter = function (id, f, o) { return orig(id, CAMADAS_PREDIO.indexOf(id) >= 0 ? junta(f) : f, o); };
    for (const id of CAMADAS_PREDIO) if (map.getLayer(id)) orig(id, junta(map.getFilter(id)));
    S.escondidos = ids.length;
  }

  async function carrega() {
    pedido = true;
    try {
      const r = await fetch(URL_DADOS); if (!r.ok) throw new Error('farmacias ' + r.status);
      const txt = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
      const dados = JSON.parse(txt);
      instalaFiltro(dados.esconder);
      const antes = map.getLayer('veg-trees') ? 'veg-trees' : undefined;
      map.addLayer(camada(dados), antes);
      S.farmais = dados.farmais.length; S.farmacias = dados.s.length;
    } catch (e) { pedido = false; S.erro = String(e); console.warn('farmacias-3d', e); }
  }
  function olha() { const V = window.__VOO__; if (!pedido && (map.getZoom() >= Z_LOAD || (V && V.ativo))) carrega(); }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 250); return; }
    if (map) return;
    map = s.map; map.on('moveend', olha); olha();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
