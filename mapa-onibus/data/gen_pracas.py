"""Mobiliário das praças (bancos, postes, canteiros, fonte, parquinho) + caminhos, gerado dos polígonos
'squares' do tiles-usuario.pmtiles (z15). Sem arquivo de terceiros: os objetos são desenhados em código
(js/pracas-3d.js). Saída: data/pracas/itens.bin.gz e data/pracas/caminhos.json.gz.
Formato de itens.bin (little-endian, 10 bytes por item): int32 lon*1e6, int32 lat*1e6, u8 tipo, u8 ângulo*256/2pi
tipos: 0 banco, 1 poste, 2 canteiro, 3 fonte, 4 parquinho, 5 lixeira.
Rode da pasta mapa-onibus: python3 data/gen_pracas.py"""
import gzip, json, math, struct
from pmtiles.reader import Reader, MmapSource, all_tiles
import mapbox_vector_tile as mvt
from shapely.geometry import shape, Point, LineString, mapping
from shapely.ops import unary_union, transform

Z = 15; EXT = 8192   # extent real dos tiles do tiles-usuario.pmtiles (era 4096: objetos saíam fora das praças)
LAT0 = -25.53; MX = 111320 * math.cos(math.radians(LAT0)); MY = 110574
def to_m(lon, lat): return ((lon + 54.58) * MX, (lat - LAT0) * MY)
def to_ll(x, y): return (x / MX - 54.58, y / MY + LAT0)

r = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
porNome = {}
for (z, x, y), d in all_tiles(r.get_bytes):
    if z != Z: continue
    t = mvt.decode(gzip.decompress(d), default_options={'y_coord_down': True})
    for f in t.get('squares', {}).get('features', []):
        n = 2 ** Z
        def tf(px, py, zz=None):
            lon = (x + px / EXT) / n * 360 - 180
            lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / EXT) / n))))
            return to_m(lon, lat)
        g = transform(tf, shape(f['geometry']))
        if not g.is_valid: g = g.buffer(0)
        nm = (f['properties'] or {}).get('name') or ('sem-nome-%d-%d' % (x, y))
        porNome.setdefault(nm, []).append(g)

itens, caminhos, stats = [], [], {'pracas': 0}
def add(tp, x, y, ang=0.0):
    lon, lat = to_ll(x, y)
    itens.append(struct.pack('<iiBB', round(lon * 1e6), round(lat * 1e6), tp, int(round((ang % (2 * math.pi)) / (2 * math.pi) * 256)) % 256))

def ao_longo(ring, passo, desloc=0.0):
    L = ring.length; s = desloc
    while s < L:
        p = ring.interpolate(s); q = ring.interpolate(min(L, s + 0.5))
        yield p, math.atan2(q.y - p.y, q.x - p.x); s += passo

for nm, gs in porNome.items():
    u = unary_union(gs).buffer(0.3).buffer(-0.3)   # junta pedaços cortados nas bordas dos tiles
    polys = [u] if u.geom_type == 'Polygon' else list(getattr(u, 'geoms', []))
    for P in polys:
        A = P.area
        if A < 300 or A > 60000: continue
        if any(k in nm.lower() for k in ('ciclovia', 'canteiro central', 'rotat')): continue
        # muito comprido e fino (canteiro de avenida): pula
        if A / (P.length ** 2) < 0.025: continue
        stats["pracas"] += 1; stats.setdefault("nomes", []).append((nm, round(A), [round(v, 5) for v in to_ll(P.representative_point().x, P.representative_point().y)]))
        praca = 'praça' in nm.lower() or 'praca' in nm.lower() or nm.startswith('sem-nome')
        borda = P.buffer(-2.2)
        if borda.is_empty: continue
        anel = (borda if borda.geom_type == 'Polygon' else max(borda.geoms, key=lambda g: g.area)).exterior
        for p, a in ao_longo(anel, 24.0): add(1, p.x, p.y, a)                       # postes
        dentro = P.buffer(-4.2)
        if not dentro.is_empty:
            an2 = (dentro if dentro.geom_type == 'Polygon' else max(dentro.geoms, key=lambda g: g.area)).exterior
            k = 0
            for p, a in ao_longo(an2, 16.0, 6.0):                                      # bancos virados para dentro
                add(0 if k % 4 else 5, p.x, p.y, a + math.pi); k += 1
        c = P.representative_point()
        if praca and A >= 1200:
            add(3, c.x, c.y)                                                          # fonte no centro
            # caminhos: do centro até 4 pontos da borda (cruz alinhada ao retângulo mínimo)
            mrr = P.minimum_rotated_rectangle.exterior.coords
            for i in range(4):
                mx, my = (mrr[i][0] + mrr[i + 1][0]) / 2, (mrr[i][1] + mrr[i + 1][1]) / 2
                ln = LineString([(c.x, c.y), (mx, my)]).intersection(P.buffer(-0.5))
                if ln.is_empty or ln.length < 6: continue
                caminhos.append(transform(lambda X, Y, zz=None: to_ll(X, Y), ln))
        # canteiros em grade (até 6), longe do centro e da borda
        nC = 0
        mi = P.buffer(-7)
        if not mi.is_empty:
            bx = mi.bounds; passo = max(14.0, math.sqrt(A) / 3.2)
            yy = bx[1] + passo / 2
            while yy < bx[3] and nC < 6:
                xx = bx[0] + passo / 2
                while xx < bx[2] and nC < 6:
                    pt = Point(xx, yy)
                    if mi.contains(pt) and pt.distance(c) > 7: add(2, xx, yy, (xx * 7 + yy) % 6.28); nC += 1
                    xx += passo
                yy += passo
        if praca and A >= 2500:                                                       # parquinho
            alvo = P.buffer(-9)
            if not alvo.is_empty:
                for ang in range(0, 360, 45):
                    q = Point(c.x + 14 * math.cos(math.radians(ang)), c.y + 14 * math.sin(math.radians(ang)))
                    if alvo.contains(q): add(4, q.x, q.y, math.radians(ang)); break

b = struct.pack('<I', len(itens)) + b''.join(itens)
open('data/pracas/itens.bin.gz', 'wb').write(gzip.compress(b, 9, mtime=0))
fc = {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {}, 'geometry': {'type': g.geom_type, 'coordinates': json.loads(json.dumps(mapping(g)['coordinates']))}} for g in caminhos]}
def arred(o):
    if isinstance(o, float): return round(o, 6)
    if isinstance(o, (list, tuple)): return [arred(v) for v in o]
    if isinstance(o, dict): return {k: arred(v) for k, v in o.items()}
    return o
open('data/pracas/caminhos.json.gz', 'wb').write(gzip.compress(json.dumps(arred(fc), separators=(',', ':')).encode(), 9, mtime=0))
import collections
cnt = collections.Counter(struct.unpack('<iiBB', i)[2] for i in itens)
print(sorted(stats.get('nomes', []), key=lambda t: -t[1])[:40]); print('praças', stats['pracas'], 'itens', len(itens), dict(cnt), 'caminhos', len(caminhos))
