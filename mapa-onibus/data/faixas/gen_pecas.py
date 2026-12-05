#!/usr/bin/env python3
"""Peças 3D (semáforo e poste de luz) convertidas offline do Kenney City Kit (Roads), licença CC0 1.0
(https://kenney.nl/assets/city-kit-roads; GLB via huggingface.co/datasets/XXIautomate/realm-cc0-library).
Decodificado com meshoptimizer (MIT) só aqui no gerador; o navegador recebe um binário próprio, sem GLTF.
Saída: data/faixas/pecas.bin.gz = cabeçalho JSON (4 bytes de tamanho + JSON) + vértices de 16 bytes:
 int16 x,y,z (cm; x leste, y norte, z cima) | int8 nx,ny,nz | uint8 r,g,b | uint8 flag | 3 bytes livres
 flag: 0 corpo, 1 lâmpada, 2 lente de cima (vermelha), 3 do meio (amarela), 4 de baixo (verde)."""
import json, struct, gzip, math, colorsys, sys
from PIL import Image
K = '/workspace/v3-notas/kenney/'
im = Image.open(K + 'traffic-light.webp').convert('RGB'); W, H = im.size
PECAS = [('semaforo', 'traffic-light', 4.8), ('poste', 'light-curved', 9.0)]
verts = []; meta = {}
for nome, arq, alt in PECAS:
    t = json.load(open(K + arq + '.json'))['tris']
    ys = [v[1] for v in t]; s = alt / (max(ys) - min(ys))
    tris = []
    for i in range(0, len(t), 3):
        tri = []
        for v in t[i:i + 3]:
            x, y, z, u, w = v
            c = im.getpixel((min(W - 1, int(u % 1 * W)), min(H - 1, int(w % 1 * H))))
            tri.append(((x * s, -z * s, (y - min(ys)) * s), c))
        tris.append(tri)
    # lentes: cores saturadas; ordena por altura em 3 faixas
    def sat(c): return colorsys.rgb_to_hsv(*[q / 255 for q in c])[1]
    lens = [tr for tr in tris if sat(tr[0][1]) > 0.45]
    hs = sorted(sum(p[2] for p, _ in tr) / 3 for tr in lens)
    v0 = len(verts)
    for tr in tris:
        (a, _), (b, _), (c, _) = tr
        ux, uy, uz = [b[k] - a[k] for k in range(3)]; vx, vy, vz = [c[k] - a[k] for k in range(3)]
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        L = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
        col = tr[0][1]; flag = 0
        if nome == 'poste' and min(col) > 245: flag = 1
        if nome == 'semaforo' and sat(col) > 0.45 and hs:
            h = sum(p[2] for p, _ in tr) / 3
            q = (h - hs[0]) / ((hs[-1] - hs[0]) or 1)
            flag = 2 if q > 0.66 else (3 if q > 0.33 else 4)
        for p, cc in tr:
            verts.append(struct.pack('<hhhbbbBBBBxxx', round(p[0] * 100), round(p[1] * 100), round(p[2] * 100),
                                     round(nx / L * 127), round(ny / L * 127), round(nz / L * 127), *cc, flag))
    meta[nome] = [v0, len(verts) - v0]
    xs = [p[0] for tr in tris for p, _ in tr]; ys2 = [p[1] for tr in tris for p, _ in tr]
    print(nome, 'tri', len(tris), 'x', round(min(xs), 2), round(max(xs), 2), 'y(norte)', round(min(ys2), 2), round(max(ys2), 2), 'lentes', len(lens))
hd = json.dumps({'pecas': meta, 'licenca': 'Kenney City Kit (Roads), CC0 1.0'}).encode()
raw = struct.pack('<I', len(hd)) + hd + b''.join(verts)
out = gzip.compress(raw, 9)
open(sys.argv[1] if len(sys.argv) > 1 else 'pecas.bin.gz', 'wb').write(out)
print('bytes', len(raw), 'gz', len(out))
