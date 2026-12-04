"""Varredura: remove objetos cuja planta sobrepõe o asfalto (tiles + vias-extra + viadutos).
Uso (venv-gis):
  python varrer_pistas.py --report [dir_mapa]
  python varrer_pistas.py --apply  [dir_mapa]
Não altera tiles PMTiles; filtra instâncias 3D, árvores (veg), postes/árvores de calçada
e volumes cívicos. Critérios: CENTRE_M / FRAC / VEG_M / POST_M.
"""
import argparse, gzip, json, math, os, sys, collections, shutil
from pathlib import Path
import numpy as np
from shapely.geometry import LineString, Point, Polygon, box, shape, mapping
from shapely.ops import transform
from shapely.strtree import STRtree
import shapely.wkb as W
from pyproj import Transformer
import pickle

# Critério: o objeto precisa estar *em cima do asfalto*, não só na calçada/fachada.
# Modelos: centróide a <= hw+CENTRE_M, ou ≥ FRAC da planta sobre o asfalto.
# Veg: ponto a <= hw+VEG_M. Postes/árvores de calçada: ponto a <= hw+POST_M.
CENTRE_M = 0.5
FRAC = 0.25
VEG_M = 0.8
POST_M = 0.25
CLS_W = {
    'local': 7, 'binario': 10, 'coletora': 10, 'conectora': 12,
    'especial': 14, 'arterial': 16, 'estrutural': 20,
}
ANCHOR = (-54.55, -25.52)
EARTH_C = 2 * math.pi * 6371008.8
ll2utm = Transformer.from_crs(4326, 31981, always_xy=True)
utm2ll = Transformer.from_crs(31981, 4326, always_xy=True)

def merc(lon, lat):
    return (lon + 180) / 360, (1 - math.log(math.tan(math.pi / 4 + math.radians(lat) / 2)) / math.pi) / 2

AX, AY = merc(*ANCHOR)
UNIT = 1 / EARTH_C / math.cos(math.radians(ANCHOR[1]))

def to_local(lon, lat):
    x, y = merc(lon, lat)
    return (x - AX) / UNIT, -(y - AY) / UNIT

def from_local(x, y):
    mx = AX + x * UNIT
    my = AY - y * UNIT
    lon = mx * 360 - 180
    lat = math.degrees(2 * math.atan(math.exp((1 - 2 * my) * math.pi)) - math.pi / 2)
    return lon, lat

def utm_of_local(x, y):
    return ll2utm.transform(*from_local(x, y))


def load_roads(mapa):
    """Lista de (geom_utm, half_width) cobrindo tiles, vias-extra e eixos dos viadutos."""
    segs = []
    pkl = Path('/workspace/calcadas-mapa/z15.pkl')
    d = pickle.load(open(pkl, 'rb'))
    for p, w, _ in d['roads']:
        g = W.loads(w)
        hw = CLS_W.get(p.get('cls'), 10) / 2
        if g.is_empty:
            continue
        geoms = list(g.geoms) if g.geom_type.startswith('Multi') else [g]
        for gg in geoms:
            if gg.geom_type == 'LineString' and gg.length >= 2:
                segs.append((gg, hw))

    extra = mapa / 'data/perimetral/vias-extra.geojson'
    if extra.exists():
        fc = json.load(open(extra))
        for f in fc['features']:
            k = f['properties'].get('k')
            if k not in ('via', 'sob'):
                continue
            hw = CLS_W.get(f['properties'].get('cls'), 10) / 2
            g = shape(f['geometry'])
            g = transform(lambda x, y, z=None: ll2utm.transform(x, y), g)
            geoms = list(g.geoms) if g.geom_type.startswith('Multi') else [g]
            for gg in geoms:
                if gg.geom_type == 'LineString' and gg.length >= 2:
                    segs.append((gg, hw))

    est = mapa / 'data/perimetral/estruturas.json'
    if est.exists():
        E = json.load(open(est))
        for s in E.get('estruturas', []):
            pts = s['pts']
            if len(pts) < 2:
                continue
            # pts em metros locais → lon/lat → UTM
            xy = [utm_of_local(p[0], p[1]) for p in pts]
            g = LineString(xy)
            hw = float(s.get('largura', 13)) / 2
            segs.append((g, hw))
    return segs


def make_index(segs):
    """bufs[i] corresponde a segs[i] (buffer vazio vira um ponto, para o índice não deslocar)."""
    bufs = []
    for g, hw in segs:
        b = g.buffer(hw, cap_style=2, join_style=2)
        bufs.append(b if not b.is_empty else g.centroid)
    tree = STRtree(bufs)
    return tree, bufs


def nearest_road(pt, tree, bufs, segs):
    """segs is list of (line, hw). tree/bufs index the asphalt buffers."""
    idx = tree.query(pt.buffer(40))
    best, bi = 999.0, -1
    for i in idx:
        dd = segs[i][0].distance(pt)
        if dd < best:
            best, bi = dd, i
    if bi < 0:
        return 999.0, 0.0, -1
    return best, segs[bi][1], bi

def overlap_frac(poly, tree, bufs):
    if poly.is_empty or poly.area <= 0:
        return 0.0
    parts = []
    for i in tree.query(poly):
        inter = bufs[i].intersection(poly)
        if not inter.is_empty:
            parts.append(inter)
    if not parts:
        return 0.0
    from shapely.ops import unary_union
    return min(1.0, unary_union(parts).area / poly.area)

def hits_road(geom, tree, bufs):
    """legado: interseção qualquer com o asfalto (sem margem)."""
    if geom.is_empty:
        return False
    for i in tree.query(geom):
        if bufs[i].intersects(geom):
            return True
    return False


DT = np.dtype([
    ('x', '<f4'), ('y', '<f4'), ('a', '<i2'),
    ('sx', '<u2'), ('sy', '<u2'), ('sz', '<u2'),
    ('m', '<u2'), ('v', 'u1'), ('l', 'u1'),
])


def model_footprint(rec, models):
    x, y, ang_i, sx, sy, sz, mi, v, l = rec
    m = models[int(mi)] if 0 <= int(mi) < len(models) else {'w': 8, 'd': 10}
    w = m['w'] * (sx / 1000.0)
    d = m['d'] * (sz / 1000.0)
    ang = ang_i / 10000.0
    # frente = (cos, sin) em eixos locais (x leste, y norte)
    fx, fy = math.cos(ang), math.sin(ang)
    px, py = -fy, fx  # +90° : largura
    # retângulo centrado: ±w/2 na lateral, ±d/2 na profundidade
    corners_loc = []
    for sw, sd in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)):
        corners_loc.append((x + px * sw + fx * sd, y + py * sw + fy * sd))
    corners_utm = [utm_of_local(cx, cy) for cx, cy in corners_loc]
    return Polygon(corners_utm), (x, y, w, d, from_local(x, y))


def scan_models(mapa, tree, bufs, segs):
    meta = json.loads(gzip.open(mapa / 'data/modelos/modelos.json.gz').read())
    models = meta['models']
    cells_dir = mapa / 'data/modelos/celulas'
    hits = []
    keep = {}
    total = 0
    by_kind = collections.Counter()
    by_cat = collections.Counter()
    for fn in sorted(cells_dir.glob('*.bin.gz')):
        raw = gzip.open(fn).read()
        arr = np.frombuffer(raw, dtype=DT)
        total += len(arr)
        kept = []
        for rec in arr:
            fp, info = model_footprint(rec, models)
            x, y, w, d, (lon, lat) = info
            pt = Point(utm_of_local(x, y))
            dist, hw, _ = nearest_road(pt, tree, bufs, segs)
            on_c = dist <= hw + CENTRE_M
            frac = overlap_frac(fp, tree, bufs) if (on_c or dist <= hw + 25) else 0.0
            if on_c or frac >= FRAC:
                m = models[int(rec['m'])] if int(rec['m']) < len(models) else {}
                kind = m.get('k', '?')
                cat = m.get('cat', '?')
                hits.append({
                    'cell': fn.name, 'lon': float(lon), 'lat': float(lat),
                    'w': float(w), 'd': float(d), 'k': kind, 'cat': cat,
                    'dist': float(dist), 'hw': float(hw), 'frac': float(frac),
                })
                by_kind[kind] += 1
                by_cat[cat] += 1
            else:
                kept.append(rec)
        keep[fn] = (arr, kept)
    return hits, keep, total, by_kind, by_cat


def scan_points(files, tree, bufs, segs, parse_items, slop):
    """parse_items(data) -> iterable of (Point_utm, item, meta_dict). Remove if dist<=hw+slop."""
    hits = []
    keep = {}
    total = 0
    for fn in files:
        raw = gzip.open(fn).read()
        data = json.loads(raw)
        items = list(parse_items(data))
        total += len(items)
        kept_items = []
        hit_here = []
        for geom, item, meta in items:
            dist, hw, _ = nearest_road(geom, tree, bufs, segs)
            if dist <= hw + slop:
                hit_here.append(meta)
                hits.append(meta)
            else:
                kept_items.append(item)
        keep[fn] = (data, kept_items, hit_here)
    return hits, keep, total


def veg_parser(data):
    for feat in data:
        if feat.get('properties', {}).get('kind') not in (None, 'tree', 'bush', 'shrub'):
            # still check all point features
            pass
        coords = feat['geometry']['coordinates']
        lon, lat = coords[0], coords[1]
        pt = Point(ll2utm.transform(lon, lat))
        kind = feat.get('properties', {}).get('kind', 'tree')
        yield pt, feat, {'lon': lon, 'lat': lat, 'kind': kind, 'id': feat.get('id')}


def apply_veg(keep):
    n = 0
    for fn, (data, kept, _) in keep.items():
        # rewrite list of features
        orig = len(data)
        if len(kept) == orig:
            continue
        with gzip.open(fn, 'wt') as f:
            json.dump(kept, f, separators=(',', ':'))
        n += orig - len(kept)
    return n


def calcadas_parser_factory(kind_key):
    def parse(data):
        # used only as placeholder; calcadas handled separately
        return []
    return parse


def scan_calcadas(mapa, tree, bufs, segs):
    d = mapa / 'data/calcadas'
    hits_p, hits_t = [], []
    keep = {}
    tot_p = tot_t = 0
    for fn in sorted(d.glob('*.gz')):
        if fn.name == 'index.json':
            continue
        data = json.loads(gzip.open(fn).read())
        ps, ts = data.get('p', []), data.get('t', [])
        tot_p += len(ps); tot_t += len(ts)
        kp, kt = [], []
        for rec in ps:
            lon, lat = rec[0], rec[1]
            pt = Point(ll2utm.transform(lon, lat))
            dist, hw, _ = nearest_road(pt, tree, bufs, segs)
            if dist <= hw + POST_M:
                hits_p.append({'lon': lon, 'lat': lat, 'kind': 'poste'})
            else:
                kp.append(rec)
        for rec in ts:
            lon, lat = rec[0], rec[1]
            pt = Point(ll2utm.transform(lon, lat))
            dist, hw, _ = nearest_road(pt, tree, bufs, segs)
            if dist <= hw + POST_M:
                hits_t.append({'lon': lon, 'lat': lat, 'kind': 'arvore_calcada'})
            else:
                kt.append(rec)
        keep[fn] = {'p': kp, 't': kt, 'np': len(ps) - len(kp), 'nt': len(ts) - len(kt)}
    return hits_p, hits_t, keep, tot_p, tot_t


def scan_volumes(mapa, tree, bufs):
    path = mapa / 'data/predios/volumes.json.gz'
    if not path.exists():
        return [], None, 0
    fc = json.loads(gzip.open(path).read())
    hits = []
    kept = []
    for f in fc['features']:
        g = shape(f['geometry'])
        if g.is_empty:
            kept.append(f); continue
        gu = transform(lambda x, y, z=None: ll2utm.transform(x, y), g)
        if hits_road(gu, tree, bufs):
            c = g.centroid
            hits.append({'lon': c.x, 'lat': c.y, 'id': f['properties'].get('id'),
                         'part': f['properties'].get('part'), 'label': f['properties'].get('label')})
        else:
            kept.append(f)
    return hits, (fc, kept, path), len(fc['features'])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--report', action='store_true')
    ap.add_argument('--apply', action='store_true')
    ap.add_argument('mapa', nargs='?', default=None)
    args = ap.parse_args()
    mapa = Path(args.mapa or '/workspace/varredura-wt/mapa-onibus').resolve()
    out_dir = Path('/workspace/modelos-3d/varredura')
    out_dir.mkdir(parents=True, exist_ok=True)

    print('mapa', mapa, flush=True)
    segs = load_roads(mapa)
    print('eixos de pista', len(segs), flush=True)
    tree, bufs = make_index(segs)
    print('buffers', len(bufs), flush=True)

    print('varrendo modelos 3D...', flush=True)
    mh, mkeep, mtot, by_kind, by_cat = scan_models(mapa, tree, bufs, segs)
    print(f'  modelos: {len(mh)} sobre a pista / {mtot}', dict(by_kind), flush=True)

    print('varrendo veg (árvores)...', flush=True)
    veg_files = sorted((mapa / 'data/veg').glob('*.gz'))
    vh, vkeep, vtot = scan_points(veg_files, tree, bufs, segs, veg_parser, VEG_M)
    v_by = collections.Counter(h['kind'] for h in vh)
    print(f'  veg: {len(vh)} sobre a pista / {vtot}', dict(v_by), flush=True)

    print('varrendo calçadas (postes e árvores)...', flush=True)
    cp, ct, ckeep, tot_p, tot_t = scan_calcadas(mapa, tree, bufs, segs)
    print(f'  postes calçada: {len(cp)} / {tot_p}', flush=True)
    print(f'  árvores calçada: {len(ct)} / {tot_t}', flush=True)

    print('varrendo volumes cívicos...', flush=True)
    volh, volkeep, voltot = scan_volumes(mapa, tree, bufs)
    print(f'  volumes: {len(volh)} / {voltot}', flush=True)

    # clusters for screenshots: grid 0.002° (~200m)
    def cluster(items, key_lon='lon', key_lat='lat'):
        g = collections.defaultdict(list)
        for it in items:
            k = (round(it[key_lon] / 0.002) * 0.002, round(it[key_lat] / 0.002) * 0.002)
            g[k].append(it)
        return sorted(g.items(), key=lambda kv: -len(kv[1]))

    # near Perimetral (east-north industrial + the new stretch)
    def near_perim(it):
        lon, lat = it['lon'], it['lat']
        return (-54.545 <= lon <= -54.505 and -25.536 <= lat <= -25.488) or \
               (-54.535 <= lon <= -54.510 and -25.555 <= lat <= -25.490)

    perim_models = [h for h in mh if near_perim(h)]
    print('\n=== clusters de MODELOS (top 15) ===')
    for (lon, lat), items in cluster(mh)[:15]:
        cats = collections.Counter(i['cat'] for i in items)
        print(f'  n={len(items):4d}  {lat:.5f},{lon:.5f}  {dict(cats)}')
    print('\n=== clusters de MODELOS perto da Perimetral (top 10) ===')
    for (lon, lat), items in cluster(perim_models)[:10]:
        cats = collections.Counter(i['cat'] for i in items)
        print(f'  n={len(items):4d}  {lat:.5f},{lon:.5f}  {dict(cats)}')
        for it in items[:8]:
            print(f'      {it["lat"]:.6f},{it["lon"]:.6f}  {it["cat"]} {it["w"]:.1f}x{it["d"]:.1f}m k={it["k"]}')

    print('\n=== clusters de VEG (top 8) ===')
    for (lon, lat), items in cluster(vh)[:8]:
        print(f'  n={len(items):4d}  {lat:.5f},{lon:.5f}')

    print('\n=== clusters de POSTES/ÁRVORES CALÇADA (top 8) ===')
    for (lon, lat), items in cluster(cp + ct)[:8]:
        kinds = collections.Counter(i['kind'] for i in items)
        print(f'  n={len(items):4d}  {lat:.5f},{lon:.5f}  {dict(kinds)}')

    report = {
        'centre_m': CENTRE_M, 'frac': FRAC, 'veg_m': VEG_M, 'post_m': POST_M,
        'modelos': {'total': mtot, 'sobre_pista': len(mh), 'por_tipo': dict(by_kind), 'por_cat': dict(by_cat)},
        'veg': {'total': vtot, 'sobre_pista': len(vh), 'por_tipo': dict(v_by)},
        'calcadas_postes': {'total': tot_p, 'sobre_pista': len(cp)},
        'calcadas_arvores': {'total': tot_t, 'sobre_pista': len(ct)},
        'volumes_civicos': {'total': voltot, 'sobre_pista': len(volh), 'ids': [h['id'] for h in volh]},
        'hits_modelos': mh,
    }
    json.dump(report, open(out_dir / 'relatorio.json', 'w'), separators=(',', ':'))
    # compact list of model hits for inspection
    with open(out_dir / 'modelos_sobre_pista.csv', 'w') as f:
        f.write('lat,lon,k,cat,w,d\n')
        for h in mh:
            f.write(f'{h["lat"]:.6f},{h["lon"]:.6f},{h["k"]},{h["cat"]},{h["w"]:.2f},{h["d"]:.2f}\n')
    print('\nrelatório em', out_dir)

    if not args.apply:
        print('somente relatório (passe --apply para gravar)')
        return

    # --- apply ---
    # modelos
    idx_path = mapa / 'data/modelos/indice.json'
    idx = json.load(open(idx_path))
    new_cells = []
    removed_m = 0
    for fn, (arr, kept) in mkeep.items():
        removed_m += len(arr) - len(kept)
        if not kept:
            fn.unlink()
            continue
        new_cells.append(fn.name[:-7] if fn.name.endswith('.bin.gz') else fn.stem)
        if len(kept) == len(arr):
            continue
        out = np.array(kept, dtype=DT)
        with gzip.open(fn, 'wb', compresslevel=9) as f:
            f.write(out.tobytes())
    idx['celulas'] = sorted(new_cells)
    idx['total'] = idx.get('total', mtot) - removed_m
    # keep last totals for audit
    idx['removidos_pista'] = removed_m
    json.dump(idx, open(idx_path, 'w'), separators=(',', ':'))
    print('gravado modelos, removidos', removed_m)

    # veg
    nv = apply_veg(vkeep)
    print('gravado veg, removidos', nv)

    # calcadas
    nc_p = nc_t = 0
    for fn, rec in ckeep.items():
        nc_p += rec['np']; nc_t += rec['nt']
        if rec['np'] or rec['nt']:
            with gzip.open(fn, 'wt') as f:
                json.dump({'p': rec['p'], 't': rec['t']}, f, separators=(',', ':'))
    print('gravado calçadas, postes', nc_p, 'árvores', nc_t)

    # volumes: only if any (civic) — be conservative; report but skip apply if it would
    # break a building (volumes are parts of named civic buildings).
    if volh:
        print('volumes cívicos sobre a pista (NÃO removidos automaticamente):', volh[:10], '…' if len(volh) > 10 else '')

    print('OK apply')

if __name__ == '__main__':
    main()
