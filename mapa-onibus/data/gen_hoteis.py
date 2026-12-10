"""Hotéis grandes de Foz (js/hoteis-3d.js): polígonos do OpenStreetMap em metros, lotes, prédios genéricos a esconder e árvores a tirar.
   - Cada hotel tem uma âncora (lon/lat); os polígonos do OSM (prédios, piscinas, parques aquáticos) vão para o JS em metros
     (x leste, y norte) a partir dela. O resto (alas com telhado, torres, letreiros, toboáguas...) é desenhado à mão no JS.
   - Lote = prédios e piscinas do hotel + áreas de jardim desenhadas aqui, menos as vias do OSM (com folga).
   - Esconde os prédios do PMTiles com centro no lote (ou 30% da área dentro), tira as instâncias de modelo (árvores) de
     data/modelos/celulas que caem dentro e grava tudo na linha DADOS do JS.
   Recortes do OSM em /workspace/hoteis-osm/*.osm (API do OSM, baixados em 10/12/2026).
   Rode da pasta mapa-onibus: python3 data/gen_hoteis.py"""
import gzip, math, json, io, os, re, struct, sys
import xml.etree.ElementTree as ET
from shapely.geometry import shape, Point, Polygon, LineString, MultiPolygon
from shapely.ops import unary_union, transform
from shapely.geometry.polygon import orient
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile as mvt

OSM = '/workspace/hoteis-osm/'
MY = 110574
def mx(o): return 111320 * math.cos(math.radians(o[1]))
def m2ll(x, y, o): return (o[0] + x / mx(o), o[1] + y / MY)
def ll2m(lon, lat, o): return ((lon - o[0]) * mx(o), (lat - o[1]) * MY)

# âncora, arquivo do OSM, polígonos {chave: id ou [ids]}, áreas extras do lote (metros) e folga em volta dos prédios
SITES = {
  'mabu': ((-54.5545, -25.5672), 'mabu.osm', {'principal': 47061097, 'sul': 585015074, 'torre': 1310972648, 'ala': 1310972647,
           'piscinas': [1310972649, 585015077, 585015075]},
          [[(-190, -112), (-120, -150), (-40, -125), (-5, -112), (35, -60), (60, -10), (175, -15), (178, 105), (60, 125), (-30, 112), (-70, 40), (-200, 25)]], 6),
  'bourbon': ((-54.5612, -25.5605), 'bourbon.osm', {'hotel': 137912511, 'conv': 359360114, 'piscinas': [359360113]},
          [[(-25, 60), (40, 125), (110, 118), (150, 90), (135, 10), (110, -30), (60, -25), (20, 20)]], 6),
  'viale': ((-54.5612, -25.5605), 'bourbon.osm', {'hotel': 650847531},
          [[(-135, -135), (-60, -140), (-55, -95), (-80, -40), (-125, -30)]], 5),
  'belmond': ((-54.4385, -25.6840), 'belmond.osm', {'principal': 27995207, 'anexo': 313122097, 'piscinas': [312201471]},
          [[(-55, -125), (30, -125), (75, -75), (85, 40), (60, 105), (0, 108), (-50, 40)]], 6),
  'wish': ((-54.5197, -25.5805), 'wish.osm', {'predios': [554707606, 554707607, 554707608, 554707609, 554707610, 554707620, 554707621],
           'vilas': [554707611, 554707612, 554707613, 554707614, 554707615, 554707616, 554707617, 554707619], 'piscinas': [554707637]},
          [[(-70, -60), (-30, -75), (40, -55), (40, 20), (10, 95), (-40, 60), (-70, 0)]], 6),
  'recanto': ((-54.5484, -25.5118), 'recanto.osm', {'conv': 694583367, 'principal': 694583710},
          [[(-75, -30), (-40, 75), (10, 95), (75, 40), (110, -30), (95, -80), (40, -85), (-20, -70)]], 5),
  'vivaz': ((-54.52903, -25.58238), 'vivaz.osm', {'hotel': 47061129, 'piscinas': [618688905], 'parque': 1481245219},
          [[(-75, 10), (-40, -60), (10, -70), (55, -45), (50, 30), (-30, 45)]], 6),
  'rafain': ((-54.5390, -25.5015), 'rafainpalace.osm', {'hotel': 566506550, 'conv': [566506551, 566506553, 566506555], 'passarela': 619325703, 'apoio': 619325700},
          [[(0, -40), (90, -70), (110, -25), (60, 90), (5, 85)]], 5),
  'nadai': ((-54.58133, -25.53464), 'nadai.osm', {'hotel': 306158923}, [], 2),
  'wyndham': ((-54.58916, -25.53855), 'wyndham.osm', {'hotel': 307967791}, [], 2),
  'vialetower': ((-54.58596, -25.54729), 'vialetower.osm', {'hotel': 306865329}, [], 2),
}
LARG = {'primary': 14, 'primary_link': 8, 'secondary': 11, 'secondary_link': 8, 'tertiary': 9, 'tertiary_link': 7, 'residential': 8, 'unclassified': 7, 'trunk': 16, 'trunk_link': 9}
_cache = {}
def carrega(arq):
    if arq not in _cache:
        t = ET.parse(OSM + arq).getroot()
        nodes = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in t.iter('node')}
        ways = {w.get('id'): w for w in t.iter('way')}
        _cache[arq] = (nodes, ways)
    return _cache[arq]
def poligono(arq, wid, o):
    nodes, ways = carrega(arq); w = ways[str(wid)]
    return orient(Polygon([ll2m(*nodes[x.get('ref')], o) for x in w.iter('nd')]).buffer(0), 1.0)
def vias(arq, o):
    nodes, ways = carrega(arq); out = []
    for w in ways.values():
        tg = {x.get('k'): x.get('v') for x in w.iter('tag')}
        if tg.get('highway') in LARG:
            pts = [ll2m(*nodes[x.get('ref')], o) for x in w.iter('nd') if x.get('ref') in nodes]
            if len(pts) > 1: out.append((tg['highway'], tg.get('name', ''), LineString(pts).buffer(LARG[tg['highway']] / 2 + 1.5)))
    return out

geo = {}; lotes = {}
for k, (o, arq, polys, extras, folga) in SITES.items():
    G = {}; partes = []
    for nome, ids in polys.items():
        lst = ids if isinstance(ids, list) else [ids]
        ps = [poligono(arq, i, o) for i in lst]
        G[nome] = [[[round(x, 1), round(y, 1)] for x, y in p.simplify(0.25).exterior.coords][:-1] for p in ps]
        partes += [p.buffer(folga, join_style=2) for p in ps]
    for e in extras: partes.append(Polygon(e))
    L = unary_union(partes)
    V = vias(arq, o)
    estrada = unary_union([b for h, n, b in V]) if V else None
    if estrada is not None:
        corte = L.intersection(estrada).area
        L = L.difference(estrada)
    else: corte = 0
    if L.geom_type == 'MultiPolygon': L = max(L.geoms, key=lambda g: g.area) if k in ('nadai', 'wyndham', 'vialetower') else L
    L = L.buffer(0)
    G['lote'] = [[[round(x, 1), round(y, 1)] for x, y in q.simplify(0.6).exterior.coords][:-1] for q in (list(L.geoms) if L.geom_type == 'MultiPolygon' else [L]) if q.area > 300]
    geo[k] = G; lotes[k] = (o, L)
    print('%-10s lote %6d m2 (via cortou %d m2)' % (k, L.area, corte))

r = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
Z = 15; N = 2 ** Z; EXT = 8192
esconder = set(); lotes_ll = []
for k, (o, lote) in lotes.items():
    Lll = transform(lambda x, y, z=None: m2ll(x, y, o), lote).simplify(0.000004)
    lotes_ll.append(Lll)
    minx, miny, maxx, maxy = Lll.bounds
    def tl(lon, lat): return (int((lon + 180) / 360 * N), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N))
    a = tl(minx, maxy); b = tl(maxx, miny)
    blds = {}
    for tx in range(a[0], b[0] + 1):
        for ty in range(a[1], b[1] + 1):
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
        if g.area > 0 and (Lll.contains(g.centroid) or g.intersection(Lll).area / g.area >= 0.3): esconder.add(int(i))
    print('%-10s prédios escondidos %d' % (k, len(esconder) - n0))

# polígono genérico grande sobre o estacionamento do Recanto (não é prédio)
esconder.add(114979)

ANCHOR = tuple(json.load(open('data/modelos/indice.json'))['anchor'])
EARTH_C = 2 * math.pi * 6371008.8
def mercxy(lon, lat): return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
AX, AY = mercxy(*ANCHOR); UNIT = 1 / EARTH_C / math.cos(math.radians(ANCHOR[1]))
def to_local(lon, lat): x, y = mercxy(lon, lat); return (x - AX) / UNIT, -(y - AY) / UNIT
locais = unary_union([transform(lambda x, y, z=None: to_local(x, y), g) for g in lotes_ll])
from shapely.prepared import prep
PL = prep(locais)
tirados = 0
for kk in sorted(os.listdir('data/modelos/celulas')):
    fn = 'data/modelos/celulas/' + kk
    b = gzip.decompress(open(fn, 'rb').read()); keep = bytearray()
    for i in range(len(b) // 20):
        x, y = struct.unpack_from('<ff', b, i * 20)
        if PL.contains(Point(x, y)): continue
        keep += b[i * 20:(i + 1) * 20]
    if len(keep) != len(b):
        tirados += (len(b) - len(keep)) // 20
        bb = io.BytesIO()
        with gzip.GzipFile(fileobj=bb, mode='wb', mtime=0, compresslevel=9) as z: z.write(bytes(keep))
        open(fn, 'wb').write(bb.getvalue()); print('célula', kk)
print('instâncias de modelo tiradas', tirados)

def anel(p): return [[round(x, 6), round(y, 6)] for x, y in p.exterior.coords]
polys = []
for L in lotes_ll:
    for p in getattr(L, 'geoms', [L]): polys.append([anel(p)])
dados = json.dumps({'esconder': sorted(esconder), 'lotes': polys, 'geo': geo}, separators=(',', ':'))
js = open('js/hoteis-3d.js', encoding='utf-8').read()
js2 = re.sub(r'const DADOS = \{.*?\};\n', lambda m: 'const DADOS = ' + dados + ';\n', js, count=1, flags=re.S)
open('js/hoteis-3d.js', 'w', encoding='utf-8').write(js2)
json.dump({k: [list(o), [list(c) for c in (L.geoms[0] if L.geom_type == 'MultiPolygon' else L).exterior.coords]] for k, (o, L) in lotes.items()}, open('/workspace/hoteis-osm/lotes_m.json', 'w'))
print('DADOS', len(dados), 'bytes')
