#!/usr/bin/env python3
"""Gera a grama procedural (sem textura de terceiros, sem licença a respeitar): tile 512x512 que repete sem emenda.
Três escalas de variação de tom (manchas largas, tufos, fio de grama) em volta de um verde natural.
Saída: data/images/grass-urban.webp (pixelRatio 2 = 256 px de tela por repetição). Rode em mapa-onibus/."""
import numpy as np
from PIL import Image
rng = np.random.default_rng(20261204)
N = 512

def ruido(escala, tamanho=N):
    """ruído periódico (sem emenda) filtrado na frequência: 'escala' = tamanho típico da mancha, em px"""
    f = rng.standard_normal((tamanho, tamanho))
    F = np.fft.fft2(f)
    fy = np.fft.fftfreq(tamanho)[:, None]; fx = np.fft.fftfreq(tamanho)[None, :]
    r = np.sqrt(fx * fx + fy * fy) * escala
    F *= np.exp(-(r ** 2))
    g = np.real(np.fft.ifft2(F)); g -= g.mean(); g /= g.std() + 1e-9
    return g

larga = ruido(90)      # manchas de sol/sombra, ~100 px
media = ruido(18)      # tufos
fina = ruido(2.2)      # grão de lâmina
# fios verticais (lâminas): ruído esticado na vertical
laminas = ruido(1.4)
laminas = (laminas + np.roll(laminas, 3, 0) + np.roll(laminas, 6, 0)) / 3

t = 0.55 * larga + 0.45 * media + 0.35 * fina + 0.25 * laminas      # tom (-3..3)
t = np.tanh(t / 1.6)
base = np.array([97.0, 150.0, 55.0])      # verde de gramado
claro = np.array([128.0, 172.0, 72.0])    # trecho com sol
escuro = np.array([68.0, 118.0, 42.0])    # trecho com sombra
img = np.where(t[..., None] > 0, base + (claro - base) * t[..., None], base + (base - escuro) * t[..., None])
# um pouco de variação de matiz (amarelado/azulado) nas manchas largas
img[..., 0] += larga * 3.0; img[..., 2] += larga * 2.0
Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save('data/images/grass-urban.webp', quality=78, method=6)

# praças e parques: mesmo levantamento de verde sobre o arquivo antigo (128 px), sem mudar o desenho
for nome in ('grass-park', 'grass-square'):
    a = np.asarray(Image.open(f'/workspace/voo-wt-notes/{nome}.orig.webp').convert('RGB')).astype(float)
    m = a.mean((0, 1))
    # +saturação e +luminosidade leves
    lum = a.mean(2, keepdims=True)
    a = lum + (a - lum) * 1.22
    a *= np.array([0.99, 1.03, 0.97])
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(f'data/images/{nome}.webp', quality=92, method=6)
