"""Equipamentos públicos 3D: gera data/equipamentos/equipamentos.json.gz
   - Saúde (UBS, UPA, CRAS) e Educação (escolas municipais, estaduais, CMEIs): os mesmos pontos do painel lateral
     (data/secretarias/locais.json.gz).
   - Universidades: data/equipamentos/universidades.csv (só lado brasileiro, posição do OSM ou de fonte conferida com a rua).
   - Lote: polígono do OSM (amenity=school/kindergarten/clinic/...; blocos .osm de 04/12/2026 recortados em
     /workspace/equipamentos-osm/osm.json por extrair.py) que contém o ponto. Os prédios genéricos (Open Buildings do
     tiles-usuario.pmtiles) dentro do lote viram os prédios do equipamento, com o contorno real (orientação e tamanho);
     sem lote, o prédio que contém o ponto; sem prédio, um bloco padrão alinhado com a rua, empurrado para fora da via.
   - Quadra coberta, quadra aberta, parquinho, baia de ambulância, marquise, mastros e portal só entram em espaço livre
     do lote (sem via, sem outro prédio, sem farmácia/posto/mercado/prédio cívico já desenhado).
   - Lista os prédios genéricos que somem (ids) e os polígonos onde as árvores ilustrativas saem; tira das células de
     data/modelos/celulas as instâncias de modelo dentro do que foi desenhado.
   Rode da pasta mapa-onibus: python3 data/gen_equipamentos.py"""
import csv, json, gzip, math, struct, os, io, re
import shapely
from shapely.geometry import shape, Point, Polygon, MultiPolygon, LineString
from shapely.ops import unary_union, transform, nearest_points
from shapely.strtree import STRtree
from shapely.prepared import prep
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile as mvt

OSM = '/workspace/equipamentos-osm/osm.json'
LAT0 = -25.53; MX = 111320 * math.cos(math.radians(LAT0)); MY = 110574
CLS_W = {'estrutural': 6, 'arterial': 5, 'especial': 4, 'conectora': 3.5, 'coletora': 3, 'binario': 3, 'local': 1.5}
def ll2m(lon, lat, o): return ((lon - o[0]) * MX, (lat - o[1]) * MY)
def m2ll(x, y, o): return (o[0] + x / MX, o[1] + y / MY)
def to_m(g, o): return transform(lambda x, y, z=None: ll2m(x, y, o), g)
def to_ll(g, o): return transform(lambda x, y, z=None: m2ll(x, y, o), g)

# ---------------- pontos ----------------
loc = json.load(gzip.open('data/secretarias/locais.json.gz'))
TIP = {'saude': ['ubs', 'upa', 'cras'], 'educacao': ['em', 'ee', 'cmei']}
sites = []
for sec, tl in TIP.items():
    for i, l in enumerate(loc['secretarias'][sec]['locais']):
        sites.append(dict(t=tl[l[0]], nome=l[3], lon=l[1], lat=l[2], prec=l[5], ref=[sec, i]))
osm = {o['id']: o for o in json.load(open(OSM, encoding='utf-8'))}
def opoly(o):
    p = o['poly']
    if len(p) < 3: return None
    g = Polygon(p).buffer(0)
    return g if g.area > 0 else None
for u in csv.DictReader(open('data/equipamentos/universidades.csv', encoding='utf-8')):
    polys = [opoly(osm[k]) for k in u['osm'].split(';') if k] if u['osm'] else []
    polys = [p for p in polys if p is not None]
    if polys:
        U = unary_union(polys); lon, lat = U.centroid.x, U.centroid.y
    else: lon, lat = float(u['lon']), float(u['lat'])
    sites.append(dict(t='uni', nome=u['nome'], sigla=u['sigla'], topo=u['placa_topo'], cor=u['cor'], lon=lon, lat=lat, prec=0,
                      ref=['uni', u['id']], upolys=polys, ubld=[('building' in osm[k]['tags']) for k in u['osm'].split(';') if k] if u['osm'] else [],
                      fonte=u['fonte']))

# lotes do OSM por família
EDU = ('school', 'kindergarten', 'childcare', 'university', 'college')
SAU = ('clinic', 'doctors', 'hospital', 'social_facility', 'community_centre', 'social_centre')
lotes = {'edu': [], 'sau': []}
for o in osm.values():
    t = o['tags']
    if len(o['poly']) < 4 or 'building' in t: continue
    fam = 'edu' if t.get('amenity') in EDU else 'sau' if (t.get('amenity') in SAU or 'healthcare' in t or 'social_facility' in t) else None
    if not fam: continue
    g = opoly(o)
    if g is None: continue
    a = to_m(g, (g.centroid.x, g.centroid.y)).area
    if 150 < a < 60000: lotes[fam].append((g, a, o['id'], t.get('name', '')))
ltree = {k: STRtree([g for g, *_ in v]) for k, v in lotes.items()}

# ---------------- prédios e vias (tiles-usuario, z15) ----------------
r = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
Z = 15; N = 2 ** Z; EXT = 8192
need = set()
for s in sites:
    x = (s['lon'] + 180) / 360 * N; y = (1 - math.asinh(math.tan(math.radians(s['lat']))) / math.pi) / 2 * N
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

# ---------------- o que já está desenhado (não pisar) ----------------
def rect0(lon, lat, ang, W, D):
    a = math.radians(ang); nx, ny = math.cos(a), math.sin(a); ex, ey = -ny, nx
    return Polygon([m2ll(ex * i * W / 2 + nx * j * D / 2, ey * i * W / 2 + ny * j * D / 2, (lon, lat)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
ocup = []
farm = json.load(gzip.open('data/farmacias/farmacias.json.gz'))
ocup += [rect0(s[0], s[1], s[2], s[3] + 1, s[4] + 1) for s in farm['s'] if s[7] == 0]
ocup += [rect0(it['c'][0], it['c'][1], it['a'], 20, 17) if it['t'] == 'rua' else rect0(it['c'][0], it['c'][1], it['a'], 34, 24) for it in farm['farmais'] if it['t'] != 'merc']
post = json.load(gzip.open('data/postos/postos.json.gz'))
ocup += [rect0(s[0], s[1], s[2], s[3] + 2, s[4] + 2) for s in post['s'] if s[7] == 0]
merc = json.load(gzip.open('data/mercados/mercados.json.gz'))
ocup += [Polygon([m2ll(x, y, it['c']) for x, y in it['ring']]).buffer(1.5 / MX) for it in merc['itens'] if 'ring' in it]
civ = json.load(open('data/predios/predios.json'))['buildings']
ocup += [Point(b['lon'], b['lat']).buffer(40 / MX) for b in civ]
otree = STRtree(ocup)
ja_escondidos_merc = set(merc['esconder']) | set(farm.get('esconder', [])) | set(post['esconder'])

# ---------------- helpers ----------------
def polyring(P):
    P = P.simplify(0.45).buffer(0)
    if P.geom_type != 'Polygon': P = max(P.geoms, key=lambda g: g.area)
    P = shapely.geometry.polygon.orient(Polygon(P.exterior), 1.0)
    if len(P.exterior.coords) > 34:
        P = shapely.geometry.polygon.orient(Polygon(P.simplify(1.2).exterior), 1.0)
    return P
def tris_of(P):
    ring = list(P.exterior.coords)[:-1]
    key = {(round(x, 3), round(y, 3)): i for i, (x, y) in enumerate(ring)}
    out = []
    for t in shapely.constrained_delaunay_triangles(P).geoms:
        cs = list(t.exterior.coords)[:3]
        try: out += [key[(round(x, 3), round(y, 3))] for x, y in cs]
        except KeyError: pass
    return ring, out
def mrr_axes(P):
    m = P.minimum_rotated_rectangle; c = list(m.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    if l1 < l2: e1, e2, l1, l2 = e2, e1, l2, l1
    return (e1[0] / l1, e1[1] / l1), l1, l2, m
def rect(cx, cy, ex, ey, W, D):
    nx, ny = ey, -ex
    return Polygon([(cx + ex * a * W / 2 + nx * b * D / 2, cy + ey * a * W / 2 + ny * b * D / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))])

ALT = {'ubs': (4.4, 1), 'upa': (6.2, 1), 'cras': (3.8, 1), 'em': (4.2, 1), 'ee': (7.6, 2), 'cmei': (3.7, 1), 'uni': (11.4, 3)}
PADRAO = {'ubs': (24, 14), 'upa': (42, 26), 'cras': (20, 12), 'em': (36, 16), 'ee': (40, 16), 'cmei': (30, 15), 'uni': (40, 18)}
ANEXOS = {'em': [('qc', 28, 16), ('qc', 24, 14), ('bd', 4, 1.6)], 'ee': [('qa', 30, 17), ('qa', 26, 15), ('bd', 4, 1.6)],
          'cmei': [('pq', 11, 8), ('pq', 8, 6.5)], 'upa': [('ab', 12, 9), ('ab', 10, 8)], 'uni': [('pt', 12, 3), ('pt', 9, 2.5), ('bd', 4, 1.6), ('pa', 30, 22), ('pk', 36, 15), ('an', 20, 14), ('qa', 30, 17), ('pa', 24, 18), ('pk', 30, 14), ('pk', 40, 16), ('pa', 22, 16), ('qa', 28, 16), ('pk', 26, 12), ('pa', 18, 14), ('pk', 24, 12)],
          'ubs': [], 'cras': []}

def placas(s):
    n = s['nome']; t = s['t']
    if t == 'uni': return s['topo'], s['sigla']
    pre = [('UBS ', 'UNIDADE BÁSICA DE SAÚDE'), ('Núcleo de Saúde ', 'NÚCLEO DE SAÚDE'), ('UPA ', 'UPA 24H'), ('CRAS ', 'CRAS'),
           ('Escola Municipal e Centro Escola-bairro ', 'ESCOLA MUNICIPAL'), ('Escola Municipal ', 'ESCOLA MUNICIPAL'),
           ('Colégio Estadual Cívico Militar ', 'COLÉGIO CÍVICO-MILITAR'), ('Colégio Estadual Cívico-militar ', 'COLÉGIO CÍVICO-MILITAR'),
           ('Colégio Cívico Militar ', 'COLÉGIO CÍVICO-MILITAR'), ('Colégio Estadual ', 'COLÉGIO ESTADUAL'), ('CEEBJA ', 'CEEBJA'), ('CMEI ', 'CMEI')]
    for p, topo in pre:
        if n.startswith(p):
            nm = n[len(p):]
            nm = re.sub(r'\s*\(.*\)$', '', nm).replace('“', '"').replace('”', '"')
            if t == 'cras': return 'CENTRO DE REFERÊNCIA DE ASSISTÊNCIA SOCIAL', 'CRAS ' + nm.upper()
            if t == 'upa': return 'UPA 24H', nm.upper()
            return topo, nm.upper()
    return '', n.upper()

claimed = set(); feitos = []; lotes_usados = []  # polígonos (lon/lat) já usados por equipamentos
S, esconder, arv, novos_m, relat, txts = [], set(), [], [], [], {}
def tidx(k):
    if k not in txts: txts[k] = len(txts)
    return txts[k]

for s in sites:
    t = s['t']; o = (s['lon'], s['lat']); P0 = Point(o)
    fam = 'sau' if t in ('ubs', 'upa', 'cras') else 'edu'
    # ---- lote ----
    lot = None; lot_id = ''
    if t == 'uni' and s['upolys']:
        lotp = [p for p, b in zip(s['upolys'], s['ubld']) if not b]
        if lotp: lot = unary_union(lotp); lot_id = 'osm'
    else:
        best = None
        for k in ltree[fam].query(P0.buffer(14 / MX)):
            g, a, oid, nm = lotes[fam][k]
            d = g.distance(P0) * MX
            if d > 12: continue
            sc = d * 50 + a / 1000
            if best is None or sc < best[0]: best = (sc, g, oid)
        if best: lot, lot_id = best[1], best[2]
    if lot is not None and any(lot.intersection(feitos[i]).area > 0.4 * lot.area for i in range(len(feitos))): lot = None; lot_id = ''   # lote já usado
    # ---- prédios ----
    cand = []
    if t == 'uni' and s['upolys'] and any(s['ubld']):
        for p, b in zip(s['upolys'], s['ubld']):
            if b: cand.append(('osm', p))
    zona = lot if lot is not None else None
    if zona is not None:
        for k in btree.query(zona):
            g = bgeo[k]; a = g.area * MX * MY
            if bid[k] in claimed or a < 30: continue
            if g.intersection(zona).area / g.area >= 0.5: cand.append((bid[k], g))
    if not cand:
        for k in btree.query(P0.buffer(16 / MX)):
            g = bgeo[k]; a = g.area * MX * MY
            if bid[k] in claimed or a < 50 or a > 8000: continue
            if g.contains(P0) or (s['prec'] != 2 and g.distance(P0) * MX < 15): cand.append((bid[k], g, g.distance(P0)))
        if cand:
            cand.sort(key=lambda c: c[2]); cand = [cand[0][:2]]
        MINA = {'ubs': 120, 'upa': 300, 'cras': 90, 'em': 260, 'ee': 260, 'cmei': 150, 'uni': 250}[t]
        if (not cand or cand[0][1].area * MX * MY < MINA) and s['prec'] != 2:   # prédio do ponto pequeno demais: o maior perto (até 30 m)
            alt = []
            for k in btree.query(P0.buffer(32 / MX)):
                g = bgeo[k]; a = g.area * MX * MY; d = g.distance(P0) * MX
                if bid[k] in claimed or a < MINA or a > 8000 or d > 30: continue
                alt.append((a / (d + 6), bid[k], g))
            if alt:
                alt.sort(key=lambda c: -c[0]); cand = [(alt[0][1], alt[0][2])]
    # não pisa no que já existe
    cand = [c for c in cand if not any(ocup[i].intersection(c[1]).area > 0.2 * c[1].area for i in otree.query(c[1]))]
    cand = [c for c in cand if not any(f.intersects(c[1]) and f.intersection(c[1]).area > 0.15 * c[1].area for f in feitos)]   # não entra em prédio de outro equipamento
    cand.sort(key=lambda c: -c[1].area)
    cand = cand[:40 if t == 'uni' else 12]
    # ---- vias perto ----
    zq = (zona if zona is not None else P0).buffer(60 / MX)
    near = [(to_m(rgeo[i], o), roads[i][1]) for i in rtree.query(zq)]
    vias = unary_union([g.buffer(w + 1.6) for g, w in near]) if near else Polygon()
    sintetico = False
    if not cand:
        W, D = PADRAO[t]
        best = None
        for g, w in near:
            d = g.distance(Point(0, 0)); sc = d - 3 * w
            if best is None or sc < best[0]: best = (sc, g, w, d)
        if best:
            g = best[1]; sp = g.project(Point(0, 0)); a = g.interpolate(max(0, sp - 3)); b = g.interpolate(min(g.length, sp + 3))
            tx, ty = b.x - a.x, b.y - a.y; tl = math.hypot(tx, ty) or 1; ex, ey = tx / tl, ty / tl
        else: ex, ey = 1, 0
        nx, ny = ey, -ex
        outros = [to_m(bgeo[k], o) for k in btree.query(P0.buffer(70 / MX)) if bid[k] not in claimed]
        outros_u = unary_union(outros) if outros else Polygon()
        outros_u = unary_union([outros_u] + [to_m(f, o) for f in feitos if f.distance(P0) * MX < 200])   # nem dentro de outro equipamento
        melhor = None
        for se in range(-12, 13, 3):
            for sn in range(-14, 15, 2):
                for enc in (1.0, 0.85, 0.7):
                    R = rect(ex * se + nx * sn, ey * se + ny * sn, ex, ey, W * enc, D * enc)
                    sc = vias.intersection(R).area / R.area * 30 + outros_u.intersection(R).area / R.area * 2 + (1 - enc) + 0.02 * (abs(se) + abs(sn))
                    if melhor is None or sc < melhor[0]: melhor = (sc, R)
        Rm = melhor[1]
        if any(to_m(f, o).intersection(Rm).area > 0.1 * Rm.area for f in feitos if f.distance(P0) * MX < 200):
            relat.append((s['ref'][0] + ':' + str(s['ref'][1]), s['nome'], t, 'pulado: dentro de outro equipamento', 0, 0, '')); continue
        cand = [('sint', to_ll(Rm, o))]; sintetico = True
    # ---- prédios em metros ----
    pred = []
    for c in cand:
        Pm = polyring(to_m(c[1], o))
        if Pm.area < 25: continue
        pred.append((c[0], Pm))
    if not pred:
        relat.append((s['ref'], s['nome'], t, 'pulado', '', 0, '')); continue
    if t == 'uni':   # campus grande: engorda 2 m a pegada dentro do lote e fora das vias
        novo = []
        for k_, p_ in pred:
            outros_ = unary_union([q_ for kk, q_ in pred if q_ is not p_]) if len(pred) > 1 else Polygon()
            try:
                g_ = p_.buffer(2.0, join_style=2).intersection(lotm.buffer(0.5)).difference(vias).difference(outros_.buffer(1.0))
                if g_.geom_type != 'Polygon': g_ = max(g_.geoms, key=lambda z: z.area)
                g_ = polyring(Polygon(g_.exterior))
                if g_.area >= p_.area * 0.95: p_ = g_
            except Exception: pass
            novo.append((k_, p_))
        pred = novo
    main = pred[0][1]
    if sintetico or t == 'uni' and lot is None: lotm = unary_union([p for _, p in pred]).buffer(16, join_style=2)
    else: lotm = to_m(lot, o).buffer(0) if lot is not None else main.buffer(14, join_style=2)
    # ---- fachada do prédio principal (lado virado para a via mais importante) ----
    ring = list(main.exterior.coords)[:-1]
    bestf = None
    for i in range(len(ring)):
        a, b = ring[i], ring[(i + 1) % len(ring)]; L = math.dist(a, b)
        if L < 4: continue
        ex, ey = (b[0] - a[0]) / L, (b[1] - a[1]) / L; nx, ny = ey, -ex
        mx, my = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
        ray = LineString([(mx + nx * 0.5, my + ny * 0.5), (mx + nx * 120, my + ny * 120)])
        dist, w = 999, 1
        for g, wt in near:
            if g.intersects(ray):
                d = Point(mx, my).distance(g.intersection(ray))
                if d < dist: dist, w = d, wt
        if dist > 120: dist, w = 120, 0.5
        sc = (w ** 0.5) * math.sqrt(L) / (dist + 8)
        if bestf is None or sc > bestf[0]: bestf = (sc, i, dist)
    fi = bestf[1] if bestf else 0
    fa, fb = ring[fi], ring[(fi + 1) % len(ring)]; FL = math.dist(fa, fb)
    fex, fey = (fb[0] - fa[0]) / FL, (fb[1] - fa[1]) / FL; fnx, fny = fey, -fex
    # ---- espaço livre do lote ----
    vizinhos = [to_m(bgeo[k], o) for k in btree.query(to_ll(lotm, o)) if bid[k] not in {p for p, _ in pred} and bid[k] not in claimed]
    bloq = [vias] + [g.buffer(1.0) for g in vizinhos] + [p.buffer(1.4, join_style=2) for _, p in pred]
    bloq += [to_m(ocup[i], o).buffer(1.0) for i in otree.query(to_ll(lotm, o))]
    bloq += [to_m(f, o).buffer(1.0) for f in feitos if f.distance(P0) * MX < 250]
    livre = lotm.difference(unary_union(bloq)).buffer(-0.05)
    livreP = prep(livre)
    (ax, ay), _, _, _ = mrr_axes(main)
    anexos = []
    # marquise / varanda na fachada (UBS, CRAS, escola, CMEI, UPA): retângulo encostado no meio da fachada
    if t != 'uni' and FL >= 7:
        mw = min(FL * 0.45, 8 if t in ('ubs', 'cras', 'cmei') else 10); md = 3.0
        mcx, mcy = (fa[0] + fb[0]) / 2 + fnx * md / 2, (fa[1] + fb[1]) / 2 + fny * md / 2
        R = rect(mcx, mcy, fex, fey, mw, md)
        if vias.intersection(R).area / R.area < 0.02:
            anexos.append(['mq', round(mcx, 1), round(mcy, 1), round(math.degrees(math.atan2(fey, fex))), round(mw, 1), md])
    usados = []
    for kind, w0, d0 in ANEXOS[t]:
        if kind in [a[0] for a in anexos] and not (t == 'uni' and kind in ('pa', 'pk', 'qa', 'pt')): continue
        minx, miny, maxx, maxy = livre.bounds if not livre.is_empty else (0, 0, 0, 0)
        if livre.is_empty: break
        if kind == 'pt' and (lot is None or not any(u_.intersects(Polygon([m2ll(0, 0, o)])) for u_ in [])) and lot is None: continue   # sem lote conhecido: sem portal (cairia na rua)
        best = None
        for ang in ((ax, ay), (-ay, ax)):
            ex, ey = ang
            st = 1.5 if (maxx - minx) * (maxy - miny) < 40000 else 3
            yy = miny
            while yy <= maxy:
                xx = minx
                while xx <= maxx:
                    R = rect(xx, yy, ex, ey, w0, d0)
                    if livreP.contains(R) and not any(R.intersects(u) for u in usados):
                        if kind == 'pt':   # portal: perto da via, longe do prédio
                            sc = vias.distance(R) * 3 - main.distance(R) * 0.2
                        elif kind in ('pa', 'an', 'qa') and t == 'uni':   # miolo do campus
                            sc = Point(xx, yy).distance(main.centroid) * 0.5 + main.distance(R) * 0.8
                        elif kind == 'pk':   # estacionamento: perto da via
                            sc = vias.distance(R) * 1.2 + main.distance(R) * 0.3
                        elif kind == 'bd':
                            sc = Point(xx, yy).distance(Point((fa[0] + fb[0]) / 2 + fnx * 6, (fa[1] + fb[1]) / 2 + fny * 6))
                        else:
                            sc = main.distance(R) + 0.3 * vias.distance(R) * (kind == 'ab')
                        if best is None or sc < best[0]: best = (sc, xx, yy, ex, ey)
                    xx += st
                yy += st
        if best:
            _, xx, yy, ex, ey = best
            if kind == 'pt':   # frente do portal para a via
                R = rect(xx, yy, ex, ey, w0, d0); nb = vias.exterior if False else None
            anexos.append([kind, round(xx, 1), round(yy, 1), round(math.degrees(math.atan2(ey, ex))), w0, d0])
            usados.append(rect(xx, yy, ex, ey, w0 + 1, d0 + 1))
    if t == 'uni':   # calçadões: ligam blocos vizinhos, praças e estacionamentos pelo menor trecho livre
        nos = [(('b', i), p) for i, (_, p) in enumerate(pred)]
        for ai, a in enumerate(anexos):
            if a[0] in ('pa', 'pk', 'an', 'qa'):
                A_ = math.radians(a[3]); nos.append((('x', ai), rect(a[1], a[2], math.cos(A_), math.sin(A_), a[4], a[5])))
        feitos_pares = set(); caminhos = []
        for ia, (ka, pa_) in enumerate(nos):
            cs = sorted([(pa_.distance(pb_), kb, pb_) for kb, pb_ in nos if kb != ka], key=lambda z: z[0])[:2]
            for dist_, kb, pb_ in cs:
                if dist_ < 2.5 or dist_ > 70 or frozenset((ka, kb)) in feitos_pares: continue
                p1, p2 = nearest_points(pa_, pb_)
                seg = LineString([(p1.x, p1.y), (p2.x, p2.y)])
                if seg.length < 2.5: continue
                if vias.intersection(seg.buffer(1.2)).area > 0.5: continue
                if any(q_.intersection(seg.buffer(0.9)).area > 1.5 for kk, q_ in nos if kk not in (ka, kb)): continue
                feitos_pares.add(frozenset((ka, kb)))
                caminhos.append(['ca', round((p1.x + p2.x) / 2, 1), round((p1.y + p2.y) / 2, 1), round(math.degrees(math.atan2(p2.y - p1.y, p2.x - p1.x))), round(seg.length + 0.8, 1), 2.6])
        anexos += caminhos[:28]
    patios = []
    if t == 'uni':   # pátio central: buracos fechados entre os prédios do campus (fechamento morfológico), preenchidos por uma praça contínua
        U_ = unary_union([p for _, p in pred])
        vistos = []
        for Rc in (6, 8, 10, 12, 14, 16, 18, 20, 22):
            Cc = U_.buffer(Rc, join_style=1).buffer(-Rc, join_style=1)
            for g_ in (Cc.geoms if Cc.geom_type == 'MultiPolygon' else [Cc]):
                for h_ in g_.interiors:
                    H_ = Polygon(h_).buffer(0)
                    if H_.area < 600: continue
                    if any(H_.intersection(v).area > 0.3 * min(H_.area, v.area) for v in vistos): continue
                    H_ = H_.difference(vias).difference(U_)
                    if H_.geom_type != 'Polygon': H_ = max(H_.geoms, key=lambda z: z.area)
                    if H_.area < 600: continue
                    H_ = H_.simplify(1.5)
                    vistos.append(H_); patios.append(H_)
    # ---- saída ----
    h0, lv0 = ALT[t]
    B = []
    for j, (k, Pm) in enumerate(pred):
        A = Pm.area
        h, lv = h0, lv0
        if t == 'em' and A > 1600 and j == 0: h, lv = 7.6, 2
        if t == 'ee' and A < 260: h, lv = 4.2, 1
        if t == 'uni':
            lv = 4 if A < 450 else 5 if A < 1200 else 6 if A < 2600 else 8
            if j == 0: lv += 1
            h = lv * 4.2
        if j > 0 and t in ('ubs', 'cras', 'cmei', 'upa'): h, lv = min(h, 3.6), 1
        if j > 0 and A < 90: h, lv = 3.0, 1
        rg, tr = tris_of(Pm)
        gab = 0
        if t in ('cras',) and j == 0:
            _, l1, l2, m = mrr_axes(Pm)
            if Pm.area / m.area > 0.86 and l2 < 22: gab = 1
        B.append([round(h, 1), lv, gab + (2 if k in ('sint', 'osm') else 0), [v for p in rg for v in (round(p[0] * 5), round(p[1] * 5))], fi if j == 0 else -1])
        if k not in ('sint', 'osm'): claimed.add(k); esconder.add(int(k))
        novos_m.append(to_ll(Pm, o))
    # prédios genéricos embaixo do bloco padrão / dos prédios do OSM / dos anexos
    extra = [to_ll(p, o) for k, p in pred if k in ('sint', 'osm')]
    for a in anexos:
        R = rect(a[1], a[2], math.cos(math.radians(a[3])), math.sin(math.radians(a[3])), a[4] + 0.6, a[5] + 0.6)
        if a[0] == 'mq': R = rect(a[1], a[2], math.cos(math.radians(a[3])), math.sin(math.radians(a[3])), a[4], a[5])
        extra.append(to_ll(R, o)); arv.append(to_ll(R.buffer(0.8, join_style=2), o)); novos_m.append(to_ll(R, o))
    for k, p in pred:
        if k in ('sint', 'osm'): arv.append(to_ll(p.buffer(0.8, join_style=2), o))
    for E in extra:
        for k2 in btree.query(E):
            g = bgeo[k2]
            if g.area > 0 and (g.intersection(E).area / g.area >= 0.3 or E.contains(g.centroid)): esconder.add(int(bid[k2])); claimed.add(bid[k2])
    tp, tx = placas(s)
    site = {'t': t, 'c': [round(o[0], 6), round(o[1], 6)], 'p': [tidx(tp), tidx(tx)], 'b': B, 'x': anexos}
    if patios:
        site['q'] = [[v for x, y in list(shapely.geometry.polygon.orient(H_, 1.0).exterior.coords)[:-1] for v in (round(x * 5), round(y * 5))] for H_ in patios]
        for H_ in patios: novos_m.append(to_ll(H_, o))
    if t == 'uni': site['cor'] = s['cor']
    if s['ref'][0] != 'uni': site['r'] = [0 if s['ref'][0] == 'saude' else 1, s['ref'][1]]
    S.append(site)
    pegada = unary_union([p for _, p in pred] + [rect(a[1], a[2], math.cos(math.radians(a[3])), math.sin(math.radians(a[3])), a[4], a[5]) for a in anexos])
    feitos.append(to_ll(pegada.buffer(1.0), o))
    if lot is not None: lotes_usados.append(lot)
    relat.append((s['ref'][0] + ':' + str(s['ref'][1]), s['nome'], t, 'bloco padrão' if sintetico else ('lote OSM ' + lot_id if lot is not None else 'prédio no ponto'),
                  len(pred), round(sum(p.area for _, p in pred)), ' '.join(a[0] for a in anexos)))

def q(v): return v
out = {'v': 1, 'txt': list(txts), 's': S, 'esconder': sorted(esconder)}
raw = json.dumps(out, ensure_ascii=False, separators=(',', ':')).encode()
buf = io.BytesIO()
with gzip.GzipFile(fileobj=buf, mode='wb', mtime=0, compresslevel=9) as z: z.write(raw)
open('data/equipamentos/equipamentos.json.gz', 'wb').write(buf.getvalue())
from collections import Counter
print('sites', len(S), Counter(s['t'] for s in S), 'prédios', sum(len(s['b']) for s in S), 'esconder', len(esconder), 'arv', len(arv), 'bytes', len(buf.getvalue()), 'raw', len(raw))
print('como:', Counter(r[3].split(' w')[0].split(' n')[0].split(' r')[0] for r in relat))

# ---- instâncias de modelo (árvores etc.) dentro do que foi desenhado ----
ANCHOR = tuple(json.load(open('data/modelos/indice.json'))['anchor'])
EARTH_C = 2 * math.pi * 6371008.8
def mercxy(lon, lat): return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
AX, AY = mercxy(*ANCHOR); UNIT = 1 / EARTH_C / math.cos(math.radians(ANCHOR[1]))
def to_local(lon, lat): x, y = mercxy(lon, lat); return (x - AX) / UNIT, -(y - AY) / UNIT
locais = [transform(lambda x, y, z=None: to_local(x, y), g).buffer(1.0) for g in novos_m] + [transform(lambda x, y, z=None: to_local(x, y), g) for g in lotes_usados]
lt = STRtree(locais); tirados = 0
cel_k = set()
for g in novos_m + lotes_usados:
    x0, y0, x1, y1 = g.bounds
    for xi in range(math.floor(x0 * 100), math.floor(x1 * 100) + 1):
        for yi in range(math.floor(y0 * 100), math.floor(y1 * 100) + 1): cel_k.add(f'{xi},{yi}')
for k in sorted(cel_k):
    fn = f'data/modelos/celulas/{k}.bin.gz'
    if not os.path.exists(fn): continue
    b = gzip.decompress(open(fn, 'rb').read()); keep = bytearray()
    for i in range(len(b) // 20):
        x, y = struct.unpack_from('<ff', b, i * 20)
        if any(locais[j].contains(Point(x, y)) for j in lt.query(Point(x, y))): continue
        keep += b[i * 20:(i + 1) * 20]
    if len(keep) != len(b):
        tirados += (len(b) - len(keep)) // 20
        bb = io.BytesIO()
        with gzip.GzipFile(fileobj=bb, mode='wb', mtime=0, compresslevel=9) as z: z.write(bytes(keep))
        open(fn, 'wb').write(bb.getvalue())
print('instancias de modelo tiradas', tirados)
with open('data/equipamentos/relatorio.csv', 'w', newline='', encoding='utf-8') as fo:
    w = csv.writer(fo); w.writerow(['ref', 'nome', 'tipo', 'como', 'predios', 'area_m2', 'anexos'])
    for row in relat: w.writerow(row)
