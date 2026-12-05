/* Worker de fundo: baixa, descompacta e monta dados pesados fora da thread principal, para o voo não engasgar.
   - 'cel'   : baixa uma célula de modelos (data/modelos/celulas/*.bin.gz) e guarda aqui dentro.
   - 'monta' : escolhe os prédios em volta do foco e devolve o buffer de instâncias pronto (mesma regra do
               modelos-3d.js: pista, raio, limite de detalhados, caixa/caixa-de-casa de longe, tiles z16).
   - 'veg'   : baixa uma célula de vegetação (data/veg/*.gz, GeoJSON) e devolve só números
               (x, y em metros locais, escala, código do ícone, tipo) + a tabela de ícones.
   Usado por modelos-3d.js e arvores-3d.js; se o navegador não tiver Worker, eles fazem tudo como antes. */
'use strict';
const cel = new Map();
let pista = null, pistaCell = 8, modelos = null;

async function gz(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function merc(lon, lat) {
  const y = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))) / 360;
  return [(180 + lon) / 360, y];
}
function circ(lat) { return 2 * Math.PI * 6371008.8 * Math.cos(lat * Math.PI / 180); }   // metros por unidade mercator (≈ maplibre)

function monta(m) {
  const { cx, cy, rCel, rDet, maxDet, keys, z16, ax, ay, a2 } = m;
  const z = z16 ? new Set(z16) : null;
  const per = Array.from({ length: modelos.length + 1 }, () => []);
  const far = [];
  let total = 0;
  for (const k of keys) {
    const buf = cel.get(k); if (!buf) continue;
    const dv = new DataView(buf), n = buf.byteLength / 20;
    for (let i = 0; i < n; i++) {
      const o = i * 20, x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true);
      if (pista && pista.has(Math.floor(x / pistaCell) + ',' + Math.floor(y / pistaCell))) continue;
      const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
      if (d2 > rCel * rCel) continue;
      if (z && !z.has(Math.floor(ax * 32768 + x * a2) + ',' + Math.floor(ay * 32768 - y * a2))) continue;
      total++;
      const rec = [o, dv, d2];
      if (d2 < rDet * rDet) per[dv.getUint16(o + 16, true)].push(rec); else far.push(rec);
    }
  }
  let det = per.reduce((s, l) => s + l.length, 0);
  if (det > maxDet) {
    const all = []; per.forEach((l) => l.forEach((r) => all.push(r[2])));
    all.sort((p, q) => p - q); const lim = all[maxDet];
    per.forEach((l, mi) => { per[mi] = l.filter((r) => { if (r[2] >= lim) { far.push(r); return false; } return true; }); });
    det = maxDet;
  }
  const inst = new Float32Array(total * 10);
  const list = []; let w = 0;
  const put = (r, box) => {
    const [o, dv] = r;
    const ang = dv.getInt16(o + 8, true) / 10000;
    let sx = dv.getUint16(o + 10, true) / 1000, sy = dv.getUint16(o + 12, true) / 1000, sz = dv.getUint16(o + 14, true) / 1000;
    const mi = dv.getUint16(o + 16, true), vi = dv.getUint8(o + 18), lit = dv.getUint8(o + 19);
    if (box) { const q = modelos[mi]; sx *= q.w; sy *= q.h * 0.92; sz *= q.d * 0.9; }
    const b = w * 10;
    inst[b] = dv.getFloat32(o, true); inst[b + 1] = dv.getFloat32(o + 4, true); inst[b + 2] = Math.cos(ang); inst[b + 3] = Math.sin(ang);
    inst[b + 4] = sx; inst[b + 5] = sy; inst[b + 6] = sz; inst[b + 7] = mi * 3 + vi; inst[b + 8] = lit; inst[b + 9] = 0;
    w++;
  };
  per.forEach((l, mi) => {
    if (!l.length) return;
    const s = w; l.forEach((r) => put(r, false));
    list.push({ first: modelos[mi].v0, count: modelos[mi].vn, inst0: s, instN: w - s });
  });
  const casas = [], caixas = [];
  for (const r of far) (modelos[r[1].getUint16(r[0] + 16, true)].tl ? casas : caixas).push(r);
  if (caixas.length) { const s = w; caixas.forEach((r) => put(r, true)); list.push({ box: 'caixa', inst0: s, instN: w - s }); }
  if (casas.length) { const s = w; casas.forEach((r) => put(r, true)); list.push({ box: 'casa', inst0: s, instN: w - s }); }
  return { inst: inst.subarray(0, w * 10).slice(), list, det, far: far.length };
}

async function veg(url, ancora) {
  const fs = JSON.parse(new TextDecoder().decode(await gz(url)));
  const a = merc(ancora[0], ancora[1]), u = 1 / circ(ancora[1]);
  const nomes = [], idx = new Map(), out = new Float32Array(fs.length * 5);
  let n = 0;
  for (const f of fs) {
    const p = f.properties, g = f.geometry;
    if (!p || !g || (p.kind !== 'tree' && p.kind !== 'bush')) continue;
    let k = idx.get(p.icon); if (k === undefined) { k = nomes.length; nomes.push(p.icon); idx.set(p.icon, k); }
    const m = merc(g.coordinates[0], g.coordinates[1]), b = n * 5;
    out[b] = (m[0] - a[0]) / u; out[b + 1] = (m[1] - a[1]) / u; out[b + 2] = p.scale || 1; out[b + 3] = k; out[b + 4] = p.kind === 'bush' ? 1 : 0;
    // lon/lat ficam de fora: o filtro cívico usa as coordenadas originais, guardadas à parte
    n++;
  }
  const ll = new Float64Array(n * 2);
  n = 0;
  for (const f of fs) {
    const p = f.properties, g = f.geometry;
    if (!p || !g || (p.kind !== 'tree' && p.kind !== 'bush')) continue;
    ll[n * 2] = g.coordinates[0]; ll[n * 2 + 1] = g.coordinates[1]; n++;
  }
  return { dados: out.slice(0, n * 5), ll, nomes };
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.tipo === 'cfg') { if (m.modelos && m.modelos.length) modelos = m.modelos; if (m.pista) { pista = new Set(m.pista); pistaCell = m.pistaCell || 8; } self.postMessage({ id: m.id, ok: true }); return; }
    if (m.tipo === 'cel') {
      if (!cel.has(m.k)) { try { cel.set(m.k, await gz(m.url)); } catch (err) { cel.set(m.k, null); } }
      self.postMessage({ id: m.id, ok: !!cel.get(m.k) });
      return;
    }
    if (m.tipo === 'esquece') { for (const k of cel.keys()) if (!m.manter.includes(k)) cel.delete(k); return; }
    if (m.tipo === 'monta') { const r = monta(m); self.postMessage({ id: m.id, r }, [r.inst.buffer]); return; }
    if (m.tipo === 'veg') { const r = await veg(m.url, m.ancora); self.postMessage({ id: m.id, r }, [r.dados.buffer, r.ll.buffer]); return; }
  } catch (err) { self.postMessage({ id: m.id, erro: String(err) }); }
};
