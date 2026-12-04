#!/usr/bin/env python3
"""Tira árvores/arbustos que caem dentro de um prédio (pegada do cadastro OU retângulo do modelo 3D).

Fontes:
  - camada 'buildings' do data/tiles-usuario.pmtiles (zoom máximo);
  - instâncias de data/modelos/celulas/*.bin.gz (retângulo largura x profundidade de cada modelo,
    girado pelo ângulo da instância; é o que o modelos-3d.js desenha de verdade).
Cada prédio ganha uma folga de FOLGA_M. Reescreve data/veg/<célula>.gz sem os pontos dentro.
Rode na pasta mapa-onibus/:   python3 data/gen_veg_fora_predios.py [--dry]
É idempotente (rodar de novo não remove mais nada).
"""
import gzip, json, math, sys, glob, struct
from pmtiles.reader import Reader, MmapSource, all_tiles
import mapbox_vector_tile as mvt
from shapely.geometry import shape, Point, Polygon
from shapely.affinity import rotate, translate
from shapely.strtree import STRtree

FOLGA_M = 1.0
ANCHOR = (-54.55, -25.52)           # mesma âncora do gerador dos modelos
C = 40075016.686
C0 = math.cos(math.radians(ANCHOR[1]))
DRY = '--dry' in sys.argv


def _my(l):
    return math.log(math.tan(math.pi / 4 + math.radians(l) / 2))


def loc(lon, lat):                  # metros locais (x leste, y norte) a partir da âncora, como o modelos-3d.js
    return (lon - ANCHOR[0]) / 360 * C * C0, (_my(lat) - _my(ANCHOR[1])) * C * C0 / (2 * math.pi)


def tile_pt(z, x, y, ext, px, py):
    n = 2 ** z
    lon = (x + px / ext) / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * (y + py / ext) / n))))
    return loc(lon, lat)


def pegadas():
    src = MmapSource(open('data/tiles-usuario.pmtiles', 'rb'))
    zmax = Reader(src).header()['max_zoom']
    out = []
    for (z, x, y), data in all_tiles(src):
        if z != zmax:
            continue
        lay = mvt.decode(gzip.decompress(data), default_options={'y_coord_down': True}).get('buildings')
        if not lay:
            continue
        ext = lay.get('extent', 4096)
        for ft in lay['features']:
            g = ft['geometry']
            def conv(c):
                if isinstance(c[0], (int, float)):
                    return list(tile_pt(z, x, y, ext, c[0], c[1]))
                return [conv(i) for i in c]
            try:
                p = shape({'type': g['type'], 'coordinates': conv(g['coordinates'])})
                p = p if p.is_valid else p.buffer(0)
                if not p.is_empty:
                    out.append(p.buffer(FOLGA_M))
            except Exception:
                pass
    return out


def retangulos():
    M = json.loads(gzip.decompress(open('data/modelos/modelos.json.gz', 'rb').read()))['models']
    out = []
    for p in glob.glob('data/modelos/celulas/*.bin.gz'):
        b = gzip.decompress(open(p, 'rb').read())
        for i in range(len(b) // 20):
            x, y, ang, sx, sy, sz, mi, vi, lit = struct.unpack_from('<ffhHHHHBB', b, i * 20)
            m = M[mi]
            w, d = sx / 1000 * m['w'] + 2 * FOLGA_M, sz / 1000 * m['d'] + 2 * FOLGA_M
            r = Polygon([(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)])
            # no shader: eixo x do modelo = (-sen a, cos a); eixo z = (cos a, sen a)  => giro de (a - 90°) no plano
            r = rotate(r, math.degrees(ang / 10000) - 90, origin=(0, 0))
            out.append(translate(r, x, y))
    return out


def main():
    A, B = pegadas(), retangulos()
    print('pegadas do cadastro:', len(A), ' retângulos de modelos:', len(B))
    polys = A + B
    tree = STRtree(polys)
    tot = {'tree': 0, 'bush': 0}; kept = {'tree': 0, 'bush': 0}; cells = 0
    for path in sorted(glob.glob('data/veg/*.gz')):
        feats = json.loads(gzip.decompress(open(path, 'rb').read()))
        out = []; changed = False
        for ft in feats:
            k = ft.get('properties', {}).get('kind')
            c = (ft.get('geometry') or {}).get('coordinates')
            if k in tot and c:
                tot[k] += 1
                pt = Point(*loc(c[0], c[1]))
                if any(polys[i].contains(pt) for i in tree.query(pt)):
                    changed = True
                    continue
                kept[k] += 1
            out.append(ft)
        if changed:
            cells += 1
            if not DRY:
                with gzip.GzipFile(path, 'wb', mtime=0) as g:
                    g.write(json.dumps(out, separators=(',', ':'), ensure_ascii=False).encode('utf-8'))
    print('células alteradas:', cells)
    for k in tot:
        print(k, 'antes', tot[k], 'depois', kept[k], 'removidos', tot[k] - kept[k])


main()
