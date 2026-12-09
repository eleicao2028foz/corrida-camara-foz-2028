"""Painel das secretarias (Saúde e Educação): gera data/secretarias/locais.json.gz.
 Fontes:
  - Listas oficiais (data/secretarias/fontes/oficial.csv): Lista de Autoridades da Câmara Municipal de Foz (2025-1, PDF) —
    CMEIs, escolas municipais, colégios estaduais, CRAS e UPAs com endereço; e (fontes/ubs_cnes.csv) as UBS/USF do CNES.
  - Coordenadas: OSM (recorte em fontes/osm_candidatos.json, extraído dos blocos .osm de 04/12/2026 por extrair_osm.py);
    o que o OSM não tem é geocodificado pelo Nominatim (cache em fontes/geocache.json) e fica marcado como posição aproximada.
 Nada é inventado: só entra lugar que está numa lista oficial e tem coordenada (do OSM ou do endereço).
 Rode da pasta mapa-onibus: python3 data/gen_secretarias.py [--geocodificar]"""
import csv, json, gzip, re, os, sys, time, unicodedata, urllib.parse, urllib.request

D = 'data/secretarias/'
BBOX = (-54.595, -25.59, -54.30, -25.40)   # lon0, lat0, lon1, lat1 — só o lado brasileiro
def no_brasil(lon, lat): return BBOX[0] < lon < BBOX[2] and BBOX[1] < lat < BBOX[3]

CATS = {
  'saude': [{'id': 'ubs', 'nome': 'UBS', 'plural': 'UBS', 'cor': '#e07070'},
            {'id': 'upa', 'nome': 'UPA', 'plural': 'UPAs', 'cor': '#f2a23a'},
            {'id': 'cras', 'nome': 'CRAS', 'plural': 'CRAS', 'cor': '#9a7be0'}],
  'educacao': [{'id': 'municipal', 'nome': 'Escola municipal', 'plural': 'Escolas municipais', 'cor': '#c4845c'},
               {'id': 'estadual', 'nome': 'Escola estadual', 'plural': 'Escolas estaduais', 'cor': '#4f8fd0'},
               {'id': 'cmei', 'nome': 'CMEI', 'plural': 'CMEIs', 'cor': '#e6bf3f'}],
}

def norm(s):
    s = unicodedata.normalize('NFD', s or '').encode('ascii', 'ignore').decode().lower()
    s = re.sub(r'[^a-z0-9 ]', ' ', s)
    stop = {'cmei', 'escola', 'municipal', 'colegio', 'estadual', 'centro', 'educacao', 'infantil', 'professor', 'professora', 'profa', 'prof',
            'de', 'da', 'do', 'dos', 'das', 'e', 'd', 'ubs', 'upa', 'cras', 'unidade', 'basica', 'saude', 'ensino', 'fundamental', 'medio', 'cep',
            'civico', 'militar', 'em', 'ce', 'ceebja', 'dr', 'dra', 'doutor', 'pq', 'jd', 'jardim', 'vila', 'centros', 'cmeis', 'creche', 'cei', 'nucleo', 'usf'}
    return [t for t in s.split() if t not in stop and len(t) > 1]

def tipo_nome(n):
    n = unicodedata.normalize('NFD', n or '').encode('ascii', 'ignore').decode().lower()
    if 'estadual' in n or re.search(r'\bc\.?e\.?\b', n): return 'estadual'
    if 'cmei' in n or 'infantil' in n: return 'cmei'
    if 'municipal' in n: return 'municipal'
    return ''

def bonito(s):
    peq = {'de', 'da', 'do', 'dos', 'das', 'e', 'a', 'o'}
    sig = {'CMEI', 'CAIC', 'UBS', 'UPA', 'CRAS', 'CEEBJA', 'USF', 'AKLP', 'EM', 'II', 'III', 'IV', 'XXIII', 'I'}
    out = []
    for i, w in enumerate(re.split(r'(\s+)', s.strip())):
        if not w.strip(): out.append(' '); continue
        pre = ''; core = w
        m = re.match(r'^([(“"]*)(.*?)([)”"]*)$', w); pre, core, suf = m.groups()
        up = core.upper()
        if up in sig: c = up
        elif core.lower() in peq and i > 0: c = core.lower()
        else: c = core[:1].upper() + core[1:].lower()
        out.append(pre + c + suf)
    return ''.join(out)

def limpa_end(e):
    e = re.sub(r'\s*[–-]\s*CEP:?\s*[\d.\-]+.*$', '', e); e = re.sub(r'\s*CEP:?\s*[\d.\-]+.*$', '', e)
    e = re.sub(r'\bn[º°o]\s*', '', e); e = re.sub(r',\s*s/n', ', s/n', e)
    e = re.sub(r'\s+', ' ', e).strip(' ,–-')
    return e

def rua_num(e):
    e = limpa_end(e)
    m = re.match(r'^(.*?),?\s+(\d[\d.]*)\b', e)
    if m: return m.group(1).strip(' ,'), m.group(2).replace('.', '')
    return re.split(r'\s+[–-]\s+|,', e)[0].strip(), ''

def bairro(e):
    e = limpa_end(e)
    parts = re.split(r'\s+[–-]\s+|,\s*', e)
    return parts[-1] if len(parts) > 1 else ''

cache = json.load(open(D + 'fontes/geocache.json', encoding='utf-8')) if os.path.exists(D + 'fontes/geocache.json') else {}
def confere(nome, display):
    a = set(norm(nome)); b = set(norm(display.split(',')[0]))
    return bool(a) and len(a & b) / len(a) >= 0.6

def geocodar(q_street, num, bairro_, nome=''):
    chave = '|'.join([q_street, num, bairro_, nome])
    if chave in cache: return cache[chave]
    if '--geocodificar' not in sys.argv: return None
    def nom(params):
        u = 'https://nominatim.openstreetmap.org/search?' + urllib.parse.urlencode({**params, 'format': 'json', 'limit': 3, 'countrycodes': 'br', 'viewbox': '-54.65,-25.40,-54.30,-25.62', 'bounded': 1})
        time.sleep(1.1)
        req = urllib.request.Request(u, headers={'User-Agent': 'fozmapa-secretarias/1.0 (eleicao2028foz)'})
        try: return json.load(urllib.request.urlopen(req, timeout=30))
        except Exception as ex: print('nominatim erro', ex); return []
    res = None
    # 1) endereço com número: só vale se o Nominatim devolver o prédio/lugar (não a rua)
    if q_street and num:
        for r in nom({'street': num + ' ' + q_street, 'city': 'Foz do Iguaçu', 'state': 'Paraná'}):
            lon, lat = float(r['lon']), float(r['lat'])
            if no_brasil(lon, lat) and (r.get('class') in ('building', 'amenity') or r.get('type') in ('house', 'building', 'school', 'kindergarten', 'clinic')):
                res = [round(lon, 5), round(lat, 5), 'num', r.get('display_name', '')[:90]]; break
    # 2) pelo nome do lugar (só amenity)
    if not res and nome:
        for r in nom({'q': nome + ', Foz do Iguaçu'}):
            lon, lat = float(r['lon']), float(r['lat'])
            if no_brasil(lon, lat) and r.get('class') == 'amenity' and confere(nome, r.get('display_name', '')):
                res = [round(lon, 5), round(lat, 5), 'num', r.get('display_name', '')[:90]]; break
    # 3) só a rua (posição aproximada, no meio da rua)
    if not res and q_street:
        for r in nom({'street': q_street, 'city': 'Foz do Iguaçu', 'state': 'Paraná'}):
            lon, lat = float(r['lon']), float(r['lat'])
            if no_brasil(lon, lat):
                res = [round(lon, 5), round(lat, 5), 'rua', r.get('display_name', '')[:90]]; break
    cache[chave] = res
    json.dump(cache, open(D + 'fontes/geocache.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
    return res

osm = [o for o in json.load(open(D + 'fontes/osm_candidatos.json', encoding='utf-8')) if no_brasil(o['lon'], o['lat'])]
def onomes(o): return [o['tags'].get(k) for k in ('name', 'alt_name', 'official_name', 'short_name') if o['tags'].get(k)]

ALIAS_RUA = {'Rua Boanerges Borba Souto Maior': 'Rua Boanerjes Borba Sottomaior'}   # grafia que está no OSM
itens = []   # (sec, cat, nome, endereco, fone, fonte, forcado_osm)
for r in csv.DictReader(open(D + 'fontes/oficial.csv', encoding='utf-8')):
    if r['nome'] == 'COLÉGIOS ESTADUAIS' or r['sub'] == 'conveniada': continue
    sec = 'saude' if r['cat'] == 'saude' else 'educacao'
    itens.append(dict(sec=sec, cat=r['sub'], nome=bonito(r['nome']), end=limpa_end(r['endereco']), fone=r['fone'], fonte=r['fonte'], rua=(lambda t: (ALIAS_RUA.get(t[0], t[0]), t[1]))(rua_num(r['endereco'])), bairro=bairro(r['endereco'])))
for r in csv.DictReader(open(D + 'fontes/ubs_cnes.csv', encoding='utf-8')):
    rua, num = (rua_num(r['logradouro']) if r['logradouro'] else ('', ''))
    end = (r['logradouro'] + ' – ' if r['logradouro'] else '') + r['bairro']
    itens.append(dict(sec='saude', cat='ubs', nome=r['nome'], end=end, fone='', fonte=r['fonte'], rua=(rua, num), bairro=r['bairro']))

# UPAs: o OSM tem os dois pontos sem nome distinto; fixados pela posição (conferida com o endereço)
FORCA = {'UPA João Samek': 'n6935118686', 'UPA Dr. Walter Cavalcanti Barbosa': 'w473353897'}
usados = set(); resultado = []; relat = []
por_id = {o['id']: o for o in osm}
def achar(it):
    if it['nome'] in FORCA and FORCA[it['nome']] in por_id: return por_id[FORCA[it['nome']]], 1.0
    a = set(norm(it['nome'])); best = None; bs = 0
    for o in osm:
        if o['id'] in usados: continue
        for n in onomes(o):
            t = tipo_nome(n)
            if it['sec'] == 'educacao' and t and t != it['cat'] and not (it['cat'] == 'municipal' and t == 'cmei'): continue
            if it['cat'] == 'cmei' and t not in ('cmei', ''): continue
            b = set(norm(n))
            if not a or not b: continue
            s = len(a & b) / len(a | b)
            if s > bs: bs, best = s, o
    return (best, bs) if bs >= 0.5 else (None, bs)
# Coordenadas verificadas (CNES/INEP publicadas em diretórios, conferidas contra a geometria das ruas do OSM):
# têm prioridade sobre o geocodificador, mas nunca sobre um ponto casado direto no OSM.
VERIF = {}
if os.path.exists(D + 'fontes/coords_verificadas.csv'):
    for l in csv.DictReader(open(D + 'fontes/coords_verificadas.csv', encoding='utf-8'), delimiter='|'):
        VERIF[l['nome']] = l
itens.sort(key=lambda i: i['nome'])
for it in itens:
    o, s = achar(it)
    if o:
        usados.add(o['id']); lon, lat, prec, orig = round(o['lon'], 5), round(o['lat'], 5), 'osm', 'OSM ' + o['id']
    elif it['nome'] in VERIF:
        v = VERIF[it['nome']]
        lon, lat, prec, orig = round(float(v['lon']), 5), round(float(v['lat']), 5), v['prec'], 'Verificada: ' + v['fonte'] + ' [' + v['validacao'] + ']'
    else:
        g = geocodar(it['rua'][0], it['rua'][1], it['bairro'], it['nome'])
        if g: lon, lat, prec, orig = g[0], g[1], g[2], 'Nominatim: ' + g[3]
        else: lon = lat = None; prec = ''; orig = ''
    relat.append([it['sec'], it['cat'], it['nome'], it['end'], lon, lat, prec, orig, it['fonte']])
    if lon is not None: resultado.append((it, lon, lat, prec))

saida = {'v': 1, 'atualizado': time.strftime('%Y-%m-%d'), 'secretarias': {}}
for sec, cats in CATS.items():
    ids = [c['id'] for c in cats]
    lista = [[ids.index(it['cat']), lon, lat, it['nome'], it['end'], {'osm': 0, 'num': 1, 'rua': 2, 'bairro': 2}[prec]] for it, lon, lat, prec in resultado if it['sec'] == sec]
    saida['secretarias'][sec] = {'cats': cats, 'locais': lista}
os.makedirs(D, exist_ok=True)
with gzip.open(D + 'locais.json.gz', 'wt', encoding='utf-8', compresslevel=9) as f: json.dump(saida, f, ensure_ascii=False, separators=(',', ':'))
with open(D + 'relatorio.csv', 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f); w.writerow(['secretaria', 'categoria', 'nome', 'endereco', 'lon', 'lat', 'precisao', 'origem_coordenada', 'fonte_lista']); w.writerows(relat)
import collections
c = collections.Counter((r[0], r[1], r[6] or 'SEM COORDENADA') for r in relat)
for k in sorted(c): print(k, c[k])
print('osm sem uso (escolas públicas?):', len([o for o in osm if o['id'] not in usados and o['tags'].get('amenity') in ('school', 'kindergarten')]))
