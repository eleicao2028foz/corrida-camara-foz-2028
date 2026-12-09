# Extrai do OSM (blocos .osm de 04/12/2026 em /workspace/foz-isometrico-real/osm_tiles_city) escolas, creches, clínicas, hospitais e nomes UBS/UPA/CRAS -> /workspace/secretarias-osm/osm_bruto.json; osm_candidatos.json é o recorte (lado brasileiro) dele.
import glob, re, json, subprocess, xml.etree.ElementTree as ET
D='/workspace/foz-isometrico-real/osm_tiles_city/'
pat = r'k="(amenity|healthcare|social_facility)" v="(school|kindergarten|childcare|clinic|doctors|hospital|social_facility|centre|community_centre|university|college)'
files = subprocess.run(['grep','-lE','-e', pat, '-e','(CRAS|UBS|UPA|CMEI|Unidade B|Pronto Atend|Assist.ncia Social)'] + glob.glob(D+'*.osm'),capture_output=True,text=True).stdout.split()
print(len(files),'arquivos com candidatos')
KEEP=('amenity','healthcare','social_facility','name','alt_name','official_name','short_name','operator','operator:type','addr:street','addr:housenumber','addr:suburb','addr:neighbourhood','phone','website','opening_hours','emergency','isced:level','school:type','education','building','ref','description','amenity','healthcare:speciality','capacity','wikidata')
out={}
for f in files:
    r=ET.parse(f).getroot()
    nodes={n.get('id'):(float(n.get('lon')),float(n.get('lat'))) for n in r.iter('node')}
    def tg(e): return {x.get('k'):x.get('v') for x in e.iter('tag')}
    def want(t):
        s=' '.join(t.get(k,'') for k in ('name','alt_name','official_name','short_name'))
        return (t.get('amenity') in ('school','kindergarten','childcare','clinic','doctors','hospital','social_facility','community_centre','university','college')
                or 'healthcare' in t or 'social_facility' in t
                or re.search(r'\b(CRAS|UBS|UPA|CMEI|CREAS|CAPS)\b|Unidade B|Pronto Atend|Assist.ncia Social',s))
    for n in r.iter('node'):
        t=tg(n)
        if t and want(t): out['n'+n.get('id')]=dict(id='n'+n.get('id'),lon=float(n.get('lon')),lat=float(n.get('lat')),tags={k:v for k,v in t.items() if k in KEEP or k.startswith('name')},poly=0)
    for w in r.iter('way'):
        t=tg(w)
        if t and want(t):
            pts=[nodes[x.get('ref')] for x in w.iter('nd') if x.get('ref') in nodes]
            if not pts: continue
            out['w'+w.get('id')]=dict(id='w'+w.get('id'),lon=sum(p[0] for p in pts)/len(pts),lat=sum(p[1] for p in pts)/len(pts),tags={k:v for k,v in t.items() if k in KEEP or k.startswith('name')},poly=len(pts))
    for rel in r.iter('relation'):
        t=tg(rel)
        if t and want(t):
            ids=[m.get('ref') for m in rel.iter('member') if m.get('type')=='way']
            out.setdefault('r'+rel.get('id'),dict(id='r'+rel.get('id'),lon=None,lat=None,tags={k:v for k,v in t.items() if k in KEEP or k.startswith('name')},poly=-1,ways=ids))
json.dump(list(out.values()),open('/workspace/secretarias-osm/osm_bruto.json','w'),ensure_ascii=False)
print(len(out))
