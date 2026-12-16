"""Fachadas comerciais com letreiro na Av. Brasil e na Av. Juscelino Kubitschek (js/fachadas-3d.js) -> data/fachadas/fachadas.json.gz
   Fontes:
   - Predios do proprio mapa: camada 'buildings' de data/tiles-usuario.pmtiles (Open Buildings), com id, altura h e area a.
   - OpenStreetMap (API do OSM, recortes de 16/12/2026 em /workspace/fachadas-osm/t_*.osm): eixos das duas avenidas, vias,
     estabelecimentos (shop/amenity/office/tourism/craft/healthcare, nos e areas) com nome e categoria, building=commercial/retail.
   Regras:
   - Fachada = lado do predio virado para a avenida (normal apontando para ela), a ate ~32 m do eixo.
   - Comercial = tem estabelecimento do OSM no predio (ou logo em frente), ou building=commercial/retail no OSM.
   - Letreiro = nome real do OSM; sem nome, placa generica pela categoria (FARMACIA, LOJA...). Nunca inventa marca.
   - Ficam de fora predios ja trocados por outros modelos (esconder de hoteis, farmacias, mercados, postos, equipamentos,
     cidade, parque-templo) e igrejas, postos de combustivel, estacionamentos e pracas.
   Coordenadas em metros a partir de O (x leste, y norte). Rode da pasta mapa-onibus: python3 data/gen_fachadas.py"""
import gzip, json, math, re, glob, os, csv
import xml.etree.ElementTree as ET
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import unary_union
from shapely.strtree import STRtree
from pmtiles.reader import Reader, MmapSource
import mapbox_vector_tile

SRC = '/workspace/fachadas-osm/'
O = (-54.58, -25.53); MXO = 111320 * math.cos(math.radians(O[1])); MY = 110574
def ll2m(lon, lat): return ((lon - O[0]) * MXO, (lat - O[1]) * MY)
AVENIDAS = {'brasil': 'Avenida Brasil', 'jk': 'Avenida Juscelino Kubitschek'}

nodes, ways = {}, {}
for f in sorted(glob.glob(SRC + 't_*.osm')):
    r = ET.parse(f).getroot()
    for n in r.iter('node'): nodes[n.get('id')] = (float(n.get('lon')), float(n.get('lat')), {x.get('k'): x.get('v') for x in n.iter('tag')})
    for w in r.iter('way'): ways[w.get('id')] = ([n.get('ref') for n in w.iter('nd')], {x.get('k'): x.get('v') for x in w.iter('tag')})

def wpts(wid): return [ll2m(*nodes[n][:2]) for n in ways[wid][0] if n in nodes]
aven = {}
for k, nm in AVENIDAS.items():
    aven[k] = unary_union([LineString(wpts(w)) for w, (nds, t) in ways.items() if t.get('name') == nm and t.get('highway') in ('primary', 'secondary', 'tertiary', 'residential') and len(wpts(w)) > 1])

LARG = {'motorway': 16, 'trunk': 16, 'trunk_link': 9, 'primary': 14, 'primary_link': 8, 'secondary': 11, 'secondary_link': 8, 'tertiary': 9, 'tertiary_link': 7, 'residential': 8, 'unclassified': 7, 'living_street': 6, 'service': 4.5, 'pedestrian': 4}
vias = []
for w, (nds, t) in ways.items():
    h = t.get('highway')
    if h not in LARG or t.get('area') == 'yes': continue
    p = wpts(w)
    if len(p) < 2: continue
    larg = LARG[h]
    try: larg = float(t['width'].split()[0]) if 'width' in t else larg
    except Exception: pass
    calc = 0 if h == 'service' else 2.0
    vias.append(LineString(p).buffer(larg / 2 + calc, cap_style=2))
vias_u = unary_union(vias)

rd = Reader(MmapSource(open('data/tiles-usuario.pmtiles', 'rb')))
def tile_ll(z, x, y, px, py, ext):
    n = 2 ** z
    return (x + px / ext) / n * 360 - 180, math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + 1 - py / ext) / n))))
BB = (-54.615, -25.578, -54.580, -25.503)
z = 15; n = 2 ** z
tx = lambda lon: int((lon + 180) / 360 * n)
ty = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
B = {}
for x in range(tx(BB[0]), tx(BB[2]) + 1):
    for y in range(ty(BB[3]), ty(BB[1]) + 1):
        b = rd.get(z, x, y)
        if not b: continue
        b = gzip.decompress(b) if b[:2] == b'\x1f\x8b' else b
        d = mapbox_vector_tile.decode(b, default_options={"y_coord_down": False})
        if 'buildings' not in d: continue
        ext = d['buildings']['extent']
        for ft in d['buildings']['features']:
            g = ft['geometry']; polys = g['coordinates'] if g['type'] == 'MultiPolygon' else [g['coordinates']]
            ps = []
            for poly in polys:
                rings = [[ll2m(*tile_ll(z, x, y, p[0], p[1], ext)) for p in ring] for ring in poly]
                if len(rings[0]) >= 4: ps.append(Polygon(rings[0], rings[1:]).buffer(0))
            if not ps: continue
            P = unary_union(ps); fid = ft.get('id')
            if fid in B: B[fid]['poly'] = unary_union([B[fid]['poly'], P])
            else: B[fid] = {'id': fid, 'poly': P, 'h': float(ft['properties'].get('h', 6)), 'a': float(ft['properties'].get('a', 0))}
BL = list(B.values()); BT = STRtree([b['poly'] for b in BL])

ESC = set()
for f in ['js/hoteis-3d.js', 'js/cidade-3d.js', 'js/parque-templo-3d.js']:
    m = re.search(r'const DADOS = (\{.*?\});\n', open(f, encoding='utf-8').read())
    if m: ESC |= set(json.loads(m.group(1)).get('esconder', []))
for f in ['data/farmacias/farmacias.json.gz', 'data/mercados/mercados.json.gz', 'data/postos/postos.json.gz', 'data/equipamentos/equipamentos.json.gz']:
    ESC |= set(json.load(gzip.open(f)).get('esconder', []))
LOTES = []
for f in ['js/hoteis-3d.js', 'js/cidade-3d.js', 'js/parque-templo-3d.js']:
    m = re.search(r'const DADOS = (\{.*?\});\n', open(f, encoding='utf-8').read())
    if m:
        for poly in json.loads(m.group(1)).get('lotes', []):
            try: LOTES.append(Polygon([ll2m(*p) for p in poly[0]]).buffer(0))
            except Exception: pass
LOTES_U = unary_union(LOTES) if LOTES else Polygon()

ob = []
for wid, (nds, t) in ways.items():
    if 'building' in t and len(nds) >= 4 and nds[0] == nds[-1]:
        p = wpts(wid)
        if len(p) >= 4: ob.append((Polygon(p).buffer(0), t))
OBT = STRtree([o[0] for o in ob])
NAO_COM = {'parking', 'bench', 'place_of_worship', 'fuel', 'school', 'hospital', 'taxi', 'atm', 'clock', 'artwork', 'post_box', 'bus_station',
           'fire_station', 'townhall', 'toilets', 'shelter', 'telephone', 'drinking_water', 'waste_basket', 'bicycle_parking', 'charging_station',
           'police', 'kindergarten', 'college', 'university', 'library', 'theatre', 'cinema', 'community_centre', 'social_facility', 'grave_yard',
           'fountain', 'recycling', 'vending_machine', 'parcel_locker', 'bus_stop', 'events_venue'}
POIS = []
def cat_de(t):
    for k in ('shop', 'amenity', 'office', 'craft', 'healthcare', 'tourism'):
        if k in t: return k, t[k]
    return None, None
for nid, (lon, lat, t) in nodes.items():
    k, c = cat_de(t)
    if k: POIS.append({'id': 'n' + nid, 'g': Point(ll2m(lon, lat)), 't': t, 'k': k, 'c': c})
for wid, (nds, t) in ways.items():
    k, c = cat_de(t)
    if k and len(nds) >= 4 and nds[0] == nds[-1]:
        p = wpts(wid)
        if len(p) >= 4:
            POIS.append({'id': 'w' + wid, 'g': Polygon(p).buffer(0), 't': t, 'k': k, 'c': c})
PT = STRtree([p['g'] for p in POIS])

GEN = {
  'pharmacy': 'FARMÁCIA', 'chemist': 'FARMÁCIA', 'restaurant': 'RESTAURANTE', 'fast_food': 'LANCHONETE', 'cafe': 'CAFÉ', 'bar': 'BAR', 'pub': 'BAR',
  'ice_cream': 'SORVETERIA', 'bakery': 'PADARIA', 'pastry': 'CONFEITARIA', 'bank': 'BANCO', 'bureau_de_change': 'CÂMBIO', 'clothes': 'MODA',
  'shoes': 'CALÇADOS', 'supermarket': 'MERCADO', 'convenience': 'MERCADO', 'marketplace': 'MERCADO', 'furniture': 'MÓVEIS', 'bed': 'COLCHÕES',
  'hardware': 'MATERIAIS', 'doityourself': 'MATERIAIS', 'paint': 'TINTAS', 'trade': 'MATERIAIS', 'hotel': 'HOTEL', 'hostel': 'HOSTEL',
  'guest_house': 'POUSADA', 'motel': 'HOTEL', 'car': 'VEÍCULOS', 'car_repair': 'OFICINA', 'car_parts': 'AUTOPEÇAS', 'tyres': 'PNEUS',
  'car_rental': 'LOCAÇÃO', 'hairdresser': 'CABELEIREIRO', 'beauty': 'ESTÉTICA', 'optician': 'ÓTICA', 'jewelry': 'JOIAS',
  'mobile_phone': 'CELULARES', 'electronics': 'ELETRÔNICOS', 'electronics_repair': 'ELETRÔNICOS', 'laundry': 'LAVANDERIA', 'florist': 'FLORES',
  'garden_centre': 'FLORICULTURA', 'books': 'LIVRARIA', 'stationery': 'PAPELARIA', 'post_office': 'CORREIOS', 'dentist': 'DENTISTA',
  'clinic': 'CLÍNICA', 'doctors': 'CLÍNICA', 'veterinary': 'VETERINÁRIA', 'travel_agency': 'VIAGENS', 'lottery': 'LOTERIA', 'photo': 'FOTOS',
  'fabric': 'TECIDOS', 'interior_decoration': 'DECORAÇÃO', 'notary': 'CARTÓRIO', 'lawyer': 'ADVOCACIA', 'company': 'ESCRITÓRIO',
  'government': 'ATENDIMENTO', 'insurance': 'SEGUROS', 'financial': 'FINANCEIRA', 'language_school': 'IDIOMAS', 'coffee': 'CAFÉ',
}
PAL = {
  'FARMÁCIA': ('#0b7a3e', '#ffffff'), 'RESTAURANTE': ('#b3261e', '#ffffff'), 'LANCHONETE': ('#e07b00', '#ffffff'), 'PADARIA': ('#8a4b1f', '#fff4d6'),
  'CONFEITARIA': ('#c2185b', '#ffffff'), 'SORVETERIA': ('#e0529c', '#ffffff'), 'BANCO': ('#f2c200', '#0b2f6b'), 'HOTEL': ('#1f3f73', '#ffffff'),
  'CAFÉ': ('#4e342e', '#ffe0b2'), 'BAR': ('#3e2723', '#ffcc80'), 'MERCADO': ('#d32f2f', '#ffffff'), 'LOJA': ('#37474f', '#ffffff'),
}
PALETA = [('#c62828', '#ffffff'), ('#1565c0', '#ffffff'), ('#2e7d32', '#ffffff'), ('#6a1b9a', '#ffffff'), ('#ef6c00', '#ffffff'), ('#00838f', '#ffffff'), ('#283593', '#ffffff'), ('#ad1457', '#ffffff')]

def limpa_nome(s):
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'\s+(ltda\.?|me|eireli|epp|s/?a)\b.*$', '', s, flags=re.I)
    return s.upper()


# v2: nomes longos são abreviados com bom senso (sem cortar com "…"), para caber grandes no letreiro
ABREV = {
    'CENTRO DE NUTRIÇÃO INFANTIL': 'NUTRIÇÃO INFANTIL',
    'CORALINA PANIFICADORA E CONFEITARIA': 'CORALINA PANIFICADORA',
    'ARTESANI MANIPULAÇÃO DE FÓRMULAS': 'ARTESANI',
    'PRONAPI - PRODUTOS NATURAIS': 'PRONAPI NATURAIS',
    'SECRETARIA MUNICIPAL DE ASSISTÊNCIA SOCIAL': 'ASSISTÊNCIA SOCIAL',
    'CORREIOS - AGÊNCIA INTERNACIONAL': 'CORREIOS INTERNACIONAL',
    'CORREIOS - AGÊNCIA NAIPI': 'CORREIOS NAIPI',
    '2º TABELIONATO DE NOTAS PINHEIRO': 'TABELIONATO PINHEIRO',
    'CHURRASCARIA E PIZZARIA TROPICANA': 'CHURRASCARIA TROPICANA',
    'SHAWARMANIA - CASA DA ESFIHA': 'SHAWARMANIA',
    'CHE LAGARTO HOSTEL / CLH SUITES': 'CHE LAGARTO HOSTEL',
    'CATARATAS DECORAÇÃO E CONSTRUÇÃO': 'CATARATAS DECORAÇÃO',
    'FLORICULTURA MUNDO DAS PLANTAS': 'MUNDO DAS PLANTAS',
    'PANORAMA HOME CENTER': 'PANORAMA HOME CENTER',
    'SAHARA CAFÉ & CONFEITARIA': 'SAHARA CAFÉ',
    'BARBARELA SUCOS E LANCHES': 'BARBARELA LANCHES',
    'SALVATTI CATARATAS HOTEL': 'SALVATTI HOTEL',
    'FARMÁCIA COOPERFARMA': 'COOPERFARMA',
    'CEBRAC FOZ DO IGUAÇÚ': 'CEBRAC',
    'HOTEL FOZ DO IGUAÇU': 'HOTEL FOZ',
    'RESTAURANTE TOGETHER': 'TOGETHER',
}
def abrevia(t, lim=20):
    if t in ABREV: return ABREV[t]
    if len(t) <= lim: return t
    # tira partes depois de " - " ou " / " se o começo for um nome próprio razoável
    for sep in (' - ', ' / ', ' & '):
        if sep in t:
            p0 = t.split(sep)[0].strip()
            if 4 <= len(p0) <= lim: return p0
    pals = t.split()
    while len(pals) > 1 and len(' '.join(pals)) > lim: pals.pop()
    while pals and pals[-1] in ('E', 'DE', 'DA', 'DO', 'DAS', 'DOS', '&', '-'): pals.pop()
    return ' '.join(pals)

out = {'o': list(O), 'f': [], 'nomes': []}
nomes_idx = {}
def ni(s):
    if s not in nomes_idx: nomes_idx[s] = len(out['nomes']); out['nomes'].append(s)
    return nomes_idx[s]

relat = []
usados = set()
pulados = {'escondido': 0, 'nao_comercial': 0, 'sem_lado': 0}
for avk, AVL in aven.items():
    cand = [BL[i] for i in BT.query(AVL.buffer(40))]
    for b in cand:
        P = b['poly']
        if P.is_empty or P.geom_type != 'Polygon' or b['id'] in usados: continue
        if P.distance(AVL) > 34: continue
        if b['id'] in ESC or (not LOTES_U.is_empty and P.intersection(LOTES_U).area > 0.2 * P.area):
            pulados['escondido'] += 1; continue
        ring = list(P.exterior.coords)[:-1]
        if not Polygon(ring).exterior.is_ccw: ring = ring[::-1]
        lados = []
        for i in range(len(ring)):
            a = ring[i]; c = ring[(i + 1) % len(ring)]
            L = math.hypot(c[0] - a[0], c[1] - a[1])
            if L < 3.5: continue
            ex, ey = (c[0] - a[0]) / L, (c[1] - a[1]) / L
            nx, ny = ey, -ex
            mx, my = (a[0] + c[0]) / 2, (a[1] + c[1]) / 2
            q = AVL.interpolate(AVL.project(Point(mx, my)))
            vx, vy = q.x - mx, q.y - my; dl = math.hypot(vx, vy)
            if dl < 0.5: continue
            cosang = (vx * nx + vy * ny) / dl
            dist = Point(mx, my).distance(AVL)
            if cosang < 0.5 or dist > 32: continue
            lados.append({'a': a, 'e': (ex, ey), 'n': (nx, ny), 'L': L, 'd': dist})
        if not lados:
            pulados['sem_lado'] += 1; continue
        dentro = []
        for j in PT.query(P.buffer(14)):
            p = POIS[j]
            if p['g'].geom_type == 'Point':
                if P.buffer(2.5).contains(p['g']): dentro.append((0, p))
                elif P.distance(p['g']) < 12:
                    outros = [BL[k] for k in BT.query(p['g'].buffer(14))]
                    if all(o['poly'].distance(p['g']) >= P.distance(p['g']) - 0.01 for o in outros): dentro.append((P.distance(p['g']), p))
            else:
                if p['g'].intersection(P).area > 0.3 * min(p['g'].area, P.area): dentro.append((0, p))
        osm_com = False; osm_nao = False
        for j in OBT.query(P):
            op, t = ob[j]
            if op.intersection(P).area > 0.3 * min(op.area, P.area):
                if t.get('building') in ('commercial', 'retail', 'supermarket', 'office', 'kiosk') or 'shop' in t: osm_com = True
                if t.get('building') in ('church', 'cathedral', 'chapel', 'school', 'residential', 'house', 'apartments') or t.get('amenity') == 'place_of_worship': osm_nao = True
                if 'name' in t and t.get('building') in ('commercial', 'retail'):
                    dentro.append((0, {'id': 'b', 'g': op, 't': t, 'k': 'shop', 'c': 'yes'}))
        bons = [x for x in dentro if not (x[1]['c'] in NAO_COM and x[1]['k'] != 'shop')]
        ruins = [x for x in dentro if x[1]['c'] in NAO_COM and x[1]['k'] != 'shop']
        if not bons and (ruins or osm_nao) and not osm_com:
            pulados['nao_comercial'] += 1; continue
        if not bons and not osm_com:
            pulados['nao_comercial'] += 1; continue
        bons.sort(key=lambda x: (0 if 'name' in x[1]['t'] else 1, x[0]))
        poi = bons[0][1] if bons else None
        if poi:
            cat = GEN.get(poi['c']) or ('LOJA' if poi['k'] in ('shop', 'craft') else 'ESCRITÓRIO' if poi['k'] == 'office' else 'LOJA')
        else: cat = 'LOJA'
        nome = limpa_nome(poi['t']['name']) if poi and poi['t'].get('name') else ''
        real = bool(nome)
        texto = nome if real else cat
        texto = abrevia(texto)
        if cat in PAL: bg, fg = PAL[cat]
        elif real:
            hh = sum(ord(ch) * (i + 7) for i, ch in enumerate(nome)); bg, fg = PALETA[hh % len(PALETA)]
        else: bg, fg = ('#37474f', '#ffffff')
        h = b['h']
        lados.sort(key=lambda s: s['d'])
        L_out = []
        for s in lados[:3]:
            frente = LineString([s['a'], (s['a'][0] + s['e'][0] * s['L'], s['a'][1] + s['e'][1] * s['L'])])
            dv = frente.distance(vias_u)
            L_out.append([round(s['a'][0], 2), round(s['a'][1], 2), round(s['e'][0], 4), round(s['e'][1], 4), round(s['L'], 2), round(min(dv, 50), 1)])
        usados.add(b['id'])
        out['f'].append([b['id'], round(h, 1), ni(texto), cat, bg, fg, 1 if real else 0, avk, L_out])
        c = P.centroid
        relat.append((avk, b['id'], texto, 'real' if real else 'generico', cat, round(h, 1), len(L_out), round(O[0] + c.x / MXO, 6), round(O[1] + c.y / MY, 6)))

js = json.dumps(out, ensure_ascii=False, separators=(',', ':'))
os.makedirs('data/fachadas', exist_ok=True)
with gzip.open('data/fachadas/fachadas.json.gz', 'wb', compresslevel=9) as fo: fo.write(js.encode())
with open('/workspace/fachadas-osm/fachadas_lista.csv', 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['avenida', 'id', 'texto', 'tipo', 'categoria', 'altura', 'lados', 'lon', 'lat']); w.writerows(relat)
nr = sum(1 for f in out['f'] if f[6])
print('fachadas', len(out['f']), 'reais', nr, 'genericas', len(out['f']) - nr, pulados)
for avk in aven: print(avk, sum(1 for f in out['f'] if f[7] == avk), 'reais', sum(1 for f in out['f'] if f[7] == avk and f[6]))
print('lados', sum(len(f[8]) for f in out['f']), 'json', len(js.encode()), 'gz', os.path.getsize('data/fachadas/fachadas.json.gz'))
