"""Parque das Aves e Templo Budista (js/parque-templo-3d.js): lotes, prédios genéricos a esconder e árvores a tirar.
   - Lotes em metros, iguais aos do JS: Parque das Aves = polígono tourism=zoo do OSM + praça da entrada + estacionamento;
     Templo = retângulo no eixo do salão (u -36..36, v -24..110, girado -130°) + salão secundário.
   - Confere se algum lote pisa em via do OSM (recorte em /workspace/marcos-osm/*.osm, baixado em 09/12/2026).
   - Esconde os prédios do PMTiles cujo centro cai no lote (ou com 30% da área dentro), tira as instâncias de modelo (árvores)
     de data/modelos/celulas que caem dentro e grava ids e lotes (lon/lat) na linha DADOS do JS.
   Rode da pasta mapa-onibus: python3 data/gen_parque_templo.py"""
import gzip, math, json, io, os, re, struct
import xml.etree.ElementTree as ET
from shapely.geometry import shape, Point, Polygon, LineString
from shapely.ops import unary_union, transform
from shapely.strtree import STRtree
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile as mvt

AVES = (-54.483812, -25.614646); TEMPLO = (-54.59881, -25.47428)
def mx(o): return 111320 * math.cos(math.radians(o[1]))
MY = 110574
def m2ll(x, y, o): return (o[0] + x / mx(o), o[1] + y / MY)
def ll2m(lon, lat, o): return ((lon - o[0]) * mx(o), (lat - o[1]) * MY)
def rect(cx, cy, w, d, ang):
    c, s = math.cos(ang), math.sin(ang)
    return Polygon([(cx + c * x - s * y, cy + s * x + c * y) for x, y in ((-w/2, -d/2), (w/2, -d/2), (w/2, d/2), (-w/2, d/2))])
D = math.pi / 180
ZOO = Polygon([(77, 127), (127, 88.5), (179, 53), (183, 32), (-103, -244), (-127.5, -245), (-242.5, -144), (-243, -131), (5, 122), (19, 120), (49, 94)])
E = (153, 73, -34 * D); ex, ey = math.cos(E[2]), math.sin(E[2]); nx, ny = -ey, ex
portico = rect(E[0] + nx * 15, E[1] + ny * 15, 36, 8, E[2])
praca = rect(E[0] + nx * 12, E[1] + ny * 12, 44, 12, E[2])
estac = rect(212, 40, 41, 23, -34 * D)
p0 = (E[0] + nx * 18, E[1] + ny * 18); q0 = (212 - math.cos(-34 * D) * 12, 40 - math.sin(-34 * D) * 12)
caminho = LineString([p0, q0]).buffer(3.5)
def ampliar_aves():
    """Amplia o lote do zoo (OSM) para as áreas livres ao lado: até ~60 m para noroeste e 22 m ao redor, sem pisar em via
    (OSM e mapa) nem em prédio real fora do zoo. Devolve o polígono maior (com buracos onde há prédio real)."""
    from shapely import affinity
    o = AVES
    def vias_osm():
        t = ET.parse('/workspace/marcos-osm/aves.osm').getroot(); nodes = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in t.iter('node')}
        W = {'secondary': 14, 'secondary_link': 9, 'service': 6}; out = []
        for w in t.iter('way'):
            tg = {x.get('k'): x.get('v') for x in w.iter('tag')}
            if tg.get('highway') in W:
                pts = [ll2m(*nodes[x.get('ref')], o) for x in w.iter('nd') if x.get('ref') in nodes]
                if len(pts) > 1: out.append(LineString(pts).buffer(W[tg['highway']] / 2 + 2))
        return out
    rr = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb'))); Z = 15; N = 2 ** Z; EXT = 8192
    x0 = (o[0] + 180) / 360 * N; y0 = (1 - math.asinh(math.tan(math.radians(o[1]))) / math.pi) / 2 * N
    CW = {'estrutural': 6, 'arterial': 5, 'especial': 4, 'conectora': 3.5, 'coletora': 3, 'binario': 3, 'local': 1.5}
    vias, preds = vias_osm(), []
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            tx, ty = int(x0) + dx, int(y0) + dy; d = rr.get(Z, tx, ty)
            if not d: continue
            tt = mvt.decode(gzip.decompress(d), default_options={'y_coord_down': True})
            def tf(px, py, zz=None, tx=tx, ty=ty):
                lo = (tx + px / EXT) / N * 360 - 180; la = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + py / EXT) / N))))
                return ((lo - o[0]) * mx(o), (la - o[1]) * MY)
            for f in tt.get('roads', {}).get('features', []):
                g = transform(tf, shape(f['geometry']))
                if g.distance(Point(0, 0)) < 500: vias.append(g.buffer(CW.get(f['properties'].get('cls'), 1.5) + 3))
            for f in tt.get('buildings', {}).get('features', []):
                g = transform(tf, shape(f['geometry'])).buffer(0)
                if g.area > 15 and not ZOO.contains(g.centroid) and g.distance(ZOO) < 120: preds.append(g.buffer(4))
    # prédios reais do OSM (nome ou building) fora do zoo
    t = ET.parse('/workspace/marcos-osm/aves.osm').getroot(); nodes = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in t.iter('node')}
    for w in t.iter('way'):
        tg = {x.get('k'): x.get('v') for x in w.iter('tag')}
        if ('building' in tg or tg.get('amenity') == 'parking' or tg.get('leisure') in ('swimming_pool', 'pitch')) and w.get('id') != '201172980':
            pts = [ll2m(*nodes[x.get('ref')], o) for x in w.iter('nd') if x.get('ref') in nodes]
            if len(pts) > 3:
                pg = Polygon(pts).buffer(0)
                if not ZOO.contains(pg.centroid) and pg.distance(ZOO) < 120: preds.append(pg.buffer(4))
    NO = (-0.69, 0.72)
    cand = unary_union([ZOO.buffer(22)] + [affinity.translate(ZOO, NO[0] * d, NO[1] * d).buffer(8) for d in (25, 50, 70)])
    cand = cand.difference(unary_union(vias + preds)).buffer(-3).buffer(3)
    comps = sorted(getattr(cand, 'geoms', [cand]), key=lambda p: -p.area)
    return comps[0].simplify(2.5)
ZOO_X = ampliar_aves()
print('aves: lote ampliado', round(ZOO_X.area), 'm2 (zoo do OSM', round(ZOO.area), ')', 'buracos', len(ZOO_X.interiors))
lote_aves = unary_union([ZOO_X, praca, portico, estac, caminho])
elems_aves = {'portico': portico, 'praca': praca, 'estacionamento': estac, 'caminho': caminho, 'entrada': rect(E[0], E[1], 50, 22, E[2])}
TA = -40 * D
def gira(p, a=TA, dx=0, dy=0): return transform(lambda x, y, z=None: (x * math.cos(a) - y * math.sin(a) + dx, x * math.sin(a) + y * math.cos(a) + dy), p)
templo_eixo = gira(Polygon([(86, -40), (-86, -40), (-86, 166.8), (-27, 216), (86, 216)]))
secundario = gira(rect(0, 0, 34, 46, 0), -92 * D, -70, -17)
lote_templo = unary_union([templo_eixo, secundario])
elems_templo = {'conjunto': templo_eixo, 'secundario': secundario, 'portico': gira(rect(0, 209, 36, 8, 0)), 'salao': gira(rect(0, 0, 60, 42, 0)), 'guanyin': gira(rect(58, 150, 30, 30, 0)), 'reclinado': gira(rect(-58, 160, 22, 52, 0))}

LARG = {'secondary': 10, 'secondary_link': 7, 'residential': 7, 'service': 5, 'tertiary': 8, 'primary': 12, 'unclassified': 6}
def vias(arq, o):
    t = ET.parse(arq).getroot(); nodes = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in t.iter('node')}
    out = []
    for w in t.iter('way'):
        tg = {x.get('k'): x.get('v') for x in w.iter('tag')}
        if tg.get('highway') in LARG:
            pts = [ll2m(*nodes[x.get('ref')], o) for x in w.iter('nd') if x.get('ref') in nodes]
            if len(pts) > 1: out.append((tg.get('highway'), tg.get('name') or '', LineString(pts).buffer(LARG[tg['highway']] / 2)))
    return out
def lote_osm(arq, wid, o):
    t = ET.parse(arq).getroot(); nodes = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in t.iter('node')}
    for w in t.iter('way'):
        if w.get('id') == wid: return Polygon([ll2m(*nodes[x.get('ref')], o) for x in w.iter('nd') if x.get('ref') in nodes])
LOTE_T = lote_osm('/workspace/marcos-osm/templo.osm', '434625569', TEMPLO)
print('templo: fora do lote do OSM (m2):', round(lote_templo.difference(LOTE_T).area), 'de', round(lote_templo.area))
for nome, o, elems, arq in (('aves', AVES, elems_aves, '/workspace/marcos-osm/aves.osm'), ('templo', TEMPLO, elems_templo, '/workspace/marcos-osm/templo.osm')):
    V = vias(arq, o)
    for k, g in elems.items():
        hits = [(h, n, round(g.intersection(b).area, 1)) for h, n, b in V if g.intersects(b)]
        print(nome, k, 'pisa em via:' if hits else 'ok', hits if hits else '')

r = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
Z = 15; N = 2 ** Z; EXT = 8192
esconder = set(); lotes_ll = []
for nome, o, lote in (('aves', AVES, lote_aves), ('templo', TEMPLO, lote_templo)):
    L = transform(lambda x, y, z=None: m2ll(x, y, o), lote).simplify(0.000005)
    lotes_ll.append(L)
    minx, miny, maxx, maxy = L.bounds
    tiles = set()
    for lon in (minx, maxx):
        for lat in (miny, maxy):
            tiles.add((int((lon + 180) / 360 * N), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N)))
    xs = [t[0] for t in tiles]; ys = [t[1] for t in tiles]
    blds = {}
    for tx in range(min(xs), max(xs) + 1):
        for ty in range(min(ys), max(ys) + 1):
            d = r.get(Z, tx, ty)
            if not d: continue
            t = mvt.decode(gzip.decompress(d), default_options={'y_coord_down': True})
            def tf(px, py, zz=None, tx=tx, ty=ty):
                return ((tx + px / EXT) / N * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + py / EXT) / N)))))
            for f in t.get('buildings', {}).get('features', []):
                blds.setdefault(f.get('id'), []).append(transform(tf, shape(f['geometry'])))
    n0 = len(esconder)
    for i, gs in blds.items():
        g = unary_union(gs).buffer(0)
        if g.area > 0 and (L.contains(g.centroid) or g.intersection(L).area / g.area >= 0.3): esconder.add(int(i))
    print(nome, 'prédios escondidos', len(esconder) - n0)

ANCHOR = tuple(json.load(open('data/modelos/indice.json'))['anchor'])
EARTH_C = 2 * math.pi * 6371008.8
def mercxy(lon, lat): return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
AX, AY = mercxy(*ANCHOR); UNIT = 1 / EARTH_C / math.cos(math.radians(ANCHOR[1]))
def to_local(lon, lat): x, y = mercxy(lon, lat); return (x - AX) / UNIT, -(y - AY) / UNIT
locais = [transform(lambda x, y, z=None: to_local(x, y), g) for g in lotes_ll]
tirados = 0
for k in sorted(os.listdir('data/modelos/celulas')):
    fn = 'data/modelos/celulas/' + k
    b = gzip.decompress(open(fn, 'rb').read()); keep = bytearray()
    for i in range(len(b) // 20):
        x, y = struct.unpack_from('<ff', b, i * 20)
        if any(g.contains(Point(x, y)) for g in locais): continue
        keep += b[i * 20:(i + 1) * 20]
    if len(keep) != len(b):
        tirados += (len(b) - len(keep)) // 20
        bb = io.BytesIO()
        with gzip.GzipFile(fileobj=bb, mode='wb', mtime=0, compresslevel=9) as z: z.write(bytes(keep))
        open(fn, 'wb').write(bb.getvalue()); print('célula', k)
print('instâncias de modelo tiradas', tirados)

def anel(p): return [[round(x, 6), round(y, 6)] for x, y in p.exterior.coords]
polys = []
for L in lotes_ll:
    for p in getattr(L, 'geoms', [L]): polys.append([anel(p)])
dados = json.dumps({'esconder': sorted(esconder), 'lotes': polys}, separators=(',', ':'))
js = open('js/parque-templo-3d.js', encoding='utf-8').read()
js2 = re.sub(r'const DADOS = \{.*?\};', lambda m: 'const DADOS = ' + dados + ';', js, count=1, flags=re.S)
def pts(c): return [[round(x), round(y)] for x, y in c.coords][:-1]
js2 = re.sub(r'const ZOO = \[.*?\];', lambda m: 'const ZOO = ' + json.dumps(pts(ZOO_X.exterior), separators=(',', ':')) + ';', js2, count=1)
js2 = re.sub(r'const BURACOS = \[.*?\];', lambda m: 'const BURACOS = ' + json.dumps([pts(h) for h in ZOO_X.interiors], separators=(',', ':')) + ';', js2, count=1)
open('js/parque-templo-3d.js', 'w', encoding='utf-8').write(js2)
print('DADOS', len(dados), 'bytes')
