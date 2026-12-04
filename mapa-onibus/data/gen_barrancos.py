#!/usr/bin/env python3
"""Barrancos (margens elevadas) em volta dos rios e córregos, para a água parecer 'encaixada' num canal.
Lê data/tiles.pmtiles (camadas water, streams, roads) e escreve data/rios/barrancos.json.gz
(GeoJSON com height/color por degrau). A água continua plana em z=0; as margens sobem em degraus
(0,6 / 1,2 / 1,8 / 2,4 m) até a borda da água: de cima, a água fica ~2,4 m abaixo do barranco.
Nas pontes/ruas que cruzam a água a margem é cortada (rua + folga), então a ponte segue ligando as duas margens.
Rode em mapa-onibus/:  python3 data/gen_barrancos.py"""
import gzip, json, math, sys
from pmtiles.reader import Reader, MmapSource, all_tiles
import mapbox_vector_tile as mvt
from shapely.geometry import shape, mapping, LineString, MultiLineString
from shapely.ops import unary_union, transform
from shapely.strtree import STRtree

LAT0 = -25.52
KX, KY = 111320 * math.cos(math.radians(LAT0)), 110574.0
def a_m(x, y, z=None): return (x * KX, y * KY)
def a_ll(x, y, z=None): return (x / KX, y / KY)

def tile_ll(z, x, y, ext, px, py):
    n = 2 ** z
    return ((x + px / ext) / n * 360 - 180,
            math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / ext) / n)))))

def le(camada):
    src = MmapSource(open('data/tiles.pmtiles', 'rb'))
    zmax = Reader(src).header()['max_zoom']
    out = []
    for (z, x, y), data in all_tiles(src):
        if z != zmax: continue
        d = mvt.decode(gzip.decompress(data) if data[:2] == b'\x1f\x8b' else data, default_options={'y_coord_down': True})
        lay = d.get(camada)
        if not lay: continue
        ext = lay.get('extent', 4096)
        for ft in lay['features']:
            g = ft['geometry']
            def conv(c):
                if isinstance(c[0], (int, float)):
                    return list(a_m(*tile_ll(z, x, y, ext, c[0], c[1])))
                return [conv(i) for i in c]
            try:
                s = shape({'type': g['type'], 'coordinates': conv(g['coordinates'])})
                if not s.is_valid: s = s.buffer(0)
                if not s.is_empty: out.append((s, ft.get('properties', {})))
            except Exception: pass
    return out

print('lendo água, córregos e ruas...')
agua = unary_union([s.buffer(0.3) for s, p in le('water') if s.geom_type in ('Polygon', 'MultiPolygon')])
cor = [s for s, p in le('streams') if s.geom_type in ('LineString', 'MultiLineString')]
ruas = [s for s, p in le('roads') if s.geom_type in ('LineString', 'MultiLineString')]
print('água: área %.1f km²; córregos %d; ruas %d' % (agua.area / 1e6, len(cor), len(ruas)))

# ruas perto d'água (cruzam ou correm ao lado, até 26 m): viram "corredor livre". A margem não passa por cima
# (a pista continua visível, e a ponte segue ligando as duas margens).
cor_u = unary_union([c.buffer(2.0) for c in cor])
zona = unary_union([agua.buffer(26.0), cor_u.buffer(8.0)])
arv = STRtree(ruas)
perto = [ruas[i] for i in arv.query(zona, predicate='intersects')]
livre = unary_union([r.buffer(12.0, cap_style=2) for r in perto]) if perto else None
print('ruas perto d\'água:', len(perto))

# degraus: (distância inicial, final, altura, cor)
DEG_RIO = [(0, 6, 2.4, '#8a6b48'), (6, 14, 1.4, '#8c7a50'), (14, 24, 0.6, '#7ba04c')]
DEG_COR = [(0, 2.5, 1.0, '#8a6b48'), (2.5, 6.0, 0.5, '#7fa04c')]
feats = []
from shapely.geometry import box as _box
# só a área urbana + margens do Paraná/Iguaçu perto da cidade (mantém o arquivo leve)
AREA = _box(*a_m(-54.64, -25.62), *a_m(-54.43, -25.40))
def anel(base, graus, w0=0.0):
    prev = base
    for d0, d1, h, col in graus:
        cur = base.buffer(w0 + d1, resolution=2)
        r = cur.difference(prev)
        prev = cur
        if livre is not None: r = r.difference(livre)
        r = r.intersection(AREA)
        r = r.simplify(1.6)
        if r.is_empty: continue
        feats.append((r, h, col))
anel(agua, DEG_RIO)
# córregos: faixa d'água = linha com ~3 m de largura; canal em volta
base_c = unary_union([c.buffer(1.6, cap_style=2) for c in cor]).difference(agua.buffer(30))
anel(base_c, DEG_COR)

def para_ll(g): return transform(a_ll, g)
saida = {'type': 'FeatureCollection', 'features': []}
nv = 0
for g, h, col in feats:
    g = para_ll(g)
    parts = list(g.geoms) if g.geom_type == 'MultiPolygon' else [g]
    for p in parts:
        if p.geom_type != 'Polygon' or p.area < 1e-11: continue
        m = mapping(p)
        m['coordinates'] = [[[round(x, 5), round(y, 5)] for x, y in r] for r in m['coordinates']]
        nv += sum(len(r) for r in m['coordinates'])
        saida['features'].append({'type': 'Feature', 'properties': {'h': h, 'c': col}, 'geometry': m})
raw = json.dumps(saida, separators=(',', ':')).encode()
with gzip.GzipFile('data/rios/barrancos.json.gz', 'wb', mtime=0, compresslevel=9) as f: f.write(raw)
print('polígonos', len(saida['features']), 'vértices', nv, 'bruto %.2f MB' % (len(raw) / 1e6))
