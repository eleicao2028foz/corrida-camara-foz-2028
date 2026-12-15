"""Shoppings, estádio, igrejas, Câmara e condomínios fechados de Foz (js/cidade-3d.js): polígonos do OpenStreetMap em metros,
   lotes, prédios genéricos a esconder e árvores a tirar; nos condomínios, as casas viram mansões no lugar das casas do mapa.
   - Sítios grandes (como em gen_hoteis.py): âncora (lon/lat), polígonos do OSM em metros (x leste, y norte), lote = polígonos
     com folga + áreas extras, menos as vias do OSM e menos os lotes dos hotéis e dos condomínios.
   - Condomínios: polígono do OSM (landuse=residential com nome de condomínio), portaria no portão do OSM (barrier=gate) ou onde
     a rua interna cruza o muro; cada casa do PMTiles dentro do muro vira uma mansão [cx, cy, larg, prof, ang(graus), frente (0..3),
     piscina (0 sem, 1 fundos, 2 lado esq., 3 lado dir.), gramado (folga em m)], postes ao longo das ruas internas.
   Recortes do OSM em /workspace/cidade-osm/osm/*.osm (API do OSM, baixados em 15/12/2026).
   Rode da pasta mapa-onibus: python3 data/gen_cidade.py"""
import gzip, math, json, io, os, re, struct
import xml.etree.ElementTree as ET
from shapely.geometry import shape, Point, Polygon, LineString, MultiPolygon, box
from shapely.ops import unary_union, transform, polygonize, nearest_points
from shapely.geometry.polygon import orient
from shapely.affinity import rotate, translate
from shapely.prepared import prep
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile as mvt

OSM = '/workspace/cidade-osm/osm/'
MY = 110574
def mx(o): return 111320 * math.cos(math.radians(o[1]))
def m2ll(x, y, o): return (o[0] + x / mx(o), o[1] + y / MY)
def ll2m(lon, lat, o): return ((lon - o[0]) * mx(o), (lat - o[1]) * MY)
def r1(v): return round(v, 1)
def anel_m(p, s=0.25): return [[r1(x), r1(y)] for x, y in p.simplify(s).exterior.coords][:-1]

SITES = {
  'catuai': ((-54.5583, -25.5689), 'catuai.osm', {'mall': 485971273},
             [[(-210, -55), (-210, 88), (-80, 98), (100, 106), (150, 132), (210, 128), (212, -70), (120, -100), (40, -95), (-60, -70)]], 8),
  'jl': ((-54.5752, -25.5331), 'jl_estadio.osm', {'mall': 362429835}, [], 7),
  'estadio': ((-54.56882, -25.53313), 'jl_estadio.osm', {'estadio': 620645976, 'gramado': 1455953201, 'arquib': 1455953200, 'ginasio': 620650432,
             'campo': 620646102, 'tenis': 620650322}, [], 3),
  'camara': ((-54.58712, -25.54397), 'centro.osm', {'principal': 677997691, 'plenario': [677997696, 677997693, 677997687]},
             [[(12, -16), (58, -16), (58, 40), (12, 40)], [(-48, -24), (14, -24), (14, -8), (-48, -8)]], 3),
  'matriz': ((-54.58719, -25.54722), 'centro.osm', {'igreja': 306866877, 'estac': 1241184474}, [[(-50, -2), (-10, -2), (-10, -50), (-50, -50)]], 4),
  'guadalupe': ((-54.57344, -25.4974), 'guadalupe.osm', {'catedral': 547270013, 'parque': [472444287, 611287900]}, [], 8),
  'spaulo': ((-54.57699, -25.53616), 'spaulo.osm', {'igreja': 306677844}, [], 4),
}
# condomínios horizontais fechados (OSM): chave -> (tipo+id, nome no letreiro)
CONDOS = {
  'terrasalpha': ('w361348909', 'TERRAS ALPHA II'), 'arcoparis': ('w361490057', 'ARCO DE PARIS'), 'arcoroma': ('w361490065', 'ARCO DI ROMA'),
  'safira': ('r12265840', 'RESIDENCIAL SAFIRA'), 'villagio': ('r11500337', 'VILLAGIO CATARATAS'), 'aguasclaras': ('r11500500', 'AGUAS CLARAS'),
  'asanorte': ('r19260387', 'ASA NORTE'), 'conscientia': ('r19260389', 'VILLA CONSCIENTIA'), 'iguacu': ('w618388281', 'CONDOMINIO IGUACU'),
  'magestic': ('r11227288', 'MAGESTIC'), 'grandelago': ('w718451464', 'GRANDE LAGO'), 'lagoavermelha': ('w361732554', 'LAGOA VERMELHA'),
  'sanfrancisco': ('w386687514', 'VILLAGE SAN FRANCISCO'), 'moradas': ('w306295018', 'MORADAS DO PARQUE'),
}
LARG = {'primary': 14, 'primary_link': 8, 'secondary': 11, 'secondary_link': 8, 'tertiary': 9, 'tertiary_link': 7, 'residential': 8, 'unclassified': 7, 'trunk': 16, 'trunk_link': 9, 'living_street': 7}
_cache = {}
def carrega(arq):
    if arq not in _cache:
        t = ET.parse(OSM + arq).getroot()
        nodes = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in t.iter('node')}
        ntags = {n.get('id'): {x.get('k'): x.get('v') for x in n.iter('tag')} for n in t.iter('node') if n.find('tag') is not None}
        ways = {w.get('id'): w for w in t.iter('way')}
        _cache[arq] = (nodes, ways, ntags, t)
    return _cache[arq]
def poligono(arq, wid, o):
    nodes, ways, _, _ = carrega(arq); w = ways[str(wid)]
    return orient(Polygon([ll2m(*nodes[x.get('ref')], o) for x in w.iter('nd')]).buffer(0), 1.0)
def vias(arq, o, classes=LARG, folga=1.5):
    nodes, ways, _, _ = carrega(arq); out = []
    for w in ways.values():
        tg = {x.get('k'): x.get('v') for x in w.iter('tag')}
        if tg.get('highway') in classes:
            pts = [ll2m(*nodes[x.get('ref')], o) for x in w.iter('nd') if x.get('ref') in nodes]
            if len(pts) > 1: out.append((tg['highway'], tg, LineString(pts)))
    return out

# ---------- PMTiles: prédios (id -> polígono lon/lat) numa caixa ----------
RD = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
Z = 15; N = 2 ** Z; EXT = 8192
def tl(lon, lat): return (int((lon + 180) / 360 * N), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * N))
def predios(bounds):
    minx, miny, maxx, maxy = bounds; a = tl(minx, maxy); b = tl(maxx, miny); blds = {}
    for tx in range(a[0], b[0] + 1):
        for ty in range(a[1], b[1] + 1):
            d = RD.get(Z, tx, ty)
            if not d: continue
            t = mvt.decode(gzip.decompress(d), default_options={'y_coord_down': True})
            def tf(px, py, zz=None, tx=tx, ty=ty):
                return ((tx + px / EXT) / N * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (ty + py / EXT) / N)))))
            for f in t.get('buildings', {}).get('features', []):
                blds.setdefault(f.get('id'), []).append(transform(tf, shape(f['geometry'])))
    return {int(i): unary_union(gs).buffer(0) for i, gs in blds.items()}

# lotes dos hotéis (já publicados) para não sobrepor
hjs = open('js/hoteis-3d.js', encoding='utf-8').read()
HOT = unary_union([Polygon(p[0]) for p in json.loads(re.search(r'const DADOS = (\{.*?\});\n', hjs, re.S).group(1))['lotes']]).buffer(0)

# ---------- condomínios ----------
def poli_condo(cid):
    t = ET.parse(OSM + 'c_%s.osm' % cid).getroot()
    Nn = {n.get('id'): (float(n.get('lon')), float(n.get('lat'))) for n in t.iter('node')}
    W = {w.get('id'): [Nn[x.get('ref')] for x in w.iter('nd')] for w in t.iter('way')}
    rel = list(t.iter('relation'))
    if rel: P = unary_union(list(polygonize(unary_union([LineString(W[m.get('ref')]) for m in rel[0].iter('member') if m.get('type') == 'way' and m.get('role') in ('outer', '')]))))
    else: P = Polygon(list(W.values())[0])
    P = P.buffer(0)
    if P.geom_type == 'MultiPolygon': P = max(P.geoms, key=lambda g: g.area)
    return Polygon(P.exterior)
cond = {}; condll = {}; esconder = set()
for k, (cid, nome) in CONDOS.items():
    Pll = poli_condo(cid); o = (round(Pll.centroid.x, 6), round(Pll.centroid.y, 6))
    Pm = orient(transform(lambda x, y, z=None: ll2m(x, y, o), Pll), 1.0)
    arq = 'm_%s.osm' % cid; nodes, ways, ntags, _ = carrega(arq)
    V = vias(arq, o, dict(LARG, service=6))
    B = Pm.exterior
    # portão
    gate = None
    cands = []
    for nid, tg in ntags.items():
        if tg.get('barrier') in ('gate', 'lift_gate') and nid in nodes:
            p = Point(ll2m(*nodes[nid], o)); d = B.distance(p)
            if d < 8: cands.append((0 if tg.get('entrance') == 'main' else 1, d, B.interpolate(B.project(p))))
    if not cands:
        for h, tg, L in V:
            x = L.intersection(B)
            for p in ([x] if x.geom_type == 'Point' else [g for g in getattr(x, 'geoms', []) if g.geom_type == 'Point']):
                cands.append((2 if tg.get('access') == 'private' else 3, 0, p))
    cands.sort(key=lambda c: (c[0], c[1]))
    gp = cands[0][2]; s = B.project(gp); a = B.interpolate(max(0, s - 2)); b = B.interpolate(min(B.length, s + 2))
    ang = math.atan2(b.y - a.y, b.x - a.x); nx, ny = -math.sin(ang), math.cos(ang)   # normal à esquerda (anel anti-horário: para dentro)
    if not Pm.contains(Point(gp.x + nx * 3, gp.y + ny * 3)): nx, ny = -nx, -ny
    gate = [r1(gp.x), r1(gp.y), round(math.degrees(math.atan2(ny, nx)))]
    # ruas internas
    ruas = [L.intersection(Pm.buffer(-0.5)) for h, tg, L in V]
    ruas = [g for L in ruas for g in (getattr(L, 'geoms', [L])) if g.geom_type == 'LineString' and g.length > 3]
    R = unary_union([L.buffer(4.2) for L in ruas]) if ruas else Polygon()
    postes = []
    for L in ruas:
        n = int(L.length // 34)
        for i in range(n):
            p = L.interpolate((i + 0.5) * L.length / max(1, n)); q = L.interpolate(min(L.length, (i + 0.5) * L.length / max(1, n) + 1))
            an = math.atan2(q.y - p.y, q.x - p.x); side = 1 if i % 2 else -1
            postes.append([r1(p.x - math.sin(an) * 4.6 * side), r1(p.y + math.cos(an) * 4.6 * side)])
    # casas
    blds = predios(Pll.bounds); casas_raw = []
    for i, g in blds.items():
        if not Pll.contains(g.centroid): continue
        esconder.add(i)
        gm = transform(lambda x, y, z=None: ll2m(x, y, o), g)
        if gm.area < 35: continue
        mr = gm.minimum_rotated_rectangle; cs = list(mr.exterior.coords)
        e1 = math.hypot(cs[1][0] - cs[0][0], cs[1][1] - cs[0][1]); e2 = math.hypot(cs[2][0] - cs[1][0], cs[2][1] - cs[1][1])
        if e1 >= e2: w, d, an = e1, e2, math.atan2(cs[1][1] - cs[0][1], cs[1][0] - cs[0][0])
        else: w, d, an = e2, e1, math.atan2(cs[2][1] - cs[1][1], cs[2][0] - cs[1][0])
        c = mr.centroid; casas_raw.append([c.x, c.y, w, d, an])
    def rect(cx, cy, w, d, an): return rotate(translate(box(-w / 2, -d / 2, w / 2, d / 2), cx, cy), an, origin=(cx, cy), use_radians=True)
    rects = [rect(*h) for h in casas_raw]
    casas = []; piscs = []
    for idx, (cx, cy, w, d, an) in enumerate(casas_raw):
        outros = unary_union([r.buffer(2.0) for j, r in enumerate(rects) if j != idx and r.distance(rects[idx]) < 30] + piscs)
        # mansões: pegada maior (até 28 x 18 m), a maior que couber entre a rua, o muro e os vizinhos
        for kk in (1.9, 1.7, 1.5, 1.35, 1.2, 1.1, 1.0):
            w2, d2 = max(w, min(w * kk, 28)), max(d, min(d * kk, 18))
            if kk >= 1.5: w2, d2 = max(w2, 15), max(d2, 11)
            if kk == 1.0: w2, d2 = w, d
            rr = rect(cx, cy, w2, d2, an)
            if (kk == 1.0) or (Pm.buffer(-1).contains(rr) and not rr.intersects(R) and not rr.intersects(outros)): break
        w, d = w2, d2; rects[idx] = rr
        # frente: lado do retângulo mais perto da rua
        frente = 0
        if ruas:
            best = 1e9
            for sd, (ux, uy) in enumerate([(0, -1), (1, 0), (0, 1), (-1, 0)]):
                ox, oy = ux * (w / 2 + 2), uy * (d / 2 + 2); px = cx + ox * math.cos(an) - oy * math.sin(an); py = cy + ox * math.sin(an) + oy * math.cos(an)
                dd = min(L.distance(Point(px, py)) for L in ruas)
                if dd < best: best, frente = dd, sd
        # piscina atrás (oposto à frente) ou dos lados
        pisc = 0
        lados = {0: [2, 1, 3], 1: [3, 0, 2], 2: [0, 1, 3], 3: [1, 0, 2]}[frente]
        for code, sd in zip((1, 2, 3), lados):
            ux, uy = [(0, -1), (1, 0), (0, 1), (-1, 0)][sd]
            pw, pd = (min(14, w * 0.85), 5.5) if uy else (5.5, min(14, d * 0.85))
            off = (d / 2 + 1.6 + pd / 2) if uy else (w / 2 + 1.6 + pw / 2)
            ox, oy = ux * off, uy * off; px = cx + ox * math.cos(an) - oy * math.sin(an); py = cy + ox * math.sin(an) + oy * math.cos(an)
            pr = rect(px, py, pw + 2, pd + 2, an)
            if Pm.buffer(-1).contains(pr) and not pr.intersects(R) and not pr.intersects(outros):
                pisc = code; piscs.append(pr); break
        # gramado: folga em volta da casa que não invade rua nem sai do muro
        gr = 0
        for f in (6, 4.5, 3, 2):
            gg = rect(cx, cy, w + 2 * f, d + 2 * f, an)
            if Pm.contains(gg) and not gg.intersects(R): gr = f; break
        casas.append([round(cx * 2) / 2, round(cy * 2) / 2, r1(w), r1(d), round(math.degrees(an)), frente, pisc, gr])
    cond[k] = {'nome': nome, 'll': list(o), 'anel': anel_m(Pm, 0.8), 'portao': gate, 'casas': casas, 'postes': postes}
    condll[k] = Pll
    print('%-14s %3d casas  %3d piscinas  %3d postes  portão %s  muro %d m' % (k, len(casas), sum(1 for c in casas if c[6]), len(postes), gate, B.length))

# ---------- sítios grandes ----------
CONDU = unary_union(list(condll.values()))
geo = {}; lotes = {}
for k, (o, arq, polys, extras, folga) in SITES.items():
    G = {}; partes = []
    for nome, ids in polys.items():
        lst = ids if isinstance(ids, list) else [ids]
        ps = [poligono(arq, i, o) for i in lst]
        G[nome] = [anel_m(p) for p in ps]
        partes += [p.buffer(folga, join_style=2) for p in ps]
    for e in extras: partes.append(Polygon(e))
    L = unary_union(partes)
    V = vias(arq, o)
    estrada = unary_union([Lr.buffer(LARG[h] / 2 + 1.5) for h, tg, Lr in V]) if V else None
    if estrada is not None: L = L.difference(estrada)
    outros = transform(lambda x, y, z=None: ll2m(x, y, o), unary_union([HOT, CONDU]))
    L = L.difference(outros).buffer(0)
    if L.geom_type == 'MultiPolygon':
        L = unary_union([q for q in L.geoms if q.area > 400])
    G['lote'] = [anel_m(q, 0.6) for q in (list(L.geoms) if L.geom_type == 'MultiPolygon' else [L]) if q.area > 300]
    geo[k] = G; lotes[k] = (o, L)
    print('%-10s lote %6d m2' % (k, L.area))

lotes_ll = []
for k, (o, lote) in lotes.items():
    Lll = transform(lambda x, y, z=None: m2ll(x, y, o), lote).simplify(0.000004)
    lotes_ll.append(Lll); n0 = len(esconder)
    for i, g in predios(Lll.bounds).items():
        if g.area > 0 and (Lll.contains(g.centroid) or g.intersection(Lll).area / g.area >= 0.3): esconder.add(i)
    print('%-10s prédios escondidos %d' % (k, len(esconder) - n0))

ANCHOR = tuple(json.load(open('data/modelos/indice.json'))['anchor'])
EARTH_C = 2 * math.pi * 6371008.8
def mercxy(lon, lat): return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
AX, AY = mercxy(*ANCHOR); UNIT = 1 / EARTH_C / math.cos(math.radians(ANCHOR[1]))
def to_local(lon, lat): x, y = mercxy(lon, lat); return (x - AX) / UNIT, -(y - AY) / UNIT
PL = prep(unary_union([transform(lambda x, y, z=None: to_local(x, y), g) for g in lotes_ll]))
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
polys = [[anel(p)] for L in lotes_ll for p in getattr(L, 'geoms', [L])]
dados = json.dumps({'esconder': sorted(esconder), 'lotes': polys, 'geo': geo, 'cond': cond}, separators=(',', ':'), ensure_ascii=False)
js = open('js/cidade-3d.js', encoding='utf-8').read()
js2 = re.sub(r'const DADOS = \{.*?\};\n', lambda m: 'const DADOS = ' + dados + ';\n', js, count=1, flags=re.S)
open('js/cidade-3d.js', 'w', encoding='utf-8').write(js2)
print('DADOS', len(dados), 'bytes; escondidos', len(esconder))
