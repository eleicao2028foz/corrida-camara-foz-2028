"""Gera a camada extra da Perimetral Leste (trecho que falta nos tiles) e os viadutos 3D.
Saída: <out>/vias-extra.geojson e <out>/estruturas.json
Uso: .venv-gis/bin/python gerar_perimetral.py <out>"""
import glob, json, math, sys, os, pickle, collections
import xml.etree.ElementTree as ET
import shapely, shapely.wkb as W
from shapely.geometry import LineString, Point, box, mapping
from shapely.ops import transform, linemerge, unary_union
from shapely.strtree import STRtree
from pyproj import Transformer
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
ll2utm = Transformer.from_crs(4326, 31981, always_xy=True)
utm2ll = Transformer.from_crs(31981, 4326, always_xy=True)
ANCHOR = (-54.55, -25.52); EARTH_C = 2*math.pi*6371008.8
def merc(lon, lat): return (lon+180)/360, (1-math.log(math.tan(math.pi/4+math.radians(lat)/2))/math.pi)/2
AX, AY = merc(*ANCHOR); UNIT = 1/EARTH_C/math.cos(math.radians(ANCHOR[1]))
def to_local(lon, lat):
    x, y = merc(lon, lat); return [(x-AX)/UNIT, -(y-AY)/UNIT]
def kfac(lat): return math.cos(math.radians(ANCHOR[1]))/math.cos(math.radians(lat))  # m reais -> unidades locais

# ---------- OSM ----------
nodes = {}; ways = {}
for f in glob.glob('/workspace/modelos-3d/osm_api/*.osm'):
    r = ET.parse(f).getroot()
    for n in r.iter('node'): nodes[n.get('id')] = (float(n.get('lon')), float(n.get('lat')))
    for w in r.iter('way'):
        t = {x.get('k'): x.get('v') for x in w.iter('tag')}
        if 'highway' in t: ways[w.get('id')] = (t, [x.get('ref') for x in w.iter('nd')])
MAIN = {'motorway','motorway_link','trunk','trunk_link','primary','primary_link','secondary','secondary_link','tertiary','tertiary_link'}
MINOR = {'residential','unclassified','living_street'}
def utm_line(nds):
    co = [ll2utm.transform(*nodes[n]) for n in nds if n in nodes]
    return LineString(co) if len(co) >= 2 else None
def cls_of(t):
    h = t['highway']; one = t.get('oneway') in ('yes','1','-1') or h.startswith('motorway')
    if h.endswith('_link'): return 'local'
    if h in ('motorway','trunk'): return 'coletora' if one else 'estrutural'
    if h == 'primary': return 'coletora' if one else 'arterial'
    if h in ('secondary','tertiary'): return 'coletora'
    return 'local'

# ---------- vias dos tiles (z15) ----------
d = pickle.load(open('/workspace/calcadas-mapa/z15.pkl','rb'))
troads = [W.loads(w) for p, w, _ in d['roads']]
ttree = STRtree(troads)
def tile_dist(pt):
    idx = ttree.query(pt.buffer(40))
    return min((troads[i].distance(pt) for i in idx), default=999)

# ---------- 1) trechos que faltam (norte da Perimetral + alças da Saída 721A) ----------
ZONA = transform(lambda x, y, z=None: ll2utm.transform(x, y), box(-54.535, -25.528, -54.505, -25.487))
feats = []; faltam_m = 0
for wid, (t, nds) in ways.items():
    if t['highway'] not in MAIN: continue
    g = utm_line(nds)
    if g is None or not g.intersects(ZONA): continue
    L = g.length; n = max(2, int(L/6)+1)
    pts = [g.interpolate(i*L/(n-1)) for i in range(n)]
    miss = [tile_dist(p) > 13 for p in pts]
    run = []
    def flush():
        global faltam_m
        if len(run) >= 2:
            seg = LineString([(p.x, p.y) for p in run])
            if seg.length >= 25:
                faltam_m += seg.length
                feats.append({'type':'Feature','properties':{'k':'via','cls':cls_of(t),'osm':wid,'nome':t.get('name') or t.get('ref') or ''},
                              'geometry':mapping(transform(lambda x, y, z=None: utm2ll.transform(x, y), seg))})
    for p, m in zip(pts, miss):
        if m: run.append(p)
        else:
            if run: run.append(p)  # encosta na via existente
            flush(); run = [p] if False else []
    flush()
print('vias extra', len(feats), 'm', round(faltam_m))

# ---------- 2) estruturas ----------
adj = collections.defaultdict(set); way_of_edge = {}
for wid, (t, nds) in ways.items():
    if t['highway'] not in MAIN: continue
    for a, b in zip(nds, nds[1:]):
        if a in nodes and b in nodes:
            adj[a].add(b); adj[b].add(a); way_of_edge[(a, b)] = wid; way_of_edge[(b, a)] = wid
def U(n): return ll2utm.transform(*nodes[n])
SEEDS = {
  'Perimetral Leste × BR-277': ['1373771214'],
  'Viaduto Costa e Silva (BR-277)': [w for w, (t, _) in ways.items() if t.get('name') == 'Viaduto Costa e Silva' and (t.get('bridge') or t.get('embankment'))],
  'Perimetral Leste — Av. Maria Bubiak': ['1426886870'],
  'Perimetral Leste — Av. Felipe Wandscher': ['1455840438'],
  'Perimetral Leste — Av. General Meira': ['1172890153'],
  'Viaduto da Rodovia das Cataratas': ['1106081384', '1106081386'],
}
def chains(wids):
    """junta ways contíguas em polilinhas de nós"""
    segs = [list(ways[w][1]) for w in wids if w in ways]
    out = []
    while segs:
        cur = segs.pop(0); changed = True
        while changed:
            changed = False
            for s in segs:
                if s[0] == cur[-1]: cur += s[1:]
                elif s[-1] == cur[0]: cur = s[:-1] + cur
                elif s[-1] == cur[-1]: cur += s[::-1][1:]
                elif s[0] == cur[0]: cur = s[::-1][:-1] + cur
                else: continue
                segs.remove(s); changed = True; break
        out.append([n for n in cur if n in nodes])
    return out
def extend(chain, at_end, R, avoid):
    """caminha a partir da ponta seguindo a continuação mais reta"""
    path = []; prev, cur = (chain[-2], chain[-1]) if at_end else (chain[1], chain[0])
    dist = 0; seen = set(chain) | avoid
    while dist < R:
        px, py = U(prev); cx, cy = U(cur); hx, hy = cx-px, cy-py; hl = math.hypot(hx, hy) or 1
        best = None
        for nb in adj[cur]:
            if nb in seen: continue
            nx, ny = U(nb); vx, vy = nx-cx, ny-cy; vl = math.hypot(vx, vy) or 1
            ang = math.degrees(math.acos(max(-1, min(1, (hx*vx+hy*vy)/(hl*vl)))))
            if ang < 40 and (best is None or ang < best[0]): best = (ang, nb, vl)
        if not best: break
        seen.add(best[1]); path.append(best[1]); dist += best[2]; prev, cur = cur, best[1]
    return path
estr = []; masks = []; spans_utm = []; struct_nodes = set()
for nome, wids in SEEDS.items():
    for ch in chains(wids): struct_nodes |= set(ch)
for nome, wids in SEEDS.items():
    for ch in chains(wids):
        R = 100
        a = extend(ch, False, R, struct_nodes); b = extend(ch, True, R, struct_nodes)
        full = a[::-1] + ch + b
        # tipo de cada aresta da corrente
        P = [U(n) for n in full]; line = LineString(P)
        # densifica a cada 4 m guardando distância
        cum = [0]
        for (x0, y0), (x1, y1) in zip(P, P[1:]): cum.append(cum[-1] + math.hypot(x1-x0, y1-y0))
        s0 = cum[len(a)]; s1 = cum[len(a)+len(ch)-1]
        lo = max(0, s0-R); hi = min(cum[-1], s1+R)
        Ra = max(1, s0-lo); Rb = max(1, hi-s1)
        def kind_at(s):
            if s < s0 or s > s1: return 'rampa'
            i = max(0, min(len(ch)-2, next((k for k in range(len(a), len(a)+len(ch)-1) if cum[k+1] >= s), len(a)) - len(a)))
            w = way_of_edge.get((ch[i], ch[i+1]))
            return 'vao' if w and ways[w][0].get('bridge') else 'aterro'
        H = 6.5
        def z_at(s):
            def sm(t): t = max(0, min(1, t)); return t*t*(3-2*t)
            if s < s0: return H*sm((s-lo)/Ra) if s0 > lo else H
            if s > s1: return H*sm((hi-s)/Rb) if hi > s1 else H
            return H
        n = max(2, int((hi-lo)/4)+1); pts = []
        t0 = ways[wids[0]][0] if wids and wids[0] in ways else {}
        lanes = None
        for w in wids:
            if w in ways and ways[w][0].get('lanes'):
                try: lanes = int(ways[w][0]['lanes'])
                except: pass
        one = any(ways[w][0].get('oneway') in ('yes','1') for w in wids if w in ways)
        width = (lanes*3.4+1.8) if lanes else (9.5 if one else 13.0)
        for i in range(n):
            s = lo+(hi-lo)*i/(n-1); p = line.interpolate(s); lon, lat = utm2ll.transform(p.x, p.y)
            x, y = to_local(lon, lat); k = kfac(lat)
            pts.append([round(x, 2), round(y, 2), round(z_at(s)*k, 3), kind_at(s)])
        estr.append({'nome': nome, 'largura': round(width*kfac(-25.52), 2), 'pts': pts, 'comprimento': round(hi-lo), 'vao_m': round(s1-s0)})
        span = LineString(P[len(a):len(a)+len(ch)])
        spans_utm.append((span, width))
        masks.append({'type':'Feature','properties':{'k':'mascara','w':round(width+3,1)},
                      'geometry':mapping(transform(lambda x, y, z=None: utm2ll.transform(x, y), span))})
print('estruturas', [(e['nome'], e['comprimento'], e['vao_m'], e['largura']) for e in estr])
# vias que passam por baixo dos vãos: redesenhar por cima da máscara
sob = []
for span, wdt in spans_utm:
    zone = span.buffer(wdt/2 + 12)
    for wid, (t, nds) in ways.items():
        if t['highway'] not in MAIN | MINOR: continue
        if set(nds) & struct_nodes and wid in sum(SEEDS.values(), []): continue
        g = utm_line(nds)
        if g is None or not g.intersects(zone): continue
        if any(n in struct_nodes for n in nds) and g.difference(zone).length < 1: continue
        # ignora vias paralelas ao vão (a própria via/rampa)
        inter = g.intersection(zone.buffer(8))
        if inter.is_empty: continue
        for part in getattr(inter, 'geoms', [inter]):
            if part.geom_type != 'LineString' or part.length < 4: continue
            (x0, y0), (x1, y1) = part.coords[0], part.coords[-1]
            sx0, sy0 = span.coords[0]; sx1, sy1 = span.coords[-1]
            a1 = math.atan2(y1-y0, x1-x0); a2 = math.atan2(sy1-sy0, sx1-sx0)
            dang = abs(math.degrees((a1-a2+math.pi) % math.pi - math.pi/2)) if False else abs(((math.degrees(a1-a2)+90) % 180) - 90)
            if dang < 25: continue  # paralela: é a própria rodovia
            sob.append({'type':'Feature','properties':{'k':'sob','cls':cls_of(t) if t['highway'] in MAIN else 'local','osm':wid},
                        'geometry':mapping(transform(lambda x, y, z=None: utm2ll.transform(x, y), part.buffer(0).boundary if False else part))})
# máscara das vias planas dos tiles que correm sob os vãos (pode estar deslocada da via OSM)
TW = {'local':7,'binario':10,'coletora':10,'conectora':12,'especial':14,'arterial':16,'estrutural':20}
tprops = [p for p, w, _ in d['roads']]
for span, wdt in spans_utm:
    zone = span.buffer(wdt/2 + 16, cap_style=2)
    sx0, sy0 = span.coords[0]; sx1, sy1 = span.coords[-1]; a2 = math.atan2(sy1-sy0, sx1-sx0)
    for i in ttree.query(zone):
        inter = troads[i].intersection(zone)
        for part in getattr(inter, 'geoms', [inter]):
            if part.geom_type != 'LineString' or part.length < 6: continue
            (x0, y0), (x1, y1) = part.coords[0], part.coords[-1]
            a1 = math.atan2(y1-y0, x1-x0)
            if abs(((math.degrees(a1-a2)+90) % 180) - 90) > 25: continue
            masks.append({'type':'Feature','properties':{'k':'mascara','w':TW.get(tprops[i].get('cls'),10)+3},
                          'geometry':mapping(transform(lambda x, y, z=None: utm2ll.transform(x, y), part))})
print('sob', len(sob), 'mascaras', len(masks))
json.dump({'type':'FeatureCollection','features':feats + masks + sob}, open(f'{OUT}/vias-extra.geojson','w'), separators=(',',':'))
json.dump({'anchor': ANCHOR, 'altura': 6.5, 'estruturas': estr}, open(f'{OUT}/estruturas.json','w'), separators=(',',':'), ensure_ascii=False)
for f in [f'{OUT}/vias-extra.geojson', f'{OUT}/estruturas.json']: print(f, os.path.getsize(f))
