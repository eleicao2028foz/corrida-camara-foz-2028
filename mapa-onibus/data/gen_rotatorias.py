"""Rotatórias principais de Foz do Iguaçu (js/rotatorias-3d.js) -> data/rotatorias/rotatorias.json.gz
   Candidatas: anéis junction=roundabout do OSM (ov_rot.osm, Overpass 17/12/2026) dentro de Foz, raio >= 11 m.
   Ilha central: polígono fechado pelas linhas centrais das vias DESENHADAS no mapa (tiles, z15) em volta do centro
   da rotatória, menos o asfalto desenhado (meia largura da classe da via) com 0,3 m de folga. Assim o meio-fio
   acompanha a borda interna real do asfalto e nunca cai na pista. Rotatórias do OSM que o mapa não desenha como
   anel (as duas da Av. Maria Bubiak x Felipe Wandscheer, na Perimetral Leste, e outras 3 pequenas) ficam de fora.
   Também saem as árvores ilustrativas (data/veg) e os postes/árvores de calçada (data/calcadas) que caem dentro
   das ilhas, para não atravessar o paisagismo e as peças centrais.
   As "rotatórias" alongadas da Av. Tancredo Neves (junction=circular, ~150 m) ficam de fora: são retornos
   alongados no canteiro, não ilhas circulares.
   Coordenadas em metros a partir de O do lazer (x leste, y norte).
   Uso: python3 gen_rotatorias.py <pasta mapa-onibus>"""
import sys, gzip, json, math, pickle, glob, os
from collections import defaultdict
import xml.etree.ElementTree as ET
import numpy as np, shapely
import shapely.wkb as W
from shapely.geometry import Point, LineString, Polygon
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree
from pyproj import Transformer

MAPA = sys.argv[1] if len(sys.argv) > 1 else '/workspace/rotatorias-wt/mapa-onibus'
ORIG = '/workspace/rotatorias-antes-wt/mapa-onibus'   # dados originais (origin/main) para recortar árvores/postes
utm2ll = Transformer.from_crs(31981, 4326, always_xy=True)
D = json.load(gzip.open(ORIG + '/data/lazer/lazer.json.gz'))
O = D['o']; MXO = D['mxo']; MYO = 111320.0
def xy(lon, lat): return ((lon - O[0]) * MXO, (lat - O[1]) * MYO)
def ll(x, y): return (x / MXO + O[0], y / MYO + O[1])
def utm_to_xy(X, Y): return xy(*utm2ll.transform(X, Y))
foz = pickle.load(open('/workspace/clubes-osm/foz.pkl', 'rb'))

t = ET.parse('/workspace/rotatorias-work/ov_rot.osm').getroot()
nodes = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in t.iter('node')}
ways = []
for w in t.iter('way'):
    tg = {x.get('k'): x.get('v') for x in w.findall('tag')}
    if tg.get('junction') == 'roundabout':
        ways.append({'id': w.get('id'), 't': tg, 'nds': [nd.get('ref') for nd in w.findall('nd')]})
par = list(range(len(ways)))
def f(i):
    while par[i] != i: par[i] = par[par[i]]; i = par[i]
    return i
idx = defaultdict(list)
for i, w in enumerate(ways):
    for n in w['nds']: idx[n].append(i)
for n, l in idx.items():
    for j in l[1:]: par[f(j)] = f(l[0])
groups = defaultdict(list)
for i in range(len(ways)): groups[f(i)].append(ways[i])

d = pickle.load(open('/workspace/calcadas-mapa/z15.pkl', 'rb'))
TL, TC = [], []
for p, w, _ in d['roads']:
    TL.append(shapely.transform(W.loads(w), lambda c: np.array([utm_to_xy(x, y) for x, y in c]))); TC.append(p.get('cls'))
TT = STRtree(TL)
WID = {'local': 7, 'binario': 10, 'coletora': 10, 'conectora': 12, 'especial': 14, 'arterial': 16, 'estrutural': 20}
CAN = [Polygon([(c['v'][i], c['v'][i + 1]) for i in range(0, len(c['v']), 2)]).buffer(0) for c in D['can']]
CIC = [LineString([(c[i], c[i + 1]) for i in range(0, len(c), 2)]) for c in D['cic']]

INFO = {
    (-54.553467, -25.51461): ('Rotatória da Av. Costa e Silva x Av. Jules Rimet', 'portal'),
    (-54.55585, -25.569533): ('Rotatória da Av. das Cataratas x Av. Safira', 'obelisco'),
    (-54.561503, -25.570774): ('Rotatória da Av. Safira', 'mastros'),
    (-54.587567, -25.417476): ('Rotatória da área de Itaipu', 'fonte'),
    (-54.532488, -25.591288): ('Rotatória dos lagos (Três Lagoas / Porto Belo)', 'fonte'),
    (-54.585979, -25.420065): ('Rotatória da Av. Tancredo Neves (acesso à Itaipu)', 'mastros'),
}
def perto(lo, la):
    for (a, b), v in INFO.items():
        if math.hypot((a - lo) * MXO, (b - la) * MYO) < 15: return v
    return None

def r1(v): return round(v, 1)
def ring_out(P):
    P = P.simplify(0.2, preserve_topology=True)
    cs = list(P.exterior.coords)[:-1]
    if not P.exterior.is_ccw: cs = cs[::-1]
    return [r1(v) for p in cs for v in p]

out, fora = [], []
for g in groups.values():
    lines = [LineString([xy(*nodes[n]) for n in w['nds']]) for w in g]
    polys = list(polygonize(unary_union(lines)))
    if not polys: continue
    P0 = max(polys, key=lambda p: p.area)
    c = P0.centroid; lo, la = ll(c.x, c.y)
    if not foz.contains(Point(lo, la)): continue
    r0 = math.sqrt(P0.area / math.pi)
    if r0 < 11: continue
    RR = r0 + 30
    loc = [j for j in TT.query(c.buffer(RR)) if TL[j].distance(c) < RR]
    tp = [P for P in polygonize(unary_union([TL[j] for j in loc])) if P.contains(c)]
    if not tp:
        fora.append((round(lo, 6), round(la, 6), round(r0, 1))); continue
    P = min(tp, key=lambda q: q.area)
    asphalt = unary_union([TL[j].buffer(WID[TC[j]] / 2, cap_style=2, join_style=2) for j in loc])
    isl = P.difference(asphalt.buffer(0.3))
    for cc in CAN:
        if cc.distance(isl) < 0.6: isl = isl.difference(cc.buffer(0.4))
    if isl.geom_type != 'Polygon': isl = max(isl.geoms, key=lambda q: q.area)
    if isl.is_empty or isl.area < 50: fora.append((round(lo, 6), round(la, 6), round(r0, 1), 'ilha pequena')); continue
    info = perto(lo, la)
    ic = isl.representative_point()
    cic = sum(1 for q in CIC if q.distance(isl) < 3)
    out.append({'n': info[0] if info else 'Rotatória', 'p': info[1] if info else '', 'c': [r1(ic.x), r1(ic.y)],
                'r': r1(math.sqrt(isl.area / math.pi)), 'ilha': ring_out(isl), '_lon': round(lo, 6), '_lat': round(la, 6),
                '_isl': isl, '_cic': cic, '_asf': asphalt})
out.sort(key=lambda d: -d['r'])
print('fora (sem anel desenhado):', fora)
for o in out:
    ov = o['_isl'].intersection(o['_asf']).area
    print(o['r'], o['p'] or '-', o['n'], o['_lon'], o['_lat'], 'sobre asfalto m2:', round(ov, 2), 'ciclovia perto:', o['_cic'], 'pts', len(o['ilha']) // 2)

# ---- árvores/postes dentro das ilhas ----
ISL = [o['_isl'].buffer(0.8) for o in out]
IT = STRtree(ISL)
def dentro_ilha(lon, lat):
    p = Point(*xy(lon, lat))
    return any(ISL[j].contains(p) for j in IT.query(p))
rem_veg = rem_cal = 0
for fn in sorted(glob.glob(ORIG + '/data/veg/*.gz')):
    F = json.load(gzip.open(fn))
    keep = [ft for ft in F if not dentro_ilha(*ft['geometry']['coordinates'])]
    if len(keep) != len(F):
        rem_veg += len(F) - len(keep)
        with gzip.open(MAPA + '/data/veg/' + os.path.basename(fn), 'wb', compresslevel=9) as fh: fh.write(json.dumps(keep, ensure_ascii=False, separators=(',', ':')).encode())
for fn in sorted(glob.glob(ORIG + '/data/calcadas/*.gz')):
    J = json.load(gzip.open(fn)); mudou = False
    for k in ('p', 't'):
        keep = [it for it in J.get(k, []) if not dentro_ilha(it[0], it[1])]
        if len(keep) != len(J.get(k, [])):
            rem_cal += len(J[k]) - len(keep); J[k] = keep; mudou = True
    if mudou:
        with gzip.open(MAPA + '/data/calcadas/' + os.path.basename(fn), 'wb', compresslevel=9) as fh: fh.write(json.dumps(J, ensure_ascii=False, separators=(',', ':')).encode())
print('removidos: veg', rem_veg, 'calcadas', rem_cal)

# As coordenadas acima estao em metros do lazer (MXO, MYO=111320 por grau), mas o shader das camadas 3D
# (igual fachadas-3d) usa os metros do MercatorCoordinate do MapLibre na origem. Medido no navegador:
# 100346.327 m/grau em x e 111190.449 m/grau em y. Sem esta conversao a ilha sai deslocada (ate ~13 m em Itaipu),
# deixando a calcada creme aparecer de um lado e invadindo o asfalto do outro.
KX, KY = 100346.32696464518 / MXO, 111190.44851621648 / MYO
for o in out:
    o['c'] = [r1(o['c'][0] * KX), r1(o['c'][1] * KY)]
    o['ilha'] = [r1(v * (KX if i % 2 == 0 else KY)) for i, v in enumerate(o['ilha'])]
    o['r'] = r1(o['r'] * math.sqrt(KX * KY))
for o in out:
    for k in [k for k in o if k.startswith('_')]: o.pop(k)
js = json.dumps({'v': 2, 'o': O, 'mxo': round(MXO * KX, 3), 'myo': 111190.449, 'r': out}, ensure_ascii=False, separators=(',', ':')).encode()
os.makedirs(MAPA + '/data/rotatorias', exist_ok=True)
with gzip.open(MAPA + '/data/rotatorias/rotatorias.json.gz', 'wb', compresslevel=9) as fh: fh.write(js)
print('rotatorias:', len(out), 'json', len(js), 'gz', os.path.getsize(MAPA + '/data/rotatorias/rotatorias.json.gz'))
