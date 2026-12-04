# Varredura de objetos sobre a pista

Nada (casa, prédio, árvore, poste) pode ficar em cima do asfalto.

## Como rodar de novo (quando entrar uma via nova)

No worktree do mapa, com o venv-gis:

```
.venv-gis/bin/python mapa-onibus/data/pistas/varrer_pistas.py --report mapa-onibus
.venv-gis/bin/python mapa-onibus/data/pistas/varrer_pistas.py --apply  mapa-onibus
```

Usa as vias dos tiles (z15.pkl), `data/perimetral/vias-extra.geojson` e os eixos dos viadutos.
Remove das bases:

- instâncias 3D (`data/modelos/celulas`)
- árvores ilustrativas (`data/veg`)
- postes e árvores de calçada (`data/calcadas`)

Critério: centróide do prédio no asfalto (meia-largura da via + 0,5 m) ou ≥ 25 % da planta sobre a pista; pontos de árvore/poste no asfalto (com folga pequena). Não pega fachada nem calçada.

## Geração futura

`gerador/gerar_instancias.py` já recusa prédio cuja planta caia na pista (tiles + vias-extra).
`js/modelos-3d.js` ainda testa em tempo de execução as vias extras e os viadutos, para uma via nova não recolocá-los em cima do asfalto antes de rodar a varredura.
