"""Enxuga tiles-usuario.pmtiles: nos tiles z<=13 a camada 'buildings' fica só com o atributo 'r'
(a única coisa que a camada footprints-flat usa até o zoom 14). Geometria intocada: a edição é
feita direto no protobuf do MVT. Uso: python3 data/gen_tiles_leves.py entrada.pmtiles saida.pmtiles"""
import sys, gzip
from pmtiles.reader import Reader, MmapSource, all_tiles
from pmtiles.writer import Writer
from pmtiles.tile import tileid_to_zxy, zxy_to_tileid, Compression
from mapbox_vector_tile.Mapbox import vector_tile_pb2 as pb

MANTER = {'r'}

def enxuga(raw):
    t = pb.tile(); t.ParseFromString(raw)
    for L in t.layers:
        if L.name != 'buildings': continue
        keys = list(L.keys); vals = list(L.values)
        nk, nv, km, vm = [], [], {}, {}
        for f in L.features:
            tags = list(f.tags); novo = []
            for i in range(0, len(tags), 2):
                k = keys[tags[i]]
                if k not in MANTER: continue
                v = vals[tags[i + 1]]; vkey = v.SerializeToString()
                if k not in km: km[k] = len(nk); nk.append(k)
                if vkey not in vm: vm[vkey] = len(nv); nv.append(v)
                novo += [km[k], vm[vkey]]
            del f.tags[:]; f.tags.extend(novo)
        del L.keys[:]; L.keys.extend(nk)
        del L.values[:]
        for v in nv: L.values.add().CopyFrom(v)
    return t.SerializeToString()

def main(src, dst):
    f = open(src, 'rb'); r = Reader(MmapSource(f)); h = r.header(); md = r.metadata()
    gz = h['tile_compression'] == Compression.GZIP
    out = open(dst, 'wb'); w = Writer(out)
    antes = depois = 0
    tiles = sorted(all_tiles(r.get_bytes), key=lambda zt: zxy_to_tileid(*zt[0]))
    for (z, x, y), data in tiles:
        if z <= 13:
            raw = gzip.decompress(data) if gz else data
            novo = enxuga(raw)
            d2 = gzip.compress(novo, 9, mtime=0) if gz else novo
            antes += len(data); depois += len(d2); data = d2
        w.write_tile(zxy_to_tileid(z, x, y), data)
    w.finalize(h, md)
    print('z<=13: %d -> %d bytes' % (antes, depois))

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
