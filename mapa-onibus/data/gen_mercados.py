"""Mercados 3D: gera data/mercados/mercados.json.gz a partir de
   data/mercados/mercados_lista.csv (nome, rede, endereço, coordenadas, classe, fonte) e
   data/mercados/contornos.geojson (contorno de cada loja: OSM > Open Buildings > estimado por satélite).
   - Ajusta cada contorno ao metro, triangula o telhado, escolhe a fachada (lado virado para a via mais
     importante e para o ponto do endereço), um estacionamento na frente quando cabe, e a posição do totem.
   - Lista os prédios genéricos (ids Open Buildings do tiles-usuario.pmtiles) que ficam embaixo, para o JS
     tirar os blocos extrudados (sem prédio dobrado).
   - Tira das células de data/modelos/celulas as instâncias de modelo que caem dentro das lojas.
   Rode da pasta mapa-onibus: python3 data/gen_mercados.py"""
import csv, json, gzip, math, struct, os, io
import shapely
from shapely.geometry import shape, Point, Polygon, LineString, box
from shapely.ops import unary_union, transform
from shapely.strtree import STRtree
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile as mvt

LAT0 = -25.53; MX = 111320 * math.cos(math.radians(LAT0)); MY = 110574
def ll2m(lon, lat, o): return ((lon - o[0]) * MX, (lat - o[1]) * MY)

REDES = {  # chave curta usada no JS (cores/placa)
    'Muffato': 'muf', 'Max Atacadista': 'max', 'Superdia': 'sdia', 'Ítalo': 'ita', 'Consalter': 'cons',
    'Atacadão': 'atac', 'Assaí': 'assai', 'Portí': 'porti', 'Destro': 'destro', 'Amigão': 'amigao'}
PLACA = {'muf': 'SUPER MUFFATO', 'max': 'MAX ATACADISTA', 'sdia': 'SUPERDIA ATACADO', 'ita': 'ÍTALO SUPERMERCADOS',
         'cons': 'CONSALTER', 'atac': 'ATACADÃO', 'assai': 'ASSAÍ ATACADISTA', 'porti': 'PORTÍ ATACADISTA',
         'destro': 'DESTRO MACROATACADO', 'amigao': 'AMIGÃO SUPERMERCADOS'}
# fachada conferida na imagem de satélite (quando a regra automática erra): direção da frente
FRENTE = {'Ítalo Supermercados Jd. Petrópolis': (-1, 0)}   # oeste, estacionamento para a avenida
OUTDOOR = {'muf': ('SUPER', 'MUFFATO'), 'max': ('MAX', 'ATACADISTA'), 'sdia': ('SUPERDIA', 'ATACADO'), 'ita': ('ÍTALO', 'SUPERMERCADOS'),
           'cons': ('SUPERMERCADO', 'CONSALTER'), 'atac': ('', 'ATACADÃO'), 'assai': ('ASSAÍ', 'ATACADISTA'), 'porti': ('PORTÍ', 'ATACADISTA'),
           'destro': ('DESTRO', 'MACROATACADO'), 'amigao': ('AMIGÃO', 'SUPERMERCADOS')}
def outdoor(rede, nome):
    if rede in OUTDOOR: return list(OUTDOOR[rede])
    n = nome.strip(); low = n.lower()
    for suf in (' supermercado', ' supermercados', ' mercado'):
        if low.endswith(suf): return [suf.strip().upper().replace('SUPERMERCADOS', 'SUPERMERCADO'), n[:-len(suf)].upper()]
    for pre in ('mini mercado ', 'supermercado ', 'superercado ', 'mercado '):
        if low.startswith(pre): return [pre.strip().upper().replace('SUPERERCADO', 'SUPERMERCADO'), n[len(pre):].upper()]
    return ['MERCADO', n.upper()]
CLS_W = {'estrutural': 6, 'arterial': 5, 'especial': 4, 'conectora': 3.5, 'coletora': 3, 'binario': 3, 'local': 1.5}

lista = list(csv.DictReader(open('data/mercados/mercados_lista.csv', encoding='utf-8')))
cont = {f['properties']['nome']: f for f in json.load(open('data/mercados/contornos.geojson', encoding='utf-8'))['features']}

# ---- prédios (Open Buildings) e vias do tiles-usuario em z15 perto das lojas ----
r = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
Z = 15; N = 2 ** Z; EXT = 8192   # extent dos tiles do tiles-usuario.pmtiles (conferido: 8192, não 4096)
def tiles_perto(lon, lat):
    x = (lon + 180) / 360 * N; y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
    return {(int(x) + dx, int(y) + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
need = set()
for m in lista: need |= tiles_perto(float(m['lon']), float(m['lat']))
blds, roads = {}, []
for (x, y) in need:
    d = r.get(Z, x, y)
    if not d: continue
    t = mvt.decode(gzip.decompress(d), default_options={'y_coord_down': True})
    def tf(px, py, zz=None, x=x, y=y):
        return ((x + px / EXT) / N * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / EXT) / N)))))
    for f in t.get('buildings', {}).get('features', []):
        g = transform(tf, shape(f['geometry']))
        blds.setdefault(f.get('id'), []).append(g)
    for f in t.get('roads', {}).get('features', []):
        roads.append((transform(tf, shape(f['geometry'])), CLS_W.get(f['properties'].get('cls'), 1.5)))
bid = list(blds); bgeo = [unary_union(blds[i]).buffer(0) for i in bid]
btree = STRtree(bgeo)
rgeo = [g for g, _ in roads]; rtree = STRtree(rgeo)

def to_m(g, o): return transform(lambda x, y, z=None: ll2m(x, y, o), g)

itens, esconder, relat = [], set(), []
lojas_ll = []
for m in lista:
    nome = m['nome']; rede = REDES.get(m['rede'], 'ind'); cl = m['classe']
    lon, lat = float(m['lon']), float(m['lat'])
    f = cont.get(nome); geom = shape(f['geometry']) if f and f['geometry'] else None
    placa = PLACA.get(rede, nome.upper())
    if geom is None and cl != 'shopping':
        relat.append((nome, m['rede'], cl, 0, 'não colocado: sem contorno de prédio no endereço')); continue
    if geom is None:   # dentro de shopping: só totem no ponto
        itens.append({'n': nome, 'r': rede, 'p': placa, 'o': outdoor(rede, nome), 'cl': 's', 'c': [round(lon, 6), round(lat, 6)]})
        relat.append((nome, m['rede'], cl, 0, 'só totem (dentro do shopping)')); continue
    lojas_ll.append(geom)
    o = (geom.centroid.x, geom.centroid.y)
    P = to_m(geom, o).simplify(0.6).buffer(0)
    if P.geom_type != 'Polygon': P = max(P.geoms, key=lambda g: g.area)
    P = shapely.geometry.polygon.orient(Polygon(P.exterior), 1.0)   # anti-horário
    A = P.area
    h = 10.5 if A >= 3000 else 8.5 if A >= 1500 else 6.2 if A >= 600 else 4.8
    big = A >= 1500 and cl != 'pequeno' or A >= 2500
    ring = list(P.exterior.coords)[:-1]
    # telhado: triângulos (Delaunay restrito) com índice dos vértices do anel
    tris = []
    key = {(round(x, 3), round(y, 3)): i for i, (x, y) in enumerate(ring)}
    for t in shapely.constrained_delaunay_triangles(P).geoms:
        cs = list(t.exterior.coords)[:3]
        try: tris += [key[(round(x, 3), round(y, 3))] for x, y in cs]
        except KeyError: pass
    # vias em metros (locais)
    near = [rgeo[i] for i in rtree.query(geom.buffer(0.0018))]
    near_w = [roads[i][1] for i in rtree.query(geom.buffer(0.0018))]
    near_m = [to_m(g, o) for g in near]
    pa = ll2m(lon, lat, o)   # ponto do endereço
    best = None
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]
        L = math.dist(a, b)
        if L < (8 if big else 3): continue
        ex, ey = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        nx, ny = ey, -ex                       # normal para fora (anel anti-horário)
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        ray = LineString([(mx + nx * 0.5, my + ny * 0.5), (mx + nx * 160, my + ny * 160)])
        dist, w = 999, 1
        for g, wt in zip(near_m, near_w):
            if g.intersects(ray):
                d = Point(mx, my).distance(g.intersection(ray))
                if d < dist or (d < dist + 15 and wt > w): dist, w = min(d, dist), max(wt, w) if d < dist + 15 else wt
        if dist > 160: dist, w = 160, 0.5
        vx, vy = pa[0] - mx, pa[1] - my; vl = math.hypot(vx, vy) or 1
        face = max(0, (vx * nx + vy * ny) / vl)
        s = w * math.sqrt(L) / (dist + 12) * (0.6 + face)
        if nome in FRENTE: s = nx * FRENTE[nome][0] + ny * FRENTE[nome][1] + 10
        if best is None or s > best[0]: best = (s, i, dist, (nx, ny), L)
    if best is None: best = (0, 0, 30, (0, -1), 10)
    _, fi, dist, (nx, ny), L = best
    a, b = ring[fi], ring[(fi + 1) % len(ring)]
    # estacionamento na frente (só lojas grandes, se couber sem bater em prédio)
    pk = None
    if big and dist > 16:
        ex, ey = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        s0, s1 = 0.06 * L, 0.94 * L
        vias = unary_union([g.buffer(5.0) for g in near_m]) if near_m else None
        dep = min(dist - 4, 48)
        while dep >= 14:
            q = [(a[0] + ex * s0 + nx * 1.5, a[1] + ey * s0 + ny * 1.5), (a[0] + ex * s1 + nx * 1.5, a[1] + ey * s1 + ny * 1.5),
                 (a[0] + ex * s1 + nx * dep, a[1] + ey * s1 + ny * dep), (a[0] + ex * s0 + nx * dep, a[1] + ey * s0 + ny * dep)]
            Q = Polygon(q)
            outros = [to_m(bgeo[k], o) for k in btree.query(transform(lambda x, y, z=None: (x / MX + o[0], y / MY + o[1]), Q))]
            bate = sum(Q.intersection(g).area for g in outros if not g.intersects(P.buffer(-1)))
            rua = vias.intersection(Q).area if vias is not None else 0
            if bate / Q.area < 0.04 and rua / Q.area < 0.01:
                pk = [[round(x, 1), round(y, 1)] for x, y in q]; break
            dep -= 4
    # totem: perto da via, no canto da frente
    td = min(max(dist - 3, 4), 14) if big else 0
    tx, ty = (a[0] * 0.15 + b[0] * 0.85) + nx * td, (a[1] * 0.15 + b[1] * 0.85) + ny * td
    itens.append({'n': nome, 'r': rede, 'p': placa, 'cl': 'g' if big else 'p', 'c': [round(o[0], 7), round(o[1], 7)], 'h': h,
                  'ring': [[round(x, 1), round(y, 1)] for x, y in ring], 'tri': tris, 'f': fi, 'pk': pk,
                  'o': outdoor(rede, nome), 'a': round(A), 'dv': round(dist)})
    # prédios genéricos embaixo
    G = geom.buffer(2 / MX)
    for k in btree.query(G):
        g = bgeo[k]
        if g.area <= 0: continue
        if g.intersection(geom).area / g.area >= 0.25 or G.contains(g.centroid): esconder.add(int(bid[k]))
    relat.append((nome, m['rede'], cl, round(A), f['properties']['fonte_contorno']))

out = {'v': 1, 'itens': itens, 'esconder': sorted(esconder)}
raw = json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode()
buf = io.BytesIO()
with gzip.GzipFile(fileobj=buf, mode='wb', mtime=0, compresslevel=9) as z: z.write(raw)
open('data/mercados/mercados.json.gz', 'wb').write(buf.getvalue())
print('mercados', len(itens), 'esconder', len(esconder), 'bytes', len(buf.getvalue()))

# ---- células dos modelos: tira instâncias dentro das lojas ----
ANCHOR = tuple(json.load(open('data/modelos/indice.json'))['anchor'])
EARTH_C = 2 * math.pi * 6371008.8
def merc(lon, lat): return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
AX, AY = merc(*ANCHOR); UNIT = 1 / EARTH_C / math.cos(math.radians(ANCHOR[1]))
def to_local(lon, lat): x, y = merc(lon, lat); return (x - AX) / UNIT, -(y - AY) / UNIT
locais = [transform(lambda x, y, z=None: to_local(x, y), g).buffer(1.0) for g in lojas_ll]
ltree = STRtree(locais)
tirados = 0
for g in lojas_ll:
    for k in {f'{math.floor(x * 100)},{math.floor(y * 100)}' for x, y in g.exterior.coords}:
        fn = f'data/modelos/celulas/{k}.bin.gz'
        if not os.path.exists(fn): continue
        b = gzip.decompress(open(fn, 'rb').read()); keep = bytearray(); n0 = len(b) // 20
        for i in range(n0):
            x, y = struct.unpack_from('<ff', b, i * 20)
            if any(locais[j].contains(Point(x, y)) for j in ltree.query(Point(x, y))): continue
            keep += b[i * 20:(i + 1) * 20]
        if len(keep) != len(b):
            tirados += (len(b) - len(keep)) // 20
            bb = io.BytesIO()
            with gzip.GzipFile(fileobj=bb, mode='wb', mtime=0, compresslevel=9) as z: z.write(bytes(keep))
            open(fn, 'wb').write(bb.getvalue())
print('instancias de modelo tiradas', tirados)
with open('data/mercados/relatorio.csv', 'w', newline='', encoding='utf-8') as fo:
    w = csv.writer(fo); w.writerow(['nome', 'rede', 'classe', 'area_m2', 'contorno'])
    for row in relat: w.writerow(row)
