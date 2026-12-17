"""Clubes, campos e quadras, cemitérios, canteiros centrais e ciclovias de Foz (js/lazer-3d.js) -> data/lazer/lazer.json.gz
   Fontes (OpenStreetMap, baixado em 16/12/2026 pelo Overpass, recortes em /workspace/clubes-osm/):
   - lazer.osm: leisure=pitch (sport=soccer/futsal/multi/basketball/volleyball/tennis/beachvolleyball...), landuse=cemetery,
     highway=cycleway e cycleway=lane/track, man_made=pier; limite.osm: limite municipal de Foz (só o lado brasileiro entra).
   - vias.osm: vias do OSM; os canteiros centrais saem do espaço entre as duas pistas das avenidas duplas (oneway com o mesmo nome).
   - ICLI (Iate Clube Lago de Itaipu): área do OSM (leisure=park w360781829 + píer w825732589, fim da Rua Inácio Reuter Sottomaior);
     sede/galpão, piscinas, quadra de areia e campo na posição vista na imagem de satélite (Esri World Imagery).
   Fica de fora o que já é desenhado por outro módulo: campos/quadras dentro dos lotes de hotéis, shoppings/estádio (cidade-3d),
   parque do templo e perto das quadras das escolas (equipamentos-3d); quadra coberta por prédio do mapa (> 45%) também.
   Coordenadas em metros a partir de O (x = leste, y = norte, x = (lon - O.lon) * MXO).
   Rode da pasta mapa-onibus: python3 data/gen_lazer.py"""
import gzip, json, math, re, os, hashlib
import xml.etree.ElementTree as ET
import shapely
from shapely.geometry import shape, Point, Polygon, LineString, MultiPolygon, MultiLineString, box
from shapely.ops import unary_union, transform, polygonize, linemerge, nearest_points
from shapely.strtree import STRtree
from shapely.prepared import prep
from shapely.affinity import rotate
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile as mvt

SRC = '/workspace/clubes-osm/'
O = (-54.58, -25.52); MXO = 111320 * math.cos(math.radians(O[1])); MY = 110574
def ll2m(lon, lat): return ((lon - O[0]) * MXO, (lat - O[1]) * MY)
def m2ll(x, y): return (O[0] + x / MXO, O[1] + y / MY)
def to_m(g): return transform(lambda x, y, z=None: ll2m(x, y), g)
def to_ll(g): return transform(lambda x, y, z=None: m2ll(x, y), g)
def r1(v): return round(v, 1)
def h01(*a): return int(hashlib.md5(repr(a).encode()).hexdigest()[:8], 16) / 0xffffffff

def load(f):
    t = ET.parse(SRC + f).getroot(); N, W, R = {}, {}, {}
    for e in t:
        tg = {x.get('k'): x.get('v') for x in e.findall('tag')}
        if e.tag == 'node': N[e.get('id')] = (float(e.get('lon')), float(e.get('lat')), tg)
        elif e.tag == 'way': W[e.get('id')] = ([n.get('ref') for n in e.findall('nd')], tg)
        elif e.tag == 'relation': R[e.get('id')] = ([(m.get('type'), m.get('ref'), m.get('role')) for m in e.findall('member')], tg)
    return N, W, R

# ---------- limite de Foz ----------
N, W, R = load('limite.osm')
rid = [k for k, v in R.items() if v[1].get('admin_level') == '8'][0]
foz = unary_union(list(polygonize(unary_union([LineString([N[n][:2] for n in W[ref][0]]) for t, ref, role in R[rid][0] if t == 'way']))))
fozp = prep(foz)

N, W, R = load('lazer.osm')
def wgeom(wid, area=True):
    nd = W[wid][0]; pts = [N[n][:2] for n in nd if n in N]
    if area and len(pts) >= 4 and nd[0] == nd[-1]: return Polygon(pts).buffer(0)
    return LineString(pts) if len(pts) > 1 else None

# ---------- o que já está desenhado por outros módulos ----------
bloq = []
for f in ['js/hoteis-3d.js', 'js/cidade-3d.js', 'js/parque-templo-3d.js']:
    m = re.search(r'const DADOS = (\{.*?\});\n', open(f, encoding='utf-8').read())
    if m:
        for poly in json.loads(m.group(1)).get('lotes', []): bloq.append(to_m(Polygon(poly[0])).buffer(0))
eq = json.load(gzip.open('data/equipamentos/equipamentos.json.gz'))
for s in eq['s']:
    cx, cy = ll2m(*s['c'])
    for x in s.get('x', []):
        if x[0] in ('qa', 'qc', 'pa', 'an'): bloq.append(Point(cx + x[1], cy + x[2]).buffer(max(x[4], x[5]) / 2 + 12))
bloqU = prep(unary_union(bloq))
USADOS = {'1455953201', '620646102', '620650322'}   # gramado/campo/tênis do estádio ABC (cidade-3d)

# ---------- prédios do mapa (tiles-usuario z15) para saber se a quadra é coberta ----------
pm = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb'))); Z = 15; NT = 2 ** Z; EXT = 8192
def tiles_of(lon, lat):
    x = (lon + 180) / 360 * NT; y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * NT; return int(x), int(y)
_tc = {}
def blds_near(g_ll):
    x0, y1 = tiles_of(g_ll.bounds[0], g_ll.bounds[1]); x1, y0 = tiles_of(g_ll.bounds[2], g_ll.bounds[3]); out = []
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            if (x, y) not in _tc:
                d = pm.get(Z, x, y); L = []
                if d:
                    t = mvt.decode(gzip.decompress(d), default_options={'y_coord_down': True})
                    tf = lambda px, py, zz=None, x=x, y=y: ((x + px / EXT) / NT * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / EXT) / NT)))))
                    for f in t.get('buildings', {}).get('features', []):
                        try: g = to_m(transform(tf, shape(f['geometry']))).buffer(0); L.append((f.get('id'), g))
                        except Exception: pass
                _tc[(x, y)] = L
            out += _tc[(x, y)]
    return out

def tri_poly(q):
    tris = shapely.constrained_delaunay_triangles(q)
    rings = [list(q.exterior.coords)[:-1]] + [list(i.coords)[:-1] for i in q.interiors]
    vid = {}; verts = []
    for rg in rings:
        for x, y in rg: vid[(r1(x), r1(y))] = len(verts) // 2; verts += [r1(x), r1(y)]
    idx = []
    for t in tris.geoms:
        ii = [vid.get((r1(x), r1(y))) for x, y in list(t.exterior.coords)[:3]]
        if None in ii: return None
        idx += ii
    return {'v': verts, 'i': idx, 'r': [len(r) for r in rings]}
ESC = []
LIMPA = []   # onde as instâncias de modelo (data/modelos/celulas) saem

# ---------- campos e quadras ----------
# tipo: 0 campo de futebol grande, 1 society (grama sintética + alambrado), 2 quadra poliesportiva/futsal, 3 basquete,
#       4 vôlei, 5 tênis (saibro), 6 areia (vôlei de praia / beach tennis), 7 skate
def kind_of(tg, L, Wd):
    """tipo do campo/quadra pelo esporte e piso do OSM"""
    sp = (tg.get('sport') or '').split(';')[0]; sf = tg.get('surface', '')
    if sp in ('beachvolleyball', 'beach_tennis', 'beach_volleyball') or sf == 'sand': return 6
    if sp == 'tennis' or sp == 'padel': return 8 if sf in ('hard', 'acrylic', 'concrete', 'asphalt') else 5
    if sp == 'skateboard': return 7
    if sp == 'basketball': return 3
    if sp == 'volleyball': return 4
    if sp in ('futsal', 'multi', 'handball'): return 2
    if sp == 'soccer':
        if sf in ('concrete', 'asphalt', 'paved') or L < 34: return 2
        return 0 if L >= 75 else 1
    return 0 if L >= 70 else 2
camp, excl_ll, pitch_rel = [], [], []
CNT = {}; FORA = {'fora de Foz': 0, 'já desenhado': 0, 'coberta': 0, 'pequena': 0}
for wid, (nd, tg) in W.items():
    if tg.get('leisure') != 'pitch' or wid in USADOS: continue
    g = wgeom(wid)
    if g is None or g.geom_type != 'Polygon': continue
    if not fozp.contains(g.centroid): FORA['fora de Foz'] += 1; continue
    gm = to_m(g)
    if gm.area < 60: FORA['pequena'] += 1; continue
    if bloqU.intersects(gm.centroid): FORA['já desenhado'] += 1; continue
    # prédio do mapa que é quase todo a própria quadra (detecção falsa do Open Buildings sobre a quadra aberta): some;
    # prédio maior que a quadra (ginásio de verdade) cobrindo mais de 45%: a quadra fica de fora
    gb = gm.buffer(3); falsos, cob = [], 0
    for fid, b in blds_near(g):
        if not b.intersects(gm): continue
        if b.intersection(gb).area >= 0.5 * b.area: falsos.append(fid)
        else: cob += b.intersection(gm).area
    if cob > 0.45 * gm.area: FORA['coberta'] += 1; continue
    ESC.extend(falsos)
    rr = gm.minimum_rotated_rectangle; c = list(rr.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    l1, l2 = math.hypot(*e1), math.hypot(*e2)
    if l2 > l1: e1, l1, l2 = e2, l2, l1
    ang = math.degrees(math.atan2(e1[1], e1[0]))
    k = kind_of(tg, l1, l2)
    camp.append([r1(rr.centroid.x), r1(rr.centroid.y), r1(l1), r1(l2), round(ang, 1), k])
    CNT[k] = CNT.get(k, 0) + 1
    excl_ll.append(to_ll(rr.buffer(1.5, join_style=2))); LIMPA.append(rr.buffer(1.0, join_style=2))
    pitch_rel.append((k, gm.centroid, wid))
print('campos/quadras:', len(camp), CNT, 'descartados', FORA)

# ---------- cemitérios ----------
VN, VW, _ = load('vias.osm')
vias = []
for wid, (nd, tg) in VW.items():
    pts = [VN[n][:2] for n in nd if n in VN]
    if len(pts) > 1: vias.append((to_m(LineString(pts)), tg))
vtree = STRtree([g for g, _ in vias])
cems = []
cpolys = {}
for wid, (nd, tg) in W.items():
    if tg.get('landuse') == 'cemetery' or tg.get('amenity') == 'grave_yard':
        g = wgeom(wid)
        if g is None or g.geom_type != 'Polygon' or not fozp.contains(g.centroid): continue
        cpolys[wid] = (to_m(g), tg.get('name'))
grupos = []
for wid, (g, nm) in cpolys.items():
    for G in grupos:
        if G['g'].intersects(g): G['g'] = G['g'].union(g); G['n'] = G['n'] or nm; break
    else: grupos.append({'g': g, 'n': nm})
NOMES = {}
for G in grupos:
    c = G['g'].centroid; lon, lat = m2ll(c.x, c.y)
    if not G['n'] and abs(lat + 25.5526) < 0.002 and abs(lon + 54.5878) < 0.002: G['n'] = 'Cemitério Municipal São João Batista'   # Av. Brasil, 2440 (Centro)
for G in grupos:
    P = G['g'].buffer(0)
    if P.geom_type != 'Polygon': P = max(P.geoms, key=lambda q: q.area)
    P = P.simplify(0.4)
    rr = P.minimum_rotated_rectangle; c = list(rr.exterior.coords)
    e1 = (c[1][0] - c[0][0], c[1][1] - c[0][1]); e2 = (c[2][0] - c[1][0], c[2][1] - c[1][1])
    if math.hypot(*e2) > math.hypot(*e1): e1 = e2
    a = math.atan2(e1[1], e1[0]); ux, uy = math.cos(a), math.sin(a); vx, vy = -uy, ux
    # portão: ponto do muro mais perto da via mais importante por perto
    best = None
    for i in vtree.query(P.buffer(40)):
        lg, tg = vias[i]
        if tg.get('highway') in ('service', 'track', 'footway', 'path'): continue
        d = lg.distance(P.exterior)
        pri = {'primary': 0, 'secondary': 1, 'tertiary': 2}.get(tg.get('highway'), 3)
        if best is None or (pri, d) < best[0]: best = ((pri, d), lg)
    from shapely.ops import nearest_points
    if best:
        pg, _ = nearest_points(P.exterior, best[1])
    else:
        pg = P.exterior.interpolate(0)
    # direção do muro no portão
    s = P.exterior.project(pg); p1 = P.exterior.interpolate(max(0, s - 1)); p2 = P.exterior.interpolate(min(P.exterior.length, s + 1))
    gang = math.degrees(math.atan2(p2.y - p1.y, p2.x - p1.x))
    # alameda principal: do portão para dentro, ao longo do eixo mais perpendicular ao muro
    gx, gy = pg.x, pg.y; cx, cy = P.centroid.x, P.centroid.y
    di = (ux, uy) if abs((cx - gx) * ux + (cy - gy) * uy) > abs((cx - gx) * vx + (cy - gy) * vy) else (vx, vy)
    if (cx - gx) * di[0] + (cy - gy) * di[1] < 0: di = (-di[0], -di[1])
    alameda = LineString([(gx - di[0] * 5, gy - di[1] * 5), (gx + di[0] * 2000, gy + di[1] * 2000)]).buffer(3.2, cap_style=2)
    cruz = LineString([(cx - di[1] * 2000, cy + di[0] * 2000), (cx + di[1] * 2000, cy - di[0] * 2000)]).buffer(2.6, cap_style=2)
    inner = P.buffer(-3.2).difference(alameda).difference(cruz)
    # capela/velório: prédio do OSM com place_of_worship dentro? (não há nos recortes) -> sem capela; usa o prédio do mapa se houver
    Pll = to_ll(P); grandes = []
    for fid, b in blds_near(Pll):
        if P.contains(b.centroid):
            # prédios detectados sobre o cemitério (no São João Batista cobrem quase todo o terreno): somem.
            # Só fica um prédio real junto da divisa (mais da metade fora do muro), que pode ser capela/velório.
            if b.intersection(P).area >= 0.5 * b.area: ESC.append(fid)
            else: grandes.append(b.buffer(1.2))
    if grandes: inner = inner.difference(unary_union(grandes))
    LIMPA.append(P.difference(unary_union(grandes)) if grandes else P)
    gp = prep(inner)
    tum, arv = [], []
    xs = [(px - cx) * ux + (py - cy) * uy for px, py in P.exterior.coords]; ys = [(px - cx) * vx + (py - cy) * vy for px, py in P.exterior.coords]
    j = 0; v = min(ys) + 2
    while v < max(ys) - 1:
        u = min(xs) + 1.5
        while u < max(xs) - 1:
            x, y = cx + ux * u + vx * v, cy + uy * u + vy * v
            if gp.contains(Point(x, y)):
                hh = h01(round(x), round(y))
                if hh < 0.06: arv.append([r1(x), r1(y)])
                else: tum.append([r1(x), r1(y)])
            u += 1.75
        j += 1; v += 3.0 + (2.2 if j % 4 == 0 else 0)
    # algumas árvores ao longo da alameda
    al = P.intersection(LineString([(gx, gy), (gx + di[0] * 2000, gy + di[1] * 2000)]))
    if not al.is_empty and al.length > 10:
        k = 6.0
        while k < al.length - 4:
            q = al.interpolate(k)
            for sgn in (-1, 1): arv.append([r1(q.x + sgn * di[1] * 4.3), r1(q.y - sgn * di[0] * 4.3)])
            k += 11
    ring = [[r1(x), r1(y)] for x, y in P.exterior.coords][:-1]
    segs = []
    for ln in (al, P.intersection(LineString([(cx - di[1] * 2000, cy + di[0] * 2000), (cx + di[1] * 2000, cy - di[0] * 2000)]))):
        for q in (getattr(ln, 'geoms', None) or [ln]):
            if q.geom_type == 'LineString' and q.length > 5: c0, c1 = q.coords[0], q.coords[-1]; segs.append([r1(c0[0]), r1(c0[1]), r1(c1[0]), r1(c1[1])])
    cems.append({'n': G['n'] or 'Cemitério', 'r': ring, 'm': tri_poly(P), 'al': segs, 'cap': len(grandes), 'g': [r1(gx), r1(gy), round(gang, 1), round(math.degrees(math.atan2(di[1], di[0])), 1)],
                 'a': round(math.degrees(a), 1), 't': tum, 'arv': arv})
    excl_ll.append(to_ll(P.buffer(1)))
    print('cemitério', G['n'], 'área', round(P.area), 'túmulos', len(tum), 'árvores', len(arv))

# ---- ciclovias paralelas à pista (17/12/2026) ----
# As ciclovias do OSM foram traçadas à mão e serpenteiam: afastam-se e aproximam-se da pista, contornam baias,
# retornos e vias marginais e fazem cortes diagonais. Aqui cada ciclovia é redesenhada a partir do eixo da via
# que ela acompanha: deslocada de meia largura da pista desenhada + 1,7 m (meia ciclovia de 1,2 m + folga),
# do lado em que ela está. Onde a ciclovia corre no canteiro central (entre as duas pistas de uma avenida dupla),
# fica no meio do canteiro. Trechos longe de qualquer via paralela ficam como no OSM.
_MAIN = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street'}
_FULL = {'motorway': 20, 'trunk': 20, 'primary': 16, 'secondary': 14, 'tertiary': 12, 'residential': 7, 'unclassified': 7, 'living_street': 7,
         'motorway_link': 10, 'trunk_link': 10, 'primary_link': 10, 'secondary_link': 9, 'tertiary_link': 9}   # largura desenhada (calcadas.js CLS)
_RANK = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3, 'residential': 4, 'unclassified': 4, 'living_street': 5}
_CGAP = 4.6   # fora da calçada (3,2 m) + meia ciclovia (1,2 m)
_RD = []
for _g, _t in vias:
    _hw = _t.get('highway')
    if _hw in _FULL and _t.get('junction') != 'roundabout' and _g.length > 0:
        _RD.append({'g': _g, 'hw': _hw, 'name': _t.get('name'), 'id': id(_g), 'main': _hw in _MAIN})
_RT = STRtree([r['g'] for r in _RD])

def _heading(g, s, w=4):
    a = g.interpolate(max(0, s - w)); b = g.interpolate(min(g.length, s + w))
    return math.atan2(b.y - a.y, b.x - a.x)
def _adiff(a, b):
    d = abs(a - b) % math.pi
    return min(d, math.pi - d)
def _tangent(g, s):
    a = g.interpolate(max(0, s - 3)); b = g.interpolate(min(g.length, s + 3))
    dx, dy = b.x - a.x, b.y - a.y; n = math.hypot(dx, dy) or 1
    return dx / n, dy / n
def _near_par(pt, h, maxd):
    out = []
    for j in _RT.query(pt.buffer(maxd)):
        r = _RD[j]; d = r['g'].distance(pt)
        if d > maxd: continue
        if _adiff(_heading(r['g'], r['g'].project(pt)), h) > math.radians(35): continue
        out.append((d, r))
    return out

def _classifica(c):
    L = c.length; n = max(2, int(L / 4.0)); out = []
    for k in range(n + 1):
        s = L * k / n; pt = c.interpolate(s); h = _heading(c, s, 25)
        mains = [x for x in _near_par(pt, h, 32) if x[1]['main']]
        rec = {'s': s, 'pt': pt, 'h': h, 'par': None}
        if mains:
            mains.sort(key=lambda x: (_RANK[x[1]['hw']], x[0]))
            d, r = mains[0]; rec['par'] = r
            if r['name']:
                for d2, r2 in mains:
                    if r2 is r or r2['name'] != r['name'] or r2['hw'] != r['hw']: continue
                    p1 = r['g'].interpolate(r['g'].project(pt)); p2 = r2['g'].interpolate(r2['g'].project(pt))
                    dot = (p1.x - pt.x) * (p2.x - pt.x) + (p1.y - pt.y) * (p2.y - pt.y)
                    sep = math.hypot(p1.x - p2.x, p1.y - p2.y)
                    if dot < 0 and 3 < sep < 45 and d2 < 40:
                        rec['med'] = (r, r2); break
        out.append(rec)
    return out

def _rotulos(c, cl):
    lab = []
    for rec in cl:
        if rec['par'] is None: lab.append(None)
        elif rec.get('med'): lab.append(('med', rec['par']['name'], rec['par']['hw']))
        else: lab.append(('side', rec['par']['name'] or rec['par']['id'], rec['par']['hw']))
    n = len(lab)
    def runs_of():
        runs = []
        for k in range(n):
            if runs and runs[-1][0] == lab[k]: runs[-1][2] = k
            else: runs.append([lab[k], k, k])
        return runs
    changed = True
    while changed:
        changed = False; runs = runs_of()
        for a, (lb, k0, k1) in enumerate(runs):
            ln = cl[k1]['s'] - cl[k0]['s']
            prev = runs[a - 1][0] if a > 0 else None; nxt = runs[a + 1][0] if a < len(runs) - 1 else None
            if ln < 90 and prev is not None and prev == nxt and lb != prev:
                for k in range(k0, k1 + 1): lab[k] = prev
                changed = True; break
            if ln < 40 and (a == 0 or a == len(runs) - 1) and len(runs) > 1:
                outro = nxt if a == 0 else prev
                if outro is not None and lb != outro:
                    for k in range(k0, k1 + 1): lab[k] = outro
                    changed = True; break
    return lab

def _familia(nome, hw):
    return [q for q in _RD if (q['name'] or q['id']) == nome and q['hw'] == hw]

def paralela(c):
    """devolve (linha nova, lista de flags por vértice da linha nova?) simplificado: só a linha"""
    cl = _classifica(c); lab = _rotulos(c, cl); n = len(lab)
    pts = []; adj = []
    for k in range(n):
        lb = lab[k]; rec = cl[k]; pt = rec['pt']; h = rec['h']
        if lb is None:
            pts.append((pt.x, pt.y)); adj.append(False); continue
        if lb[0] == 'med':
            if rec.get('med'): r, r2 = rec['med']
            else:
                ks = [q for q in range(n) if cl[q].get('med')]
                if not ks: pts.append((pt.x, pt.y)); adj.append(False); continue
                r, r2 = cl[min(ks, key=lambda q: abs(q - k))]['med']
            p1 = r['g'].interpolate(r['g'].project(pt)); p2 = r2['g'].interpolate(r2['g'].project(pt))
            pts.append(((p1.x + p2.x) / 2, (p1.y + p2.y) / 2)); adj.append(True); continue
        best = None
        for q in _familia(lb[1], lb[2]):
            d = q['g'].distance(pt)
            if d > 40: continue
            if _adiff(_heading(q['g'], q['g'].project(pt)), h) > math.radians(35): continue
            if best is None or d < best[0]: best = (d, q)
        if best is None:
            pts.append((pt.x, pt.y)); adj.append(False); continue
        g = best[1]['g']; s = g.project(pt); qq = g.interpolate(s)
        tx, ty = _tangent(g, s)
        if tx * math.cos(h) + ty * math.sin(h) < 0: tx, ty = -tx, -ty
        lx, ly = -ty, tx
        side = 1 if (pt.x - qq.x) * lx + (pt.y - qq.y) * ly >= 0 else -1
        ex = 0.0
        if s <= 0.01 or s >= g.length - 0.01: ex = (pt.x - qq.x) * tx + (pt.y - qq.y) * ty
        d = _FULL[best[1]['hw']] / 2 + _CGAP
        pts.append((qq.x + tx * ex + lx * side * d, qq.y + ty * ex + ly * side * d)); adj.append(True)
    # transição suave (até ~24 m) onde um trecho ajustado encontra um trecho mantido do OSM
    ss = [rec['s'] for rec in cl]
    novo = list(pts)
    for k in range(n):
        if adj[k]:
            # distância ao trecho não ajustado mais próximo
            dist = None
            for q in range(n):
                if not adj[q]:
                    dd = abs(ss[q] - ss[k])
                    if dist is None or dd < dist: dist = dd
            if dist is not None and dist < 24:
                w = dist / 24.0
                o = cl[k]['pt']
                novo[k] = (o.x + (pts[k][0] - o.x) * w, o.y + (pts[k][1] - o.y) * w)
    out = []
    for p in novo:
        if not out or math.dist(out[-1], p) > 0.4: out.append(p)
    if len(out) < 2: return c, False
    return LineString(out).simplify(0.3), any(adj)

# ---------- ciclovias ----------
cic = []; CIC_M = 0
for wid, (nd, tg) in W.items():
    isc = tg.get('highway') == 'cycleway'
    lane = any(k.startswith('cycleway') and v in ('lane', 'track', 'opposite_lane', 'shared_lane') for k, v in tg.items())
    if not (isc or lane): continue
    g = wgeom(wid, area=False)
    if g is None or not fozp.intersects(g): continue
    gm = to_m(g.intersection(foz))
    for part in (gm.geoms if hasattr(gm, 'geoms') else [gm]):
        if part.geom_type != 'LineString' or part.length < 8: continue
        part = part.simplify(0.4)
        cic.append(part)
# redesenha paralela à pista
_orig = list(cic); cic = []; _ajust = []
for part in _orig:
    novo, aj = paralela(part)
    cic.append(novo); _ajust.append(aj)
# pontas que se tocavam no OSM continuam se tocando
for it in range(2):
    for i, part in enumerate(cic):
        if part.length >= 40: continue
        cs = list(part.coords)
        for e in (0, -1):
            pe = Point(_orig[i].coords[e]); melhor = None
            for j, o in enumerate(_orig):
                if j == i: continue
                for f in (0, -1):
                    if Point(o.coords[f]).distance(pe) < 1.5 and _ajust[j]: melhor = cic[j].coords[f]
            if melhor is not None: cs[e] = melhor
        if len(cs) >= 2: cic[i] = LineString([cs[0], cs[-1]])
    for i, part in enumerate(cic):
        if part.length < 40: continue
        cs = list(part.coords)
        for e in (0, -1):
            pe = Point(_orig[i].coords[e])
            for j, o in enumerate(_orig):
                if j == i: continue
                for f in (0, -1):
                    if Point(o.coords[f]).distance(pe) < 1.5:
                        alvo = cic[j].coords[f]
                        if 0.05 < math.dist(cs[e], alvo) < 30: cs[e] = alvo
        cic[i] = LineString(cs)
# ---- continuidade das ciclovias (pos-processamento) ----
# 1) degraus laterais dentro de uma linha (saltos onde trecho ajustado encontra trecho mantido, ou mudanca de offset):
#    troca o degrau por uma curva suave (Hermite cubica) acompanhando as direcoes antes e depois
# 2) juncoes entre linhas que se tocavam no OSM (ou na saida da paralela) e ficaram separadas (> 0,5 m):
#    leva a ponta ate a outra linha, diluindo o deslocamento ao longo de ~30 m
# 3) tocos sobrepostos a outra linha sao removidos
def _cang(a, b): return math.atan2(b[1] - a[1], b[0] - a[0])
def _cdd(a, b): return math.degrees((b - a + math.pi) % (2 * math.pi) - math.pi)
def _ccum(p):
    s = [0.0]
    for i in range(1, len(p)): s.append(s[-1] + math.dist(p[i], p[i - 1]))
    return s
def _cpt(p, s, t):
    t = max(0, min(s[-1], t))
    for k in range(len(p) - 1):
        if s[k] <= t <= s[k + 1] + 1e-9:
            f = (t - s[k]) / max(1e-9, s[k + 1] - s[k]); return (p[k][0] + f * (p[k + 1][0] - p[k][0]), p[k][1] + f * (p[k + 1][1] - p[k][1]))
    return p[-1]
def _cdegraus(p, W=25, latmin=1.5, dev=30, dmax=40, maxsep=45):
    s = _ccum(p); n = len(p); out = []; lastj = -1
    for i in range(n - 1):
        if i < lastj: continue
        for j in range(i + 1, n):
            if s[j] - s[i] > maxsep: break
            ta = s[i]; tb = s[j]
            a0 = _cpt(p, s, ta - W); b1 = _cpt(p, s, tb + W)
            if ta - max(0, ta - W) < 4 or min(s[-1], tb + W) - tb < 4: continue
            ha = _cang(a0, p[i]); hb = _cang(p[j], b1)
            if abs(_cdd(ha, hb)) > dmax: continue
            hm = math.atan2(math.sin(ha) + math.sin(hb), math.cos(ha) + math.cos(hb))
            dx, dy = math.cos(hm), math.sin(hm)
            lat = (p[j][0] - p[i][0]) * (-dy) + (p[j][1] - p[i][1]) * dx
            if abs(lat) < latmin: continue
            big = max(abs(_cdd(hm, _cang(p[k], p[k + 1]))) for k in range(i, j))
            if big < dev: continue
            out.append((i, j, round(lat, 1))); lastj = j; break
    return out
def _ctan(p, s, t, W=12.0, before=True):
    if before: a = _cpt(p, s, max(0.0, t - W)); b = _cpt(p, s, t)
    else: a = _cpt(p, s, t); b = _cpt(p, s, min(s[-1], t + W))
    if math.dist(a, b) < 0.5: a = _cpt(p, s, max(0.0, t - 2 * W)); b = _cpt(p, s, min(s[-1], t + 2 * W))
    return _cang(a, b)
def _csuaviza(p, ext=30.0, maxit=40):
    p = [tuple(q) for q in p]; nfix = 0
    for _ in range(maxit):
        dg = _cdegraus(p)
        if not dg: break
        i, j, lat = dg[0]; s = _ccum(p)
        ta = max(0.0, s[i] - ext); tb = min(s[-1], s[j] + ext)
        Pa = _cpt(p, s, ta); Pb = _cpt(p, s, tb); Lc = math.dist(Pa, Pb)
        if Lc < 1: break
        ha = _ctan(p, s, ta, before=True) if ta > 0.5 else _cang(Pa, Pb)
        hb = _ctan(p, s, tb, before=False) if tb < s[-1] - 0.5 else _cang(Pa, Pb)
        chord = _cang(Pa, Pb)
        if abs(_cdd(ha, chord)) > 80: ha = chord
        if abs(_cdd(hb, chord)) > 80: hb = chord
        m0 = (math.cos(ha) * Lc, math.sin(ha) * Lc); m1 = (math.cos(hb) * Lc, math.sin(hb) * Lc)
        npts = max(4, int(Lc / 3)); novo = []
        for k in range(npts + 1):
            t = k / npts
            h00 = 2 * t**3 - 3 * t**2 + 1; h10 = t**3 - 2 * t**2 + t; h01 = -2 * t**3 + 3 * t**2; h11 = t**3 - t**2
            novo.append((h00 * Pa[0] + h10 * m0[0] + h01 * Pb[0] + h11 * m1[0], h00 * Pa[1] + h10 * m0[1] + h01 * Pb[1] + h11 * m1[1]))
        inside = [k for k in range(len(p)) if ta + 1e-6 < s[k] < tb - 1e-6]
        if inside: p = p[:inside[0]] + novo + p[inside[-1] + 1:]
        else:
            ka = max(k for k in range(len(p)) if s[k] <= ta + 1e-9); p = p[:ka + 1] + novo + p[ka + 1:]
        nfix += 1
    out = []
    for q in p:
        if not out or math.dist(out[-1], q) > 0.3: out.append(q)
    return out, nfix
def _cdesloca(p, e, alvo, L=30.0):
    p = [tuple(q) for q in p]
    if e == -1: p = p[::-1]
    s = _ccum(p); L = min(L, s[-1] * 0.9)
    dx, dy = alvo[0] - p[0][0], alvo[1] - p[0][1]
    ts = [s[k] for k in range(len(p)) if s[k] < L - 1e-6]
    n = max(2, int(L / 3)); ts = sorted(set(ts + [L * k / n for k in range(n + 1)]))
    novo = []
    for t in ts:
        q = _cpt(p, s, t); w = 1 - t / L; w = w * w * (3 - 2 * w)
        novo.append((q[0] + dx * w, q[1] + dy * w))
    p = novo + [p[k] for k in range(len(p)) if s[k] > L + 1e-6]
    if e == -1: p = p[::-1]
    return p
def _cjuncoes(refs, B, lim=0.5):
    # refs: lista de conjuntos de linhas de referencia (ex.: OSM original e saida da paralela)
    lb = [LineString(p) for p in B]; out = []
    for i in range(len(B)):
        for e in (0, -1):
            for j in range(len(B)):
                if j == i: continue
                if any(LineString(R[j]).distance(Point(R[i][e])) <= 3.0 for R in refs):
                    d = lb[j].distance(Point(B[i][e]))
                    if d > lim: out.append((i, e, j, round(d, 2)))
    return out
def _creliga(refs, B):
    B = [list(map(tuple, p)) for p in B]; fixed = []
    for it in range(4):
        qb = _cjuncoes(refs, B)
        if not qb: break
        for i, e, j, d in qb:
            lj = LineString(B[j]); pe = Point(B[i][e])
            if lj.distance(pe) <= 0.5: continue
            j_end = None
            for R in refs:
                for f in (0, -1):
                    if Point(R[j][f]).distance(Point(R[i][e])) <= 3.0: j_end = f
            if LineString(B[i]).length < 40:
                q = nearest_points(lj, pe)[0]; B[i][e] = (q.x, q.y)
            elif j_end is not None and LineString(B[j]).length < 40:
                q = nearest_points(LineString(B[i]), Point(B[j][j_end]))[0]; B[j][j_end] = (q.x, q.y)
            elif j_end is not None:
                a = B[i][e]; b = B[j][j_end]; m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                B[i] = _cdesloca(B[i], e, m); B[j] = _cdesloca(B[j], j_end, m)
            else:
                q = nearest_points(lj, pe)[0]; B[i] = _cdesloca(B[i], e, (q.x, q.y))
            fixed.append((i, e, j, d))
    return [[q for k, q in enumerate(p) if k == 0 or math.dist(q, p[k - 1]) > 0.05] for p in B], fixed
def continuidade_ciclovias(orig, pub):
    O_ = [[tuple(q) for q in p] for p in orig]; P_ = [list(map(tuple, p)) for p in pub]
    nd = 0; B = []
    for p in P_:
        q, n = _csuaviza(p); B.append(q); nd += n
    refs = [O_, P_]
    B, f1 = _creliga(refs, B)
    # tocos sobrepostos a outra linha
    drop = set()
    for i in range(len(B)):
        for j in range(len(B)):
            if i != j and j not in drop and LineString(B[i]).length < 120 and max(LineString(B[j]).distance(Point(q)) for q in B[i]) < 1.0:
                drop.add(i)
    keep = [i for i in range(len(B)) if i not in drop]
    refs = [[R[i] for i in keep] for R in refs]; B = [B[i] for i in keep]
    B, f2 = _creliga(refs, B)
    # encosta de vez pontas que ficaram entre 0,05 e 0,8 m de outra linha, se em alguma referencia estavam a <= 3 m
    snap = 0
    for i in range(len(B)):
        for e in (0, -1):
            for j in range(len(B)):
                if j == i: continue
                d = LineString(B[j]).distance(Point(B[i][e]))
                if 0.05 < d <= 0.8 and any(LineString(R[j]).distance(Point(R[i][e])) <= 3.0 for R in refs):
                    q = nearest_points(LineString(B[j]), Point(B[i][e]))[0]; B[i][e] = (q.x, q.y); snap += 1
    print('continuidade: degraus suavizados', nd, '| juncoes religadas', len(f1) + len(f2), '| tocos sobrepostos removidos', len(drop), '| pontas encostadas', snap)
    print('  restante: degraus', sum(len(_cdegraus(p)) for p in B), 'juncoes quebradas', len(_cjuncoes(refs, B)))
    return B

cic = [LineString(p) for p in continuidade_ciclovias([[(r1(x), r1(y)) for x, y in p.coords] for p in _orig], [[(r1(x), r1(y)) for x, y in p.coords] for p in cic])]
CIC_M = sum(p.length for p in cic)
print('ciclovias:', len(cic), 'trechos', round(CIC_M / 1000, 1), 'km', 'ajustadas', sum(_ajust))
cic = [[v for xy in part.coords for v in (r1(xy[0]), r1(xy[1]))] for part in cic]

cicU = unary_union(_orig).buffer(1.3, cap_style=2)   # canteiros continuam recortados pela ciclovia original do OSM (sem mudar os canteiros publicados)

# ---------- canteiros centrais (avenidas duplas do OSM) ----------
HW = {'trunk': 4.6, 'primary': 4.4, 'secondary': 4.0, 'tertiary': 3.8, 'trunk_link': 3.4, 'primary_link': 3.4, 'secondary_link': 3.2, 'tertiary_link': 3.2}
porNome = {}; todas = []
for g, tg in vias:
    hw = tg.get('highway')
    if tg.get('bridge') == 'yes' or tg.get('tunnel') == 'yes': continue
    w = HW.get(hw, 3.0 if hw in ('residential', 'unclassified', 'living_street') else 2.4 if hw in ('service',) else 0)
    if w: todas.append(g.buffer(w, cap_style=2))
    if hw in ('trunk', 'primary', 'secondary', 'tertiary') and tg.get('oneway') in ('yes', '-1') and tg.get('name') and tg.get('junction') != 'roundabout':
        porNome.setdefault(tg['name'], []).append((g, HW[hw]))
pista = unary_union(todas)
cant = []; CANT_M2 = 0
for nm, L in porNome.items():
    if len(L) < 2: continue
    U = unary_union([g for g, _ in L])
    fech = U.buffer(16, join_style=2, mitre_limit=3).buffer(-16, join_style=2, mitre_limit=3)
    med = fech.difference(unary_union([g.buffer(w, cap_style=2) for g, w in L])).difference(pista).difference(cicU)
    for p in (med.geoms if hasattr(med, 'geoms') else [med]):
        if p.geom_type != 'Polygon' or p.area < 40: continue
        p = p.buffer(-0.15).buffer(0.15)
        if p.is_empty: continue
        for q in (p.geoms if hasattr(p, 'geoms') else [p]):
            if q.geom_type != 'Polygon' or q.area < 40: continue
            larg = 2 * q.area / max(q.length, 1)
            if larg < 1.0 or larg > 22: continue
            if q.length / 2 < 30: continue
            if not fozp.contains(Point(*m2ll(q.centroid.x, q.centroid.y))): continue
            q = q.simplify(0.35)
            if q.is_empty or not q.is_valid: continue
            cant.append((nm, q)); CANT_M2 += q.area
import pickle; pickle.dump(cant, open(SRC + 'cant.pkl', 'wb'))
print('canteiros:', len(cant), 'polígonos', round(CANT_M2), 'm²', len({n for n, _ in cant}), 'avenidas')
CV = []; arvc = []
for nm, q in cant:
    tris = shapely.constrained_delaunay_triangles(q)
    rings = [list(q.exterior.coords)[:-1]] + [list(i.coords)[:-1] for i in q.interiors]
    vid = {}; verts = []
    for rg in rings:
        for x, y in rg: vid[(r1(x), r1(y))] = len(verts) // 2; verts += [r1(x), r1(y)]
    idx = []; ok = True
    for t in tris.geoms:
        cc = list(t.exterior.coords)[:3]
        ii = [vid.get((r1(x), r1(y))) for x, y in cc]
        if None in ii: ok = False; break
        idx += ii
    if not ok or not idx: continue
    CV.append({'v': verts, 'i': idx, 'r': [len(r) for r in rings]})
    larg = 2 * q.area / max(q.length, 1)
    if larg >= 3.0:
        e = q.buffer(-min(larg / 2 - 0.3, 1.6))
        for ln in ([e.exterior] if e.geom_type == 'Polygon' else [g.exterior for g in getattr(e, 'geoms', [])]):
            k = 5.0
            while k < ln.length:
                pt = ln.interpolate(k); hh = h01(round(pt.x), round(pt.y))
                arvc.append([r1(pt.x), r1(pt.y), 0 if hh < 0.55 else 1 if hh < 0.8 else 2]); k += 22 + 8 * hh
print('canteiros com malha:', len(CV), 'árvores/arbustos nos canteiros:', len(arvc))

# ---------- ICLI ----------
IN, IW, _ = load('icli.osm')
def iw(wid): return to_m(Polygon([IN[n][:2] for n in IW[wid][0]]))
icli_area = iw('360781829'); pier = iw('825732589')
IA = (-54.5118, -25.4400); ax, ay = ll2m(*IA)
icli = {'c': [r1(ax), r1(ay)], 'area': [[r1(x - ax), r1(y - ay)] for x, y in icli_area.simplify(0.5).exterior.coords][:-1],
        'pier': [[r1(x - ax), r1(y - ay)] for x, y in pier.exterior.coords][:-1]}
excl_ll.append(to_ll(icli_area))
icli['m'] = tri_poly(Polygon([(x, y) for x, y in icli['area']]))
# v2: o galpão grande de telhado cinza quadriculado (id 53381) sai e vira um hangar náutico desenhado pelo lazer-3d
ESC.append(53381)
icli['hang'] = {'c': [-99.8, 6.0], 'L': 109.3, 'W': 69.8, 'a': -71.1}


# ---------- quem está perto de qual clube (só para o relatório) ----------
clubes = []
for e in list(W.items()) + list(N.items()):
    pass

# ---------- tira as instâncias de modelo (casas/prédios do mapa) de dentro dos campos e cemitérios ----------
import struct, io
ANCHOR = tuple(json.load(open('data/modelos/indice.json'))['anchor']); EARTH_C = 2 * math.pi * 6371008.8
def mercxy(lon, lat): return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2
AX, AY = mercxy(*ANCHOR); UNIT = 1 / EARTH_C / math.cos(math.radians(ANCHOR[1]))
def to_local(lon, lat): x, y = mercxy(lon, lat); return (x - AX) / UNIT, -(y - AY) / UNIT
PL = prep(unary_union([transform(lambda x, y, z=None: to_local(*m2ll(x, y)), g) for g in LIMPA]))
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

excl = []
for g in excl_ll:
    for q in (g.geoms if hasattr(g, 'geoms') else [g]):
        if q.geom_type == 'Polygon': excl.append([[[round(x, 6), round(y, 6)] for x, y in q.exterior.coords]])
out = {'v': 1, 'esc': sorted(set(i for i in ESC if i is not None)), 'o': list(O), 'mxo': round(MXO, 3), 'p': camp, 'cem': cems, 'cic': cic, 'can': CV, 'arvc': arvc, 'icli': icli, 'excl': excl}
os.makedirs('data/lazer', exist_ok=True)
raw = json.dumps(out, separators=(',', ':'), ensure_ascii=False).encode()
with gzip.open('data/lazer/lazer.json.gz', 'wb', compresslevel=9) as f: f.write(raw)
print('json', len(raw), 'gz', os.path.getsize('data/lazer/lazer.json.gz'))
json.dump({'pitches': [(k, w) for k, _, w in pitch_rel]}, open(SRC + 'relatorio_pitches.json', 'w'))
