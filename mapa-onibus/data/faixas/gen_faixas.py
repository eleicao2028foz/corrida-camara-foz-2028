#!/usr/bin/env python3
"""Faixas de pedestre e semáforos a partir do OSM (© colaboradores do OpenStreetMap, ODbL).
Entrada: /workspace/v3-notas/osm.pkl (nós/vias do recorte OSM local de Foz, gerado por scan_osm.py).
Saída: data/faixas/faixas.json.gz  {z:[[lon,lat,rumo,largura,tipo]], s:[[lon,lat,rumo]]}
 - z: faixa (rumo = direção da via em graus; largura = pista em m; tipo 0 zebra, 1 com semáforo)
 - s: semáforo (poste na borda direita da via, virado para quem chega; rumo = direção do tráfego)."""
import pickle, math, json, gzip, collections, sys
nodes, tagged, ways = pickle.load(open('/workspace/v3-notas/osm.pkl', 'rb'))
CARRO = {'motorway': 16, 'trunk': 15, 'primary': 14, 'secondary': 12, 'tertiary': 10, 'unclassified': 8, 'residential': 8,
         'motorway_link': 8, 'trunk_link': 8, 'primary_link': 8, 'secondary_link': 8, 'tertiary_link': 8, 'living_street': 7}
BBOX = (-54.65, -25.72, -54.40, -25.38)
noVia = collections.defaultdict(list)
for wid, (t, nds) in ways.items():
    hw = t.get('highway')
    if hw not in CARRO: continue
    w = CARRO[hw]
    try:
        ln = int(t.get('lanes', '0'))
        if ln: w = max(6, min(22, ln * 3.3 + 1))
    except ValueError: pass
    if t.get('oneway') == 'yes' and 'lanes' not in t: w *= 0.75
    for i, n in enumerate(nds):
        if n in tagged: noVia[n].append((nds, i, w, t.get('oneway') == 'yes'))
def rumo(nds, i):
    a = nodes.get(nds[max(0, i - 1)]); b = nodes.get(nds[min(len(nds) - 1, i + 1)])
    if not a or not b or a == b: return None
    dx = (b[0] - a[0]) * math.cos(math.radians(25.5)); dy = b[1] - a[1]
    return (math.degrees(math.atan2(dx, dy)) + 360) % 360
def off(lon, lat, rum, d_dir, d_frente=0):
    h = math.radians(rum); mx = 111320 * math.cos(math.radians(lat)); my = 110574
    e = math.cos(h) * d_dir + math.sin(h) * d_frente; n = -math.sin(h) * d_dir + math.cos(h) * d_frente
    return lon + e / mx, lat + n / my
Z, S = [], []
vistos = set()
for n, t in tagged.items():
    hw = t.get('highway', ''); cr = t.get('crossing', '')
    if n not in nodes or n not in noVia: continue
    lon, lat = nodes[n]
    if not (BBOX[0] < lon < BBOX[2] and BBOX[1] < lat < BBOX[3]): continue
    if 'crossing' in hw or t.get('railway') == 'crossing':
        if cr in ('no', 'unmarked', 'informal'): continue
        nds, i, w, _ = max(noVia[n], key=lambda v: v[2])
        r = rumo(nds, i)
        if r is None: continue
        Z.append([round(lon, 6), round(lat, 6), round(r, 1), round(w, 1), 1 if 'traffic_signals' in cr else 0])
    if 'traffic_signals' in hw or 'traffic_signals' in cr:
        for nds, i, w, oneway in noVia[n][:2]:
            r = rumo(nds, i)
            if r is None: continue
            for sent in ((0,) if oneway else (0, 180)):
                rr = (r + sent) % 360
                p = off(lon, lat, rr, w / 2 + 1.0, -3.0)   # borda direita, um pouco antes do cruzamento
                k = (round(p[0], 4), round(p[1], 4))
                if k in vistos: continue
                vistos.add(k)
                S.append([round(p[0], 6), round(p[1], 6), round(rr, 1)])
out = {'fonte': '© colaboradores do OpenStreetMap (ODbL)', 'z': Z, 's': S}
raw = json.dumps(out, separators=(',', ':')).encode()
open(sys.argv[1] if len(sys.argv) > 1 else 'faixas.json.gz', 'wb').write(gzip.compress(raw, 9))
print('faixas', len(Z), 'semaforos', len(S), 'bytes', len(raw), 'gz', len(gzip.compress(raw, 9)))
