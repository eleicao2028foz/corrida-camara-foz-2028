"""Postos 3D: gera data/postos/postos.json.gz a partir de data/postos/postos_lista.csv
   (postos amenity=fuel do OpenStreetMap, lado brasileiro de Foz, já sem duplicados; --exportar refaz a lista a partir do
   recorte do OSM em /workspace/postos-osm/fuel_osm.json, que veio dos blocos .osm baixados em 04/12/2026).
   - Para cada posto: lote retangular alinhado com a via mais próxima (frente virada para a rua), tamanho do contorno do OSM
     (limitado) ou 34 x 26 m quando só há o ponto; o lote é empurrado/encolhido para não pisar em via.
   - Se o lote cai em prédio grande ou em mercado: só o totem. Senão, os prédios genéricos embaixo somem.
   - Tira das células de data/modelos/celulas as instâncias de modelo (árvores etc.) que caem dentro dos lotes novos.
   Rode da pasta mapa-onibus: python3 data/gen_postos.py [--exportar]"""
import csv, json, gzip, math, struct, os, io, sys, re
from shapely.geometry import shape, Point, Polygon, LineString, MultiLineString
from shapely.ops import unary_union, transform, nearest_points
from shapely.strtree import STRtree
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile as mvt

LISTA = 'data/postos/postos_lista.csv'
FONTE = '/workspace/postos-osm/fuel_osm.json'
LAT0 = -25.53; MX = 111320 * math.cos(math.radians(LAT0)); MY = 110574
CLS_W = {'estrutural': 6, 'arterial': 5, 'especial': 4, 'conectora': 3.5, 'coletora': 3, 'binario': 3, 'local': 1.5}
def ll2m(lon, lat, o): return ((lon - o[0]) * MX, (lat - o[1]) * MY)
def m2ll(x, y, o): return (o[0] + x / MX, o[1] + y / MY)

def rede_de(t):
    def f(s):
        s = (s or '').lower()
        if 'petrobr' in s or re.search(r'(^|[^a-z])br([^a-z]|$)', s): return 'p'
        if 'ipiranga' in s or 'texaco' in s: return 'i'
        if 'shell' in s or 'raizen' in s or 'raízen' in s: return 's'
        if re.search(r'(^|[^a-z])ale([^a-z]|$)', s): return 'a'
        return ''
    return f(t.get('brand')) or f(t.get('name')) or f(t.get('operator')) or 'b'

def no_brasil(lon, lat): return lon > -54.595 and lat > -25.59 and lon < -54.30   # recorte: margem direita do Paraná e norte do Iguaçu

if '--exportar' in sys.argv or not os.path.exists(LISTA):
    brutos = []
    for p in json.load(open(FONTE, encoding='utf-8')):
        if not no_brasil(p['lon'], p['lat']): continue
        t = p['tags']; area = 0
        if p['poly']:
            q = Polygon([ll2m(x, y, (p['lon'], p['lat'])) for x, y in p['poly']]).buffer(0); area = q.area
        brutos.append({'id': p['id'], 'nome': (t.get('name') or '').strip(), 'rede': rede_de(t), 'lon': p['lon'], 'lat': p['lat'], 'area': area, 'poly': p['poly']})
    # tira duplicados (nó + polígono do mesmo posto): menos de 45 m
    brutos.sort(key=lambda b: -b['area'])
    manter = []
    for b in brutos:
        dup = next((m for m in manter if math.hypot((m['lon'] - b['lon']) * MX, (m['lat'] - b['lat']) * MY) < 45), None)
        if dup:
            if not dup['nome'] and b['nome']: dup['nome'] = b['nome']
            if dup['rede'] == 'b' and b['rede'] != 'b': dup['rede'] = b['rede']
            continue
        manter.append(b)
    with open(LISTA, 'w', newline='', encoding='utf-8') as fo:
        w = csv.writer(fo); w.writerow(['id', 'nome', 'rede', 'lon', 'lat', 'area_m2', 'contorno'])
        for b in sorted(manter, key=lambda b: (b['lon'], b['lat'])):
            w.writerow([b['id'], b['nome'], b['rede'], round(b['lon'], 6), round(b['lat'], 6), round(b['area']),
                        ' '.join(f'{x:.6f},{y:.6f}' for x, y in (b['poly'] or [])[:-1])])
lista = list(csv.DictReader(open(LISTA, encoding='utf-8')))
merc = json.load(gzip.open('data/mercados/mercados.json.gz'))
farm = json.load(gzip.open('data/farmacias/farmacias.json.gz'))

r = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
Z = 15; N = 2 ** Z; EXT = 8192
need = set()
for m in lista:
    lon, lat = float(m['lon']), float(m['lat'])
    x = (lon + 180) / 360 * N; y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
    need |= {(int(x) + dx, int(y) + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
blds, roads = {}, []
for (x, y) in need:
    d = r.get(Z, x, y)
    if not d: continue
    t = mvt.decode(gzip.decompress(d), default_options={'y_coord_down': True})
    def tf(px, py, zz=None, x=x, y=y):
        return ((x + px / EXT) / N * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / EXT) / N)))))
    for f in t.get('buildings', {}).get('features', []):
        blds.setdefault(f.get('id'), []).append(transform(tf, shape(f['geometry'])))
    for f in t.get('roads', {}).get('features', []):
        roads.append((transform(tf, shape(f['geometry'])), CLS_W.get(f['properties'].get('cls'), 1.5)))
bid = list(blds); bgeo = [unary_union(blds[i]).buffer(0) for i in bid]
btree = STRtree(bgeo)
rgeo = [g for g, _ in roads]; rtree = STRtree(rgeo)
mpoly = [Polygon([m2ll(x, y, it['c']) for x, y in it['ring']]) for it in merc['itens'] if 'ring' in it]
# lotes de farmácia já desenhadas (prédio no lote ou complexo FARMAIS de rua/posto) para não sobrepor
fpts = [Point(s[0], s[1]) for s in farm['s'] if s[7] == 0] + [Point(*it['c']) for it in farm['farmais'] if it['t'] != 'merc']
def _rect0(lon, lat, ang, W, D):   # retângulo da farmácia/FARMAIS em lon/lat (ang = direção da fachada)
    a = math.radians(ang); nx, ny = math.cos(a), math.sin(a); ex, ey = -ny, nx
    return Polygon([m2ll(ex * i * W / 2 + nx * j * D / 2, ey * i * W / 2 + ny * j * D / 2, (lon, lat)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
frects = [_rect0(s[0], s[1], s[2], s[3] + 1, s[4] + 1) for s in farm['s'] if s[7] == 0] +          [_rect0(it['c'][0], it['c'][1], it['a'], 20, 17) if it['t'] == 'rua' else _rect0(it['c'][0], it['c'][1], it['a'], 34, 24) for it in farm['farmais'] if it['t'] != 'merc']
ftree = STRtree(frects)

def rect_ll(cx, cy, ex, ey, nx, ny, W, D, o):
    pts = [(cx + ex * a * W / 2 + nx * b * D / 2, cy + ey * a * W / 2 + ny * b * D / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return Polygon([m2ll(x, y, o) for x, y in pts])

NOMES_SEM = re.compile(r'^(auto\s+)?posto\s+', re.I)
S, esconder, novos, relat, nomes = [], set(), [], [], {}
for m in lista:
    lon, lat = float(m['lon']), float(m['lat']); o = (lon, lat)
    poly = [ll2m(*map(float, p.split(',')), o) for p in m['contorno'].split()] if m['contorno'] else None
    # via mais próxima (peso pela classe): define a frente
    near = [(rgeo[i], roads[i][1]) for i in rtree.query(Point(lon, lat).buffer(90 / MX))]
    near_m = [(transform(lambda x, y, z=None: ll2m(x, y, o), g), w) for g, w in near]
    c0 = Point(0, 0); best = None
    for g, w in near_m:
        d = g.distance(c0); sc = d - 3 * w
        if best is None or sc < best[0]: best = (sc, g, w, d)
    if best:
        g, w, d = best[1], best[2], best[3]
        s = g.project(c0); a = g.interpolate(max(0, s - 3)); b = g.interpolate(min(g.length, s + 3))
        tx, ty = b.x - a.x, b.y - a.y; tl = math.hypot(tx, ty) or 1; ex, ey = tx / tl, ty / tl
        p = nearest_points(g, c0)[0]; nx, ny = ey * -1, ex   # perpendicular à via
        if (p.x * nx + p.y * ny) < 0: nx, ny = -nx, -ny      # aponta para a via
        ex, ey = ny, -nx                                      # ao longo da via, com (ey,-ex) = n
    else: ex, ey, nx, ny, w = 1, 0, 0, -1, 1.5
    if poly:
        ss = [x * ex + y * ey for x, y in poly]; tt = [x * nx + y * ny for x, y in poly]
        W = min(max(max(ss) - min(ss), 26), 54); D = min(max(max(tt) - min(tt), 20), 34)
        cs, ct = (max(ss) + min(ss)) / 2, (max(tt) + min(tt)) / 2
    else: W, D, cs, ct = 34, 26, 0, 0
    cx, cy = ex * cs + nx * ct, ey * cs + ny * ct
    zonas = [g.buffer(w + 2.2) for g, w in near_m]
    zonas += [transform(lambda x, y, z=None: ll2m(x, y, o), frects[k2]).buffer(1.0) for k2 in ftree.query(Point(lon, lat).buffer(80 / MX))]   # não pisa em farmácia já desenhada
    vias = unary_union(zonas) if zonas else None
    def rect(cx, cy, W, D): return Polygon([(cx + ex * a * W / 2 + nx * b * D / 2, cy + ey * a * W / 2 + ny * b * D / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
    def sobra(cx, cy, W, D):
        R = rect(cx, cy, W, D); return vias.intersection(R).area / R.area if vias is not None else 0
    W0, D0, cx0, cy0 = W, D, cx, cy
    if sobra(cx, cy, W, D) >= 0.01:                # procura o melhor lote que não pise em via (empurra para trás/lado, encolhe)
        melhor = None
        for se in (0, -3, 3, -6, 6, -9, 9, -12, 12):
            for sn in range(0, 21, 2):
                if poly and sn > 6: continue
                for dd in (0, 2, 4, 6, 8, 10, 14):
                    for ww in (0, 4, 8, 12):
                        D1, W1 = max(16, D0 - dd), max(20, W0 - ww)
                        if (D1, W1) != (D0 - dd, W0 - ww) and (dd, ww) != (14, 12): pass
                        bx, by = cx0 - nx * D0 / 2 - nx * sn + ex * se, cy0 - ny * D0 / 2 - ny * sn + ey * se
                        cx1, cy1 = bx + nx * D1 / 2, by + ny * D1 / 2
                        sc = sobra(cx1, cy1, W1, D1) * 12 + (1 - W1 * D1 / (W0 * D0)) * 0.7 + 0.01 * (abs(se) + sn)
                        if melhor is None or sc < melhor[0]: melhor = (sc, cx1, cy1, W1, D1)
        _, cx, cy, W, D = melhor
    rest = round(sobra(cx, cy, W, D), 3)
    lonc, latc = m2ll(cx, cy, o)
    P = rect_ll(cx, cy, ex, ey, nx, ny, W, D, o)
    ang = round(math.degrees(math.atan2(ny, nx)))
    # prédio grande ou mercado no lote: só totem
    modo = 0
    grandes = [bgeo[k2] for k2 in btree.query(P) if bgeo[k2].area * MX * MY > 1500 and bgeo[k2].intersection(P).area / P.area > 0.3]
    if grandes or any(mp.intersection(P).area / P.area > 0.3 for mp in mpoly): modo = 1
    perto_farm = any(P.distance(fp) < 12 / MX for fp in fpts)
    if modo == 0:
        novos.append(P)
        for k2 in btree.query(P.buffer(1.0 / MX)):
            g = bgeo[k2]
            if g.area > 0 and (g.intersection(P).area / g.area >= 0.3 or P.contains(g.centroid)): esconder.add(int(bid[k2]))
    nome = NOMES_SEM.sub('', m['nome']).strip() if m['nome'] else ''
    chave = nome if m['rede'] == 'b' else ''
    if chave not in nomes: nomes[chave] = len(nomes)
    # [lon, lat, ângulo da fachada, largura, fundo, índice do nome (só bandeira branca), rede, modo (0 completo, 1 totem), sobra na via]
    S.append([round(lonc, 6), round(latc, 6), ang, round(W), round(D), nomes[chave], m['rede'], modo])
    relat.append((m['id'], m['nome'], m['rede'], round(W), round(D), 'totem' if modo else 'completo', rest, 'perto de farmácia' if perto_farm else '', round(best[3]) if best else -1))

out = {'v': 1, 'nomes': list(nomes), 's': S, 'esconder': sorted(esconder)}
raw = json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode()
buf = io.BytesIO()
with gzip.GzipFile(fileobj=buf, mode='wb', mtime=0, compresslevel=9) as z: z.write(raw)
open('data/postos/postos.json.gz', 'wb').write(buf.getvalue())
print('postos', len(S), 'totens', sum(1 for s in S if s[7]), 'esconder', len(esconder), 'bytes', len(buf.getvalue()))

ANCHOR = tuple(json.load(open('data/modelos/indice.json'))['anchor'])
EARTH_C = 2 * math.pi * 6371008.8
def mercxy(lon, lat): return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
AX, AY = mercxy(*ANCHOR); UNIT = 1 / EARTH_C / math.cos(math.radians(ANCHOR[1]))
def to_local(lon, lat): x, y = mercxy(lon, lat); return (x - AX) / UNIT, -(y - AY) / UNIT
locais = [transform(lambda x, y, z=None: to_local(x, y), g).buffer(1.0) for g in novos]
ltree = STRtree(locais); tirados = 0
for k in sorted({f'{math.floor(x * 100)},{math.floor(y * 100)}' for g in novos for x, y in g.exterior.coords}):
    fn = f'data/modelos/celulas/{k}.bin.gz'
    if not os.path.exists(fn): continue
    b = gzip.decompress(open(fn, 'rb').read()); keep = bytearray()
    for i in range(len(b) // 20):
        x, y = struct.unpack_from('<ff', b, i * 20)
        if any(locais[j].contains(Point(x, y)) for j in ltree.query(Point(x, y))): continue
        keep += b[i * 20:(i + 1) * 20]
    if len(keep) != len(b):
        tirados += (len(b) - len(keep)) // 20
        bb = io.BytesIO()
        with gzip.GzipFile(fileobj=bb, mode='wb', mtime=0, compresslevel=9) as z: z.write(bytes(keep))
        open(fn, 'wb').write(bb.getvalue())
print('instancias de modelo tiradas', tirados)
with open('data/postos/relatorio.csv', 'w', newline='', encoding='utf-8') as fo:
    w = csv.writer(fo); w.writerow(['id', 'nome', 'rede', 'W', 'D', 'como', 'sobra_na_via', 'obs', 'dist_via_m'])
    for row in relat: w.writerow(row)
