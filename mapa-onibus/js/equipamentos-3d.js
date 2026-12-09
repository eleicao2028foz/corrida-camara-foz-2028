/* Equipamentos públicos 3D: UBS, UPAs, CRAS, escolas municipais e estaduais, CMEIs (os mesmos pontos do painel lateral
   das secretarias) e as universidades de Foz (lado brasileiro).
   - Dados: data/equipamentos/equipamentos.json.gz (gerado por data/gen_equipamentos.py): para cada equipamento, os prédios
     com o contorno real do lote (Open Buildings/OSM), a fachada virada para a rua e os anexos que couberam no espaço livre
     (marquise, quadra coberta, quadra aberta, parquinho, baia de ambulância, mastros, portal).
   - Cada tipo com a sua cara: UBS branca com faixa azul e cruz verde; UPA 24h maior, branca e vermelha, com baia e
     ambulâncias; CRAS com telhado de cerâmica e faixa roxa; escola municipal amarela e azul com quadra coberta;
     colégio estadual de dois andares, verde, com quadra aberta; CMEI colorido com parquinho; universidades com pele de
     vidro, faixa na cor da instituição, portal com o nome e mastros. À noite acendem letreiros, faixas, luminárias e
     algumas janelas (a UPA fica toda acesa).
   - Malhas montadas em código só para os blocos de 1,5 km perto do centro da tela (os longe são apagados da GPU).
     Baixa a partir do zoom 13,5 (ou no voo); desenha a partir do 14. Prédios genéricos embaixo somem (por id) e as
     árvores ilustrativas saem de dentro dos anexos.
   Para desligar: ?equip=0 na URL. */
(function () {
  'use strict';
  if (/[?&]equip=0\b/.test(location.search)) return;
  const URL_DADOS = 'data/equipamentos/equipamentos.json.gz?v=equip-v3', Z_LOAD = 13.5, Z_DRAW = 14, ID = 'equipamentos-3d';
  const BLOCO = 1500, LONGE = 2600, APAGA = 6000;
  const S = { equipamentos: 0, predios: 0, blocos: 0, montados: 0, tris: 0, desenhados: 0, escondidos: 0, erro: null };
  window.__EQUIP3D__ = S;
  let map = null, pedido = false;
  const C = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };

  /* ---------- estilos ---------- */
  const CMEI_COR = ['#f7b733', '#4fc3f7', '#ef6f6c', '#8bc34a', '#ba68c8'];
  const EST = {
    ubs: { parede: '#f4f5f1', faixa: '#1c63b7', barra: '#2e9e5b', telhado: '#c9ccc9', placa: ['#1c63b7', '#ffffff'], cruz: '#2e9e5b', jan: 5 },
    upa: { parede: '#f6f6f3', faixa: '#d32f2f', barra: '#9aa0a4', telhado: '#c6c9c9', placa: ['#d32f2f', '#ffffff'], cruz: '#d32f2f', jan: 1 },
    cras: { parede: '#f5ecd9', faixa: '#7b5cc4', barra: '#7b5cc4', telhado: '#b8573c', placa: ['#7b5cc4', '#ffffff'], jan: 5 },
    em: { parede: '#f7e9b5', faixa: '#2f6db5', barra: '#2f6db5', telhado: '#c8c6bd', placa: ['#2f6db5', '#ffffff'], jan: 5 },
    ee: { parede: '#eef0ec', faixa: '#1f8a4c', barra: '#1f8a4c', andar: '#f2c230', telhado: '#c3c7c4', placa: ['#1f8a4c', '#ffffff'], jan: 5 },
    cmei: { parede: '#fffaf0', faixa: '#ef6f6c', barra: '#4fc3f7', telhado: '#e9d9b6', placa: ['#ef6f6c', '#ffffff'], jan: 5, cores: CMEI_COR },
    uni: { parede: '#e7eaec', faixa: '#0b6e4f', barra: '#9aa3a8', telhado: '#bfc5c9', placa: ['#0b6e4f', '#ffffff'], jan: 5, pele: true }
  };

  /* ---------- atlas de letreiros (por bloco): células 256 x 64 ---------- */
  const CW = 256, CH = 64;
  const F = (px) => '800 ' + px + 'px "Nunito", "Arial Black", Arial, sans-serif';
  function atlas(cels) {
    const n = Math.max(1, cels.size), rows = Math.ceil(n / 4); let AH = 64; while (AH < rows * CH) AH *= 2;
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = AH;
    const g = cv.getContext('2d');
    for (const [k, i] of cels) {
      const [top, txt, bg, fg, arco] = k.split('|');
      const x = (i % 4) * CW, y = Math.floor(i / 4) * CH;
      g.fillStyle = bg; g.fillRect(x, y, CW, CH);
      if (arco === '1') { CMEI_COR.forEach((c, j) => { g.fillStyle = c; g.fillRect(x + j * CW / 5, y + CH - 8, CW / 5, 8); }); }
      else { g.fillStyle = fg; g.globalAlpha = 0.8; g.fillRect(x + 10, y + CH - 8, CW - 20, 3); g.globalAlpha = 1; }
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      const mw = CW - 18;
      if (top) {
        let fs = 13; g.font = F(fs); while (g.measureText(top).width > mw && fs > 7) { fs -= 1; g.font = F(fs); }
        g.fillText(top, x + CW / 2, y + 13);
        fs = 30; g.font = F(fs); while (g.measureText(txt).width > mw && fs > 10) { fs -= 1; g.font = F(fs); }
        g.fillText(txt, x + CW / 2, y + 37);
      } else {
        let fs = 36; g.font = F(fs); while (g.measureText(txt).width > mw && fs > 10) { fs -= 1; g.font = F(fs); }
        g.fillText(txt, x + CW / 2, y + 30);
      }
    }
    return { cv, AH };
  }

  /* ---------- malha: x leste, y norte, z cima (metros); mat: 0 parede 1 vidro aceso 2 faixa 3 letreiro 4 telhado 5 vidro (algumas acesas) 6 liso 7 luz ---------- */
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
  Malha.prototype.caixa = function (x, y, ex, ey, w, d, z0, z1, col, mat, uv, topo) {
    const nx = ey, ny = -ex, hw = w / 2, hd = d / 2;
    const P = (s, t) => [x + ex * s + nx * t, y + ey * s + ny * t];
    const a = P(-hw, hd), b = P(hw, hd), c = P(hw, -hd), e = P(-hw, -hd);
    const Z = (p, z) => [p[0], p[1], z];
    this.quad(Z(a, z0), Z(b, z0), Z(b, z1), Z(a, z1), col, uv ? 3 : mat, uv);
    this.quad(Z(c, z0), Z(e, z0), Z(e, z1), Z(c, z1), col, uv ? 3 : mat, uv);
    this.quad(Z(b, z0), Z(c, z0), Z(c, z1), Z(b, z1), col, mat);
    this.quad(Z(e, z0), Z(a, z0), Z(a, z1), Z(e, z1), col, mat);
    this.quad(Z(a, z1), Z(b, z1), Z(c, z1), Z(e, z1), topo || col, mat === 0 ? 4 : mat);
  };
  Malha.prototype.cil = function (x, y, r, z0, z1, col, mat, n) {
    n = n || 12;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
      const p0 = [x + Math.cos(a0) * r, y + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, y + Math.sin(a1) * r];
      this.quad([p0[0], p0[1], z0], [p1[0], p1[1], z0], [p1[0], p1[1], z1], [p0[0], p0[1], z1], col, mat);
      this.tri([x, y, z1], [p0[0], p0[1], z1], [p1[0], p1[1], z1], col, mat === 0 ? 4 : mat);
    }
  };
  // laje fina só com o topo (pisos de quadra, parquinho)
  Malha.prototype.piso = function (x, y, ex, ey, w, d, z, col, mat) {
    const nx = ey, ny = -ex, hw = w / 2, hd = d / 2, P = (s, t) => [x + ex * s + nx * t, y + ey * s + ny * t, z];
    this.quad(P(-hw, hd), P(hw, hd), P(hw, -hd), P(-hw, -hd), col, mat === undefined ? 6 : mat);
  };
  function Ref(x0, y0, ex, ey) { const nx = ey, ny = -ex; return { ex, ey, nx, ny, at: (s, t) => [x0 + ex * s + nx * t, y0 + ey * s + ny * t] }; }

  // triangulação por orelhas (anel anti-horário, poucos vértices)
  function orelhas(P) {
    const n = P.length, idx = []; for (let i = 0; i < n; i++) idx.push(i);
    const out = [], cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const dentro = (p, a, b, c) => cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0;
    let guarda = 0;
    while (idx.length > 3 && guarda++ < 2000) {
      let achou = false;
      for (let k = 0; k < idx.length; k++) {
        const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
        const a = P[i0], b = P[i1], c = P[i2];
        if (cr(a, b, c) <= 1e-9) continue;
        let ok = true;
        for (const j of idx) { if (j === i0 || j === i1 || j === i2) continue; if (dentro(P[j], a, b, c)) { ok = false; break; } }
        if (!ok) continue;
        out.push(i0, i1, i2); idx.splice(k, 1); achou = true; break;
      }
      if (!achou) break;
    }
    if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
    return out;
  }

  const BRANCO = C('#f3f4f2'), CONCRETO = C('#d4d3cd'), ACO = C('#6b7177'), LUZ = C('#fff3c4'), VIDRO = C('#5f7f8f'), ESCURO = C('#24282e'),
    VERDE_Q = C('#3f8f6b'), AZUL_Q = C('#3b7dc4'), LINHA = C('#f4f4ee'), METAL = C('#c9d1d6'), BORRACHA = C('#6cc070');

  /* ---------- prédio extrudado ---------- */
  function predio(M, ring, h, lv, flags, fi, E, uv, tipo, semente) {
    const n = ring.length, FH = lv > 1 ? h / lv : h, pele = !!E.pele;
    const par = C(E.parede), fx = C(E.faixa), br = C(E.barra), tel = C(E.telhado);
    let cx = 0, cy = 0; ring.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= n; cy /= n;
    const gab = flags & 1;
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.25) continue;
      const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
      const off = (p, o) => [p[0] + nx * o, p[1] + ny * o];
      const Q = (s0, s1, z0, z1, o, col, mat) => {
        const p0 = off([a[0] + ex * s0, a[1] + ey * s0], o), p1 = off([a[0] + ex * s1, a[1] + ey * s1], o);
        M.quad([p0[0], p0[1], z0], [p1[0], p1[1], z0], [p1[0], p1[1], z1], [p0[0], p0[1], z1], col, mat);
      };
      const pc = E.cores ? C(E.cores[(i + semente) % E.cores.length]) : null;
      Q(0, L, 0, h, 0, par, 0);
      if (!pele) Q(0, L, 0, 0.85, 0.03, pc || br, 6);    // barra
      if (E.andar && lv > 1) for (let f = 1; f < lv; f++) Q(0, L, f * FH - 0.18, f * FH + 0.12, 0.05, C(E.andar), 6);
      // janelas
      if (L > 2.4) {
        const porta = i === fi && !gab ? L / 2 : -99;
        for (let f = 0; f < lv; f++) {
          const z0 = f * FH + (pele ? 0.55 : 1.0), z1 = f * FH + (pele ? FH - 0.45 : Math.min(2.2, FH - 0.5));
          if (pele) { if (L > 3) Q(0.6, L - 0.6, z0, z1, 0.04, VIDRO, E.jan); continue; }
          const nj = Math.max(1, Math.floor((L - 1.2 + 0.9) / 2.5)), pas = (L - 1.2) / nj;
          for (let k = 0; k < nj; k++) {
            const s0 = 0.6 + k * pas + 0.45, s1 = 0.6 + (k + 1) * pas - 0.45;
            if (f === 0 && Math.abs((s0 + s1) / 2 - porta) < 2.6) continue;
            if (s1 - s0 > 0.5) Q(s0, s1, z0, z1, 0.04, VIDRO, E.jan);
          }
        }
        if (porta > 0) { Q(porta - 1.3, porta + 1.3, 0, 2.5, 0.05, VIDRO, 1); Q(porta - 1.45, porta + 1.45, 2.5, 2.7, 0.05, fx, 2); }
      }
      if (gab) Q(0, L, h - 0.55, h - 0.2, 0.05, fx, 2);
      else { Q(0, L, h - 0.6, h + 0.45, 0.07, pc || fx, 2); Q(0, L, h - 0.6, h + 0.45, -0.18, par, 6); }   // platibanda (fora e dentro)
    }
    if (gab) telhadoDuasAguas(M, ring, h, fi, tel, par);
    else {
      const T = orelhas(ring);
      for (let k = 0; k < T.length; k += 3) {
        const A = ring[T[k]], B = ring[T[k + 1]], Cc = ring[T[k + 2]];
        M.tri([A[0], A[1], h + 0.05], [B[0], B[1], h + 0.05], [Cc[0], Cc[1], h + 0.05], tel, 4);
      }
      if (tipo === 'uni' && fi >= 0 && n >= 4) {   // coroa envidraçada no prédio principal do campus
        const [ux, uy] = eixo(ring, fi), kk = caixaDe(ring, ux, uy), fa = ring[fi], fb = ring[(fi + 1) % n], fl = Math.hypot(fb[0] - fa[0], fb[1] - fa[1]);
        const cw = Math.min(fl * 0.5, 26), cd = Math.min(kk.d * 0.5, 9), ox = ey0(ux, uy), mx = (fa[0] + fb[0]) / 2 - ox[0] * cd / 2 - 0.6, my = (fa[1] + fb[1]) / 2 - ox[1] * cd / 2 - 0.6;
        if (cw > 8 && cd > 4) {
          M.caixa(mx, my, ux, uy, cw, cd, h, h + 4.4, C('#a9c1cd'), E.jan);
          M.caixa(mx, my, ux, uy, cw + 0.4, cd + 0.4, h + 4.4, h + 4.9, fx, 2);
        }
      }
      if (n >= 4 && ring.length) {   // caixa d'água / máquinas no telhado
        const q = semente % 3;
        if (tipo !== 'uni' || q) M.caixa(cx, cy, 1, 0, 2.2, 2.2, h + 0.05, h + 1.5, C('#9ea4a8'), 6);
      }
    }
  }
  function ey0(ux, uy) { return [uy, -ux]; }   // normal para fora (anel anti-horário)
  function eixo(ring, fi) {
    const a = ring[fi], b = ring[(fi + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  }
  function caixaDe(ring, ex, ey) {   // retângulo orientado que envolve o anel
    const nx = ey, ny = -ex; let s0 = 1e9, s1 = -1e9, t0 = 1e9, t1 = -1e9;
    for (const p of ring) { const s = p[0] * ex + p[1] * ey, t = p[0] * nx + p[1] * ny; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    return { s0, s1, t0, t1, cx: ex * (s0 + s1) / 2 + nx * (t0 + t1) / 2, cy: ey * (s0 + s1) / 2 + ny * (t0 + t1) / 2, w: s1 - s0, d: t1 - t0 };
  }
  function telhadoDuasAguas(M, ring, h, fi, tel, par) {
    let [ex, ey] = eixo(ring, fi >= 0 ? fi : 0);
    let k = caixaDe(ring, ex, ey);
    if (k.d > k.w) { const t = ex; ex = -ey; ey = t; k = caixaDe(ring, ex, ey); }
    const R = Ref(k.cx, k.cy, ex, ey), hw = k.w / 2 + 0.5, hd = k.d / 2 + 0.6, sub = Math.min(2.6, k.d * 0.32);
    const P = (s, t, z) => { const p = R.at(s, t); return [p[0], p[1], z]; };
    M.quad(P(-hw, hd, h - 0.1), P(hw, hd, h - 0.1), P(hw, 0, h + sub), P(-hw, 0, h + sub), tel, 4);
    M.quad(P(hw, -hd, h - 0.1), P(-hw, -hd, h - 0.1), P(-hw, 0, h + sub), P(hw, 0, h + sub), tel, 4);
    for (const s of [-1, 1]) M.tri(P(s * (hw - 0.5), hd - 0.6, h - 0.1), P(s * (hw - 0.5), -hd + 0.6, h - 0.1), P(s * (hw - 0.5), 0, h + sub - 0.1), par, 0);
    M.caixa(k.cx, k.cy, ex, ey, k.w + 1.1, 0.35, h + sub - 0.05, h + sub + 0.18, C('#8f3f2b'), 6);   // cumeeira
  }

  /* ---------- letreiros, cruz, anexos ---------- */
  function letreiro(M, ring, h, fi, uv, bg, tipo, gab) {
    if (fi < 0) return;
    const a = ring[fi], b = ring[(fi + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
    const base = tipo === 'uni' ? 30 : tipo === 'upa' ? 14 : tipo === 'ee' || tipo === 'em' ? 12 : 9;
    const sw = Math.max(3.2, Math.min(L * 0.78, base)), sh = sw * CH / CW;
    const mx = (a[0] + b[0]) / 2 + nx * 0.22, my = (a[1] + b[1]) / 2 + ny * 0.22;
    const z0 = gab ? h - 0.55 - sh : tipo === 'uni' ? h + 0.5 : h - 0.35;
    M.caixa(mx, my, ex, ey, sw + 0.2, 0.22, z0 - 0.1, z0 + sh + 0.1, C(bg), 6);
    M.caixa(mx, my, ex, ey, sw, 0.3, z0, z0 + sh, C(bg), 6, uv);
    if (tipo === 'uni') for (const s of [-0.35, 0.35]) { const p = [mx + ex * sw * s - nx * 0.4, my + ey * sw * s - ny * 0.4]; M.caixa(p[0], p[1], ex, ey, 0.25, 0.25, h, z0, ACO, 6); }
    return { mx, my, ex, ey, nx, ny, L, sw };
  }
  function cruz(M, P, h, cor) {   // placa com cruz no canto da fachada
    if (!P || P.L < 8) return;
    const s = Math.min(P.L / 2 - 1.4, P.sw / 2 + 1.6), x = P.mx + P.ex * s, y = P.my + P.ey * s, z = h - 2.3;
    M.caixa(x, y, P.ex, P.ey, 1.5, 0.14, z, z + 1.5, C(cor), 6);
    const fx = x + P.nx * 0.09, fy = y + P.ny * 0.09;
    M.caixa(fx, fy, P.ex, P.ey, 1.0, 0.06, z + 0.6, z + 0.9, BRANCO, 7);
    M.caixa(fx, fy, P.ex, P.ey, 0.3, 0.06, z + 0.25, z + 1.25, BRANCO, 7);
  }
  function linhasQuadra(M, R, w, d, z) {
    const L = (s, t, lw, ld) => { const p = R.at(s, t); M.caixa(p[0], p[1], R.ex, R.ey, lw, ld, z, z + 0.02, LINHA, 6); };
    L(0, d / 2 - 0.1, w, 0.12); L(0, -d / 2 + 0.1, w, 0.12); L(w / 2 - 0.1, 0, 0.12, d); L(-w / 2 + 0.1, 0, 0.12, d); L(0, 0, 0.12, d);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; L(Math.cos(a) * 1.8, Math.sin(a) * 1.8, 0.35, 0.35); }
    for (const s of [-1, 1]) { L(s * (w / 2 - 3), 0, 0.12, d * 0.45); L(s * (w / 2 - 1.5), d * 0.225, 3, 0.12); L(s * (w / 2 - 1.5), -d * 0.225, 3, 0.12); }
  }
  function traves(M, R, w, z) {
    for (const s of [-1, 1]) {
      for (const t of [-1.5, 1.5]) { const p = R.at(s * (w / 2 - 0.3), t); M.caixa(p[0], p[1], R.ex, R.ey, 0.12, 0.12, z, z + 2, BRANCO, 6); }
      const p = R.at(s * (w / 2 - 0.3), 0); M.caixa(p[0], p[1], R.ex, R.ey, 0.12, 3.1, z + 1.9, z + 2.02, BRANCO, 6);
    }
  }
  function anexo(M, a, x0, y0, E, uvPortal, cor) {
    const [k, cx, cy, ang, w, d] = a, A = ang * Math.PI / 180, ex = Math.cos(A), ey = Math.sin(A);
    const R = Ref(x0 + cx, y0 + cy, ex, ey), at = (s, t) => R.at(s, t), fx = C(E.faixa);
    if (k === 'mq') {   // marquise da entrada, com faixa e dois pilares
      const c = at(0, 0); M.caixa(c[0], c[1], ex, ey, w, d, 2.95, 3.2, BRANCO, 6);
      const f = at(0, d / 2 - 0.06); M.caixa(f[0], f[1], ex, ey, w + 0.1, 0.12, 2.8, 3.3, fx, 2);   // frente (lado de fora)
      for (const s of [-1, 1]) { const p = at(s * (w / 2 - 0.3), d / 2 - 0.35); M.caixa(p[0], p[1], ex, ey, 0.3, 0.3, 0, 2.95, BRANCO, 6); }
      for (const s of [-0.25, 0.25]) { const p = at(s * w, 0); M.caixa(p[0], p[1], ex, ey, 0.9, 0.5, 2.88, 2.95, LUZ, 7); }
    } else if (k === 'qc' || k === 'qa') {   // quadra (coberta com arco metálico, ou aberta com postes de luz)
      const c = at(0, 0);
      M.caixa(c[0], c[1], ex, ey, w, d, 0.0, 0.08, C('#b9bbb3'), 6);
      M.piso(c[0], c[1], ex, ey, w - 1.6, d - 1.6, 0.09, k === 'qc' ? VERDE_Q : AZUL_Q, 6);
      linhasQuadra(M, R, w - 2.2, d - 2.2, 0.09); traves(M, R, w - 2.2, 0.09);
      if (k === 'qc') {
        const H = 6, ap = 2.4, ns = 10, hd = d / 2 + 0.4;
        for (let s = -w / 2 + 0.4; s <= w / 2 - 0.3; s += (w - 0.8) / Math.max(2, Math.round(w / 5))) for (const t of [-1, 1]) {
          const p = at(s, t * (d / 2 - 0.2)); M.caixa(p[0], p[1], ex, ey, 0.35, 0.35, 0, H, ACO, 6);
        }
        const arc = (i) => { const th = -1 + 2 * i / ns, y = th * hd, z = H + ap * (1 - th * th); return [y, z]; };
        for (let i = 0; i < ns; i++) {
          const [t0, z0] = arc(i), [t1, z1] = arc(i + 1);
          const p = (s, t, z) => { const q = at(s, t); return [q[0], q[1], z]; };
          M.quad(p(-w / 2 - 0.4, t0, z0), p(w / 2 + 0.4, t0, z0), p(w / 2 + 0.4, t1, z1), p(-w / 2 - 0.4, t1, z1), METAL, 4);
        }
        for (const s of [-1, 1]) { const p = at(s * (w / 2 + 0.42), 0); M.caixa(p[0], p[1], ex, ey, 0.14, 2 * hd, H - 0.4, H + 0.05, fx, 2); }
        for (const s of [-0.3, 0, 0.3]) { const p = at(s * w, 0); M.caixa(p[0], p[1], ex, ey, 1.2, 0.5, H + 0.3, H + 0.45, LUZ, 7); }
      } else {
        for (const s of [-1, 1]) for (const t of [-1, 1]) {
          const p = at(s * (w / 2 - 0.3), t * (d / 2 - 0.3)); M.caixa(p[0], p[1], ex, ey, 0.25, 0.25, 0, 8, ACO, 6);
          const q = at(s * (w / 2 - 0.9), t * (d / 2 - 0.9)); M.caixa(q[0], q[1], ex, ey, 1.0, 0.6, 7.7, 8.1, LUZ, 7);
        }
        for (const t of [-1, 1]) { const p = at(0, t * (d / 2 - 0.15)); M.caixa(p[0], p[1], ex, ey, w - 0.6, 0.06, 0, 1.8, C('#7d8a86'), 6); }   // alambrado baixo
      }
    } else if (k === 'pq') {   // parquinho do CMEI
      const c = at(0, 0); M.caixa(c[0], c[1], ex, ey, w, d, 0, 0.1, BORRACHA, 6);
      const cores = CMEI_COR.map(C);
      // torre com escorregador
      const tx = -w / 2 + 2.2, ty = 0.3;
      for (const s of [-0.7, 0.7]) for (const t of [-0.7, 0.7]) { const p = at(tx + s, ty + t); M.caixa(p[0], p[1], ex, ey, 0.16, 0.16, 0.1, 2.5, cores[2], 6); }
      const pl = at(tx, ty); M.caixa(pl[0], pl[1], ex, ey, 1.6, 1.6, 1.25, 1.4, cores[1], 6);
      M.caixa(pl[0], pl[1], ex, ey, 1.9, 1.9, 2.5, 2.7, cores[0], 6);
      const p0 = at(tx + 0.8, ty), p1 = at(tx + 3.3, ty);
      for (const t of [-0.35, 0.35]) {
        const q0 = [p0[0] + R.nx * t, p0[1] + R.ny * t], q1 = [p1[0] + R.nx * t, p1[1] + R.ny * t];
        M.quad([q0[0], q0[1], 1.3], [q1[0], q1[1], 0.15], [q1[0], q1[1], 0.45], [q0[0], q0[1], 1.6], cores[3], 6);
      }
      const r0 = [p0[0] - R.nx * 0.35, p0[1] - R.ny * 0.35], r1 = [p0[0] + R.nx * 0.35, p0[1] + R.ny * 0.35], r2 = [p1[0] + R.nx * 0.35, p1[1] + R.ny * 0.35], r3 = [p1[0] - R.nx * 0.35, p1[1] - R.ny * 0.35];
      M.quad([r0[0], r0[1], 1.32], [r1[0], r1[1], 1.32], [r2[0], r2[1], 0.17], [r3[0], r3[1], 0.17], cores[0], 6);
      // balanço
      const bx = w / 2 - 2.0;
      for (const t of [-1.3, 1.3]) for (const s of [-0.35, 0.35]) { const p = at(bx + s, t); M.caixa(p[0], p[1], ex, ey, 0.12, 0.12, 0.1, 2.3, cores[1], 6); }
      const tb = at(bx, 0); M.caixa(tb[0], tb[1], ex, ey, 0.14, 2.8, 2.2, 2.34, cores[1], 6);
      for (const t of [-0.6, 0.6]) {
        const p = at(bx, t); M.caixa(p[0], p[1], ex, ey, 0.25, 0.5, 0.5, 0.58, cores[0], 6);
        for (const u of [-0.22, 0.22]) { const q = at(bx, t + u); M.caixa(q[0], q[1], ex, ey, 0.03, 0.03, 0.58, 2.2, ESCURO, 6); }
      }
      // gangorra e caixa de areia
      const gp = at(0.4, -d / 2 + 1.4); M.caixa(gp[0], gp[1], ex, ey, 2.6, 0.25, 0.45, 0.55, cores[3], 6); M.caixa(gp[0], gp[1], ex, ey, 0.3, 0.3, 0.1, 0.45, cores[2], 6);
      const ar = at(0.6, d / 2 - 1.5); M.caixa(ar[0], ar[1], ex, ey, 2.4, 1.8, 0.1, 0.32, cores[4], 6); M.piso(ar[0], ar[1], ex, ey, 2.0, 1.4, 0.3, C('#e8d39a'), 6);
    } else if (k === 'ab') {   // baia de ambulância da UPA
      const c = at(0, 0); M.caixa(c[0], c[1], ex, ey, w, d, 0, 0.08, CONCRETO, 6);
      M.caixa(c[0], c[1], ex, ey, w, d, 4.2, 4.45, BRANCO, 6);
      for (const t of [-1, 1]) { const f = at(0, t * (d / 2 - 0.06)); M.caixa(f[0], f[1], ex, ey, w + 0.1, 0.12, 4.05, 4.6, fx, 2); }
      for (const s of [-1, 1]) for (const t of [-1, 1]) { const p = at(s * (w / 2 - 0.4), t * (d / 2 - 0.4)); M.caixa(p[0], p[1], ex, ey, 0.4, 0.4, 0, 4.2, BRANCO, 6); }
      for (const s of [-0.3, 0.3]) { const p = at(s * w, 0); M.caixa(p[0], p[1], ex, ey, 1.4, 0.5, 4.12, 4.2, LUZ, 7); }
      for (const t of [-1, 1]) {   // duas ambulâncias
        const q = at(0.6, t * d * 0.24), o = [q[0], q[1]];
        M.caixa(o[0] + ex * -0.6, o[1] + ey * -0.6, ex, ey, 3.8, 2.0, 0.35, 2.55, BRANCO, 6);
        M.caixa(o[0] + ex * 1.85, o[1] + ey * 1.85, ex, ey, 1.4, 1.95, 0.35, 1.9, BRANCO, 6);
        M.caixa(o[0] + ex * 2.2, o[1] + ey * 2.2, ex, ey, 0.75, 1.97, 1.2, 1.75, VIDRO, 1);
        M.caixa(o[0] + ex * -0.3, o[1] + ey * -0.3, ex, ey, 4.4, 2.04, 1.15, 1.4, C('#d32f2f'), 2);
        M.caixa(o[0] + ex * 1.1, o[1] + ey * 1.1, ex, ey, 0.3, 1.5, 2.55, 2.75, C('#ff3b30'), 7);
        M.caixa(o[0] + ex * 0.8, o[1] + ey * 0.8, ex, ey, 0.3, 1.5, 2.55, 2.75, C('#2f6bff'), 7);
        for (const s of [-1.6, 1.6]) for (const u of [-1, 1]) { const p = [o[0] + ex * s + R.nx * u * 0.95, o[1] + ey * s + R.ny * u * 0.95]; M.caixa(p[0], p[1], ex, ey, 0.7, 0.12, 0, 0.7, ESCURO, 6); }
      }
    } else if (k === 'bd') {   // três mastros (Brasil, Paraná, Foz)
      const fl = [['#009c3b', '#ffdf00'], ['#1d7a3a', '#ffffff'], ['#1f4fa3', '#ffffff']];
      for (let i = 0; i < 3; i++) {
        const p = at((i - 1) * 1.3, 0); M.caixa(p[0], p[1], ex, ey, 0.1, 0.1, 0, 7.6, BRANCO, 6);
        const f = at((i - 1) * 1.3 + 0.75, 0); M.caixa(f[0], f[1], ex, ey, 1.4, 0.05, 6.5, 7.45, C(fl[i][0]), 6);
        M.caixa(f[0], f[1], ex, ey, 0.7, 0.07, 6.75, 7.2, C(fl[i][1]), 6);
      }
      const b = at(0, 0); M.caixa(b[0], b[1], ex, ey, w, d * 0.6, 0, 0.25, CONCRETO, 6);
    } else if (k === 'pa') {   // praça de convivência: piso de pedra, fonte, bancos, árvores e postes
      const sh = hash(String(Math.round(cx * 10) + ',' + Math.round(cy * 10)));
      const c = at(0, 0); M.caixa(c[0], c[1], ex, ey, w, d, 0, 0.1, C('#cdc5b3'), 6);
      M.piso(c[0], c[1], ex, ey, w - 1.6, d - 1.6, 0.11, C('#e4ddcd'), 6);
      for (const t of [-1, 1]) { const p = at(0, t * (d / 2 - 2.9)); M.caixa(p[0], p[1], ex, ey, w - 3, 0.6, 0.11, 0.13, C('#b9ae98'), 6); }
      if (w >= 18 && d >= 14) {
        const f = at(0, 0), r0 = Math.min(2.8, d / 5);
        M.cil(f[0], f[1], r0, 0, 0.7, CONCRETO, 6, 14); M.cil(f[0], f[1], r0 - 0.35, 0.65, 0.72, C('#5fb7d6'), 6, 14);
        M.cil(f[0], f[1], 0.4, 0.7, 2.2, CONCRETO, 6, 8); M.cil(f[0], f[1], 0.18, 2.2, 3.0, C('#bfe6f2'), 6, 8);
      }
      for (const t of [-1, 1]) for (let s = -w / 2 + 4; s <= w / 2 - 3.9; s += 6.5) {
        if (Math.abs(s) < 3.6 && d < 18) continue;
        const b = at(s, t * (d / 2 - 1.4)), bk = at(s, t * (d / 2 - 0.85));
        M.caixa(b[0], b[1], ex, ey, 1.8, 0.5, 0.35, 0.48, C('#8a5a35'), 6);
        M.caixa(bk[0], bk[1], ex, ey, 1.8, 0.1, 0.48, 1.0, C('#8a5a35'), 6);
        for (const u of [-0.7, 0.7]) { const l = at(s + u, t * (d / 2 - 1.4)); M.caixa(l[0], l[1], ex, ey, 0.12, 0.4, 0, 0.35, ACO, 6); }
      }
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        const p = at(s * (w / 2 - 1.5), t * (d / 2 - 1.2)), g = (sh + (s + 2) * 3 + (t + 2)) % 3;
        M.caixa(p[0], p[1], ex, ey, 0.3, 0.3, 0.1, 2.0, C('#6b4a2f'), 6);
        M.cil(p[0], p[1], 1.5 - g * 0.12, 1.8, 3.4 + g * 0.3, C(['#3f8f4a', '#4fa356', '#2f7d45'][g]), 6, 8);
        M.cil(p[0], p[1], 1.0, 3.3 + g * 0.3, 4.4 + g * 0.3, C('#58b062'), 6, 8);
      }
      for (const s of [-0.28, 0.28]) { const p = at(s * w, 0); M.caixa(p[0], p[1], ex, ey, 0.12, 0.12, 0.1, 3.8, ACO, 6); M.caixa(p[0], p[1], ex, ey, 0.55, 0.55, 3.8, 3.95, LUZ, 7); }
    } else if (k === 'pk') {   // estacionamento com carros
      const c = at(0, 0); M.caixa(c[0], c[1], ex, ey, w, d, 0, 0.06, C('#4a4d52'), 6);
      const cores = ['#d9d9d6', '#2c3e50', '#9b2d30', '#7a8288', '#1f4d7a', '#e8e4d8', '#3b3f44', '#c9a227'];
      const sh = hash(String(Math.round(cx * 10) + ',' + Math.round(cy * 10)));
      const fil = d >= 11 ? [-d / 2 + 2.6, d / 2 - 2.6] : [0];
      const comp = d >= 11 ? 4.6 : Math.min(4.6, d - 1);
      fil.forEach((t, fj) => {
        let n = 0;
        for (let s = -w / 2 + 1.6; s <= w / 2 - 1.5; s += 2.6, n++) {
          const l = at(s - 1.3, t); M.caixa(l[0], l[1], ex, ey, 0.1, comp, 0.06, 0.075, LINHA, 6);
          if ((sh + n * 7 + fj * 5) % 10 < 3) continue;
          const p = at(s, t), co = C(cores[(sh + n * 3 + fj) % cores.length]);
          M.caixa(p[0], p[1], ex, ey, 1.8, 4.2, 0.2, 0.85, co, 6);
          const q = at(s, t - 0.2); M.caixa(q[0], q[1], ex, ey, 1.6, 2.4, 0.85, 1.45, C('#27323c'), 6);
        }
      });
      for (const s of [-1, 1]) { const p = at(s * (w / 2 - 0.6), 0); M.caixa(p[0], p[1], ex, ey, 0.12, 0.12, 0, 4.2, ACO, 6); M.caixa(p[0], p[1], ex, ey, 0.6, 0.6, 4.2, 4.35, LUZ, 7); }
    } else if (k === 'an') {   // anfiteatro: palco e arquibancada em semicírculo
      const base = at(0, -d / 2 + 3.0);
      M.cil(base[0], base[1], 2.9, 0, 0.5, C('#a8825a'), 6, 14);
      for (let i = 0; i < 4; i++) {
        const r = 4.6 + 1.35 * i, nseg = 10;
        for (let j = 0; j < nseg; j++) {
          const th = (j + 0.5) / nseg * Math.PI, u = Math.cos(th) * r, v = Math.sin(th) * r;
          const p = at(u, -d / 2 + 3.0 + v), dx = ex * -Math.sin(th) + R.nx * Math.cos(th), dy = ey * -Math.sin(th) + R.ny * Math.cos(th);
          M.caixa(p[0], p[1], dx, dy, r * Math.PI / nseg * 1.03, 1.2, 0, 0.28 * (i + 1) + 0.15, i % 2 ? C('#cfc7b4') : C('#bdb5a2'), 6);
        }
      }
      for (const s of [-1, 1]) { const p = at(s * 3.6, -d / 2 + 1.0); M.caixa(p[0], p[1], ex, ey, 0.14, 0.14, 0, 3.6, ACO, 6); M.caixa(p[0], p[1], ex, ey, 0.6, 0.6, 3.6, 3.75, LUZ, 7); }
    } else if (k === 'ca') {   // calçadão entre blocos
      const c = at(0, 0); M.caixa(c[0], c[1], ex, ey, w, d, 0, 0.07, C('#d6cfbf'), 6);
      const m = at(0, 0); M.caixa(m[0], m[1], ex, ey, w - 0.6, 0.12, 0.07, 0.085, C('#c0b8a5'), 6);
      if (w > 18) for (let s = -w / 2 + 6; s < w / 2 - 3; s += 14) {
        const p = at(s, d / 2 + 0.3); M.caixa(p[0], p[1], ex, ey, 0.1, 0.1, 0, 3.4, ACO, 6); M.caixa(p[0], p[1], ex, ey, 0.5, 0.5, 3.4, 3.55, LUZ, 7);
      }
    } else if (k === 'pt' && uvPortal) {   // portal da universidade com o nome
      const cc = C(cor), H = 6.4, bh = Math.min(1.6, (w - 1) * CH / CW + 0.3);
      for (const s of [-1, 1]) { const p = at(s * (w / 2 - 0.5), 0); M.caixa(p[0], p[1], ex, ey, 1.0, 1.0, 0, H, cc, 6); M.caixa(p[0], p[1], ex, ey, 0.5, 1.05, 0.6, H - 1, LUZ, 7); }
      const b = at(0, 0); M.caixa(b[0], b[1], ex, ey, w, 1.0, H - bh - 0.1, H + 0.1, cc, 6);
      const sw = Math.min(w - 2.2, bh / CH * CW); M.caixa(b[0], b[1], ex, ey, sw, 1.08, H - bh + 0.05, H - 0.05, cc, 6, uvPortal);
    }
  }


  /* ---------- pátio central das universidades: praça contínua cobrindo todo o espaço entre os prédios ---------- */
  function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 100000) / 100000; }; }
  function dentroAnel(p, P) { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) d = !d; } return d; }
  function distSeg(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); }
  function dentroE(p, P, m) { if (!dentroAnel(p, P)) return false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (distSeg(p, P[j], P[i]) < m) return false; return true; }
  function disco(M, x, y, rx, ry, ex, ey, z, col, n) {
    n = n || 12; const nx = ey, ny = -ex;
    const p = (a) => [x + (ex * Math.cos(a) * rx + nx * Math.sin(a) * ry), y + (ey * Math.cos(a) * rx + ny * Math.sin(a) * ry), z];
    for (let i = 0; i < n; i++) M.tri([x, y, z], p(i / n * Math.PI * 2), p((i + 1) / n * Math.PI * 2), col, 6);
  }
  function patio(M, q, x0, y0, s) {
    const P = []; for (let k = 0; k < q.length; k += 2) P.push([x0 + q[k] / 5, y0 + q[k + 1] / 5]);
    let cx = 0, cy = 0; P.forEach((p) => { cx += p[0]; cy += p[1]; }); cx /= P.length; cy /= P.length;
    const T = orelhas(P), ZP = 0.05;
    for (let k = 0; k < T.length; k += 3) M.tri([P[T[k]][0], P[T[k]][1], ZP], [P[T[k + 1]][0], P[T[k + 1]][1], ZP], [P[T[k + 2]][0], P[T[k + 2]][1], ZP], C('#d8cfbd'), 6);
    // faixa de borda mais escura
    const n = P.length;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
      const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L; let nx = ey, ny = -ex;
      if (!dentroAnel([a[0] + nx * 0.3 + ex * L / 2, a[1] + ny * 0.3 + ey * L / 2], P)) { nx = -nx; ny = -ny; }
      const o = 1.3;
      M.quad([a[0], a[1], ZP + 0.01], [b[0], b[1], ZP + 0.01], [b[0] + nx * o, b[1] + ny * o, ZP + 0.01], [a[0] + nx * o, a[1] + ny * o, ZP + 0.01], C('#bfb5a0'), 6);
    }
    // obstáculos: anexos (quadras, praças, anfiteatro, estacionamentos)
    const obst = [];
    for (const a of s.x) {
      if (['qa', 'pa', 'an', 'pk'].indexOf(a[0]) < 0) continue;
      const A = a[3] * Math.PI / 180, ex = Math.cos(A), ey = Math.sin(A);
      obst.push({ x: x0 + a[1], y: y0 + a[2], ex, ey, nx: ey, ny: -ex, hw: a[4] / 2 + 1.2, hd: a[5] / 2 + 1.2 });
    }
    const livre = (p, m) => { if (!dentroE(p, P, m)) return false; for (const o of obst) { const dx = p[0] - o.x, dy = p[1] - o.y; if (Math.abs(dx * o.ex + dy * o.ey) < o.hw + m && Math.abs(dx * o.nx + dy * o.ny) < o.hd + m) return false; } return true; };
    const segLivre = (a, b, m) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(2, Math.ceil(L / 2)); for (let i = 0; i <= k; i++) if (!livre([a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k], m)) return false; return true; };
    const usado = [];
    const longe = (p, m) => usado.every((u) => Math.hypot(p[0] - u[0], p[1] - u[1]) > m + u[2]);
    // caminhos: do centro do pátio até o meio de cada lado do contorno (entradas dos prédios), desviando dos obstáculos
    const caminhos = [];
    let alvo = null;
    for (let r = 0; r < 8 && !alvo; r++) for (let k = 0; k < 8 && !alvo; k++) { const a = k / 8 * Math.PI * 2, p = [cx + Math.cos(a) * r * 3, cy + Math.sin(a) * r * 3]; if (livre(p, 2)) alvo = p; }
    if (!alvo) alvo = [cx, cy];
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 9) continue;
      const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L;
      let nx = ey, ny = -ex; if (!dentroAnel([(a[0] + b[0]) / 2 + nx * 0.3, (a[1] + b[1]) / 2 + ny * 0.3], P)) { nx = -nx; ny = -ny; }
      const e = [(a[0] + b[0]) / 2 + nx * 0.4, (a[1] + b[1]) / 2 + ny * 0.4];
      let cam = null;
      const e0 = [e[0] + nx * 3.0, e[1] + ny * 3.0];   // testa a partir de 3 m para dentro (a ponta encosta no prédio)
      if (segLivre(e0, alvo, 1.2)) cam = [e, alvo];
      else for (const desvio of [10, -10, 18, -18, 28, -28]) {   // desvia por um ponto lateral
        const mx = (e[0] + alvo[0]) / 2, my = (e[1] + alvo[1]) / 2, dx = alvo[0] - e[0], dy = alvo[1] - e[1], l = Math.hypot(dx, dy) || 1;
        const m = [mx - dy / l * desvio, my + dx / l * desvio];
        if (segLivre(e0, m, 1.2) && segLivre(m, alvo, 1.2)) { cam = [e, m, alvo]; break; }
      }
      if (cam) caminhos.push(cam);
    }
    const pertoCaminho = (p, m) => { for (const c of caminhos) for (let i = 0; i + 1 < c.length; i++) if (distSeg(p, c[i], c[i + 1]) < m) return true; return false; };
    for (const c of caminhos) for (let i = 0; i + 1 < c.length; i++) {
      const a = c[i], b = c[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) continue;
      const ex = (b[0] - a[0]) / L, ey = (b[1] - a[1]) / L, nx = ey, ny = -ex;
      for (const [w, zz, cor] of [[2.3, 0.018, '#b3a68c'], [1.8, 0.024, '#f4ecd9']]) M.quad([a[0] + nx * w, a[1] + ny * w, ZP + zz], [b[0] + nx * w, b[1] + ny * w, ZP + zz], [b[0] - nx * w, b[1] - ny * w, ZP + zz], [a[0] - nx * w, a[1] - ny * w, ZP + zz], C(cor), 6);
      continue;
      M.quad([a[0] + nx * w, a[1] + ny * w, ZP + 0.02], [b[0] + nx * w, b[1] + ny * w, ZP + 0.02], [b[0] - nx * w, b[1] - ny * w, ZP + 0.02], [a[0] - nx * w, a[1] - ny * w, ZP + 0.02], C('#f6efe0'), 6);
    }
    // praça central (círculo) onde os caminhos se encontram
    if (livre(alvo, 4)) { disco(M, alvo[0], alvo[1], 5.5, 5.5, 1, 0, ZP + 0.025, C('#c9bda5'), 20); disco(M, alvo[0], alvo[1], 4.6, 4.6, 1, 0, ZP + 0.03, C('#e6dcc6'), 20); usado.push([alvo[0], alvo[1], 6]); }
    // grade de posições
    let minx = 1e9, miny = 1e9, maxx = -1e9, maxy = -1e9; P.forEach((p) => { minx = Math.min(minx, p[0]); miny = Math.min(miny, p[1]); maxx = Math.max(maxx, p[0]); maxy = Math.max(maxy, p[1]); });
    const area = Math.abs(P.reduce((acc, p, i) => { const q2 = P[(i + 1) % n]; return acc + p[0] * q2[1] - q2[0] * p[1]; }, 0)) / 2;
    const R = rng(hash(Math.round(cx) + ',' + Math.round(cy)));
    const cand = [];
    for (let y = miny + 3; y < maxy - 2; y += 5.5) for (let x = minx + 3; x < maxx - 2; x += 5.5) { const p = [x + (R() - 0.5) * 2.5, y + (R() - 0.5) * 2.5]; if (livre(p, 3) && !pertoCaminho(p, 3.2)) cand.push(p); }
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
    const flores = ['#e4577a', '#f2c230', '#c46ad6', '#f28c3c', '#f4f0e6', '#e05a4e'].map(C), verde = ['#4e9a4a', '#5fae52', '#3f8a45', '#6cbf5a'].map(C);
    const nCan = Math.max(2, Math.round(area / 420)), nArv = Math.max(3, Math.round(area / 330)), nQui = Math.max(1, Math.round(area / 1800)), nBan = Math.max(3, Math.round(area / 600)), nPos = Math.max(3, Math.round(area / 700));
    let ci = 0;
    const pega = (m, cond) => { for (let t = 0; t < cand.length; t++) { const p = cand[(ci + t) % cand.length]; if (longe(p, m) && (!cond || cond(p))) { ci = (ci + t + 1) % cand.length; return p; } } return null; };
    // quiosques / pergolados
    for (let i = 0; i < nQui; i++) {
      const p = pega(5); if (!p) break; usado.push([p[0], p[1], 4.5]);
      const ang = R() * Math.PI, ex = Math.cos(ang), ey = Math.sin(ang), w = 7.0, d = 5.4;
      for (const a of [-1, 1]) for (const b of [-1, 1]) { const q2 = [p[0] + ex * a * (w / 2 - 0.3) + ey * b * (d / 2 - 0.3), p[1] + ey * a * (w / 2 - 0.3) - ex * b * (d / 2 - 0.3)]; M.caixa(q2[0], q2[1], ex, ey, 0.22, 0.22, ZP, ZP + 3.0, C('#8a5a35'), 6); }
      M.caixa(p[0], p[1], ex, ey, w + 0.8, d + 0.8, ZP + 3.0, ZP + 3.25, C('#c0563a'), 6);
      for (let k = -2; k <= 2; k++) { const q2 = [p[0] + ex * k * (w / 5), p[1] + ey * k * (w / 5)]; M.caixa(q2[0], q2[1], ex, ey, 0.16, d + 0.8, ZP + 3.2, ZP + 3.32, C('#c08a55'), 6); }
      for (const b of [-1, 1]) { const q2 = [p[0] + ey * b * (d / 2 - 0.9), p[1] - ex * b * (d / 2 - 0.9)]; M.caixa(q2[0], q2[1], ex, ey, w * 0.7, 0.5, ZP, ZP + 0.5, C('#8a5a35'), 6); }
    }
    // canteiros de jardim com flores
    for (let i = 0; i < nCan; i++) {
      const p = pega(4.5); if (!p) break;
      const ang = R() * Math.PI, ex = Math.cos(ang), ey = Math.sin(ang), rx = 3.2 + R() * 1.8, ry = 2.0 + R() * 0.8;
      usado.push([p[0], p[1], Math.max(rx, ry)]);
      disco(M, p[0], p[1], rx + 0.3, ry + 0.3, ex, ey, ZP + 0.03, C('#b5aa95'), 14);
      disco(M, p[0], p[1], rx, ry, ex, ey, ZP + 0.2, C('#5c9a48'), 14);
      const nf = 7; for (let k = 0; k < nf; k++) { const a = R() * Math.PI * 2, rr = R() * 0.7, nx = ey, ny = -ex; const fx = p[0] + ex * Math.cos(a) * rx * rr + nx * Math.sin(a) * ry * rr, fy = p[1] + ey * Math.cos(a) * rx * rr + ny * Math.sin(a) * ry * rr; disco(M, fx, fy, 0.45, 0.45, 1, 0, ZP + 0.23, flores[Math.floor(R() * flores.length)], 6); }
    }
    // árvores
    for (let i = 0; i < nArv; i++) {
      const p = pega(3.2); if (!p) break; usado.push([p[0], p[1], 2.2]);
      const g = Math.floor(R() * verde.length), h = 3.6 + R() * 1.6;
      M.caixa(p[0], p[1], 1, 0, 0.32, 0.32, ZP, ZP + h * 0.5, C('#6b4a2f'), 6);
      M.cil(p[0], p[1], 1.7 + R() * 0.5, ZP + h * 0.4, ZP + h * 0.8, verde[g], 6, 8);
      M.cil(p[0], p[1], 1.1, ZP + h * 0.78, ZP + h * 1.05, verde[(g + 1) % verde.length], 6, 8);
    }
    // bancos
    for (let i = 0; i < nBan; i++) {
      const p = pega(2.2); if (!p) break; usado.push([p[0], p[1], 1.6]);
      const ang = R() * Math.PI, ex = Math.cos(ang), ey = Math.sin(ang), nx = ey, ny = -ex;
      M.caixa(p[0], p[1], ex, ey, 2.0, 0.55, ZP + 0.35, ZP + 0.48, C('#8a5a35'), 6);
      const bk = [p[0] + nx * 0.25, p[1] + ny * 0.25]; M.caixa(bk[0], bk[1], ex, ey, 2.0, 0.1, ZP + 0.48, ZP + 1.0, C('#8a5a35'), 6);
      for (const u of [-0.8, 0.8]) { const l = [p[0] + ex * u, p[1] + ey * u]; M.caixa(l[0], l[1], ex, ey, 0.12, 0.45, ZP, ZP + 0.35, ACO, 6); }
    }
    // postes de luz
    for (let i = 0; i < nPos; i++) {
      const p = pega(3); if (!p) break; usado.push([p[0], p[1], 1.2]);
      M.caixa(p[0], p[1], 1, 0, 0.14, 0.14, ZP, ZP + 4.2, ACO, 6); M.caixa(p[0], p[1], 1, 0, 0.6, 0.6, ZP + 4.2, ZP + 4.4, LUZ, 7);
    }
  }

  /* ---------- shaders ---------- */
  const VS = 'precision highp float;attribute vec3 a_p;attribute vec3 a_n;attribute vec3 a_c;attribute float a_m;attribute vec2 a_u;' +
    'uniform mat4 u_m;uniform vec2 u_o;varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;' +
    'void main(){v_c=a_c;v_m=a_m;v_u=a_u;v_p=a_p;' +
    'v_l=0.70+0.34*max(dot(a_n,normalize(vec3(-0.45,0.55,0.9))),0.0)-0.05*max(dot(a_n,normalize(vec3(0.5,-0.6,0.2))),0.0);' +
    'gl_Position=u_m*vec4(a_p.x+u_o.x,-(a_p.y+u_o.y),a_p.z,1.0);}';
  const FS = 'precision mediump float;uniform sampler2D u_t;uniform float u_n;' +
    'varying vec3 v_c;varying float v_m;varying vec2 v_u;varying float v_l;varying vec3 v_p;' +
    'void main(){vec3 c=v_c;float em=0.0;' +
    'if((v_m>0.5&&v_m<1.5)||(v_m>4.5&&v_m<5.5)){float m=fract((v_p.x+v_p.y)/1.6);float vid=step(0.08,m);' +
    'c=mix(c*0.55,mix(c,vec3(0.78,0.86,0.9),smoothstep(0.3,3.0,mod(v_p.z,3.8))),vid);' +
    'float ac=1.0;if(v_m>4.5){vec2 cel=floor(vec2((v_p.x+v_p.y)/3.2,v_p.z/3.0));ac=step(0.62,fract(sin(dot(cel,vec2(12.9898,78.233)))*43758.5453));}' +
    'em=0.85*vid*ac;}' +
    'else if(v_m>1.5&&v_m<2.5){em=0.4;}' +
    'else if(v_m>2.5&&v_m<3.5){c=texture2D(u_t,v_u).rgb;em=0.9;}' +
    'else if(v_m>3.5&&v_m<4.5){c*=0.93+0.07*step(0.5,fract((v_p.x*0.37+v_p.y*0.93)*1.25));}' +
    'else if(v_m>6.5){em=1.0;}' +
    'else if(v_m<0.5){c*=mix(0.82,1.0,smoothstep(0.0,1.2,v_p.z));}' +
    'vec3 d=c*(v_m>2.5&&v_m<3.5||v_m>6.5?max(v_l,0.97):v_l);vec3 col=mix(d,d*vec3(0.34,0.37,0.5),u_n);' +
    'if(em>0.0){vec3 glow=(v_m>0.5&&v_m<1.5)||(v_m>4.5&&v_m<5.5)?vec3(1.0,0.9,0.66):c*1.3;col=mix(col,glow,u_n*em);}' +
    'gl_FragColor=vec4(col,1.0);}';

  /* ---------- montagem de um bloco ---------- */
  function montaBloco(dados, itens, oxy) {
    const M = new Malha(), cel = new Map();
    const pega = (top, txt, bg, fg, arco) => { const k = [top, txt, bg, fg, arco ? 1 : 0].join('|'); if (!cel.has(k)) cel.set(k, cel.size); return cel.get(k); };
    const pend = [];
    for (const it of itens) {
      const s = it.s, E0 = EST[s.t], E = s.cor ? Object.assign({}, E0, { faixa: s.cor, placa: [s.cor, '#ffffff'] }) : E0;
      const top = dados.txt[s.p[0]], txt = dados.txt[s.p[1]];
      const cI = pega(top, txt, E.placa[0], E.placa[1], s.t === 'cmei');
      const cP = s.t === 'uni' ? pega('', txt, s.cor, '#ffffff', false) : -1;
      pend.push({ it, E, cI, cP });
    }
    const { cv, AH } = atlas(cel);
    const UV = (i) => { const x = (i % 4) * CW, y = Math.floor(i / 4) * CH; return [(x + 1) / 1024, (y + 1) / AH, (x + CW - 1) / 1024, (y + CH - 1) / AH]; };
    for (const { it, E, cI, cP } of pend) {
      const s = it.s, [x0, y0] = it.o, semente = hash(dados.txt[s.p[1]]) % 5;
      s.b.forEach((b, j) => {
        const [h, lv, fl, rr, fi] = b, ring = [];
        for (let k = 0; k < rr.length; k += 2) ring.push([x0 + rr[k] / 5, y0 + rr[k + 1] / 5]);
        predio(M, ring, h, lv, fl, fi, E, null, s.t, semente + j);
        if (j === 0) {
          const P = letreiro(M, ring, h, fi, UV(cI), E.placa[0], s.t, fl & 1);
          if (E.cruz) cruz(M, P, h, E.cruz);
        }
        S.predios++;
      });
      if (s.q) for (const q of s.q) patio(M, q, x0, y0, s);
      for (const a of s.x) anexo(M, a, x0, y0, E, cP >= 0 ? UV(cP) : null, s.cor);
    }
    return { v: new Float32Array(M.v), cv };
  }

  function camada(dados) {
    let gl, prog, origem, u; const L = {}, blocos = new Map();
    let MC;
    return {
      id: ID, type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        try {
          gl = g;
          const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
          prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
          if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
          ['a_p', 'a_n', 'a_c', 'a_m', 'a_u'].forEach((k) => { L[k] = gl.getAttribLocation(prog, k); });
          ['u_m', 'u_t', 'u_n', 'u_o'].forEach((k) => { L[k] = gl.getUniformLocation(prog, k); });
          MC = window.maplibregl.MercatorCoordinate;
          origem = MC.fromLngLat([-54.58, -25.53]); u = origem.meterInMercatorCoordinateUnits();
          const oxy = (ll) => { const p = MC.fromLngLat(ll); return [(p.x - origem.x) / u, -(p.y - origem.y) / u]; };
          for (const s of dados.s) {
            const o = oxy(s.c), k = Math.floor(o[0] / BLOCO) + ',' + Math.floor(o[1] / BLOCO);
            if (!blocos.has(k)) blocos.set(k, { k, x: (Math.floor(o[0] / BLOCO) + 0.5) * BLOCO, y: (Math.floor(o[1] / BLOCO) + 0.5) * BLOCO, itens: [], vbo: null, tex: null, n: 0 });
            const b = blocos.get(k);
            b.itens.push({ s, o: [o[0] - b.x, o[1] - b.y] });   // relativo ao centro do bloco (precisão)
          }
          S.blocos = blocos.size;
        } catch (e) { S.erro = String(e); console.warn('equipamentos-3d', e); blocos.clear(); }
      },
      render(g, matrix) {
        if (!blocos.size) return;
        const V = window.__VOO__, voo = !!(V && V.ativo); if (map.getZoom() < Z_DRAW && !voo) return;
        const P = new Float32Array(16);
        for (let r = 0; r < 4; r++) { P[r] = matrix[r] * u; P[4 + r] = matrix[4 + r] * u; P[8 + r] = matrix[8 + r] * u; P[12 + r] = matrix[r] * origem.x + matrix[4 + r] * origem.y + matrix[12 + r]; }
        const cc = MC.fromLngLat(map.getCenter()), cx = (cc.x - origem.x) / u, cy = -(cc.y - origem.y) / u;
        let montou = 0, falta = false;
        for (const b of blocos.values()) {
          const dist = Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy));
          if (b.vbo && dist > APAGA) { gl.deleteBuffer(b.vbo); gl.deleteTexture(b.tex); b.vbo = null; b.tex = null; S.montados--; continue; }
          if (!b.vbo && dist <= LONGE + BLOCO / 2) {
            if (montou) { falta = true; continue; }
            try {
              const t0 = performance.now(), r = montaBloco(dados, b.itens);
              b.vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo); gl.bufferData(gl.ARRAY_BUFFER, r.v, gl.STATIC_DRAW); b.n = r.v.length / 12;
              b.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, b.tex);
              gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.cv); gl.generateMipmap(gl.TEXTURE_2D);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
              gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
              S.montados++; S.tris += b.n / 3; S.ms = Math.round(performance.now() - t0); montou++;
            } catch (e) { S.erro = String(e); console.warn('equipamentos-3d', e); }
          }
        }
        if (falta) map.triggerRepaint();
        const nf = window.__FOZ_NIGHT__, fase = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) gl.bindVertexArray(null);
        gl.useProgram(prog); gl.uniformMatrix4fv(L.u_m, false, P); gl.uniform1f(L.u_n, fase);
        gl.activeTexture(gl.TEXTURE0); gl.uniform1i(L.u_t, 0);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
        let n = 0;
        for (const b of blocos.values()) {
          if (!b.vbo || Math.max(Math.abs(b.x - cx), Math.abs(b.y - cy)) > LONGE + BLOCO / 2) continue;
          gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo); gl.bindTexture(gl.TEXTURE_2D, b.tex); gl.uniform2f(L.u_o, b.x, b.y);
          [['a_p', 3, 0], ['a_n', 3, 12], ['a_c', 3, 24], ['a_m', 1, 36], ['a_u', 2, 40]].forEach(([k, nn, o]) => {
            if (L[k] < 0) return; gl.enableVertexAttribArray(L[k]); gl.vertexAttribPointer(L[k], nn, gl.FLOAT, false, 48, o);
            if (gl.vertexAttribDivisor) gl.vertexAttribDivisor(L[k], 0); });
          gl.drawArrays(gl.TRIANGLES, 0, b.n); n++;
        }
        S.desenhados = n;
        ['a_p', 'a_n', 'a_c', 'a_m', 'a_u'].forEach((k) => { if (L[k] >= 0) gl.disableVertexAttribArray(L[k]); });
      },
      onRemove() { if (gl) { for (const b of blocos.values()) if (b.vbo) { gl.deleteBuffer(b.vbo); gl.deleteTexture(b.tex); } gl.deleteProgram(prog); } }
    };
  }

  /* ---------- tira os blocos genéricos embaixo e as árvores de dentro dos anexos; convive com os outros filtros ---------- */
  const CAMADAS_PREDIO = ['footprints-walls', 'footprints-roofs'], MX = 111320 * Math.cos(25.53 * Math.PI / 180), MY = 110574;
  function poligonosArvores(dados) {
    const out = [];
    for (const s of dados.s) {
      const ll = (x, y) => [+(s.c[0] + x / MX).toFixed(6), +(s.c[1] + y / MY).toFixed(6)];
      for (const a of s.x) {
        if (a[0] === 'bd') continue;
        const A = a[3] * Math.PI / 180, ex = Math.cos(A), ey = Math.sin(A), nx = ey, ny = -ex, hw = a[4] / 2 + 0.8, hd = a[5] / 2 + 0.8;
        out.push([[[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, j]) => ll(a[1] + ex * i * hw + nx * j * hd, a[2] + ey * i * hw + ny * j * hd))]);
      }
      for (const q of (s.q || [])) {   // pátio central: as árvores ilustrativas saem (entram as do jardim)
        const ring = []; for (let k = 0; k < q.length; k += 2) ring.push(ll(q[k] / 5, q[k + 1] / 5)); ring.push(ring[0]); out.push([ring]);
      }
      for (const b of s.b) if (b[2] & 2) {   // bloco padrão / prédio do OSM: as árvores dentro também saem
        const rr = b[3], ring = [];
        for (let k = 0; k < rr.length; k += 2) ring.push(ll(rr[k] / 5, rr[k + 1] / 5));
        ring.push(ring[0]); out.push([ring]);
      }
    }
    return out;
  }
  function instalaFiltro(ids, polys) {
    const EXCL = ids.length ? ['!', ['in', ['id'], ['literal', ids]]] : null, MARCA = EXCL && JSON.stringify(EXCL);
    const ARV = polys.length ? ['!', ['within', { type: 'MultiPolygon', coordinates: polys }]] : null, MARCA2 = ARV && JSON.stringify(ARV);
    const junta = (f, E, M) => (!E ? f : !f ? E : JSON.stringify(f).indexOf(M) >= 0 ? f : ['all', f, E]);
    const orig = map.setFilter.bind(map);
    map.setFilter = function (id, f, o) {
      if (CAMADAS_PREDIO.indexOf(id) >= 0) f = junta(f, EXCL, MARCA); else if (id === 'veg-trees') f = junta(f, ARV, MARCA2);
      return orig(id, f, o);
    };
    for (const id of CAMADAS_PREDIO) if (map.getLayer(id) && EXCL) orig(id, junta(map.getFilter(id), EXCL, MARCA));
    if (ARV && map.getLayer('veg-trees')) orig('veg-trees', junta(map.getFilter('veg-trees'), ARV, MARCA2));
    S.escondidos = ids.length; S.lotes = polys.length;
  }

  async function carrega() {
    pedido = true;
    try {
      const r = await fetch(URL_DADOS); if (!r.ok) throw new Error('equipamentos ' + r.status);
      const txt = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
      const dados = JSON.parse(txt);
      instalaFiltro(dados.esconder, poligonosArvores(dados));
      const antes = map.getLayer('veg-trees') ? 'veg-trees' : undefined;
      map.addLayer(camada(dados), antes);
      S.equipamentos = dados.s.length;
      S.porTipo = dados.s.reduce((o, s) => { o[s.t] = (o[s.t] || 0) + 1; return o; }, {});
    } catch (e) { pedido = false; S.erro = String(e); console.warn('equipamentos-3d', e); }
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
