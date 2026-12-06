"""Farmácias 3D: gera data/farmacias/farmacias.json.gz a partir de data/farmacias/farmacias_lista.csv
   (exportada do mapa FARMAIS, /workspace/farmacias-mapa: farmácias com coordenada conferida, já com o centro do
   lote virado para a rua e a direção da fachada) e de data/mercados/mercados.json.gz (lojas FARMAIS dentro de mercado).
   - FARMAIS dentro de mercado: guarda o nome do mercado e em que ponto da fachada fica o anexo (o JS monta o
     complexo encostado na fachada do mercado, com letreiro no telhado e totem).
   - FARMAIS de rua / posto: lote próprio, prédios genéricos embaixo somem.
   - Demais farmácias: prédio pequeno no lote (tamanho por rede). Se o lote cai dentro de prédio grande ou de mercado,
     fica só o totem com a cruz e o nome.
   - Tira das células de data/modelos/celulas as instâncias de modelo que caem dentro dos prédios novos.
   Rode da pasta mapa-onibus: python3 data/gen_farmacias.py [--exportar]  (--exportar refaz a lista a partir do mapa FARMAIS)"""
import csv, json, gzip, math, struct, os, io, sys
from shapely.geometry import shape, Point, Polygon
from shapely.ops import unary_union, transform
from shapely.strtree import STRtree
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile as mvt

LISTA = 'data/farmacias/farmacias_lista.csv'
FONTE = '/workspace/farmacias-mapa/publish/data/farmacias.json'
LAT0 = -25.53; MX = 111320 * math.cos(math.radians(LAT0)); MY = 110574
DIM = {'coperfarma': (13, 12), 'preco_justo': (12, 11), 'mini_preco': (12, 11), 'nissei': (14, 12), 'droga_raia': (16, 13),
       'drogasil': (16, 13), 'panvel': (15, 12), 'sao_joao': (14, 12), 'brava': (13, 11), 'preco_popular': (14, 12),
       'ultra_popular': (12, 11)}
IND = {'independente_1': (8, 10), 'independente_2': (9, 9), 'independente_3': (7, 9), 'modelo': (8, 10)}
HOST = {'farmais-muffato-jk': 'Max Atacadista JK', 'farmais-consalter': 'Supermercado Consalter'}   # Max JK = Av. JK, 2404 (grupo Muffato)

if '--exportar' in sys.argv or not os.path.exists(LISTA):
    src = json.load(open(FONTE, encoding='utf-8'))
    with open(LISTA, 'w', newline='', encoding='utf-8') as fo:
        w = csv.writer(fo); w.writerow(['id', 'nome', 'rede', 'modelo', 'endereco', 'lon', 'lat', 'frente_lon', 'frente_lat', 'escala', 'n_entradas'])
        for s in src['sites']:
            e = s['entradas'][0]
            w.writerow([s['id'], s['titulo'], s.get('rede') or '', s['model'], e.get('endereco', ''), s['lon'], s['lat'],
                        s['front'][0], s['front'][1], s.get('scale', 1), len(s['entradas'])])
lista = list(csv.DictReader(open(LISTA, encoding='utf-8')))
merc = json.load(gzip.open('data/mercados/mercados.json.gz'))
mloja = {it['n']: it for it in merc['itens']}

def ll2m(lon, lat, o): return ((lon - o[0]) * MX, (lat - o[1]) * MY)
def m2ll(x, y, o): return (o[0] + x / MX, o[1] + y / MY)

# ---- prédios do tiles-usuario (z15) ----
r = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
Z = 15; N = 2 ** Z; EXT = 8192
need = set()
for m in lista:
    lon, lat = float(m['lon']), float(m['lat'])
    x = (lon + 180) / 360 * N; y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N
    need |= {(int(x) + dx, int(y) + dy) for dx in (-1, 0, 1) for dy in (-1, 0, 1)}
blds = {}
for (x, y) in need:
    d = r.get(Z, x, y)
    if not d: continue
    t = mvt.decode(gzip.decompress(d), default_options={'y_coord_down': True})
    def tf(px, py, zz=None, x=x, y=y):
        return ((x + px / EXT) / N * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / EXT) / N)))))
    for f in t.get('buildings', {}).get('features', []):
        blds.setdefault(f.get('id'), []).append(transform(tf, shape(f['geometry'])))
bid = list(blds); bgeo = [unary_union(blds[i]).buffer(0) for i in bid]
btree = STRtree(bgeo)
# contornos das lojas de mercado (em lon/lat)
mpoly = []
for it in merc['itens']:
    if 'ring' in it: mpoly.append(Polygon([m2ll(x, y, it['c']) for x, y in it['ring']]))

def rect_ll(cx, cy, nx, ny, W, D, o):   # retângulo centrado em (cx,cy) m, normal da fachada (nx,ny)
    ex, ey = -ny, nx
    pts = [(cx + ex * a * W / 2 + nx * b * D / 2, cy + ey * a * W / 2 + ny * b * D / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return Polygon([m2ll(x, y, o) for x, y in pts])

F, S, esconder, novos, relat = [], [], set(), [], []
nomes = {}
for m in lista:
    lon, lat, fl, fa = float(m['lon']), float(m['lat']), float(m['frente_lon']), float(m['frente_lat'])
    o = (lon, lat); fx, fy = ll2m(fl, fa, o); dd = math.hypot(fx, fy) or 1; nx, ny = fx / dd, fy / dd
    ang = round(math.degrees(math.atan2(ny, nx)))           # direção da fachada (0 = leste, 90 = norte)
    mod = m['modelo']; sc = float(m['escala'] or 1)
    if mod.startswith('farmais'):
        it = {'id': m['id'], 'n': m['nome'], 'c': [round(lon, 7), round(lat, 7)], 'a': ang, 't': mod.split('_')[1]}
        host = HOST.get(m['id'])
        if host and host in mloja:
            hm = mloja[host]; R = hm['ring']; f = hm['f']; a, b = R[f], R[(f + 1) % len(R)]
            L = math.dist(a, b); ex, ey = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            px, py = ll2m(lon, lat, hm['c']); s = (px - a[0]) * ex + (py - a[1]) * ey
            WA = 18.0
            sa = 1.0   # no canto da fachada oposto ao outdoor do mercado (que fica no lado L), fora do letreiro central
            it.update({'t': 'merc', 'm': host, 'sa': round(sa, 1), 'wa': WA, 'hc': hm['c'], 'hf': [a, b], 'h': hm['h'], 'dv': hm.get('dv') or 30})
            relat.append((m['id'], 'complexo no mercado ' + host, round(s, 1), round(L, 1)))
        else:
            W, D = (16, 13) if it['t'] == 'rua' else (30, 20)
            P = rect_ll(0, 0, nx, ny, W, D, o)
            novos.append(P)
            for k in btree.query(P.buffer(1.5 / MX)):
                g = bgeo[k]
                if g.area > 0 and (g.intersection(P).area / g.area >= 0.25 or P.contains(g.centroid)): esconder.add(int(bid[k]))
            relat.append((m['id'], 'lote próprio ' + it['t'], W, D))
        F.append(it); continue
    rede = m['rede'] or ''
    W, D = DIM.get(rede, IND.get(mod, (8, 10)))
    W, D = W * sc, D * sc
    padD = D + (5 if rede in DIM else 0)
    P = rect_ll(0, 0, nx, ny, W, D, o)
    # dentro de mercado ou de prédio grande: só totem na frente do lote
    modo = 0
    if any(mp.intersection(P).area / P.area > 0.3 for mp in mpoly): modo = 1
    else:
        grandes = [bgeo[k] for k in btree.query(P) if bgeo[k].area * MX * MY > 1500 and bgeo[k].intersection(P).area / P.area > 0.3]
        if grandes: modo = 1
    if modo == 0:
        novos.append(P)
        for k in btree.query(P.buffer(1.0 / MX)):
            g = bgeo[k]
            if g.area > 0 and (g.intersection(P).area / g.area >= 0.3 or P.contains(g.centroid)): esconder.add(int(bid[k]))
    nome = m['nome'].strip()
    if nome not in nomes: nomes[nome] = len(nomes)
    # [lon, lat, ângulo da fachada, largura, fundo, índice do nome, rede, modo(0 prédio, 1 totem), recuo da fachada até a frente do lote]
    S.append([round(lon, 6), round(lat, 6), ang, round(W, 1), round(D, 1), nomes[nome], rede, modo, round(max(0, dd - D / 2), 1)])
    relat.append((m['id'], 'totem' if modo else 'prédio', W, D))

out = {'v': 1, 'farmais': F, 'nomes': list(nomes), 's': S, 'esconder': sorted(esconder)}
raw = json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode()
buf = io.BytesIO()
with gzip.GzipFile(fileobj=buf, mode='wb', mtime=0, compresslevel=9) as z: z.write(raw)
open('data/farmacias/farmacias.json.gz', 'wb').write(buf.getvalue())
print('farmais', len(F), 'outras', len(S), 'totens', sum(1 for s in S if s[7]), 'esconder', len(esconder), 'bytes', len(buf.getvalue()))

# ---- células dos modelos: tira instâncias dentro dos prédios novos ----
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
with open('data/farmacias/relatorio.csv', 'w', newline='', encoding='utf-8') as fo:
    w = csv.writer(fo); w.writerow(['id', 'como', 'a', 'b'])
    for row in relat: w.writerow(row)
