"""Assa telhados com forma no pacote de modelos (data/modelos/modelos.bin.gz + modelos.json.gz).
- Sobrados/edifícios residenciais de até 2 andares com laje (R531-R539, R611-R619, R691-R699): telhado de
  quatro águas (cerâmica) com beiral de 0,5 m sobre cada laje.
- Galpões e indústrias com laje plana (I511-I545): duas águas de zinco, caída baixa; os de cobertura solar
  (I546-I550) ficam planos. Casas (que já têm telhado inclinado) e comércio/prédios altos não mudam.
Rode da pasta mapa-onibus: python3 data/gen_telhados.py (é idempotente: marca o pacote com 'telhados')."""
import gzip, json, numpy as np
D = 'data/modelos/'
meta = json.loads(gzip.decompress(open(D + 'modelos.json.gz', 'rb').read()))
if meta.get('telhados'): raise SystemExit('pacote já tem telhados')
src = np.frombuffer(gzip.decompress(open(D + 'modelos.bin.gz', 'rb').read()), dtype=np.int16).reshape(-1, 4)
iT, iP = meta['mats'].index('telhado'), meta['mats'].index('parede')

def alvo(m):
    n = int(m['id'][1:])
    if m['k'] == 'r' and m['f'] <= 2 and (531 <= n <= 539 or 611 <= n <= 619 or 691 <= n <= 699): return 'quatro'
    if m['k'] == 'i' and 511 <= n <= 545: return 'duas'
    return None

def normal(a, b, c):
    a, b, c = map(np.array, (a, b, c))
    return np.cross(b - a, c - a)

def tri_out(out, a, b, c, mat, para_fora):
    # para_fora: vetor de referência; o pacote usa normal (b-a)x(c-a) apontando para fora
    if np.dot(normal(a, b, c), para_fora) < 0: b, c = c, b
    for p in (a, b, c): out.append([round(p[0]), round(p[1]), round(p[2]), mat])

def lajes(v):
    t = v.reshape(-1, 3, 4).astype(float)
    res = []
    for i in range(0, len(t) - 1):
        if (int(t[i, 0, 3]) & 255) != iT: continue
        n = normal(*t[i, :, :3])
        if n[1] <= 0 or abs(n[1]) / (np.linalg.norm(n) + 1e-9) < 0.97: continue
        y = t[i, 0, 1]
        # par: o outro triângulo do mesmo retângulo (adjacente, mesma altura, normal para cima)
        for j in (i - 1, i + 1):
            if j < 0 or j >= len(t) or (int(t[j, 0, 3]) & 255) != iT: continue
            if not np.allclose(t[j, :, 1], y): continue
            pts = np.vstack([t[i, :, :3], t[j, :, :3]])
            xs, zs = sorted(set(pts[:, 0])), sorted(set(pts[:, 2]))
            if len(xs) == 2 and len(zs) == 2:
                r = (xs[0], zs[0], xs[1], zs[1], y)
                if r not in res: res.append(r)
    return res

def telhado(out, r, tipo):
    x0, z0, x1, z1, y = r
    w, d = x1 - x0, z1 - z0
    if w * d < 2000 * 100: return 0            # < 20 m²: deixa plano
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    curto = min(w, d)
    if tipo == 'quatro':
        rise, ov = 0.20 * curto, 50
    else:
        rise, ov = 0.09 * curto, 30
    X0, X1, Z0, Z1 = x0 - ov, x1 + ov, z0 - ov, z1 + ov
    Y = y                                   # beiral na altura da laje
    longo_x = w >= d
    if tipo == 'quatro':
        h = (curto + 2 * ov) / 2                # cumeeira recuada metade do lado curto (águas a 45° em planta)
        if longo_x: ra, rb = (X0 + h, y + rise, cz), (X1 - h, y + rise, cz)
        else: ra, rb = (cx, y + rise, Z0 + h), (cx, y + rise, Z1 - h)
        c00, c10, c11, c01 = (X0, Y, Z0), (X1, Y, Z0), (X1, Y, Z1), (X0, Y, Z1)
        if longo_x:
            # águas compridas (z0 e z1) = trapézios; pontas (x0 e x1) = triângulos
            tri_out(out, c00, c10, rb, iT, (0, 1, -1)); tri_out(out, c00, rb, ra, iT, (0, 1, -1))
            tri_out(out, c01, c11, rb, iT, (0, 1, 1)); tri_out(out, c01, rb, ra, iT, (0, 1, 1))
            tri_out(out, c00, c01, ra, iT, (-1, 1, 0)); tri_out(out, c10, c11, rb, iT, (1, 1, 0))
        else:
            tri_out(out, c00, c01, rb, iT, (-1, 1, 0)); tri_out(out, c00, rb, ra, iT, (-1, 1, 0))
            tri_out(out, c10, c11, rb, iT, (1, 1, 0)); tri_out(out, c10, rb, ra, iT, (1, 1, 0))
            tri_out(out, c00, c10, ra, iT, (0, 1, -1)); tri_out(out, c01, c11, rb, iT, (0, 1, 1))
        return 6
    else:
        # duas águas: cumeeira ao longo do lado comprido; empenas (oitões) em parede, sem beiral nas pontas
        if longo_x:
            E0, E1 = x0, x1
            ra, rb = (E0, y + rise, cz), (E1, y + rise, cz)
            a0, a1, b0, b1 = (E0, Y, Z0), (E1, Y, Z0), (E0, Y, Z1), (E1, Y, Z1)
            tri_out(out, a0, a1, rb, iT, (0, 1, -1)); tri_out(out, a0, rb, ra, iT, (0, 1, -1))
            tri_out(out, b0, b1, rb, iT, (0, 1, 1)); tri_out(out, b0, rb, ra, iT, (0, 1, 1))
            tri_out(out, (E0, y, z0), (E0, y, z1), ra, iP, (-1, 0, 0)); tri_out(out, (E1, y, z0), (E1, y, z1), rb, iP, (1, 0, 0))
        else:
            E0, E1 = z0, z1
            ra, rb = (cx, y + rise, E0), (cx, y + rise, E1)
            a0, a1, b0, b1 = (X0, Y, E0), (X0, Y, E1), (X1, Y, E0), (X1, Y, E1)
            tri_out(out, a0, a1, rb, iT, (-1, 1, 0)); tri_out(out, a0, rb, ra, iT, (-1, 1, 0))
            tri_out(out, b0, b1, rb, iT, (1, 1, 0)); tri_out(out, b0, rb, ra, iT, (1, 1, 0))
            tri_out(out, (x0, y, E0), (x1, y, E0), ra, iP, (0, 0, -1)); tri_out(out, (x0, y, E1), (x1, y, E1), rb, iP, (0, 0, 1))
        return 6

partes, v0, mudou, tris = [], 0, 0, 0
for m in meta['models']:
    v = src[m['v0']:m['v0'] + m['vn']]
    tipo = alvo(m)
    extra = []
    if tipo:
        for r in lajes(v): tris += telhado(extra, r, tipo)
        if extra: mudou += 1
    novo = np.vstack([v, np.array(extra, dtype=np.int16).reshape(-1, 4)]) if extra else v
    if extra:
        m['h'] = round(max(m['h'], float(novo[:, 1].max()) / 100), 2)
    m['v0'], m['vn'] = v0, int(len(novo)); v0 += len(novo)
    partes.append(novo)
out = np.vstack(partes).astype('<i2')
meta['telhados'] = True
open(D + 'modelos.bin.gz', 'wb').write(gzip.compress(out.tobytes(), 9, mtime=0))
open(D + 'modelos.json.gz', 'wb').write(gzip.compress(json.dumps(meta, ensure_ascii=False, separators=(',', ':')).encode(), 9, mtime=0))
print('modelos com telhado novo:', mudou, 'triângulos novos:', tris, 'vértices:', len(src), '->', len(out))
