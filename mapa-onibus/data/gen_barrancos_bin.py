"""Reempacota data/rios/barrancos.json.gz (saída do gen_barrancos.py) em binário quantizado por célula.
Saída: data/rios/barrancos/indice.json + <cx>,<cy>.bin.gz (célula de 0,02°).
Formato da célula (little-endian): u16 nPoligonos; para cada um: u8 cor, u8 altura*10, u16 nAneis;
para cada anel: u16 nPontos, int32 x0, int32 y0 (graus*1e5), depois (n-1) pares int16 de deltas."""
import gzip, json, struct, os, math, collections
# rode da pasta mapa-onibus, depois do gen_barrancos.py; o .json.gz intermediário pode ser apagado
SRC = 'data/rios/barrancos.json.gz'; OUT = 'data/rios/barrancos'; CEL = 0.02; Q = 1e5
fc = json.loads(gzip.decompress(open(SRC, 'rb').read()))
cores = sorted({f['properties']['c'] for f in fc['features']})
cel = collections.defaultdict(list)
for f in fc['features']:
    rings = f['geometry']['coordinates']
    xs = [p[0] for p in rings[0]]; ys = [p[1] for p in rings[0]]
    cx = math.floor((min(xs) + max(xs)) / 2 / CEL); cy = math.floor((min(ys) + max(ys)) / 2 / CEL)
    cel[(cx, cy)].append(f)
os.makedirs(OUT, exist_ok=True)
for fn in os.listdir(OUT): os.remove(os.path.join(OUT, fn))
ind = {'cel': CEL, 'cores': cores, 'celulas': {}}
tot = 0
for (cx, cy), fs in sorted(cel.items()):
    b = bytearray(struct.pack('<H', len(fs)))
    bb = [1e9, 1e9, -1e9, -1e9]
    for f in fs:
        rings = f['geometry']['coordinates']
        b += struct.pack('<BBH', cores.index(f['properties']['c']), round(f['properties']['h'] * 10), len(rings))
        for r in rings:
            q = [(round(p[0] * Q), round(p[1] * Q)) for p in r]
            b += struct.pack('<Hii', len(q), q[0][0], q[0][1])
            for i in range(1, len(q)):
                dx, dy = q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]
                assert -32768 <= dx < 32768 and -32768 <= dy < 32768
                b += struct.pack('<hh', dx, dy)
            for p in r: bb = [min(bb[0], p[0]), min(bb[1], p[1]), max(bb[2], p[0]), max(bb[3], p[1])]
    z = gzip.compress(bytes(b), 9, mtime=0)
    open(os.path.join(OUT, '%d,%d.bin.gz' % (cx, cy)), 'wb').write(z); tot += len(z)
    ind['celulas']['%d,%d' % (cx, cy)] = [round(v, 5) for v in bb]
json.dump(ind, open(os.path.join(OUT, 'indice.json'), 'w'), separators=(',', ':'))
print('celulas', len(cel), 'total gz', tot, 'indice', os.path.getsize(os.path.join(OUT, 'indice.json')))
