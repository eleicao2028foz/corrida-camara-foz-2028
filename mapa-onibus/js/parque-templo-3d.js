/* Parque das Aves e Templo Budista Chen Tien, em modelo próprio detalhado (low-poly feito aqui no código, sem arquivo e sem
   licença de terceiros). Este arquivo só é baixado quando a vista chega perto de um dos dois (o carregador fica em js/marcos-foz.js)
   e cada malha só é montada quando a câmera chega a ~4,5 km dela.
   - Parque das Aves (Rodovia das Cataratas, ao lado da entrada do Parque Nacional), no lote do OpenStreetMap (tourism=zoo):
     mata atlântica fechada, cinco viveiros de imersão (tendas de tela em mastros e cúpulas de tela), passarelas de madeira elevadas
     sobre as trilhas reais do OSM, lago dos flamingos com flamingos cor-de-rosa, araras e tucanos pousados, araras voando (animadas
     no shader, só de dia e de perto), casa da entrada com o pórtico PARQUE DAS AVES, restaurante Sabores da Floresta e estacionamento.
   - Templo Budista Chen Tien (Jardim São Paulo / Vila C), alinhado com o salão do OSM: salão com telhados curvos vermelhos em dois
     andares e pontas levantadas, colunas vermelhas e frisos dourados, Buda dourado sentado no pátio, a avenida com as 120 estátuas
     brancas e douradas em quatro fileiras, lanternas, torres do sino e do tambor, pagode de sete andares, pórtico CHEN TIEN, leões
     de pedra, jardins e o salão secundário. À noite acendem lanternas, janelas e o Buda.
   Prédios genéricos e árvores ilustrativas de dentro dos lotes saem (ids e polígonos gerados por data/gen_parque_templo.py).
   Coordenadas do OpenStreetMap (© colaboradores do OpenStreetMap, ODbL). Para desligar: ?parquetemplo=0 na URL. */
(function () {
  'use strict';
  if (/[?&]parquetemplo=0\b/.test(location.search) || window.__PARQUE_TEMPLO__) return;
  const MIN_Z = 13.5, LONGE_M = 4500, ANIM_Z = 15.2, DEG = Math.PI / 180;
  const S = { montados: 0, tris: 0, desenhados: 0, ms: 0, escondidos: 0, erro: null };
  window.__PARQUE_TEMPLO__ = S;
  // gerado por data/gen_parque_templo.py: ids de prédios genéricos a esconder e lotes (lon/lat) sem árvores ilustrativas
  const DADOS = {"esconder":[13916,18589,20409,22716,24002,25569,27506,40558,43003,44133,55670,72687,75778,91410,97956,104473,112256,113316,114526,137516,144581,158074,160363,161612,163880,165872,169583,172591,175673,177438],"lotes":[[[[-54.48678,-25.615525],[-54.48678,-25.615335],[-54.485599,-25.614239],[-54.485504,-25.614214],[-54.485323,-25.614457],[-54.48523,-25.614428],[-54.48524,-25.61428],[-54.485367,-25.614091],[-54.485238,-25.613941],[-54.485196,-25.613946],[-54.484961,-25.61425],[-54.48452,-25.613998],[-54.484555,-25.613868],[-54.484216,-25.613656],[-54.4845,-25.613235],[-54.48427,-25.613019],[-54.484063,-25.613043],[-54.484005,-25.61309],[-54.484003,-25.613161],[-54.483837,-25.613271],[-54.483838,-25.613306],[-54.483959,-25.61339],[-54.483871,-25.613499],[-54.483735,-25.613424],[-54.483773,-25.613322],[-54.483658,-25.613184],[-54.483689,-25.613107],[-54.483569,-25.613008],[-54.482765,-25.613456],[-54.482599,-25.613636],[-54.482336,-25.613759],[-54.482331,-25.613752],[-54.482201,-25.613822],[-54.482167,-25.613825],[-54.48212,-25.613869],[-54.481887,-25.614015],[-54.481818,-25.614112],[-54.481805,-25.614094],[-54.481467,-25.614302],[-54.481595,-25.614474],[-54.481773,-25.614365],[-54.481823,-25.614486],[-54.484764,-25.61704],[-54.485096,-25.61706],[-54.485227,-25.617011],[-54.486389,-25.616083],[-54.486441,-25.615994],[-54.486452,-25.61584],[-54.486573,-25.615712],[-54.486526,-25.615591],[-54.486599,-25.615561],[-54.486683,-25.615609],[-54.48678,-25.615525]]],[[[-54.599284,-25.474595],[-54.599741,-25.47458],[-54.599729,-25.474273],[-54.599426,-25.474282],[-54.599721,-25.474057],[-54.598399,-25.472624],[-54.597634,-25.472627],[-54.596773,-25.473284],[-54.59841,-25.475057],[-54.599276,-25.474397],[-54.599284,-25.474595]]]]};
  let map = null;

  /* ---------- construtor de malha (flat shading): pos(3) normal(3) cor(3) emissivo(1); emissivo < 0 = translúcido ---------- */
  function Malha() { this.v = []; this.e = 0; }
  const M = Malha.prototype;
  M.tri = function (a, b, c, cor, em) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const e = em == null ? this.e : em;
    for (const p of [a, b, c]) this.v.push(p[0], p[1], p[2], nx, ny, nz, cor[0], cor[1], cor[2], e);
  };
  M.quad = function (a, b, c, d, cor, em) { this.tri(a, b, c, cor, em); this.tri(a, c, d, cor, em); };
  const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  M.caixa = function (cx, cy, z0, w, d, h, cor, ang, k, corTopo, semBase) {
    ang = ang || 0; k = k == null ? 1 : k;
    const P = (sx, sy, z, f) => { const r = rot(sx * w / 2 * f, sy * d / 2 * f, ang); return [cx + r[0], cy + r[1], z]; };
    const b = [P(-1, -1, z0, 1), P(1, -1, z0, 1), P(1, 1, z0, 1), P(-1, 1, z0, 1)], t = [P(-1, -1, z0 + h, k), P(1, -1, z0 + h, k), P(1, 1, z0 + h, k), P(-1, 1, z0 + h, k)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; this.quad(b[i], b[j], t[j], t[i], cor); }
    this.quad(t[0], t[1], t[2], t[3], corTopo || cor);
  };
  M.piramide = function (cx, cy, z0, w, d, h, cor, ang) {
    const P = (sx, sy) => { const r = rot(sx * w / 2, sy * d / 2, ang || 0); return [cx + r[0], cy + r[1], z0]; };
    const b = [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)], t = [cx, cy, z0 + h];
    for (let i = 0; i < 4; i++) this.tri(b[i], b[(i + 1) % 4], t, cor);
  };
  M.cilindro = function (cx, cy, z0, r0, r1, h, n, cor, tampa) {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI;
      const b0 = [cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, z0], b1 = [cx + Math.cos(a1) * r0, cy + Math.sin(a1) * r0, z0];
      const t0 = [cx + Math.cos(a0) * r1, cy + Math.sin(a0) * r1, z0 + h], t1 = [cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1, z0 + h];
      if (r1 > 0.001) this.quad(b0, b1, t1, t0, cor); else this.tri(b0, b1, t0, cor);
      if (tampa && r1 > 0.001) this.tri(t0, t1, [cx, cy, z0 + h], tampa);
    }
  };
  M.cupula = function (cx, cy, z0, r, f, n, m, cor, em) {
    const P = (i, j) => { const a = i / n * 2 * Math.PI, e = j / m * Math.PI / 2; return [cx + Math.cos(a) * Math.cos(e) * r, cy + Math.sin(a) * Math.cos(e) * r, z0 + Math.sin(e) * r * f]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      if (j === m - 1) this.tri(P(i, j), P(i + 1, j), P(i, j + 1), cor, em);
      else this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), cor, em);
    }
  };
  // elipsoide inteiro (rx, ry, rz), girado em z por ang
  M.ovo = function (cx, cy, cz, rx, ry, rz, n, m, cor, ang) {
    const P = (i, j) => { const a = i / n * 2 * Math.PI, e = -Math.PI / 2 + j / m * Math.PI; const r = rot(Math.cos(a) * Math.cos(e) * rx, Math.sin(a) * Math.cos(e) * ry, ang || 0); return [cx + r[0], cy + r[1], cz + Math.sin(e) * rz]; };
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      if (j === 0) this.tri(P(i, 0), P(i + 1, 1), P(i, 1), cor);
      else if (j === m - 1) this.tri(P(i, j), P(i + 1, j), P(i, j + 1), cor);
      else this.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), cor);
    }
  };
  // barra de seção quadrada entre dois pontos 3D (sem tampas)
  M.barra = function (p, q, t, cor) {
    const dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz) || 1, d = [dx / l, dy / l, dz / l];
    let a = Math.abs(d[2]) < 0.9 ? [-d[1], d[0], 0] : [1, 0, 0]; let la = Math.hypot(a[0], a[1], a[2]); a = [a[0] / la, a[1] / la, a[2] / la];
    const b = [d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]], h = t / 2;
    const O = [[h, h], [-h, h], [-h, -h], [h, -h]].map(([i, j]) => [a[0] * i + b[0] * j, a[1] * i + b[1] * j, a[2] * i + b[2] * j]);
    for (let i = 0; i < 4; i++) { const o = O[i], o2 = O[(i + 1) % 4];
      this.quad([p[0] + o[0], p[1] + o[1], p[2] + o[2]], [p[0] + o2[0], p[1] + o2[1], p[2] + o2[2]], [q[0] + o2[0], q[1] + o2[1], q[2] + o2[2]], [q[0] + o[0], q[1] + o[1], q[2] + o[2]], cor); }
  };
  // elipse plana (chão: água, areia, piso)
  M.elipse = function (cx, cy, z, rx, ry, ang, n, cor, em) {
    for (let i = 0; i < n; i++) {
      const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI, p0 = rot(Math.cos(a0) * rx, Math.sin(a0) * ry, ang), p1 = rot(Math.cos(a1) * rx, Math.sin(a1) * ry, ang);
      this.tri([cx, cy, z], [cx + p0[0], cy + p0[1], z], [cx + p1[0], cy + p1[1], z], cor, em);
    }
  };
  // telhado chinês: quatro águas côncavas, cumeeira e pontas levantadas (nt x ns quadrados por água)
  M.telhado = function (cx, cy, z0, w, d, h, lev, cor, ang, ouro, nt, ns) {
    nt = nt || 6; ns = ns || 4; ang = ang || 0;
    const P = (x, y, z) => { const r = rot(x, y, ang); return [cx + r[0], cy + r[1], z0 + z]; };
    const rw = Math.max(0, w / 2 - d / 2) * 0.9;   // meia cumeeira
    const C = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], R = [[-rw, 0], [rw, 0], [rw, 0], [-rw, 0]];
    const lados = [[0, 1], [1, 2], [2, 3], [3, 0]];
    for (const [ia, ib] of lados) {
      const pt = (t, s) => {
        const ex = C[ia][0] + (C[ib][0] - C[ia][0]) * t, ey = C[ia][1] + (C[ib][1] - C[ia][1]) * t;
        const rx = R[ia][0] + (R[ib][0] - R[ia][0]) * t, ry = R[ia][1] + (R[ib][1] - R[ia][1]) * t;
        const ze = lev * Math.pow(Math.abs(2 * t - 1), 2.6);
        return P(ex + (rx - ex) * s, ey + (ry - ey) * s, ze * (1 - s) * (1 - s) + h * Math.pow(s, 1.55));
      };
      for (let i = 0; i < nt; i++) for (let j = 0; j < ns; j++) this.quad(pt(i / nt, j / ns), pt((i + 1) / nt, j / ns), pt((i + 1) / nt, (j + 1) / ns), pt(i / nt, (j + 1) / ns), cor);
      if (ouro) { const a = pt(0, 0), b = pt(0, 1); this.barra(a, b, Math.max(0.25, w * 0.012), ouro); }   // espigão dourado na quina
    }
    if (ouro) {
      this.barra(P(-rw - 0.3, 0, h + 0.2), P(rw + 0.3, 0, h + 0.2), Math.max(0.45, w * 0.022), ouro);   // cumeeira
      for (const sx of [-1, 1]) { const b = P(sx * (rw + 0.3), 0, h + 0.2); this.cilindro(b[0], b[1], b[2], w * 0.02 + 0.15, 0.05, w * 0.05 + 0.6, 5, ouro); }
      for (const c of C) { const p = P(c[0], c[1], lev); this.cilindro(p[0], p[1], p[2] - 0.1, 0.22, 0.02, 0.9, 4, ouro); }
    }
  };
  // gira e desloca os vértices de i0 em diante
  M.gira = function (i0, ang, dx, dy) {
    const c = Math.cos(ang), s = Math.sin(ang), v = this.v;
    for (let i = i0 * 10; i < v.length; i += 10) {
      const x = v[i], y = v[i + 1], nx = v[i + 3], ny = v[i + 4];
      v[i] = x * c - y * s + dx; v[i + 1] = x * s + y * c + dy; v[i + 3] = nx * c - ny * s; v[i + 4] = nx * s + ny * c;
    }
  };
  M.n = function () { return this.v.length / 10; };
  M.escala = function (i0, k, cx, cy) { const v = this.v; for (let i = i0 * 10; i < v.length; i += 10) { v[i] = cx + (v[i] - cx) * k; v[i + 1] = cy + (v[i + 1] - cy) * k; v[i + 2] *= k; } };

  const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
  const rnd = (s) => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const dentro = (pol, x, y) => { let d = false; for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) { const [xi, yi] = pol[i], [xj, yj] = pol[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) d = !d; } return d; };
  const distSeg = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1; let t = ((x - a[0]) * dx + (y - a[1]) * dy) / l2; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
  const distLinha = (x, y, L) => { let m = 1e9; for (let i = 0; i + 1 < L.length; i++) m = Math.min(m, distSeg(x, y, L[i], L[i + 1])); return m; };
  const pares = (a) => { const o = []; for (let i = 0; i < a.length; i += 2) o.push([a[i], a[i + 1]]); return o; };

  /* ---------- letreiro em fonte de pixels 5x7 (caixinhas em relevo), centrado em (cx, cy), avançando em (ex, ey), frente (nx, ny) ---------- */
  const FONTE = { A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
    E: [31, 16, 16, 30, 16, 16, 31], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14], N: [17, 25, 21, 19, 17, 17, 17],
    P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30],
    O: [14, 17, 17, 17, 17, 17, 14], L: [16, 16, 16, 16, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], J: [7, 2, 2, 2, 2, 18, 12], G: [14, 17, 16, 19, 17, 17, 15], M: [17, 27, 21, 21, 17, 17, 17], Y: [17, 17, 10, 4, 4, 4, 4],
    T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4] };
  function letreiro(g, txt, cx, cy, z0, px, ex, ey, nx, ny, cor, em) {
    const W = txt.length * 6 - 1, ang = Math.atan2(ey, ex);
    for (let k = 0; k < txt.length; k++) {
      const F = FONTE[txt[k]]; if (!F) continue;
      for (let r = 0; r < 7; r++) {
        let c = 0;
        while (c < 5) {
          if (!(F[r] & (16 >> c))) { c++; continue; }
          let c2 = c; while (c2 + 1 < 5 && (F[r] & (16 >> (c2 + 1)))) c2++;
          const u = (k * 6 + (c + c2 + 1) / 2 - W / 2) * px;
          g.caixa(cx + ex * u + nx * 0.08, cy + ey * u + ny * 0.08, z0 + (6 - r) * px, (c2 - c + 1) * px, 0.16, px, cor, ang, 1, null);
          c = c2 + 1;
        }
      }
    }
    if (em) { /* emissivo aplicado pelo chamador via g.e */ }
  }

  /* ---------- peças comuns ---------- */
  const VERDES = ['#2f6b2a', '#3b7a30', '#28602b', '#4a8a36', '#356f2e', '#1f5a28', '#55923a'].map(hex);
  function arvore(g, x, y, h, R, r, flor) {
    const cor = flor ? hex(flor) : VERDES[Math.floor(r() * VERDES.length)], cor2 = flor ? cor.map((c) => c * 0.82) : VERDES[Math.floor(r() * VERDES.length)];
    g.cilindro(x, y, 0, 0.36, 0.28, h * 0.6, 4, hex('#5b4330'));
    const rz = (h * 0.62) / 2, zc = h - rz;   // copa redonda (mata atlântica), às vezes com uma segunda copa ao lado
    g.ovo(x, y, zc, R, R * (0.85 + r() * 0.3), rz, 5, 3, cor, r() * 3);
    if (r() < 0.22) { const a = r() * 6.3, d = R * 0.7; g.ovo(x + Math.cos(a) * d, y + Math.sin(a) * d, zc - rz * 0.35, R * 0.65, R * 0.65, rz * 0.7, 5, 3, cor2); }
  }
  function palmeira(g, x, y, h, r) {
    g.cilindro(x, y, 0, 0.3, 0.2, h, 5, hex('#7a6a4f'));
    const verde = hex('#3f8a32');
    for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + r(); const p = [x, y, h], q = [x + Math.cos(a) * 3.6, y + Math.sin(a) * 3.6, h - 1.4];
      const s = [-Math.sin(a) * 0.6, Math.cos(a) * 0.6]; g.tri([p[0] + s[0], p[1] + s[1], p[2]], [p[0] - s[0], p[1] - s[1], p[2]], q, verde); }
    g.ovo(x, y, h - 0.2, 0.45, 0.45, 0.7, 5, 3, hex('#4f6b2a'));
  }
  // ave pousada: corpo + cauda + bico. tipo: 'v' arara vermelha, 'a' arara azul e amarela, 'm' arara verde, 't' tucano
  const CORES_AVE = { v: ['#d7262a', '#2a62c9', '#f2c230'], a: ['#2a7bd9', '#f4c22b', '#2a7bd9'], m: ['#3a9b3a', '#d7262a', '#2a62c9'], t: ['#1a1a1a', '#ff8a1c', '#f4f0e0'] };
  function avePousada(g, x, y, z, tipo, a) {
    const C = CORES_AVE[tipo].map(hex), s = 1.5, dx = Math.cos(a), dy = Math.sin(a);
    g.ovo(x, y, z + 0.45 * s, 0.26 * s, 0.26 * s, 0.42 * s, 5, 3, C[0]);
    g.ovo(x + dx * 0.08 * s, y + dy * 0.08 * s, z + 0.98 * s, 0.2 * s, 0.2 * s, 0.2 * s, 5, 3, tipo === 't' ? C[2] : C[0]);
    g.barra([x - dx * 0.1 * s, y - dy * 0.1 * s, z + 0.3 * s], [x - dx * 0.35 * s, y - dy * 0.35 * s, z - 0.55 * s], 0.13 * s, C[1]);
    const bl = tipo === 't' ? 0.5 : 0.2;
    g.barra([x + dx * 0.2 * s, y + dy * 0.2 * s, z + 0.98 * s], [x + dx * (0.2 + bl) * s, y + dy * (0.2 + bl) * s, z + 0.92 * s], (tipo === 't' ? 0.16 : 0.1) * s, tipo === 't' ? C[1] : hex('#2a2a2a'));
    if (tipo !== 't') g.ovo(x - dy * 0.2 * s, y + dx * 0.2 * s, z + 0.5 * s, 0.06 * s, 0.06 * s, 0.25 * s, 4, 2, C[2]);
  }
  function poleiro(g, x, y, h, a, aves) {
    const m = hex('#6b4a2e'), dx = Math.cos(a) * 1.6, dy = Math.sin(a) * 1.6;
    g.barra([x, y, 0], [x, y, h], 0.22, m);
    g.barra([x - dx, y - dy, h], [x + dx, y + dy, h], 0.16, m);
    aves.forEach((t, i) => avePousada(g, x - dx + (2 * dx) * (i + 0.5) / aves.length, y - dy + (2 * dy) * (i + 0.5) / aves.length, h + 0.08, t, a + Math.PI / 2));
  }

  /* ================= PARQUE DAS AVES ================= (metros a partir do nó do OSM; x leste, y norte) */
  const ZOO = [[-280,-101],[-288,-106],[-298,-97],[-298,-76],[-179,45],[-170,48],[-152,21],[-142,24],[-143,40],[-156,61],[-143,78],[-139,77],[-115,44],[-71,72],[-75,86],[-41,109],[-69,156],[-46,180],[-25,177],[-19,172],[-19,164],[-2,152],[-3,148],[-15,139],[-6,127],[8,135],[4,146],[15,162],[12,170],[24,181],[105,132],[122,112],[164,90],[193,70],[200,59],[205,32],[200,18],[-96,-265],[-129,-267],[-142,-261],[-259,-159],[-264,-149],[-265,-132],[-277,-118],[-272,-105]];
  const BURACOS = [[[192,58],[180,60],[177,42],[189,41]],[[27,135],[31,122],[50,116],[60,129],[52,144],[31,145]]];
  const TRILHAS = [
    [-147, -138, -136, -146, -132, -146, -124, -138, -123, -134, -124, -130, -140, -112, -142, -106, -141, -99, -128, -86, -122, -84, -112, -87, -97, -112, -92, -117, -87, -118, -73, -114, -61, -109, -60, -105, -69, -89, -68, -86, -65, -85, -54, -92, -46, -97, -42, -96, -38, -87, -38, -83, -37, -77, -39, -74, -47, -72, -52, -67, -53, -63, -51, -57, -52, -52, -56, -50, -63, -54, -69, -53, -74, -51, -84, -48, -94, -42, -98, -39, -98, -33, -94, -27, -86, -26, -79, -31, -70, -37, -64, -40, -54, -41, -47, -37, -39, -36, -31, -36, -25, -33, -22, -25, -20, -14, -15, -5, -5, 0, 6, 3, 18, 3, 26, 2, 35, -1, 42, -1, 45, 1, 48, 6, 48, 11, 49, 20, 51, 25, 56, 28, 60, 29, 66, 31, 67, 37, 69, 48, 74, 64, 80, 78, 88, 89, 94, 90, 104, 89, 114, 87, 124, 84],
    [124, 84, 134, 76, 140, 71, 144, 66, 140, 60, 137, 53, 135, 47, 127, 28, 113, 6, 100, -3, 96, -3, 91, -2, 85, 1, 80, 5, 73, 11, 68, 11, 63, 9, 61, 4, 61, -1, 62, -7, 65, -12, 67, -17, 68, -21, 64, -25, 59, -25, 55, -28, 55, -33, 54, -38, 50, -41, 41, -40, 27, -35, 22, -35, 18, -38, 10, -46, 6, -48, 3, -47, -2, -44, -6, -42, -10, -44, -12, -46, -13, -50, -9, -66, -10, -76],
    [-10, -76, -15, -88, -21, -97, -31, -108, -47, -121, -50, -126, -50, -132, -47, -142, -48, -148, -50, -151, -54, -150, -67, -144, -72, -143, -82, -146, -88, -150, -91, -155, -92, -158, -91, -177, -92, -182, -94, -185, -96, -186, -105, -189, -113, -194, -119, -195, -127, -194, -136, -187, -140, -185, -143, -184, -152, -186, -157, -185, -161, -183, -183, -160],
    [73, 11, 73, 15, 73, 20, 71, 26, 69, 29, 66, 31],
    [45, 1, 50, 1, 56, 3, 61, 4],
    [144, 66, 155, 65, 157, 65, 164, 71, 164, 75, 162, 78, 135, 93],
    [149, 102, 135, 93, 127, 89, 124, 84],
    [-56, -50, -56, -47, -55, -44, -54, -41]
  ].map(pares);
  const LAGO = { x: -42, y: -55, rx: 11, ry: 15, ang: -10 * DEG };
  const ENTRADA = { x: 153, y: 73, ang: -34 * DEG };          // casa da entrada, frente para nordeste (rodovia)
  const ESTAC = { x: 212, y: 40, w: 40, d: 22, ang: -34 * DEG };
  const RESTAURANTE = { x: 87, y: 31, w: 28, d: 15, ang: -26 * DEG };

  function tenda(g, V, r) {
    const tela = hex('#7fa892'), aco = hex('#4a4f4c'), muro = hex('#9a8f7c');
    const n = 28, m = 7, hw = 4.5;
    const borda = (i) => { const a = i / n * 2 * Math.PI, p = rot(Math.cos(a) * V.rx, Math.sin(a) * V.ry, V.ang); return [V.x + p[0], V.y + p[1]]; };
    const alt = (x, y, sx, sy) => {   // altura da tela: parede baixa na borda subindo até cada mastro
      let best = 0; const fr = Math.hypot(sx, sy);
      for (const [mx, my, mh] of V.mastros) { const d = Math.hypot(x - mx, y - my); best = Math.max(best, (mh - hw) * Math.pow(Math.max(0, 1 - d / (Math.max(V.rx, V.ry) * 0.95)), 1.25)); }
      return hw + best * Math.min(1, (1 - fr) * 3.5 + 0.15);
    };
    const P = (i, j) => { const b = borda(i), f = j / m, x = V.x + (b[0] - V.x) * (1 - f), y = V.y + (b[1] - V.y) * (1 - f); return [x, y, j === 0 ? hw : alt(x, y, (b[0] - V.x) * (1 - f) / V.rx, (b[1] - V.y) * (1 - f) / V.ry)]; };
    for (let i = 0; i < n; i++) {
      const b0 = borda(i), b1 = borda(i + 1);
      g.quad([b0[0], b0[1], 0], [b1[0], b1[1], 0], [b1[0], b1[1], hw], [b0[0], b0[1], hw], tela, -0.62);   // parede de tela
      g.caixa((b0[0] + b1[0]) / 2, (b0[1] + b1[1]) / 2, 0, Math.hypot(b1[0] - b0[0], b1[1] - b0[1]) + 0.2, 0.4, 0.7, muro, Math.atan2(b1[1] - b0[1], b1[0] - b0[0]));
      if (i % 2 === 0) g.barra([b0[0], b0[1], 0], [b0[0], b0[1], hw + 0.2], 0.18, aco);
      if (i % 4 === 0) { g.e = 1.2; g.ovo(b0[0], b0[1], hw + 0.7, 0.34, 0.34, 0.34, 4, 2, hex('#ffe3a3')); g.e = 0; }
      for (let j = 0; j < m; j++) g.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1), tela, -0.55);
    }
    for (let i = 0; i < n; i += 4) for (let j = 0; j < m - 1; j++) g.barra(P(i, j), P(i, j + 1), 0.1, aco);   // cabos
    for (const [mx, my, mh] of V.mastros) { g.cilindro(mx, my, 0, 0.45, 0.3, mh + 2.2, 6, aco); g.cilindro(mx, my, mh + 2.2, 0.5, 0.1, 0.6, 6, hex('#d64236')); }
  }
  function cupulaTela(g, V) {
    const tela = hex('#7fa892'), aco = hex('#3f4744'), muro = hex('#9a8f7c'), n = 20, m = 6;
    g.cilindro(V.x, V.y, 0, V.r + 0.3, V.r + 0.3, 0.8, n, muro, muro);
    g.cupula(V.x, V.y, 0.8, V.r, V.h / V.r, n, m, tela, -0.6);
    for (let i = 0; i < n; i += 2) { const a = i / n * 2 * Math.PI; let pa = null;
      for (let j = 0; j <= m; j++) { const e = j / m * Math.PI / 2, p = [V.x + Math.cos(a) * Math.cos(e) * V.r, V.y + Math.sin(a) * Math.cos(e) * V.r, 0.8 + Math.sin(e) * V.h]; if (pa) g.barra(pa, p, 0.16, aco); pa = p; } }
    for (const f of [0.35, 0.7]) { const e = f * Math.PI / 2, rr = Math.cos(e) * V.r, z = 0.8 + Math.sin(e) * V.h; let pa = null;
      for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI, p = [V.x + Math.cos(a) * rr, V.y + Math.sin(a) * rr, z]; if (pa) g.barra(pa, p, 0.12, aco); pa = p; } }
  }
  function passarela(g, L) {
    const madeira = hex('#9a6a3e'), escura = hex('#6b4628'), luz = hex('#ffd58a'), H = 1.8;
    let s = 0;
    for (let i = 0; i + 1 < L.length; i++) {
      const a = L[i], b = L[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); if (len < 0.5) continue;
      const nx = -dy / len * 1.35, ny = dx / len * 1.35, ang = Math.atan2(dy, dx);
      g.caixa((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, H, len + 0.9, 2.7, 0.22, escura, ang, 1, madeira);
      for (const sg of [-1, 1]) g.barra([a[0] + nx * sg, a[1] + ny * sg, H + 1.0], [b[0] + nx * sg, b[1] + ny * sg, H + 1.0], 0.1, escura);
      const k = Math.max(1, Math.round(len / 5));
      for (let j = 0; j < k; j++) {
        const t = j / k, x = a[0] + dx * t, y = a[1] + dy * t;
        if ((s + j) % 3 === 0) for (const sg of [-1, 1]) g.barra([x + nx * sg * 0.8, y + ny * sg * 0.8, 0], [x + nx * sg * 0.8, y + ny * sg * 0.8, H], 0.2, escura);
        if ((s + j) % 2 === 0) for (const sg of [-1, 1]) g.barra([x + nx * sg, y + ny * sg, H + 0.2], [x + nx * sg, y + ny * sg, H + 1.0], 0.1, escura);
        if ((s + j) % 4 === 0) { g.e = 1.2; g.caixa(x + nx, y + ny, H + 1.0, 0.4, 0.4, 0.3, luz); g.e = 0; }   // luminária baixa no corrimão
      }
      s += k;
    }
  }
  function flamingo(g, x, y, a, r) {
    const rosa = hex(r() < 0.5 ? '#f47f9a' : '#ef6f8c'), perna = hex('#e8798f'), s = 1.4, dx = Math.cos(a), dy = Math.sin(a);
    const umaPerna = r() < 0.35, zc = 1.55 * s;
    g.barra([x, y, 0.1], [x, y, zc], 0.07 * s, perna);
    if (!umaPerna) g.barra([x + dy * 0.12, y - dx * 0.12, 0.1], [x + dy * 0.1, y - dx * 0.1, zc], 0.07 * s, perna);
    g.ovo(x, y, zc + 0.2 * s, 0.55 * s, 0.26 * s, 0.25 * s, 6, 3, rosa, a);
    g.tri([x - dx * 0.5 * s, y - dy * 0.5 * s, zc + 0.35 * s], [x - dx * 0.75 * s, y - dy * 0.75 * s, zc + 0.15 * s], [x - dx * 0.4 * s, y - dy * 0.4 * s, zc + 0.05 * s], hex('#2a2a2a'));
    const baixo = r() < 0.25;   // alguns com a cabeça na água
    const p1 = [x + dx * 0.45 * s, y + dy * 0.45 * s, zc + 0.3 * s], p2 = baixo ? [x + dx * 0.9 * s, y + dy * 0.9 * s, zc - 0.2 * s] : [x + dx * 0.55 * s, y + dy * 0.55 * s, zc + 0.95 * s];
    const p3 = baixo ? [x + dx * 1.05 * s, y + dy * 1.05 * s, 0.3] : [x + dx * 0.75 * s, y + dy * 0.75 * s, zc + 1.25 * s];
    g.barra(p1, p2, 0.09 * s, rosa); g.barra(p2, p3, 0.08 * s, rosa);
    g.ovo(p3[0], p3[1], p3[2], 0.13 * s, 0.13 * s, 0.11 * s, 5, 2, rosa);
    g.barra([p3[0], p3[1], p3[2]], [p3[0] + dx * 0.25 * s, p3[1] + dy * 0.25 * s, p3[2] - 0.12 * s], 0.07 * s, hex('#222222'));
  }

  /* ---- layout do parque: viveiros, prédios, praças e ligações, achados uma vez (determinístico) ---- */
  let LAY = null;
  const EIXO = 44 * DEG;
  function layout() {
    if (LAY) return LAY;
    const r = rnd(4242), ocup = [], preds = [], vivs = [], pracas = [], lig = [];
    const noLote = (x, y) => dentro(ZOO, x, y) && !BURACOS.some((h) => dentro(h, x, y));
    const dTr = (x, y) => { let m = 1e9; for (const L of TRILHAS) m = Math.min(m, distLinha(x, y, L)); return m; };
    const livreC = (x, y, R) => { for (let k = 0; k < 12; k++) { const a = k / 12 * 6.283; if (!noLote(x + Math.cos(a) * R, y + Math.sin(a) * R)) return false; } return noLote(x, y) && ocup.every(([a, b, c]) => Math.hypot(x - a, y - b) >= R + c + 1.2); };
    const retOk = (x, y, w, d, ang) => {
      const R = Math.hypot(w, d) / 2 + 0.5;
      if (!ocup.every(([a, b, c]) => Math.hypot(x - a, y - b) >= R + c)) return false;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [0, 0]]) {
        const p = rot((w / 2 + 3) * i, (d / 2 + 4) * j, ang), px = x + p[0], py = y + p[1];
        if (!noLote(px, py) || dTr(px, py) < 2.8) return false;
      }
      return true;
    };
    const acha = (alvo, ok, passo) => {
      for (let rad = 0; rad < 190; rad += passo || 7) { const n = rad ? Math.max(8, Math.round(rad / 4)) : 1; for (let k = 0; k < n; k++) { const a = k / n * 6.283 + rad * 0.37, x = alvo[0] + Math.cos(a) * rad, y = alvo[1] + Math.sin(a) * rad; if (ok(x, y)) return [x, y]; } }
      return null;
    };
    const front = (x, y) => {   // vira a frente do prédio para o ponto mais próximo das trilhas
      let best = [x + 1, y], bd = 1e9;
      for (const L of TRILHAS) for (const p of L) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = p; } }
      const a1 = EIXO, f1 = [-Math.sin(a1), Math.cos(a1)];
      return (f1[0] * (best[0] - x) + f1[1] * (best[1] - y)) >= 0 ? a1 : a1 + Math.PI;
    };
    // fixos: entrada, estacionamento, restaurante, lago
    ocup.push([ENTRADA.x, ENTRADA.y, 27], [ENTRADA.x + 13, ENTRADA.y + 17, 20], [ESTAC.x, ESTAC.y, 30], [RESTAURANTE.x, RESTAURANTE.y, 21], [LAGO.x, LAGO.y, 24]);
    // viveiros: os cinco do parque (aumentados) e mais sete
    const tent = (x, y, rx, ry, ang, H) => ({ t: 'tenda', x, y, rx, ry, ang, h: H, R: Math.max(rx, ry), mastros: [[x, y, H], [x + Math.cos(ang) * rx * 0.55, y + Math.sin(ang) * rx * 0.55, H - 9], [x - Math.cos(ang) * rx * 0.55, y - Math.sin(ang) * rx * 0.55, H - 9]] });
    const cup = (x, y, rr, H) => ({ t: 'cupula', x, y, r: rr, h: H, R: rr });
    const V0 = [tent(22, -16, 36, 28, 35 * DEG, 36), cup(-86, -44, 20, 19), tent(-108, -116, 34, 20, 45 * DEG, 32), cup(-121, -184, 19, 18), tent(125, 13, 18, 16, 0, 28)];
    const AV = ['vvaamt', 'aavvm', 'ttvmm', 'vtat', 'vvvaa', 'vamtv', 'ttaav', 'mmvta', 'vvtta', 'avmtv', 'tavvm', 'vmaat'];
    V0.forEach((V, i) => { V.aves = AV[i]; vivs.push(V); ocup.push([V.x, V.y, V.R + 1.5]); });
    const alvosV = [[-170, -70, 'tenda', 32, 22], [-60, -130, 'tenda', 30, 22], [60, -75, 'tenda', 28, 22], [-30, -190, 'cupula', 21], [-225, -25, 'tenda', 30, 20], [-250, -125, 'cupula', 18], [100, -10, 'cupula', 17]];
    alvosV.forEach(([ax, ay, t, a, b], k) => {
      const R = t === 'tenda' ? Math.max(a, b) : a, p = acha([ax, ay], (x, y) => livreC(x, y, R + 2), 8); if (!p) return;
      const V = t === 'tenda' ? tent(p[0], p[1], a, b, (30 + r() * 30) * DEG, 31 + r() * 4) : cup(p[0], p[1], a, 17 + r() * 3); V.aves = AV[5 + k]; vivs.push(V); ocup.push([V.x, V.y, V.R + 1.5]);
    });
    // prédios: [tipo, largura, profundidade, alvo]
    const PL = [['loja', 26, 14, [118, 48]], ['borbo', 38, 22, [62, 78]], ['rept', 30, 16, [32, 42]], ['educ', 38, 18, [-30, 28]], ['cafe', 18, 12, [-70, -8]], ['cafe', 18, 12, [-150, -75]],
      ['torre', 12, 12, [-5, -62]], ['staff', 20, 11, [-255, -92]], ['staff', 20, 11, [-150, 12]], ['staff', 20, 11, [-45, -150]], ['galpao', 26, 14, [-200, -135]], ['sanit', 10, 7, [140, 40]], ['sanit', 10, 7, [4, 2]], ['sanit', 10, 7, [-100, -92]]];
    for (const [t, w, d, alvo] of PL) {
      const p = acha(alvo, (x, y) => retOk(x, y, w, d, EIXO), 6); if (!p) continue;
      const ang = front(p[0], p[1]); preds.push({ t, x: p[0], y: p[1], w, d, ang }); ocup.push([p[0], p[1], Math.hypot(w, d) / 2 + 1]);
    }
    // praças nos cruzamentos de trilha
    for (const [jx, jy] of [[45, 1], [73, 11], [-56, -50], [-10, -76], [-63, -109], [124, 84], [-27, -118]]) { if (livreC(jx, jy, 11)) { pracas.push([jx, jy]); ocup.push([jx, jy, 11]); } }
    // ligações (passarelas) de cada prédio e viveiro novo até a trilha mais próxima
    const pontos = []; for (const L of TRILHAS) for (const p of L) pontos.push(p);
    const liga = (x, y, dono) => {
      let b = null, bd = 1e9; for (const p of pontos) { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; b = p; } }
      if (!b || bd < 4 || bd > 70) return;
      for (const [a, c, rr] of ocup) { if (a === dono[0] && c === dono[1]) continue; if (distSeg(a, c, [x, y], b) < rr + 0.5) return; }
      if (!noLote(b[0] * 0.5 + x * 0.5, b[1] * 0.5 + y * 0.5)) return;
      lig.push([[x, y], b]);
    };
    for (const P of preds) { const f = rot(0, P.d / 2 + 5, P.ang); liga(P.x + f[0], P.y + f[1], [P.x, P.y]); }
    vivs.slice(5).forEach((V) => liga(V.x, V.y, [V.x, V.y]));
    LAY = { vivs, preds, pracas, lig, ocup, noLote, dTr };
    S.predios = preds.length; S.viveiros = vivs.length;
    return LAY;
  }

  /* ---- prédios do parque: construídos em torno da origem (largura em x, frente em +y) e depois girados para o lugar ---- */
  const PQ = { mad: hex('#8a5a34'), madE: hex('#5e3b22'), teto: hex('#3e6b3a'), teto2: hex('#2f5a33'), branco: hex('#f6f3ea'), vidro: hex('#6f9fae'), pedra: hex('#a79d8c'), piso: hex('#c9b996'), creme: hex('#e9dfc4'), cinza: hex('#8d9296'), verm: hex('#c0392b'), amar: hex('#f2c230') };
  function placa(g, txt, y, z0, px, fundo, cor) {
    const w = txt.length * 6 * px + 1.4;
    g.caixa(0, y, z0 - 0.5, w, 0.5, 7 * px + 1.0, fundo);
    g.e = 0.8; letreiro(g, txt, 0, y + 0.25, z0, px, -1, 0, 0, 1, cor); g.e = 0;
  }
  function janelas(g, n, w, y, z0, h, lado) { g.e = 0.75; for (let i = 0; i < n; i++) g.caixa((i + 0.5) * w / n - w / 2, y, z0, w / n * 0.55, 0.2, h, PQ.vidro); g.e = 0; }
  function bVisit(g, w, d) {
    const { mad, madE, teto, branco, vidro, pedra } = PQ;
    g.caixa(0, 0, 0, w + 4, d + 4, 0.6, pedra);
    g.caixa(0, 0, 0.6, w, d, 4.8, mad);
    g.caixa(0, d / 2 + 0.1, 0.6, w * 0.34, 0.8, 7.0, vidro, 0, 1, null);   // átrio de vidro
    g.e = -0.5; g.caixa(0, d / 2 + 0.2, 0.9, w * 0.3, 0.2, 6.2, vidro); g.e = 0;
    g.telhado(0, 0, 5.4, w + 5, d + 5, 4.4, 0.7, teto, 0, null, 6, 3);
    g.telhado(0, d * 0.28, 7.0, w * 0.4, d * 0.6, 3.6, 0.5, PQ.teto2, 0, null, 3, 3);
    for (let i = -4; i <= 4; i++) g.cilindro(i * w / 8.5, d / 2 + 2.2, 0.6, 0.38, 0.34, 4.6, 6, madE);
    janelas(g, 9, w * 0.9, d / 2 + 0.05, 1.6, 2.6);
  }
  function bLoja(g, w, d) {
    const { mad, madE, teto, branco, verm } = PQ;
    g.caixa(0, 0, 0, w + 3, d + 3, 0.4, PQ.pedra);
    g.caixa(0, 0, 0.4, w, d, 4.0, PQ.creme);
    g.telhado(0, 0, 4.4, w + 3.4, d + 3.4, 3.4, 0.5, PQ.teto2, 0, null, 5, 3);
    for (let i = 0; i < 10; i++) g.caixa(-w / 2 + (i + 0.5) * w / 10, d / 2 + 1.4, 3.1, w / 10, 2.6, 0.25, i % 2 ? branco : verm, 0, 1, null);   // toldo listrado
    janelas(g, 5, w * 0.85, d / 2 + 0.05, 1.0, 1.9);
    g.caixa(0, d / 2 + 0.1, 0.4, 3.2, 0.2, 2.6, PQ.madE);
    placa(g, 'LOJA', 0, 8.4 + 0.2, 0.34, PQ.madE, hex('#ffd24a'));
    avePousada(g, w * 0.3, 0, 8.0, 'v', 1.2); avePousada(g, -w * 0.3, 0, 8.0, 't', 1.9);
  }
  function bBorbo(g, w, d) {
    const { madE, branco } = PQ, vid = hex('#a9d7c7'), aco = hex('#3f5a4c');
    g.caixa(0, 0, 0, w + 2, d + 2, 0.5, PQ.pedra);
    g.caixa(0, 0, 0.5, w, d, 1.0, PQ.creme);
    for (const [sx, sy, ww, dd] of [[0, d / 2, w, 0.2], [0, -d / 2, w, 0.2], [w / 2, 0, 0.2, d], [-w / 2, 0, 0.2, d]]) { g.e = -0.6; g.caixa(sx, sy, 1.5, ww, dd, 4.0, vid); g.e = 0; }
    const n = 8;
    for (let i = 0; i < n; i++) {   // teto em arco (meio cilindro) de vidro ao longo de x
      const a0 = i / n * Math.PI, a1 = (i + 1) / n * Math.PI, P = (a, x) => [x, Math.cos(a) * d / 2, 5.5 + Math.sin(a) * 4.2];
      g.quad(P(a0, -w / 2), P(a0, w / 2), P(a1, w / 2), P(a1, -w / 2), vid, -0.6);
      for (let k = 0; k <= 8; k++) { const x = -w / 2 + k * w / 8; g.barra(P(a0, x), P(a1, x), 0.16, aco); }
    }
    for (const k of [0, 8]) g.e = 0;
    for (let i = 0; i < 6; i++) g.cilindro(-w / 2 + (i + 0.5) * w / 6, 0, 0.5, 2.3, 2.1, 0.6, 8, hex('#7a7266'), hex(['#e76f9b', '#f2a31f', '#9b5de5', '#f4f0e6', '#e84545', '#4cc3d9'][i]));   // canteiros de flores
    for (let i = 0; i < 6; i++) arvore(g, -w / 2 + 4 + i * (w - 8) / 5, (i % 2 ? 4 : -4), 6.2, 2.0, rnd(i + 3), i % 2 ? '#e76f9b' : null);
    const C = ['#f2a31f', '#2f8bd9', '#f4f0e6', '#e84545'].map(hex);   // borboletas
    const rb = rnd(11); g.e = 0.4; for (let i = 0; i < 26; i++) { const x = (rb() - 0.5) * w * 0.8, y = (rb() - 0.5) * d * 0.7, z = 1.8 + rb() * 5, c = C[i % 4]; g.tri([x, y, z], [x + 0.55, y + 0.2, z + 0.3], [x + 0.55, y - 0.2, z + 0.3], c); g.tri([x, y, z], [x - 0.55, y + 0.2, z + 0.3], [x - 0.55, y - 0.2, z + 0.3], c); } g.e = 0;
    g.caixa(0, d / 2 + 0.2, 0.5, 3.6, 0.3, 3.2, PQ.madE);
    placa(g, 'BORBOLETARIO', d / 2 + 2.2, 8.6, 0.27, PQ.madE, hex('#ffd24a'));
    g.cilindro(-3, d / 2 + 2.2, 0, 0.2, 0.2, 8.0, 5, madE); g.cilindro(3, d / 2 + 2.2, 0, 0.2, 0.2, 8.0, 5, madE);
  }
  function bRept(g, w, d) {
    const pedra = hex('#7b7567'), tel = hex('#5a4a3a');
    g.caixa(0, 0, 0, w, d, 4.6, pedra, 0, 1, hex('#8b8576'));
    g.telhado(0, 0, 4.6, w + 3, d + 3, 3.6, 0.5, tel, 0, null, 5, 3);
    g.e = 0.8; for (let i = 0; i < 5; i++) g.caixa(-w / 2 + (i + 0.5) * w / 5, d / 2 + 0.05, 1.0, w / 5 * 0.6, 0.2, 2.2, hex('#7fbf5a')); g.e = 0;
    for (let i = 0; i < 7; i++) g.ovo(-w / 2 + 2 + i * (w - 4) / 6 + (i % 2) * 0.5, d / 2 + 3.4 + (i % 3), 0.5, 1.4, 1.2, 0.9, 5, 3, hex('#6e6a60'));
    g.ovo(w * 0.28, d / 2 + 4.6, 1.2, 2.4, 0.7, 0.5, 6, 3, hex('#4f8f3f')); g.ovo(w * 0.28 + 2.6, d / 2 + 4.6, 1.2, 0.8, 0.5, 0.45, 5, 3, hex('#4f8f3f'));   // jacaré de pedra
    g.caixa(0, d / 2 + 0.1, 0, 3.0, 0.2, 2.8, PQ.madE);
    placa(g, 'REPTILARIO', d / 2 + 0.7, 5.4, 0.28, PQ.madE, hex('#9be564'));
  }
  function bEdu(g, w, d) {
    const { branco, vidro, madE } = PQ, solar = hex('#1f3a5f');
    g.caixa(0, 0, 0, w + 2, d + 2, 0.4, PQ.pedra);
    g.caixa(0, 0, 0.4, w, d, 4.4, branco);
    g.caixa(-w * 0.1, 0, 4.8, w * 0.7, d * 0.8, 3.4, hex('#d9e3e6'));
    g.e = 0.7; g.caixa(-w * 0.1, d * 0.4 + 0.05, 5.5, w * 0.6, 0.2, 1.8, vidro); g.caixa(0, d / 2 + 0.05, 1.2, w * 0.8, 0.2, 2.0, vidro); g.e = 0;
    g.caixa(-w * 0.1, 0, 8.2, w * 0.76, d * 0.86, 0.5, hex('#5b7a5a'));
    for (let i = 0; i < 6; i++) g.caixa(-w * 0.1 - w * 0.27 + i * w * 0.108, 0, 8.7, w * 0.09, d * 0.6, 0.18, solar, 0, 1, hex('#2d4f80'));   // painéis solares
    for (const sg of [-1, 1]) g.cilindro(sg * w * 0.38, d / 2 + 1.6, 0.4, 0.4, 0.34, 4.4, 6, madE);
    g.caixa(0, d / 2 + 1.6, 4.8, w * 0.9, 1.6, 0.35, madE);
    placa(g, 'EDUCACAO', d / 2 + 1.0, 6.4 - 1.0, 0.3, madE, hex('#bfe9ff'));
    avePousada(g, w * 0.36, -d * 0.2, 8.8, 'a', 0.5);
  }
  function bCafe(g, w, d) {
    const { madE, mad, verm, branco } = PQ;
    g.caixa(0, 0, 0, w + 2, d + 2, 0.4, PQ.pedra);
    g.caixa(0, 0, 0.4, w * 0.7, d * 0.7, 3.4, PQ.creme);
    g.telhado(0, 0, 3.8, w + 3, d + 3, 3.2, 0.6, verm, 0, null, 4, 3);
    g.e = 0.8; g.caixa(0, d * 0.35 + 0.05, 1.2, w * 0.5, 0.2, 1.8, hex('#ffd58a')); g.e = 0;
    placa(g, 'CAFE', d * 0.35 + 0.8, 4.6, 0.3, madE, hex('#ffe9a8'));
    for (let i = 0; i < 4; i++) { const x = -w * 0.38 + i * w * 0.25, y = d / 2 + 2.6 + (i % 2) * 1.2; g.cilindro(x, y, 0.4, 0.05, 0.05, 2.4, 4, madE); g.cilindro(x, y, 2.8, 1.5, 0.05, 0.8, 8, i % 2 ? verm : branco); g.cilindro(x, y, 0.4, 0.9, 0.9, 0.1, 8, mad); }
  }
  function bStaff(g, w, d) {
    const cinza = hex('#7d8387');
    g.caixa(0, 0, 0, w + 1, d + 1, 0.3, PQ.pedra);
    g.caixa(0, 0, 0.3, w, d, 3.4, hex('#e8e2d0'));
    g.telhado(0, 0, 3.7, w + 2.4, d + 2.4, 2.6, 0.3, cinza, 0, null, 4, 2);
    janelas(g, 4, w * 0.8, d / 2 + 0.05, 1.4, 1.5);
    g.caixa(w * 0.34, d / 2 + 0.1, 0.3, 1.6, 0.2, 2.3, PQ.madE);
    g.caixa(w * 0.62, d * 0.1, 0, 3.4, 2.4, 2.0, hex('#9aa0a4'));   // carrinho de serviço
  }
  function bGalpao(g, w, d) {
    const cinza = hex('#9aa1a6'), tel = hex('#6d767d');
    g.caixa(0, 0, 0, w, d, 4.8, cinza);
    g.telhado(0, 0, 4.8, w + 1.6, d + 1.6, 3.0, 0.2, tel, 0, null, 6, 2);
    g.caixa(-w * 0.2, d / 2 + 0.1, 0, 6, 0.2, 3.8, hex('#4d5a66')); g.caixa(w * 0.2, d / 2 + 0.1, 0, 6, 0.2, 3.8, hex('#4d5a66'));
    g.caixa(w * 0.62, 0, 0, 3.8, 6.4, 1.6, hex('#c9a14a')); g.caixa(w * 0.62, 0, 1.6, 3.8, 6.4, 0.2, hex('#8a6a28'));
  }
  function bSanit(g, w, d) {
    g.caixa(0, 0, 0, w, d, 3.0, hex('#d6cdb4')); g.telhado(0, 0, 3.0, w + 1.6, d + 1.6, 1.8, 0.2, PQ.teto2, 0, null, 3, 2);
    g.caixa(-w * 0.2, d / 2 + 0.1, 0, 1.4, 0.2, 2.2, hex('#2f8bd9')); g.caixa(w * 0.2, d / 2 + 0.1, 0, 1.4, 0.2, 2.2, hex('#d94f7a'));
  }
  function bTorre(g, w, d) {   // mirante de madeira acima da copa
    const { madE, mad } = PQ;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { g.barra([sx * 5, sy * 5, 0], [sx * 2.8, sy * 2.8, 26], 0.55, madE); }
    for (let z = 5; z < 25; z += 5) { const f = 5 - (5 - 2.8) * z / 26; for (const [a, b, c, e] of [[-f, -f, f, -f], [f, -f, f, f], [f, f, -f, f], [-f, f, -f, -f]]) g.barra([a, b, z], [c, e, z], 0.3, madE); g.barra([-f, -f, z], [f, f, z + 5], 0.2, madE); g.barra([f, -f, z], [-f, f, z + 5], 0.2, madE); }
    g.caixa(0, 0, 26, 8.6, 8.6, 0.5, mad, 0, 1, hex('#a97a4a'));
    for (const sx of [-1, 1]) { g.barra([sx * 4.2, -4.2, 26.5], [sx * 4.2, 4.2, 26.5], 0.2, madE); g.barra([-4.2, sx * 4.2, 26.5], [4.2, sx * 4.2, 26.5], 0.2, madE); g.barra([sx * 4.2, -4.2, 27.5], [sx * 4.2, 4.2, 27.5], 0.2, madE); g.barra([-4.2, sx * 4.2, 27.5], [4.2, sx * 4.2, 27.5], 0.2, madE); }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.barra([sx * 4, sy * 4, 26.5], [sx * 4, sy * 4, 31], 0.25, madE);
    g.piramide(0, 0, 31, 11, 11, 3.2, PQ.teto2, 0);
    g.e = 1; g.caixa(0, 0, 30.6, 0.5, 0.5, 0.4, hex('#ffd58a')); g.e = 0;
    g.caixa(0, 6.5, 0.3, 6, 4, 0.3, PQ.pedra);
  }
  const BUILDERS = { loja: bLoja, borbo: bBorbo, rept: bRept, educ: bEdu, cafe: bCafe, staff: bStaff, galpao: bGalpao, sanit: bSanit, torre: bTorre };
  function praca(g, x, y, r) {
    const piso = hex('#d6c9a4'), pedra = hex('#9b9284'), agua = hex('#4aa3c0'), madE = PQ.madE, i0 = g.n();
    g.cilindro(0, 0, 0.05, 11, 11, 0.12, 16, piso, hex('#e0d3ae'));
    g.cilindro(0, 0, 0.17, 3.4, 3.2, 0.7, 12, pedra, pedra);
    g.e = 0.2; g.cilindro(0, 0, 0.87, 2.9, 2.9, 0.06, 12, agua); g.e = 0.6;
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; g.barra([Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0.9], [Math.cos(a) * 0.4, Math.sin(a) * 0.4, 3.4], 0.1, hex('#bfe9ff')); }
    g.e = 0;
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.5, bx = Math.cos(a) * 7.2, by = Math.sin(a) * 7.2; g.caixa(bx, by, 0.15, 2.4, 0.7, 0.5, madE, a + Math.PI / 2); g.caixa(bx, by, 0.65, 2.4, 0.2, 0.7, madE, a + Math.PI / 2); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.78, lx = Math.cos(a) * 9.6, ly = Math.sin(a) * 9.6; g.barra([lx, ly, 0.1], [lx, ly, 4.2], 0.22, madE); g.e = 1.1; g.ovo(lx, ly, 4.5, 0.42, 0.42, 0.45, 5, 2, hex('#ffe3a3')); g.e = 0; }
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.2; g.cilindro(Math.cos(a) * 5.4, Math.sin(a) * 5.4, 0.15, 0.9, 0.85, 0.35, 6, hex('#7a7266'), hex(['#e76f9b', '#f2a31f', '#9b5de5', '#e84545'][i])); }
    g.gira(i0, 0, x, y);
  }
  function parqueDasAves() {
    const L = layout(), g = new Malha(), r = rnd(20261209);
    const pedra = hex('#9b9284'), agua = hex('#3f8fa8'), areia = hex('#d8c59a'), grama = hex('#5f9a45');
    // ---- lago dos flamingos ----
    g.elipse(LAGO.x, LAGO.y, 0.06, LAGO.rx + 3.2, LAGO.ry + 3.2, LAGO.ang, 22, grama);
    g.elipse(LAGO.x, LAGO.y, 0.1, LAGO.rx + 1.3, LAGO.ry + 1.3, LAGO.ang, 22, areia);
    g.e = 0.1; g.elipse(LAGO.x, LAGO.y, 0.16, LAGO.rx, LAGO.ry, LAGO.ang, 22, agua); g.e = 0;
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, p = rot(Math.cos(a) * (LAGO.rx + 0.9), Math.sin(a) * (LAGO.ry + 0.9), LAGO.ang); g.ovo(LAGO.x + p[0], LAGO.y + p[1], 0.15, 0.7 + r() * 0.5, 0.6, 0.35, 5, 2, pedra); }
    g.elipse(LAGO.x + 2, LAGO.y + 3, 0.22, 2.6, 2.0, 0.3, 10, grama);
    palmeira(g, LAGO.x + 2, LAGO.y + 3, 7, r);
    for (let i = 0; i < 24; i++) {
      const a = r() * 6.283, f = Math.sqrt(r()) * 0.78, p = rot(Math.cos(a) * LAGO.rx * f, Math.sin(a) * LAGO.ry * f, LAGO.ang);
      if (Math.hypot(p[0] - 2, p[1] - 3) < 3.2) continue;
      flamingo(g, LAGO.x + p[0], LAGO.y + p[1], r() * 6.283, r);
    }
    // ---- passarelas elevadas: as trilhas do OSM e as ligações novas ----
    const CAM = [];
    for (const T of TRILHAS) passarela(g, T);
    for (const l of L.lig) { passarela(g, l); CAM.push(l); }
    // ---- viveiros: chão, árvores e poleiros por dentro, aves ----
    for (const V of L.vivs) {
      const R = V.R;
      g.elipse(V.x, V.y, 0.05, V.t === 'tenda' ? V.rx : V.r, V.t === 'tenda' ? V.ry : V.r, V.ang || 0, 20, hex('#6e8f4a'));
      const nt = Math.round(R / 4.2);
      for (let k = 0; k < nt; k++) {
        const a = k / nt * 6.283 + r(), d = R * (0.3 + r() * 0.4), x = V.x + Math.cos(a) * d, y = V.y + Math.sin(a) * d;
        if (TRILHAS.some((T) => distLinha(x, y, T) < 2.6) || L.lig.some((l) => distSeg(x, y, l[0], l[1]) < 2.6)) continue;
        const h = 6 + r() * 3; arvore(g, x, y, h, 2.6, r);
        avePousada(g, x + 1.3, y, h * 0.42 + 0.6, V.aves[k % V.aves.length], r() * 6.283);
      }
      for (let k = 0; k < 4; k++) {
        const a = k * 1.7 + 0.5, d = R * 0.62, x = V.x + Math.cos(a) * d, y = V.y + Math.sin(a) * d;
        if (TRILHAS.some((T) => distLinha(x, y, T) < 2.2)) continue;
        poleiro(g, x, y, 3.2 + k * 0.4, a, V.aves.slice(k, k + 2).split(''));
      }
    }
    // ---- entrada: centro de visitantes, pórtico PARQUE DAS AVES, praça e estacionamento ----
    const E = ENTRADA, ex = Math.cos(E.ang), ey = Math.sin(E.ang), nx = -ey, ny = ex;
    const P = (u, v) => [E.x + ex * u + nx * v, E.y + ey * u + ny * v];
    const madeira = PQ.mad, madEsc = PQ.madE, placaV = hex('#2d5a30'), branco = PQ.branco, pedraE = hex('#a79d8c'), piso = hex('#c9b996');
    let i0 = g.n(); bVisit(g, 44, 16); g.gira(i0, E.ang, E.x, E.y);
    let p = P(0, 17);
    for (const u of [-14, 14]) { const q = P(u, 15); g.cilindro(q[0], q[1], 0, 0.7, 0.55, 8.4, 7, madEsc); }
    g.caixa(p[0] - nx * 3, p[1] - ny * 3, 0, 36, 12, 0.12, piso, E.ang);
    p = P(0, 15);
    g.caixa(p[0], p[1], 8.2, 31, 1.0, 0.55, madEsc, E.ang);
    g.caixa(p[0], p[1], 5.6, 28, 0.5, 2.6, placaV, E.ang);
    g.e = 0.9; letreiro(g, 'PARQUE DAS AVES', p[0] + nx * 0.25, p[1] + ny * 0.25, 5.95, 0.27, -ex, -ey, nx, ny, branco); g.e = 0.5; letreiro(g, 'PARQUE DAS AVES', p[0] - nx * 0.25, p[1] - ny * 0.25, 5.95, 0.27, ex, ey, -nx, -ny, branco); g.e = 0;
    avePousada(g, p[0] + ex * 9, p[1] + ey * 9, 8.8, 'v', E.ang + Math.PI / 2); avePousada(g, p[0] - ex * 9, p[1] - ey * 9, 8.8, 'a', E.ang + Math.PI / 2); avePousada(g, p[0], p[1], 8.8, 't', E.ang + Math.PI / 2);
    for (const u of [-16, -9, 9, 16]) { const q = P(u, 12.5); g.cilindro(q[0], q[1], 0.1, 1.2, 1.2, 0.6, 8, pedraE, hex('#b7486a')); }
    g.caixa(P(0, 11)[0], P(0, 11)[1], 0, 40, 6, 0.12, piso, E.ang);
    const ES = ESTAC, sx = Math.cos(ES.ang), sy = Math.sin(ES.ang), q2 = [ES.x - sx * ES.w * 0.3, ES.y - sy * ES.w * 0.3], p2 = P(0, 18);
    g.caixa((p2[0] + q2[0]) / 2, (p2[1] + q2[1]) / 2, 0, Math.hypot(q2[0] - p2[0], q2[1] - p2[1]) + 6, 6, 0.12, piso, Math.atan2(q2[1] - p2[1], q2[0] - p2[0])); CAM.push([p2, q2]);
    g.caixa(ES.x, ES.y, 0, ES.w, ES.d, 0.1, hex('#5c5c5a'), ES.ang);
    const carros = ['#c8c8c8', '#2a2a2a', '#b22a2a', '#f0f0f0', '#3a5fa8', '#8a8a8a', '#e8e2d0'].map(hex);
    for (let i = 0; i < 9; i++) for (const lado of [-1, 1]) {
      const u = -ES.w / 2 + 2.8 + i * 4.2, v = lado * 6.3, x = ES.x + sx * u - sy * v, y = ES.y + sy * u + sx * v;
      g.caixa(x, y, 0.1, 0.12, 5, 0.02, branco, ES.ang);
      if (r() < 0.7) { const c = carros[Math.floor(r() * carros.length)]; const x2 = x + sx * 2.1, y2 = y + sy * 2.1;
        g.caixa(x2, y2, 0.35, 1.8, 4.2, 0.75, c, ES.ang); g.caixa(x2, y2, 1.1, 1.6, 2.2, 0.55, hex('#36454d'), ES.ang, 0.85); }
    }
    for (let i = 0; i < 5; i++) { const u = -ES.w / 2 + 4 + i * 8; arvore(g, ES.x + sx * u, ES.y + sy * u, 7, 2.6, r); }
    // ---- restaurante Sabores da Floresta ----
    const RS = RESTAURANTE; i0 = g.n();
    g.caixa(0, 0, 0, RS.w + 6, RS.d + 6, 0.5, piso);
    g.caixa(0, 0, 0.5, RS.w, RS.d, 4.2, madeira);
    g.telhado(0, 0, 4.7, RS.w + 4, RS.d + 4, 3.8, 0.4, PQ.teto, 0, null, 4, 3);
    janelas(g, 6, RS.w * 0.85, RS.d / 2 + 0.05, 1.3, 2.2);
    for (let i = 0; i < 4; i++) { const x = -9 + i * 6, y = RS.d / 2 + 4; g.cilindro(x, y, 0.5, 0.05, 0.05, 2.2, 4, madEsc); g.cilindro(x, y, 2.7, 1.5, 0, 0.7, 8, hex('#e8e0c8')); }
    for (const sx2 of [-1, 1]) g.cilindro(sx2 * 7, RS.d / 2 + 6.8, 0, 0.25, 0.22, 4.6, 5, madEsc);
    g.caixa(0, RS.d / 2 + 6.8, 4.0, 18, 0.35, 1.6, placaV); g.e = 0.8; letreiro(g, 'SABORES DA FLORESTA', 0, RS.d / 2 + 7.1, 4.25, 0.15, -1, 0, 0, 1, branco); g.e = 0;
    g.gira(i0, RS.ang, RS.x, RS.y);
    // ---- prédios novos e praças ----
    for (const B of L.preds) {
      i0 = g.n(); g.caixa(0, 3, 0.04, B.w + 8, B.d + 10, 0.1, piso); BUILDERS[B.t](g, B.w, B.d); g.gira(i0, B.ang, B.x, B.y);
    }
    for (const [x, y] of L.pracas) praca(g, x, y);
    // ---- a mata ----
    const forte = ['#e9c537', '#d77ab4', '#e9c537'], inLago = (x, y) => Math.hypot((x - LAGO.x) / (LAGO.rx + 5), (y - LAGO.y) / (LAGO.ry + 5)) < 1;
    let arvores = 0;
    for (let y = -285; y < 200; y += 11.2) for (let x = -310; x < 215; x += 11.2) {
      const px = x + (r() - 0.5) * 8, py = y + (r() - 0.5) * 8;
      if (!L.noLote(px, py) || !L.noLote(px + 4, py) || !L.noLote(px - 4, py) || !L.noLote(px, py + 4) || !L.noLote(px, py - 4)) continue;
      if (inLago(px, py) || L.ocup.some(([lx, ly, lr]) => Math.hypot(px - lx, py - ly) < lr)) continue;
      if (TRILHAS.some((T) => distLinha(px, py, T) < 2.6) || CAM.some((l) => distSeg(px, py, l[0], l[1]) < 3.4)) continue;
      const h = 10 + r() * 7, f = r();
      if (f < 0.1) palmeira(g, px, py, h + 2, r);
      else arvore(g, px, py, h, 4.4 + r() * 2.4, r, f > 0.988 ? forte[Math.floor(r() * 3)] : null);
      arvores++;
    }
    S.arvoresAves = arvores;
    for (let k = 0; k < 44; k++) { const T = TRILHAS[k % 3], pt = T[Math.floor(r() * T.length)]; avePousada(g, pt[0] + 3, pt[1] - 2.5, 2.2, 'vatmv'[k % 5], r() * 6.283); }
    // viveiros por último: a tela translúcida fica por cima
    for (const V of L.vivs) if (V.t === 'tenda') tenda(g, V, r); else cupulaTela(g, V);
    return g;
  }
  // araras voando: x lateral, y frente; animadas no shader em volta de (cx, cy) com raio e fase
  function arasVoando() {
    const L = layout(), v = [], r = rnd(7);
    const voltas = L.vivs.map((V) => [V.x, V.y, V.R * 1.1 + 6, (V.h || 20) + 8]); voltas.push([ENTRADA.x, ENTRADA.y, 40, 30]);
    for (const [cx, cy, R, z] of voltas) for (let k = 0; k < 3; k++) {
      const tipo = 'vam'[k], C = CORES_AVE[tipo].map(hex), fase = k * 2.09 + r(), rr = R + (r() - 0.5) * 8, zz = z + (r() - 0.5) * 6, s = 2.2;
      const g = new Malha();
      g.ovo(0, 0, zz, 0.2 * s, 0.6 * s, 0.2 * s, 5, 3, C[0]);
      g.tri([-0.12 * s, -0.5 * s, zz], [0.12 * s, -0.5 * s, zz], [0, -1.7 * s, zz], C[1]);
      for (const sg of [-1, 1]) { g.tri([0, 0.35 * s, zz], [0, -0.3 * s, zz], [sg * 1.0 * s, 0.05 * s, zz], C[0]); g.tri([sg * 1.0 * s, 0.05 * s, zz], [0, -0.3 * s, zz], [sg * 1.9 * s, -0.35 * s, zz], C[1]); }
      for (let i = 0; i < g.v.length; i += 10) { for (let j = 0; j < 10; j++) v.push(g.v[i + j]); v.push(cx, cy, rr, fase * (k % 2 ? -1 : 1)); }
    }
    return new Float32Array(v);
  }

  /* ================= TEMPLO BUDISTA CHEN TIEN ================= (montado no eixo do templo: u ao longo da fachada, v para a frente) */
  const T_ANG = -40 * DEG;   // eixo v (frente) para nordeste (50°), no terreno livre do lote, longe das ruas
  function salaoChines(g, cx, cy, w, d, hw, cores, andares) {
    const { parede, coluna, telha, ouro, porta, janela, pedra } = cores;
    g.caixa(cx, cy, 0, w + 8, d + 8, 1.4, pedra, 0, 1, hex('#d9d1bf'));
    for (let k = 0; k < 4; k++) g.caixa(cx, cy + d / 2 + 4 + k * 0.7, 0, w * 0.4, 0.7, 1.4 - k * 0.35, pedra);
    g.caixa(cx, cy, 1.4, w, d, hw, parede);
    const nc = Math.round(w / 3.8);
    for (let i = 0; i <= nc; i++) { const u = -w / 2 - 1 + i * (w + 2) / nc; g.cilindro(cx + u, cy + d / 2 + 1.4, 1.4, 0.42, 0.38, hw, 8, coluna); g.cilindro(cx + u, cy - d / 2 - 1.4, 1.4, 0.42, 0.38, hw, 8, coluna); }
    for (let i = 1; i < 4; i++) { const v = -d / 2 - 1.4 + i * (d + 2.8) / 4; g.cilindro(cx - w / 2 - 1, cy + v, 1.4, 0.42, 0.38, hw, 8, coluna); g.cilindro(cx + w / 2 + 1, cy + v, 1.4, 0.42, 0.38, hw, 8, coluna); }
    g.caixa(cx, cy, 1.4 + hw - 0.7, w + 3, d + 3, 0.7, coluna, 0, 1, ouro);
    g.caixa(cx, cy, 1.4 + hw - 1.05, w + 3.05, d + 3.05, 0.3, ouro);
    g.e = 0.85;
    for (const u of [-w * 0.3, 0, w * 0.3]) g.caixa(cx + u, cy + d / 2 + 0.06, 1.4, u === 0 ? 3.4 : 2.6, 0.2, u === 0 ? 4.6 : 3.8, porta);
    for (let i = -2; i <= 2; i++) if (i) g.caixa(cx + i * w * 0.2, cy - d / 2 - 0.06, 3.2, 2.0, 0.2, 2.2, janela);
    for (const sg of [-1, 1]) for (const v of [-d * 0.25, d * 0.25]) g.caixa(cx + sg * (w / 2 + 0.06), cy + v, 3.2, 0.2, 2.2, 2.0, janela);
    g.e = 0;
    let z = 1.4 + hw, top = z;
    for (let a = 0; a < andares.length; a++) {
      const [tw, td, th, lev, bw, bd, bh] = andares[a];
      g.telhado(cx, cy, z, tw, td, th, lev, telha, 0, ouro, a ? 5 : 7, 4);
      top = Math.max(top, z + th);
      z += th * 0.55;
      if (bw) { g.caixa(cx, cy, z, bw, bd, bh, parede); g.caixa(cx, cy, z + bh - 0.5, bw + 0.4, bd + 0.4, 0.5, coluna, 0, 1, ouro);
        g.e = 0.85; for (let i = -2; i <= 2; i++) g.caixa(cx + i * bw * 0.18, cy + bd / 2 + 0.06, z + 0.8, 1.4, 0.2, bh - 1.6, janela); g.e = 0;
        for (const sg of [-1, 1]) for (const sv of [-1, 1]) g.cilindro(cx + sg * (bw / 2 + 0.3), cy + sv * (bd / 2 + 0.3), z, 0.32, 0.3, bh, 6, coluna);
        z += bh; }
    }
    return top;
  }
  function lanterna(g, x, y, z, s) {
    const verm = hex('#e0302a'), ouro = hex('#e2b13c');
    g.e = 1.0; g.ovo(x, y, z, 0.42 * s, 0.42 * s, 0.55 * s, 6, 3, verm); g.e = 0;
    g.cilindro(x, y, z + 0.5 * s, 0.25 * s, 0.25 * s, 0.12 * s, 6, ouro); g.cilindro(x, y, z - 0.62 * s, 0.25 * s, 0.25 * s, 0.12 * s, 6, ouro);
  }
  function poste(g, x, y) {
    const verm = hex('#a8262a'), pedra = hex('#cbc4b3'), ouro = hex('#e2b13c');
    g.caixa(x, y, 0, 0.8, 0.8, 0.5, pedra);
    g.caixa(x, y, 0.5, 0.32, 0.32, 3.1, verm);
    g.e = 0.95; g.caixa(x, y, 3.6, 0.8, 0.8, 0.9, hex('#ffd38a')); g.e = 0;
    g.piramide(x, y, 4.5, 1.25, 1.25, 0.65, verm); g.cilindro(x, y, 5.1, 0.1, 0.02, 0.4, 4, ouro);
  }
  function estatua(g, x, y, a, k) {
    const branco = hex('#fbf9f3'), ouro = hex('#e0ad2c'), pedra = hex('#cfc8b8'), sombra = hex('#ece7dc');
    g.caixa(x, y, 0, 0.95, 0.95, 0.75, pedra, a, 1, hex('#ddd6c6'));
    g.cilindro(x, y, 0.75, 0.44, 0.34, 0.5, 6, branco);
    g.cilindro(x, y, 1.25, 0.34, 0.26, 1.0, 6, k % 2 ? branco : sombra);
    g.barra([x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 1.6], [x + Math.cos(a) * 0.3, y + Math.sin(a) * 0.3, 1.95], 0.16, ouro);   // mãos juntas
    g.ovo(x, y, 2.48, 0.22, 0.22, 0.25, 6, 3, branco);
    g.e = 0.35; g.cilindro(x, y, 2.66, 0.2, 0.04, 0.32, 6, ouro); g.e = 0;   // coroa dourada
  }
  function buda(g, x, y) {
    const ouro = hex('#f2c445'), ouro2 = hex('#dba634'), pedra = hex('#bdb5a3'), pedra2 = hex('#d8d0be');
    g.cilindro(x, y, 0, 6.2, 6.0, 0.9, 8, pedra, pedra2);
    g.cilindro(x, y, 0.9, 4.6, 4.4, 2.3, 8, pedra, pedra2);
    g.e = 0.4;
    g.cilindro(x, y, 3.2, 3.5, 4.4, 1.1, 12, ouro2, ouro2);   // flor de lótus
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) / 12 * 6.283; g.piramide(x + Math.cos(a) * 4.0, y + Math.sin(a) * 4.0, 3.6, 1.6, 1.6, 1.4, ouro, a); }
    g.ovo(x, y + 0.2, 4.9, 3.7, 2.4, 0.95, 10, 4, ouro);        // pernas cruzadas
    g.cilindro(x, y - 0.3, 5.3, 2.3, 1.75, 3.6, 10, ouro);       // tronco
    g.ovo(x, y - 0.3, 8.9, 2.0, 1.5, 0.75, 8, 3, ouro);          // ombros
    for (const sg of [-1, 1]) { g.barra([x + sg * 1.95, y - 0.3, 8.6], [x + sg * 2.4, y + 0.4, 6.3], 0.8, ouro2); g.barra([x + sg * 2.4, y + 0.4, 6.3], [x + sg * 0.5, y + 1.3, 5.7], 0.7, ouro); }
    g.ovo(x, y + 1.2, 5.75, 0.9, 0.55, 0.35, 6, 2, ouro2);      // mãos no colo
    g.cilindro(x, y - 0.3, 9.3, 0.55, 0.55, 0.6, 8, ouro);       // pescoço
    g.ovo(x, y - 0.25, 10.75, 1.15, 1.2, 1.3, 10, 6, ouro);      // cabeça
    for (const sg of [-1, 1]) g.barra([x + sg * 1.15, y - 0.3, 11.1], [x + sg * 1.2, y - 0.25, 10.0], 0.3, ouro2);   // orelhas longas
    g.ovo(x, y - 0.25, 12.05, 0.55, 0.55, 0.45, 8, 3, ouro2);    // coque
    g.cilindro(x, y - 0.25, 12.4, 0.2, 0.02, 0.5, 6, ouro);
    g.e = 0;
    g.caixa(x - 0.42, y + 0.94, 10.95, 0.5, 0.12, 0.13, hex('#3a2a1a')); g.caixa(x + 0.42, y + 0.94, 10.95, 0.5, 0.12, 0.13, hex('#3a2a1a'));   // olhos
    g.caixa(x, y + 1.0, 10.45, 0.22, 0.2, 0.4, ouro2); g.caixa(x, y + 0.95, 9.95, 0.55, 0.1, 0.12, hex('#b3262b'));                               // nariz e boca
    const azulc = hex('#1b2a6b');
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.ovo(x + Math.cos(a) * 0.95, y - 0.25 + Math.sin(a) * 1.0, 11.8 + (i % 2) * 0.2, 0.26, 0.26, 0.26, 4, 2, azulc); }   // cachos do cabelo
    // auréola (mandorla) dourada atrás do Buda
    g.e = 0.9;
    const cz = 8.3, ry = y - 3.4;
    for (let i = 0; i < 24; i++) {
      const a0 = i / 24 * 6.283, a1 = (i + 1) / 24 * 6.283, R = 5.6, r2 = 4.5;
      g.tri([x, ry, cz], [x + Math.cos(a1) * r2, ry, cz + Math.sin(a1) * r2 * 1.05], [x + Math.cos(a0) * r2, ry, cz + Math.sin(a0) * r2 * 1.05], hex('#f9d96a'));
      g.quad([x + Math.cos(a0) * R, ry - 0.05, cz + Math.sin(a0) * R * 1.05], [x + Math.cos(a1) * R, ry - 0.05, cz + Math.sin(a1) * R * 1.05], [x + Math.cos(a1) * r2, ry - 0.05, cz + Math.sin(a1) * r2 * 1.05], [x + Math.cos(a0) * r2, ry - 0.05, cz + Math.sin(a0) * r2 * 1.05], hex('#e8b030'));
      if (i % 2 === 0) g.tri([x + Math.cos(a1) * R, ry - 0.05, cz + Math.sin(a1) * R * 1.05], [x + Math.cos(a0) * R, ry - 0.05, cz + Math.sin(a0) * R * 1.05], [x + Math.cos((a0 + a1) / 2) * (R + 1.1), ry - 0.05, cz + Math.sin((a0 + a1) / 2) * (R + 1.1) * 1.05], hex('#f2c445'));
    }
    g.e = 0;
  }
  function pagode(g, x, y, andares) {
    const parede = hex('#efe4c9'), coluna = hex('#a8262a'), telha = hex('#b8382a'), ouro = hex('#e2b13c'), pedra = hex('#c9c1ae');
    g.caixa(x, y, 0, 10, 10, 1.2, pedra);
    let z = 1.2, w = 6.4;
    for (let i = 0; i < andares; i++) {
      const h = i === 0 ? 3.6 : 2.4;
      g.caixa(x, y, z, w, w, h, parede);
      for (const sg of [-1, 1]) for (const sv of [-1, 1]) g.caixa(x + sg * w / 2, y + sv * w / 2, z, 0.45, 0.45, h, coluna);
      g.e = 0.8; for (const [dx, dy, ww, dd] of [[0, w / 2 + 0.05, 1.1, 0.12], [0, -w / 2 - 0.05, 1.1, 0.12], [w / 2 + 0.05, 0, 0.12, 1.1], [-w / 2 - 0.05, 0, 0.12, 1.1]]) g.caixa(x + dx, y + dy, z + h * 0.25, ww, dd, h * 0.5, hex('#ffcf7a')); g.e = 0;
      z += h;
      g.telhado(x, y, z - 0.2, w + 3.2, w + 3.2, 1.6, 0.7, telha, 0, i === andares - 1 ? ouro : null, 3, 2);
      for (const sg of [-1, 1]) for (const sv of [-1, 1]) lanterna(g, x + sg * (w / 2 + 1.5), y + sv * (w / 2 + 1.5), z - 0.2, 0.55);
      z += 0.6; w *= 0.88;
    }
    g.cilindro(x, y, z + 0.6, 0.18, 0.12, 3.2, 6, ouro);
    for (let i = 0; i < 5; i++) g.cilindro(x, y, z + 1.0 + i * 0.5, 0.55 - i * 0.07, 0.55 - i * 0.07, 0.15, 8, ouro);
  }
  function pavilhao(g, x, y, sino) {
    const coluna = hex('#a8262a'), telha = hex('#b8382a'), ouro = hex('#e2b13c'), pedra = hex('#c9c1ae'), bronze = hex('#8a6a3a');
    g.caixa(x, y, 0, 7.5, 7.5, 1.0, pedra);
    for (const sg of [-1, 1]) for (const sv of [-1, 1]) g.cilindro(x + sg * 2.6, y + sv * 2.6, 1.0, 0.3, 0.28, 4.2, 6, coluna);
    g.caixa(x, y, 4.8, 6.2, 6.2, 0.5, coluna, 0, 1, ouro);
    g.telhado(x, y, 5.3, 8.2, 8.2, 2.0, 0.7, telha, 0, null, 3, 2);
    g.caixa(x, y, 6.6, 3.6, 3.6, 1.4, hex('#efe4c9'));
    g.telhado(x, y, 8.0, 5.8, 5.8, 1.8, 0.6, telha, 0, ouro, 3, 2);
    if (sino) { g.cupula(x, y, 2.0, 1.15, 1.6, 10, 3, bronze); g.cilindro(x, y, 2.0, 1.25, 1.25, 0.3, 10, bronze); g.barra([x, y, 3.8], [x, y, 4.8], 0.12, bronze); }
    else { g.cilindro(x, y, 2.2, 1.0, 1.0, 1.6, 10, hex('#b02a24'), hex('#e8dcc0')); }
  }
  function leao(g, x, y, a) {
    const pedra = hex('#b3ab9a'), base = hex('#8f887a'), dx = Math.cos(a), dy = Math.sin(a);
    g.caixa(x, y, 0, 1.6, 1.6, 1.2, base, a);
    g.ovo(x, y, 1.9, 0.55, 0.75, 0.7, 6, 3, pedra, a);
    g.ovo(x + dx * 0.35, y + dy * 0.35, 2.75, 0.55, 0.55, 0.5, 6, 3, pedra, a);
    g.barra([x + dx * 0.5 - dy * 0.3, y + dy * 0.5 + dx * 0.3, 1.2], [x + dx * 0.55 - dy * 0.3, y + dy * 0.55 + dx * 0.3, 2.2], 0.25, pedra);
    g.barra([x + dx * 0.5 + dy * 0.3, y + dy * 0.5 - dx * 0.3, 1.2], [x + dx * 0.55 + dy * 0.3, y + dy * 0.55 - dx * 0.3, 2.2], 0.25, pedra);
  }
  M.sobe = function (i0, dz) { for (let i = i0 * 10 + 2; i < this.v.length; i += 10) this.v[i] += dz; };
  // escada de degraus: do pé (y0, z0) ao topo (y1, z1), largura w, n degraus
  function escada(g, cx, y0, y1, z0, z1, w, cor, n) {
    const dy = (y1 - y0) / n, dz = (z1 - z0) / n;
    for (let i = 0; i < n; i++) g.caixa(cx, y0 + (i + 0.5) * dy, z0, w, Math.abs(dy) + 0.05, (i + 1) * dz, cor);
  }
  function guardiao(g, x, y, a, s) {   // rei celestial: pedestal de pedra, armadura vermelha e dourada, capacete e espada
    const verm = hex('#b3262b'), ouro = hex('#e8b93a'), pele = hex('#e2b58c'), pedra = hex('#b9b09c'), i0 = g.n(), dx = Math.cos(a), dy = Math.sin(a);
    g.caixa(x, y, 0, 3.2, 3.2, 1.0, pedra, a, 1, hex('#cfc7b4'));
    g.cilindro(x, y, 1.0, 1.35, 1.0, 3.0, 8, verm);
    g.cilindro(x, y, 2.5, 1.45, 1.45, 0.45, 8, ouro);
    g.e = 0.2; g.cilindro(x, y, 4.0, 1.15, 0.9, 1.3, 8, ouro); g.e = 0;
    g.ovo(x, y, 5.95, 0.78, 0.78, 0.88, 6, 3, pele);
    g.cilindro(x, y, 6.45, 0.95, 0.55, 0.9, 6, ouro); g.cilindro(x, y, 7.3, 0.14, 0.02, 1.0, 4, verm);
    g.barra([x - dy * 1.3, y + dx * 1.3, 1.6], [x - dy * 1.3, y + dx * 1.3, 8.0], 0.22, hex('#d9d9d9'));   // espada
    g.barra([x + dy * 1.3, y - dx * 1.3, 4.6], [x + dx * 0.6 + dy * 0.6, y + dy * 0.6 - dx * 0.6, 5.3], 0.38, verm);
    g.escala(i0, s, x, y);
  }
  function incensario(g, x, y, s) {
    const i0 = g.n(), bronze = hex('#6e5a3a'), esc = hex('#4a3d28');
    g.cilindro(x, y, 0, 1.5, 1.9, 1.6, 8, bronze, esc);
    for (const sg of [-1, 1]) g.barra([x + sg * 1.7, y, 0], [x + sg * 1.7, y, 2.4], 0.2, bronze);
    g.telhado(x, y, 2.4, 2.6, 2.6, 1.1, 0.4, bronze, 0, null, 2, 2);
    g.e = 0.5; g.cilindro(x, y, 1.6, 0.9, 0.7, 0.25, 8, hex('#ff7a2a')); g.e = 0;
    g.escala(i0, s, x, y);
  }
  function estupa(g, x, y, s) {
    const i0 = g.n(), branco = hex('#f6f2e6'), ouro = hex('#e2b13c'), pedra = hex('#c9c1ae');
    g.caixa(x, y, 0, 3.4, 3.4, 0.8, pedra); g.cilindro(x, y, 0.8, 1.35, 1.1, 1.1, 8, branco);
    g.cupula(x, y, 1.9, 1.2, 1.0, 8, 3, branco); g.cilindro(x, y, 3.0, 0.4, 0.4, 0.4, 6, ouro); g.cilindro(x, y, 3.4, 0.38, 0.02, 2.4, 6, ouro);
    g.escala(i0, s, x, y);
  }
  function arhat(g, x, y, a) {   // monge sentado, dourado
    const ouro = hex('#e8b53a'), ouro2 = hex('#c9972b'), pedra = hex('#cfc8b8');
    g.caixa(x, y, 0, 1.1, 1.1, 0.6, pedra, a);
    g.e = 0.3; g.cilindro(x, y, 0.6, 0.62, 0.38, 1.0, 6, ouro); g.ovo(x, y, 1.95, 0.27, 0.27, 0.3, 5, 3, ouro); g.cilindro(x, y, 2.2, 0.1, 0.02, 0.25, 4, ouro2); g.e = 0;
  }
  function buda_nicho(g, x, y, lado) {   // nicho na parede com um Buda pequeno (lado = +1 parede à direita, de frente para -u)
    const ouro = hex('#f0c040'), escuro = hex('#3a1f18'), verm = hex('#a8262a');
    g.caixa(x - lado * 0.88, y, 0.8, 0.14, 2.2, 2.4, escuro);
    g.caixa(x - lado * 0.93, y, 3.12, 0.2, 2.6, 0.25, verm);
    g.e = 0.55; g.cilindro(x - lado * 1.0, y, 0.95, 0.5, 0.36, 0.95, 6, ouro); g.ovo(x - lado * 1.0, y, 2.15, 0.28, 0.28, 0.32, 5, 3, ouro); g.e = 0;
  }
  function muroNichos(g, u, v0, v1, lado) {
    const parede = hex('#efe3c4'), telha = hex('#b8382a'), ouro = hex('#e2b13c'), pedra = hex('#cbc3b0'), vc = (v0 + v1) / 2;
    g.caixa(u, vc, 0, 1.8, v1 - v0, 4.0, parede);
    g.caixa(u, vc, 4.0, 2.6, v1 - v0 + 0.6, 0.5, telha, 0, 1, ouro);
    for (let v = v0 + 2.2; v < v1 - 1; v += 4.4) { buda_nicho(g, u, v, lado); g.caixa(u - lado * 0.6, v + 2.2, 0, 0.8, 0.8, 4.0, hex('#a8262a')); }
  }
  function arcoLanternas(g, v, hw) {
    const verm = hex('#a8262a'), ouro = hex('#e2b13c');
    for (const sg of [-1, 1]) { g.caixa(sg * hw, v, 0, 0.9, 0.9, 0.5, hex('#cbc3b0')); g.cilindro(sg * hw, v, 0.5, 0.36, 0.32, 8.6, 8, verm); }
    g.caixa(0, v, 8.2, hw * 2 + 2.4, 0.9, 0.7, verm, 0, 1, ouro); g.caixa(0, v, 9.1, hw * 2 + 3.4, 1.3, 0.35, ouro);
    for (let i = -3; i <= 3; i++) { const x = i * hw / 3.3; g.barra([x, v, 8.2], [x, v, 7.0], 0.06, ouro); lanterna(g, x, v, 6.4, 0.85); }
  }
  function bandeiras(g, ax, ay, bx, by, z, n) {   // fio de bandeirinhas coloridas entre dois postes
    const C = ['#2f6fd6', '#f4f0e6', '#d63030', '#2f9a47', '#f2c230'].map(hex), len = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / len, dy = (by - ay) / len, mad = hex('#6b4a2e');
    for (const [x, y] of [[ax, ay], [bx, by]]) g.cilindro(x, y, 0, 0.22, 0.16, z + 1.2, 5, mad);
    let pa = [ax, ay, z];
    for (let i = 1; i <= n; i++) {
      const t = i / n, p = [ax + (bx - ax) * t, ay + (by - ay) * t, z - 3.0 * 4 * t * (1 - t)];
      g.barra(pa, p, 0.05, hex('#f4f0e6'));
      const m = [(pa[0] + p[0]) / 2, (pa[1] + p[1]) / 2, (pa[2] + p[2]) / 2], w = len / n * 0.42;
      g.quad([m[0] - dx * w, m[1] - dy * w, m[2]], [m[0] + dx * w, m[1] + dy * w, m[2]], [m[0] + dx * w, m[1] + dy * w, m[2] - 1.15], [m[0] - dx * w, m[1] - dy * w, m[2] - 1.15], C[i % 5]);
      pa = p;
    }
  }
  function ponteArco(g, x, y, len, larg) {   // ponte vermelha em arco sobre o lago (ao longo de u)
    const verm = hex('#b3262b'), branco = hex('#f6f2e6'), n = 10, H = 2.0, ouro = hex('#e2b13c');
    const Z = (t) => 0.35 + H * Math.sin(Math.PI * t);
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, x0 = x - len / 2 + len * t0, x1 = x - len / 2 + len * t1, z0 = Z(t0), z1 = Z(t1), w = larg / 2;
      g.quad([x0, y - w, z0], [x1, y - w, z1], [x1, y + w, z1], [x0, y + w, z0], hex('#d8a24a'));
      g.quad([x0, y - w, z0 - 0.35], [x1, y - w, z1 - 0.35], [x1, y - w, z1], [x0, y - w, z0], verm);
      g.quad([x0, y + w, z0 - 0.35], [x1, y + w, z1 - 0.35], [x1, y + w, z1], [x0, y + w, z0], verm);
      for (const sg of [-1, 1]) { g.barra([x0, y + sg * w, z0 + 1.0], [x1, y + sg * w, z1 + 1.0], 0.12, branco); if (i % 2 === 0) g.barra([x0, y + sg * w, z0], [x0, y + sg * w, z0 + 1.0], 0.12, verm); }
    }
    for (const sg of [-1, 1]) { g.caixa(x + sg * len / 2, y, 0, 1.4, larg + 1, 1.0, hex('#cbc3b0')); g.e = 0.9; g.caixa(x + sg * len / 2, y - larg / 2 - 0.4, 1.0, 0.5, 0.5, 0.8, hex('#ffd38a')); g.caixa(x + sg * len / 2, y + larg / 2 + 0.4, 1.0, 0.5, 0.5, 0.8, hex('#ffd38a')); g.e = 0; }
  }
  function lagoKoi(g, x, y, rx, ry, r) {
    const agua = hex('#3a8f98'), pedra = hex('#9b9284'), grama = hex('#5c9442'), areia = hex('#d8c59a');
    g.elipse(x, y, 0.06, rx + 3.4, ry + 3.4, 0, 24, grama);
    g.elipse(x, y, 0.1, rx + 1.3, ry + 1.3, 0, 24, areia);
    g.e = 0.1; g.elipse(x, y, 0.17, rx, ry, 0, 24, agua); g.e = 0;
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; g.ovo(x + Math.cos(a) * (rx + 0.8), y + Math.sin(a) * (ry + 0.8), 0.2, 0.9 + r() * 0.8, 0.8 + r() * 0.5, 0.55, 5, 2, pedra); }
    const KC = ['#f26a21', '#f4f0e6', '#d63030', '#f2a31f'].map(hex);
    for (let i = 0; i < 16; i++) { const a = r() * 6.283, f = 0.3 + r() * 0.6, kx = x + Math.cos(a) * rx * f, ky = y + Math.sin(a) * ry * f; g.ovo(kx, ky, 0.3, 0.7, 0.28, 0.12, 5, 2, KC[i % 4], r() * 3); }
    for (let i = 0; i < 12; i++) { const a = r() * 6.283, f = 0.2 + r() * 0.7, lx = x + Math.cos(a) * rx * f, ly = y + Math.sin(a) * ry * f; g.elipse(lx, ly, 0.24, 0.9, 0.9, 0, 6, hex('#3f8a3a')); if (i % 3 === 0) g.ovo(lx, ly, 0.45, 0.28, 0.28, 0.2, 5, 2, hex('#f48fb1')); }
  }
  function reclinado(g, x, y) {   // Buda reclinado dourado ao ar livre, deitado ao longo de v, cabeça para +v
    const ouro = hex('#f6cb4a'), ouro2 = hex('#dba634'), pedra = hex('#cbc3b0'), verm = hex('#a8262a'), azul = hex('#27408b');
    g.caixa(x, y, 0, 20, 52, 0.7, pedra, 0, 1, hex('#ddd5c2'));
    g.caixa(x, y, 0.7, 15, 46, 0.7, hex('#d4cab4'), 0, 1, hex('#e9e2d0'));
    for (let i = 0; i < 7; i++) for (const sg of [-1, 1]) { g.cilindro(x + sg * 8.8, y - 21 + i * 7, 0.7, 0.4, 0.36, 3.2, 6, verm); lanterna(g, x + sg * 8.8, y - 21 + i * 7, 4.2, 0.9); }
    const i0 = g.n();
    g.e = 0.5;
    g.caixa(x, y + 2, 1.4, 7.4, 34, 1.2, hex('#b04a2a'), 0, 0.92, hex('#c9582f'));   // almofada de lótus
    g.ovo(x, y - 1.5, 4.6, 2.5, 13.5, 2.5, 8, 4, ouro);                 // corpo deitado de lado
    g.ovo(x, y - 15.5, 3.6, 1.8, 4.8, 1.4, 6, 3, ouro2);                 // pés
    g.ovo(x, y + 12.8, 5.1, 2.1, 2.3, 2.3, 8, 4, ouro);                 // cabeça
    g.ovo(x, y + 14.4, 7.0, 0.9, 0.9, 0.7, 6, 3, ouro2);                // coque
    g.barra([x + 1.6, y + 9.2, 6.1], [x + 1.6, y + 12.6, 6.6], 1.2, ouro);   // braço dobrado sob a cabeça
    g.ovo(x + 2.1, y + 2.5, 5.0, 1.0, 7.0, 1.0, 6, 3, ouro2);           // braço sobre o corpo
    g.caixa(x + 1.9, y + 14.7, 5.35, 0.9, 0.14, 0.16, hex('#3a2a1a'));  // olhos
    g.e = 0;
    g.escala(i0, 1.25, x, y);
  }
  function guanyin(g, x, y) {   // Guanyin em pé sobre a flor de lótus, em um terraço com escadas
    const branco = hex('#fbf9f3'), ouro = hex('#f0c040'), pedra = hex('#cbc3b0'), pedra2 = hex('#ddd5c2'), azul = hex('#9ec4e0'), rosa = hex('#f7c6da');
    g.caixa(x, y, 0, 30, 30, 0.8, pedra2); g.caixa(x, y, 0.8, 24, 24, 0.8, pedra); g.caixa(x, y, 1.6, 18, 18, 0.8, pedra2);
    escada(g, x, y - 15, y - 12, 0, 0.8, 12, pedra, 3); escada(g, x, y - 12, y - 9, 0.8, 1.6, 10, pedra, 3);
    g.e = 0.35; g.cilindro(x, y, 2.4, 6.8, 7.4, 0.9, 12, hex('#e9a3c0'), rosa);
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.piramide(x + Math.cos(a) * 6.8, y + Math.sin(a) * 6.8, 2.6, 2.4, 2.4, 2.2, rosa, a); }
    g.e = 0.45;
    g.cilindro(x, y, 3.3, 5.6, 2.9, 14, 12, branco);                              // manto longo
    g.cilindro(x, y, 12.2, 2.95, 2.95, 0.6, 12, azul);                            // faixa
    g.cilindro(x, y, 17.3, 2.9, 2.5, 2.4, 10, branco);                            // torso
    g.ovo(x, y, 19.7, 3.2, 1.9, 1.4, 8, 3, branco);                               // ombros
    g.barra([x - 3.0, y, 19.5], [x - 4.0, y + 0.9, 13.0], 1.5, branco);           // manga caída
    g.barra([x + 3.0, y, 19.5], [x + 3.8, y + 2.4, 17.2], 1.4, branco);           // braço dobrado com o vaso
    g.e = 0.3; g.ovo(x + 3.8, y + 3.4, 17.4, 0.8, 0.8, 1.2, 6, 3, ouro); g.e = 0.45;
    g.cilindro(x, y, 20.6, 0.7, 0.6, 1.0, 6, branco);
    g.ovo(x, y + 0.2, 22.6, 1.55, 1.6, 1.9, 8, 4, branco);                        // cabeça
    g.caixa(x, y + 1.7, 22.9, 1.1, 0.12, 0.14, hex('#3a2a1a'));
    g.cilindro(x, y, 24.2, 1.7, 1.3, 1.1, 8, ouro); g.cilindro(x, y, 25.3, 0.6, 0.05, 1.2, 6, ouro);   // coroa
    g.e = 0.55;
    let pa = null;                                                                 // auréola dourada atrás da cabeça
    for (let i = 0; i <= 18; i++) { const a = i / 18 * 6.283, p = [x + Math.cos(a) * 3.8, y - 1.6, 22.8 + Math.sin(a) * 3.8]; if (pa) g.barra(pa, p, 0.45, ouro); pa = p; }
    g.e = 0;
    for (const sg of [-1, 1]) for (const sv of [-1, 1]) { const px = x + sg * 12.6, py = y + sv * 12.6; g.cilindro(px, py, 0, 0.45, 0.4, 3.0, 6, hex('#a8262a')); lanterna(g, px, py, 3.4, 0.9); }
  }
  function portico(g, vp, k, texto, cores) {   // portal paifang
    const i0 = g.n(), verm = hex('#a8262a'), ouro = cores.ouro;
    for (const u of [-7.8, -3.4, 3.4, 7.8]) { g.caixa(u, vp, 0, 1.3, 1.3, 0.8, cores.pedra); g.cilindro(u, vp, 0.8, 0.45, 0.42, Math.abs(u) < 5 ? 7.4 : 5.6, 8, verm); }
    g.caixa(0, vp, 6.6, 8.6, 0.8, 1.6, verm, 0, 1, ouro);
    g.caixa(0, vp, 8.2, 9.4, 1.2, 0.5, ouro);
    g.telhado(0, vp, 8.7, 11, 3.6, 1.9, 0.9, cores.telha, 0, ouro, 5, 2);
    for (const sg of [-1, 1]) { g.caixa(sg * 5.6, vp, 5.2, 4.2, 0.7, 0.9, verm); g.telhado(sg * 5.6, vp, 6.1, 5.4, 2.8, 1.4, 0.6, cores.telha, 0, ouro, 3, 2); }
    if (texto) {
      g.caixa(0, vp, 5.0, 5.4, 0.5, 1.5, hex('#8a1c18'));
      g.e = 0.7; letreiro(g, texto, 0, vp + 0.25, 5.15, 0.16, -1, 0, 0, 1, ouro); letreiro(g, texto, 0, vp - 0.25, 5.15, 0.16, 1, 0, 0, -1, ouro); g.e = 0;
    }
    for (const sg of [-1, 1]) lanterna(g, sg * 3.4, vp + 0.8, 5.0, 0.8);
    g.escala(i0, k, 0, vp);
  }
  const TERRENO = [[86, -40], [-86, -40], [-86, 166.8], [-27, 216], [86, 216]];   // lote do OSM menos as ruas, no eixo do templo
  function templo() {
    const g = new Malha(), r = rnd(1205);
    const cores = { parede: hex('#f0e3c4'), coluna: hex('#a8262a'), telha: hex('#c03a28'), ouro: hex('#e2b13c'), porta: hex('#8a1c18'), janela: hex('#ffcf7a'), pedra: hex('#cbc3b0') };
    const piso = hex('#e0d8c4'), piso2 = hex('#cfc6b0'), grama = hex('#6aa04c'), grama2 = hex('#5c9442'), sebe = hex('#2f6e33'), verm = hex('#a8262a'), ouro = cores.ouro, branco = hex('#fbf9f3'), pedra = cores.pedra;
    const VC = 124, VF = 204;   // fileiras de estátuas: de v = VC a v = VF
    // gramado do conjunto (u -86..86, v -40..218), pisos e caminhos
    for (let i = 1; i + 1 < TERRENO.length; i++) g.tri([TERRENO[0][0], TERRENO[0][1], 0.05], [TERRENO[i][0], TERRENO[i][1], 0.05], [TERRENO[i + 1][0], TERRENO[i + 1][1], 0.05], grama);
    g.caixa(0, 160, 0.05, 11.4, 108, 0.08, piso);                       // avenida central
    for (const sg of [-1, 1]) {
      g.caixa(sg * 24.25, 160, 0.05, 4.6, 108, 0.08, piso);              // alamedas laterais
      for (const [a, b] of [[17, 20.5], [28.5, 31]]) g.caixa(sg * (a + b) / 2, 160, 0.05, b - a, 108, 0.07, grama2);
      g.caixa(sg * 16.5, 160, 0.05, 1.0, 108, 0.1, hex('#8a8272'));      // meios-fios
    }
    g.caixa(0, 118, 0.05, 70, 4.6, 0.08, piso);                         // travessa do portal do meio
    // terraço da frente do salão
    g.caixa(0, 41, 0, 74, 44, 0.8, piso, 0, 1, hex('#e9e2d0'));
    for (let u = -36; u <= 36; u += 4.5) { if (Math.abs(u) > 11) g.caixa(u, 62.6, 0.8, 0.7, 0.7, 1.3, branco); if (Math.abs(u) > 11 && u < 36) g.caixa(u + 2.25, 62.6, 1.7, 4.5, 0.3, 0.3, branco); }
    for (const sg of [-1, 1]) for (let v = 21; v <= 62; v += 4.1) { g.caixa(sg * 36.6, v, 0.8, 0.7, 0.7, 1.3, branco); g.caixa(sg * 36.6, v + 2.05, 1.7, 0.3, 4.1, 0.3, branco); }
    escada(g, 0, 71, 63, 0, 0.8, 22, piso2, 6);
    for (const sg of [-1, 1]) { g.caixa(sg * 11.6, 67, 0, 1.0, 9, 1.0, branco); g.cilindro(sg * 11.6, 71.2, 0, 0.7, 0.6, 1.6, 6, ouro); }
    // salão principal: 50 x 32, três telhados
    const topo = salaoChines(g, 0, 0, 50, 32, 11, cores, [[66, 46, 7, 2.6, 36, 22, 5.5], [46, 32, 6, 2.2, 0, 0, 0]]);
    g.cilindro(0, 0, topo - 0.4, 1.3, 0.7, 1.5, 8, ouro); g.ovo(0, 0, topo + 1.9, 1.1, 1.1, 1.1, 8, 4, ouro); g.cilindro(0, 0, topo + 2.7, 0.28, 0.03, 2.4, 6, ouro);
    for (let i = -4; i <= 4; i++) lanterna(g, i * 6.4, 18.6, 10.8, 1.2);
    // terraço do salão: escada larga na frente do salão
    escada(g, 0, 24.5, 20, 0.8, 1.4, 24, cores.pedra, 3);
    // no terraço: incensário grande, pavilhões do sino e do tambor, canteiros
    let i1 = g.n(); incensario(g, 0, 40, 2.0); g.sobe(i1, 0.8);
    i1 = g.n(); pavilhao(g, -26, 44, true); g.escala(i1, 1.35, -26, 44); g.sobe(i1, 0.8);
    i1 = g.n(); pavilhao(g, 26, 44, false); g.escala(i1, 1.35, 26, 44); g.sobe(i1, 0.8);
    for (let i = 0; i < 12; i++) { const u = -33 + i * 6, v = 59; g.cilindro(u, v, 0.8, 1.5, 1.4, 0.6, 8, hex('#7a7266'), hex(['#d6455a', '#f0c838', '#f48fb1', '#f7f0e0'][i % 4])); }
    // pátio do Buda (praça octogonal em três degraus), Buda dourado grande e anel de monges
    const BV = 90;
    g.cilindro(0, BV, 0, 24, 24, 0.7, 8, piso, hex('#e9e2d0')); g.cilindro(0, BV, 0.7, 20.5, 20.5, 0.6, 8, piso2, hex('#e9e2d0')); g.cilindro(0, BV, 1.3, 17, 17, 0.6, 8, piso, hex('#e9e2d0'));
    i1 = g.n(); buda(g, 0, BV); g.escala(i1, 1.75, 0, BV); g.sobe(i1, 1.9);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283 + 0.2; arhat(g, Math.cos(a) * 22.6, BV + Math.sin(a) * 22.6, a + Math.PI); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.39; lanterna(g, Math.cos(a) * 18.5, BV + Math.sin(a) * 18.5, 3.4, 1.0); g.cilindro(Math.cos(a) * 18.5, BV + Math.sin(a) * 18.5, 1.9, 0.2, 0.18, 1.2, 5, verm); }
    // portal do meio e muros com nichos
    portico(g, 118, 1.3, '', cores);
    for (const sg of [-1, 1]) { guardiao(g, sg * 13.5, 120.5, sg > 0 ? Math.PI : 0, 1.0); leao(g, sg * 17.5, 121.6, Math.PI / 2); }
    for (const sg of [-1, 1]) muroNichos(g, sg * 33, VC - 3, VF + 2, sg);
    for (const sg of [-1, 1]) for (let v = 112; v < 118; v += 5.6) g.caixa(sg * 34.2, v, 0, 1.8, 6, 3.4, hex('#efe3c4'));
    // as estátuas: quatro fileiras junto à avenida e quatro nas alamedas laterais (26 por fileira)
    let k = 0; const NE = 26, DV = 2.9;
    for (const u of [-11.5, -7, 7, 11.5, -26.5, -22, 22, 26.5]) for (let i = 0; i < NE; i++) {
      const v = VC + 6 + i * DV; i1 = g.n(); estatua(g, u, v, u < 0 ? 0 : Math.PI, k++); g.escala(i1, 1.9, u, v);
    }
    // estátuas ao longo do terraço do salão
    for (let i = 0; i < 9; i++) for (const sg of [-1, 1]) { i1 = g.n(); estatua(g, sg * (14 + i * 2.7), 63.8, sg > 0 ? Math.PI : 0, k++); g.escala(i1, 1.45, sg * (14 + i * 2.7), 63.8); g.sobe(i1, 0.8); }
    // estátuas nos jardins: anel no lago koi, anel na praça da Guanyin e fileiras junto ao Buda reclinado
    const EST = (x, y, a, sc) => { i1 = g.n(); estatua(g, x, y, a, k++); g.escala(i1, sc, x, y); };
    for (let i = 0; i < 22; i++) { const a = i / 22 * 6.283; if (Math.abs(Math.sin(a)) < 0.12 || Math.hypot(-58 + Math.cos(a) * 28 + 58, 92 + Math.sin(a) * 19.5 - 114) < 9) continue; EST(-58 + Math.cos(a) * 28, 92 + Math.sin(a) * 19.5, a + Math.PI, 1.6); }
    for (let i = 0; i < 24; i++) { const a = i / 24 * 6.283 + 0.13; EST(58 + Math.cos(a) * 19.5, 150 + Math.sin(a) * 19.5, a + Math.PI, 1.7); }
    for (let i = 0; i < 9; i++) for (const sg of [-1, 1]) EST(-58 + sg * 13.6, 150 - 22 + i * 5.5, sg > 0 ? Math.PI : 0, 1.7);
    S.estatuas = k;
    for (const sg of [-1, 1]) for (let i = 0; i < 8; i++) poste(g, sg * 3.4, VC + 8 + i * 11);
    for (const v of [135, 165, 195]) arcoLanternas(g, v, 15.5);
    for (const v of [150, 180]) bandeiras(g, -32, v, 32, v, 9.4, 24);
    for (const sg of [-1, 1]) for (const [a, b] of [[128, 152], [152, 176], [176, 200]]) bandeiras(g, sg * 24.25, a, sg * 24.25, b, 7.6, 8);
    // portal da entrada, leões e guardiões
    portico(g, 209, 1.7, 'CHEN TIEN', cores);
    for (const sg of [-1, 1]) { i1 = g.n(); leao(g, sg * 15.5, 211.5, Math.PI / 2); g.escala(i1, 1.7, sg * 15.5, 211.5); guardiao(g, sg * 9.5, 203, sg > 0 ? Math.PI : 0, 1.0); lanterna(g, sg * 5.8, 211, 6.2, 1.2); }
    // pagodes: dois de sete andares junto ao salão, dois de nove e dois de cinco mais à frente
    const PG = [[-55, 28, 7, 1.2], [55, 28, 7, 1.2], [-50, 186, 5, 1.1], [62, 197, 5, 1.1], [62, 98, 9, 1.0], [-66, 62, 5, 1.0]];
    for (const [x, y, n, s] of PG) { i1 = g.n(); pagode(g, x, y, n); g.escala(i1, s, x, y); }
    // lago koi com ponte, pavilhão, Buda reclinado, Guanyin e pavilhões de jardim
    lagoKoi(g, -58, 92, 21, 13, r); ponteArco(g, -58, 92, 38, 3.4);
    i1 = g.n(); pavilhao(g, -58, 114, false); g.escala(i1, 1.25, -58, 114);
    reclinado(g, -58, 150);
    guanyin(g, 58, 150);
    for (const [x, y, s] of [[58, 62, 1.15], [-76, 10, 1.1], [76, 10, 1.1], [-76, 128, 1.1], [76, 124, 1.1], [58, 178, 1.0]]) { i1 = g.n(); pavilhao(g, x, y, false); g.escala(i1, s, x, y); }
    // jardim dos fundos: estupas brancas e casas do mosteiro
    for (let i = -4; i <= 4; i++) estupa(g, i * 10.5, -31, 1.4);
    for (const sg of [-1, 1]) salaoChines(g, sg * 54, -12, 14, 10, 4.5, cores, [[18, 14, 3.2, 1.0, 0, 0, 0]]);
    g.caixa(0, -25, 0.05, 90, 3, 0.08, piso); 
    // canteiros de flores e cercas vivas
    const FL = ['#d6455a', '#f0c838', '#f48fb1', '#f7f0e0', '#9b5de5'];
    for (const sg of [-1, 1]) for (let i = 0; i < 24; i++) { g.cilindro(sg * 18.5, VC + 3 + i * 3.4, 0.05, 1.0, 0.95, 0.45, 8, hex('#7a7266'), hex(FL[i % 5])); }
    for (const sg of [-1, 1]) for (const u of [14.2, 29.8]) g.caixa(sg * u, 165, 0, 1.0, 82, 1.0, sebe);
    // árvores dos jardins laterais e dos fundos, sem passar por cima das construções
    const FEAT = [[-58, 92, 28], [-58, 150, 32], [58, 150, 24], [-55, 28, 11], [55, 28, 11], [-50, 186, 9], [62, 197, 9], [62, 98, 10], [-66, 62, 8], [58, 62, 9], [-76, 10, 8], [76, 10, 8], [-76, 128, 8], [76, 124, 8], [58, 178, 8], [-58, 114, 9], [-54, -12, 11], [54, -12, 11]];
    const dentroT = (u, v) => dentro(TERRENO, u, v);
    let ar = 0;
    for (let i = 0; i < 420 && ar < 150; i++) {
      const u = (r() * 2 - 1) * 83, v = -38 + r() * 250;
      if (Math.abs(u) < 38 && v > -22 && v < 214) continue;
      if (Math.abs(u) < 38 && v < -22 && Math.abs(v + 31) < 5) continue;
      if (FEAT.some(([a, b, c]) => Math.hypot(u - a, v - b) < c)) continue;
      if (v > 205 && Math.abs(u) < 20) continue;
      if (!dentroT(u, v) || !dentroT(u - 3, v + 3) || !dentroT(u + 3, v - 3)) continue;
      if (r() < 0.4) { g.cilindro(u, v, 0, 0.22, 0.2, 2.0, 4, hex('#5b4330')); g.cilindro(u, v, 1.4, 2.4, 0, 7.0, 6, hex(r() < 0.5 ? '#2b5d32' : '#2f6e33')); }
      else if (r() < 0.55) arvore(g, u, v, 6 + r() * 3, 2.8, r, '#f2a9c4');
      else arvore(g, u, v, 6 + r() * 3, 2.9, r);
      ar++;
    }
    // salão secundário no lugar do prédio do OSM, em metros a partir do salão principal (mundo)
    g.gira(0, T_ANG, 0, 0);
    const i0 = g.n();
    salaoChines(g, 0, 0, 24, 36, 7.5, cores, [[32, 44, 4.4, 1.5, 14, 20, 3.4], [22, 30, 3.8, 1.3, 0, 0, 0]]);
    g.gira(i0, -92 * DEG, -70, -17);
    return g;
  }

  const SITIOS = [
    { nome: 'Parque das Aves', ll: [-54.483812, -25.614646], fn: parqueDasAves, aves: arasVoando },
    { nome: 'Templo Budista Chen Tien', ll: [-54.59881, -25.47428], fn: templo }
  ];

  const VS = '#version 300 es\nin vec3 a_p;in vec3 a_n;in vec3 a_c;in float a_e;in vec4 a_a;uniform mat4 u_m;uniform float u_noite;uniform float u_t;out vec3 v_c;out float v_a;' +
    'void main(){vec3 p=a_p;vec3 n=a_n;' +
    'if(a_a.z>0.0){float an=a_a.w+u_t*(7.0/a_a.z)*sign(a_a.w+0.0001);float c=cos(an),s=sin(an);vec2 ctr=a_a.xy+vec2(c,s)*a_a.z;' +
    'vec2 fw=sign(a_a.w+0.0001)*vec2(-s,c);vec2 rt=vec2(fw.y,-fw.x);float fl=sin(u_t*8.0+a_a.w*5.0)*abs(p.x)*0.55;' +
    'p=vec3(ctr+rt*p.x+fw*p.y,p.z+fl+1.5*sin(u_t*0.7+a_a.w));n=vec3(0.0,0.0,1.0);}' +
    'vec3 L=normalize(vec3(-0.45,0.35,0.82));vec3 N=n.z<-0.05?-n:n;float d=max(dot(N,L),0.0);float amb=0.52+0.18*N.z;' +
    'vec3 dia=a_c*(amb+0.55*d)+a_c*max(a_e,0.0)*0.3;' +
    'float hol=clamp(1.0-p.z/40.0,0.0,1.0);vec3 noi=a_c*(0.22+0.12*d)+a_c*vec3(1.0,0.8,0.55)*0.45*hol+a_c*max(a_e,0.0)*1.8;' +
    'v_c=mix(dia,noi,u_noite);v_a=a_e<0.0?(1.0+a_e):1.0;gl_Position=u_m*vec4(p,1.0);}';
  const FS = '#version 300 es\nprecision mediump float;in vec3 v_c;in float v_a;out vec4 o;void main(){o=vec4(v_c*v_a,v_a);}';

  function camada() {
    let gl, prog, loc = {};
    const MM = new Float32Array(16), t0 = performance.now();
    const partes = SITIOS.map((s) => ({ s, mc: null, u: 0, buf: null, nOp: 0, nTr: 0, aves: null, nAves: 0 }));
    function monta(p) {
      const t = performance.now(), malha = p.s.fn(), vv = malha.v, n = vv.length / 10;
      const op = [], tr = [];
      for (let i = 0; i < n; i += 3) (vv[i * 10 + 9] < 0 ? tr : op).push(i);
      const out = new Float32Array(n * 10); let o = 0;
      for (const lista of [op, tr]) for (const i of lista) { out.set(vv.subarray ? vv.subarray(i * 10, i * 10 + 30) : vv.slice(i * 10, i * 10 + 30), o); o += 30; }
      p.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, p.buf); gl.bufferData(gl.ARRAY_BUFFER, out, gl.STATIC_DRAW);
      p.nOp = op.length * 3; p.nTr = tr.length * 3;
      if (p.s.aves) { const a = p.s.aves(); p.aves = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, p.aves); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); p.nAves = a.length / 14; }
      S.montados++; S.tris += n / 3; S.ms = Math.round(performance.now() - t);
    }
    function liga(buf, stride, anim) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      const at = (nm, k, off) => { const l = loc[nm]; if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, stride, off); if (gl.vertexAttribDivisor) gl.vertexAttribDivisor(l, 0); };
      at('a_p', 3, 0); at('a_n', 3, 12); at('a_c', 3, 24); at('a_e', 1, 36);
      if (loc.a_a >= 0) { if (anim) at('a_a', 4, 40); else { gl.disableVertexAttribArray(loc.a_a); gl.vertexAttrib4f(loc.a_a, 0, 0, 0, 0); } }
    }
    return {
      id: 'parque-templo-3d', type: 'custom', renderingMode: '3d',
      onAdd(m, g) {
        gl = g;
        const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
        prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
        for (const k of ['a_p', 'a_n', 'a_c', 'a_e', 'a_a']) loc[k] = gl.getAttribLocation(prog, k);
        loc.m = gl.getUniformLocation(prog, 'u_m'); loc.n = gl.getUniformLocation(prog, 'u_noite'); loc.t = gl.getUniformLocation(prog, 'u_t');
        for (const p of partes) { p.mc = window.maplibregl.MercatorCoordinate.fromLngLat(p.s.ll, 0); p.u = p.mc.meterInMercatorCoordinateUnits(); }
      },
      render(g, mat) {
        const voo = !!(window.__VOO__ && window.__VOO__.ativo), z = map.getZoom();
        if (!voo && z < MIN_Z) return;
        const c = map.getCenter(), mx = 111320 * Math.cos(c.lat * DEG);
        const nf = window.__FOZ_NIGHT__, noite = nf && typeof nf.phase === 'number' ? Math.max(0, Math.min(1, nf.phase)) : 0;
        if (gl.bindVertexArray) gl.bindVertexArray(null);
        gl.useProgram(prog); gl.uniform1f(loc.n, noite); gl.uniform1f(loc.t, (performance.now() - t0) / 1000);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
        let n = 0, anima = false;
        for (const p of partes) {
          const dist = Math.hypot((p.s.ll[0] - c.lng) * mx, (p.s.ll[1] - c.lat) * 110574);
          if (dist > LONGE_M) continue;
          if (!p.buf) { try { monta(p); } catch (e) { S.erro = String(e); console.warn('parque-templo-3d', e); p.buf = -1; } }
          if (p.buf === -1) continue;
          for (let r = 0; r < 4; r++) { MM[r] = mat[r] * p.u; MM[4 + r] = -mat[4 + r] * p.u; MM[8 + r] = mat[8 + r] * p.u; MM[12 + r] = mat[r] * p.mc.x + mat[4 + r] * p.mc.y + mat[12 + r]; }
          gl.uniformMatrix4fv(loc.m, false, MM);
          gl.disable(gl.BLEND); gl.depthMask(true);
          liga(p.buf, 40, false); gl.drawArrays(gl.TRIANGLES, 0, p.nOp);
          if (p.aves && noite < 0.5 && (z >= ANIM_Z || voo) && dist < 1500) { liga(p.aves, 56, true); gl.drawArrays(gl.TRIANGLES, 0, p.nAves); anima = true; liga(p.buf, 40, false); }
          if (p.nTr) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, p.nOp, p.nTr); gl.depthMask(true); gl.disable(gl.BLEND); }
          n++;
        }
        for (const k of ['a_p', 'a_n', 'a_c', 'a_e', 'a_a']) if (loc[k] >= 0) gl.disableVertexAttribArray(loc[k]);
        S.desenhados = n;
        if (anima) map.triggerRepaint();
      }
    };
  }

  /* ---------- tira os prédios genéricos e as árvores ilustrativas de dentro dos lotes; convive com os outros filtros ---------- */
  function instalaFiltro(ids, polys) {
    const CAMADAS_PREDIO = ['footprints-walls', 'footprints-roofs'];
    const EXCL = ids.length ? ['!', ['in', ['id'], ['literal', ids]]] : null, MARCA = EXCL && JSON.stringify(EXCL);
    const ARV = polys.length ? ['!', ['within', { type: 'MultiPolygon', coordinates: polys }]] : null, MARCA2 = ARV && JSON.stringify(ARV);
    const junta = (f, E, Mk) => (!E ? f : !f ? E : JSON.stringify(f).indexOf(Mk) >= 0 ? f : ['all', f, E]);
    const orig = map.setFilter.bind(map);
    map.setFilter = function (id, f, o) {
      if (CAMADAS_PREDIO.indexOf(id) >= 0) f = junta(f, EXCL, MARCA); else if (id === 'veg-trees') f = junta(f, ARV, MARCA2);
      return orig(id, f, o);
    };
    for (const id of CAMADAS_PREDIO) if (map.getLayer(id) && EXCL) orig(id, junta(map.getFilter(id), EXCL, MARCA));
    if (ARV && map.getLayer('veg-trees')) orig('veg-trees', junta(map.getFilter('veg-trees'), ARV, MARCA2));
    S.escondidos = ids.length;
  }
  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map && window.maplibregl)) { setTimeout(boot, 300); return; }
    map = s.map;
    try {
      instalaFiltro(DADOS.esconder, DADOS.lotes);
      const L = map.getStyle().layers, sym = L.find((l) => l.type === 'symbol');
      map.addLayer(camada(), map.getLayer('arvores-3d') ? 'arvores-3d' : (sym ? sym.id : undefined));
      map.triggerRepaint();
    } catch (e) { S.erro = String(e); console.warn('parque-templo-3d', e); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
