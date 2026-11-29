#!/usr/bin/env python3
"""Gera JSON estático de histórico por secretaria (2011–2026).

Fonte: exportações somente-leitura do Supabase 'Noticias Foz'
(tabelas noticias, noticia_fontes, noticia_politicos).

Saldo do ano (nivel 0–100): 100 * problemas / (problemas + positivas),
na mesma direção do termômetro (100 = vermelho / mais problemas,
0 = verde / mais positivas). Só notas → 50. Sem notícia → null.

Top 3: mais fontes em noticia_fontes, depois políticos citados,
desempate pela data mais recente.

Resumo: 2–3 frases factuais a partir de contagens, temas que se
repetem nos títulos e o destaque; nada é inventado.
"""
from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = Path("/tmp/hist-src")
ANOS = list(range(2011, 2027))
HOJE = date(2026, 11, 29)

NOMES = {
    "prefeitura": ("Prefeitura (Gabinete)", "a Prefeitura (Gabinete)"),
    "administracao": ("Secretaria de Administração", "a Secretaria de Administração"),
    "fundacao": ("Fundação Cultural", "a Fundação Cultural"),
    "meio_ambiente": ("Secretaria de Meio Ambiente", "a Secretaria de Meio Ambiente"),
    "obras": ("Secretaria de Obras", "a Secretaria de Obras"),
    "educacao": ("Secretaria de Educação", "a Secretaria de Educação"),
    "planejamento": ("Secretaria de Planejamento", "a Secretaria de Planejamento"),
    "hospital": ("Hospital Municipal", "o Hospital Municipal"),
    "fozhabita": ("Fozhabita", "o Fozhabita"),
    "foztrans": ("Foztrans", "o Foztrans"),
    "turismo": ("Secretaria de Turismo", "a Secretaria de Turismo"),
    "guarda": ("Guarda Municipal", "a Guarda Municipal"),
    "financas": ("Secretaria de Finanças", "a Secretaria de Finanças"),
    "esporte": ("Secretaria de Esportes", "a Secretaria de Esportes"),
    "saude": ("Secretaria de Saúde", "a Secretaria de Saúde"),
}

# Órgãos do banco sem prédio correspondente no mapa.
FORA_DO_MAPA = {
    "assistencia": "Assistência Social",
    "sanepar": "Sanepar",
    "copel": "Copel",
}

TIPO_UI = {"ruim": "problema", "bom": "positivo", "neutro": "nota"}

STOP = {
    "a", "o", "os", "as", "um", "uma", "uns", "umas", "de", "da", "do", "das", "dos",
    "e", "em", "no", "na", "nos", "nas", "para", "pra", "por", "com", "sem", "que",
    "se", "ao", "à", "às", "aos", "como", "mais", "menos", "ja", "já", "tambem",
    "também", "entre", "sobre", "apos", "após", "ate", "até", "quando", "onde",
    "qual", "quais", "seu", "sua", "seus", "suas", "este", "esta", "isso", "isto",
    "aquele", "aquela", "nao", "não", "nem", "mas", "ou", "é", "foi", "ser", "ter",
    "tem", "ha", "há", "sera", "será", "sao", "são", "foram", "pelo", "pela", "pelos",
    "pelas", "num", "numa", "dele", "dela", "deles", "delas", "ele", "ela", "eles",
    "elas", "eu", "tu", "nos", "nós", "voce", "você", "me", "te", "lhe", "lhes",
    "foi", "vai", "vao", "vão", "pode", "podem", "deve", "devem", "apos", "apos",
    "foz", "iguacu", "iguaçu", "iguacu", "cidade", "municipio", "município",
    "prefeitura", "secretaria", "municipal", "publico", "público", "publica",
    "pública", "nesta", "neste", "nessa", "nesse", "neste", "ainda", "depois",
    "antes", "hoje", "amanha", "amanhã", "ontem", "agora", "durante", "contra",
    "segundo", "diz", "disse", "afirma", "anuncia", "anunciou", "divulga",
    "divulgou", "confirma", "confirmou", "apresenta", "novo", "nova", "novos",
    "novas", "dia", "dias", "ano", "anos", "mes", "mês", "semana", "semanas",
    "feira", "segunda", "terca", "terça", "quarta", "quinta", "sexta", "sabado",
    "sábado", "domingo", "janeiro", "fevereiro", "marco", "março", "abril",
    "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro",
    "dezembro", "r", "rs", "mil", "milhao", "milhão", "milhoes", "milhões",
    "pr", "parana", "paraná", "brasil", "brasileiro", "brasileira", "n",
    "apos", "apos", "serao", "serão", "tera", "terá", "terao", "terão",
    "esta", "está", "estao", "estão", "fara", "fará", "ficara", "ficará",
    "sido", "sendo", "tendo", "feito", "feita", "parte", "caso", "casos",
    "apos", "apos", "geral", "local", "locais", "area", "área", "setor",
}

# Palavras do próprio órgão não entram como "tema recorrente".
STOP_SEC = {
    "prefeitura": {"prefeitura", "gabinete", "prefeito", "prefeita", "palacio", "palácio"},
    "administracao": {"administracao", "administração", "administrativa", "servidor", "servidores"},
    "fundacao": {"fundacao", "fundação", "cultural", "cultura"},
    "meio_ambiente": {"meio", "ambiente", "ambiental"},
    "obras": {"obra", "obras"},
    "educacao": {"educacao", "educação", "escolar", "escolares"},
    "planejamento": {"planejamento", "urbano"},
    "hospital": {"hospital", "municipal", "padre", "germano", "lauck"},
    "fozhabita": {"fozhabita", "habitacao", "habitação"},
    "foztrans": {"foztrans", "transito", "trânsito"},
    "turismo": {"turismo", "turistico", "turístico", "turistica", "turística"},
    "guarda": {"guarda", "municipal", "gm"},
    "financas": {"financas", "finanças", "financeiro", "financeira"},
    "esporte": {"esporte", "esportes", "esportivo", "esportiva"},
    "saude": {"saude", "saúde"},
}

MESES = {
    1: "janeiro", 2: "fevereiro", 3: "março", 4: "abril", 5: "maio", 6: "junho",
    7: "julho", 8: "agosto", 9: "setembro", 10: "outubro", 11: "novembro", 12: "dezembro",
}


def norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s.lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s


def tokens(title: str) -> list[str]:
    t = norm(title)
    t = re.sub(r"https?://\S+", " ", t)
    t = re.sub(r"[^a-z0-9áéíóúàâêôãõçü\s-]", " ", t)
    t = t.replace("-", " ")
    words = [w for w in t.split() if len(w) >= 3]
    return words


def orig_tokens(title: str) -> list[str]:
    t = re.sub(r"https?://\S+", " ", title or "")
    t = re.sub(r"[^\wÁÉÍÓÚÀÂÊÔÃÕÇÜáéíóúàâêôãõçü\s-]", " ", t, flags=re.UNICODE)
    return [w for w in re.split(r"[\s-]+", t) if w]


def temas(titulos: list[str], sec: str, limite: int = 3) -> list[tuple[str, int]]:
    stop_n = {norm(w) for w in (STOP | STOP_SEC.get(sec, set()))}
    connectors = {"e", "de", "da", "do", "das", "dos"}
    uni: Counter[str] = Counter()
    multi: Counter[str] = Counter()
    surface: dict[str, Counter[str]] = defaultdict(Counter)

    def remember(key: str, label: str) -> None:
        surface[key][label] += 1

    for tit in titulos:
        raw = orig_tokens(tit)
        if not raw:
            continue
        norms = [norm(w) for w in raw]
        # unigrams
        for w, nw in zip(raw, norms):
            if nw in stop_n or nw.isdigit() or len(nw) < 4:
                continue
            uni[nw] += 1
            remember(nw, w)
        # bigrams of adjacent content words
        for i in range(len(raw) - 1):
            a, b = norms[i], norms[i + 1]
            if a in stop_n or b in stop_n or a in connectors or b in connectors:
                continue
            if a.isdigit() or b.isdigit():
                continue
            key = a + " " + b
            multi[key] += 1
            remember(key, raw[i] + " " + raw[i + 1])
        # trigrams with a short connector in the middle (Silva e Luna, Câmara de Vereadores)
        for i in range(len(raw) - 2):
            a, mid, b = norms[i], norms[i + 1], norms[i + 2]
            if mid in connectors and a not in stop_n and b not in stop_n and not a.isdigit() and not b.isdigit():
                key = a + " " + mid + " " + b
                multi[key] += 1
                remember(key, raw[i] + " " + raw[i + 1] + " " + raw[i + 2])

    def label_of(key: str) -> str:
        forms = surface.get(key)
        if not forms:
            return key
        return forms.most_common(1)[0][0]

    escolhidos: list[tuple[str, int]] = []
    usados: set[str] = set()

    def content_parts(key: str) -> list[str]:
        return [p for p in key.split() if p not in connectors]

    for key, n in multi.most_common(20):
        if n < 2:
            break
        parts = content_parts(key)
        if any(p in usados for p in parts):
            continue
        escolhidos.append((label_of(key), n))
        usados.update(parts)
        if len(escolhidos) >= limite:
            return escolhidos
    for key, n in uni.most_common(16):
        if n < 2:
            break
        if key in usados:
            continue
        escolhidos.append((label_of(key), n))
        usados.add(key)
        if len(escolhidos) >= limite:
            break
    return escolhidos


def fmt_tema(t: str) -> str:
    # keep lowercase particles, capitalize the first letter only
    return t[:1].upper() + t[1:] if t else t


def pl(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def juntar(items: list[str]) -> str:
    if not items:
        return ""
    if len(items) == 1:
        return items[0]
    if len(items) == 2:
        return items[0] + " e " + items[1]
    return ", ".join(items[:-1]) + " e " + items[-1]


def fmt_data(iso: str) -> str:
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", iso or "")
    if not m:
        return iso or ""
    return f"{m.group(3)}/{m.group(2)}/{m.group(1)}"


def data_extenso(iso: str, com_ano: bool = False) -> str:
    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})", iso or "")
    if not m:
        return iso or ""
    d, mo, y = int(m.group(3)), int(m.group(2)), int(m.group(1))
    if com_ano:
        return f"{d} de {MESES[mo]} de {y}"
    return f"{d} de {MESES[mo]}"


def corta_titulo(t: str, n: int = 140) -> str:
    t = re.sub(r"\s+", " ", (t or "").strip())
    if len(t) <= n:
        return t
    cut = t[: n - 1]
    if " " in cut:
        cut = cut.rsplit(" ", 1)[0]
    return cut.rstrip(".,;:") + "…"


def nivel_saldo(problemas: int, positivas: int, total: int) -> int | None:
    if total <= 0:
        return None
    pol = problemas + positivas
    if pol <= 0:
        return 50
    return round(100 * problemas / pol)


def resumo_ano(sec: str, ano: int, counts: dict, titulos: list[str], top: list[dict], ate: str | None) -> str:
    nome, sobre = NOMES[sec]
    total = counts["total"]
    if total <= 0:
        return f"Não há notícia sobre {sobre} no banco para {ano}."

    problemas = counts["problemas"]
    positivas = counts["positivas"]
    notas = counts["notas"]

    if ano == HOJE.year and ate:
        cabeca = f"Em {ano}, até {data_extenso(ate)}, o banco registra {pl(total, 'notícia', 'notícias')} sobre {sobre}"
    else:
        cabeca = f"Em {ano}, o banco registra {pl(total, 'notícia', 'notícias')} sobre {sobre}"

    partes = []
    if problemas:
        partes.append(pl(problemas, "classificada como problema", "classificadas como problema"))
    if positivas:
        partes.append(pl(positivas, "como positiva", "como positivas") if partes else pl(positivas, "classificada como positiva", "classificadas como positiva"))
    if notas:
        if partes:
            partes.append(pl(notas, "como nota", "como notas"))
        else:
            partes.append(pl(notas, "classificada como nota", "classificadas como notas"))
    frase1 = cabeca + (": " + juntar(partes) if partes else "") + "."

    frases = [frase1]

    encontrados = temas(titulos, sec)
    if encontrados:
        bits = []
        for label, n in encontrados:
            bits.append(f"{fmt_tema(label)} ({pl(n, 'menção', 'menções')})")
        frases.append("Os temas que mais se repetem nos títulos são " + juntar(bits) + ".")

    if top:
        d = top[0]
        tit = corta_titulo(d["titulo"], 130)
        dt = fmt_data(d["data"])
        fontes = int(d.get("n_fontes") or 0)
        if fontes >= 2:
            frases.append(
                f"A de maior repercussão, com {pl(fontes, 'fonte', 'fontes')}, foi “{tit}” ({dt})."
            )
        else:
            frases.append(f"O destaque do ano no banco é “{tit}” ({dt}).")

    # Keep 2–3 sentences; if we have 4 (shouldn't), drop themes last.
    if len(frases) > 3:
        frases = [frases[0], frases[1], frases[2]]
    return " ".join(frases)


def load_raw():
    counts = json.loads((RAW / "hist-counts.json").read_text())
    top = json.loads((RAW / "hist-top3.json").read_text())
    titles = json.loads((RAW / "hist-titles.json").read_text())
    return counts, top, titles


def build():
    counts, top_rows, title_rows = load_raw()
    # counts: {sec, ano, tipo, n}
    # top: {sec, ano, rk, id, data, titulo, resumo, tipo, url_principal, n_fontes, n_politicos}
    # titles: [sec, ano, tipo, titulo]

    by_counts: dict[str, dict[int, dict[str, int]]] = defaultdict(lambda: defaultdict(lambda: {"ruim": 0, "bom": 0, "neutro": 0}))
    for r in counts:
        if r["sec"] not in NOMES:
            continue
        by_counts[r["sec"]][int(r["ano"])][r["tipo"]] += int(r["n"])

    by_top: dict[str, dict[int, list]] = defaultdict(lambda: defaultdict(list))
    for r in top_rows:
        by_top[r["sec"]][int(r["ano"])].append(r)
    for sec in by_top:
        for ano in by_top[sec]:
            by_top[sec][ano].sort(key=lambda x: x["rk"])

    by_titles: dict[str, dict[int, list[str]]] = defaultdict(lambda: defaultdict(list))
    max_data: dict[str, dict[int, str]] = defaultdict(dict)
    for sec, ano, tipo, tit in title_rows:
        by_titles[sec][int(ano)].append(tit)

    # last date per sec/year from top rows + we may not have all dates.
    # Use top dates as incomplete; better: we don't have all dates in titles.
    # For 2026 cutoff, use global known max from the export (2026-11-28).
    ate_global = "2026-11-28"

    out_files = []
    for sec, (nome, _sobre) in NOMES.items():
        anos_out = {}
        total_sec = 0
        for ano in ANOS:
            c = by_counts[sec][ano]
            problemas, positivas, notas = c["ruim"], c["bom"], c["neutro"]
            total = problemas + positivas + notas
            total_sec += total
            nivel = nivel_saldo(problemas, positivas, total)
            tops = by_top[sec].get(ano, [])
            destaques = []
            for d in tops[:3]:
                destaques.append({
                    "data": d["data"],
                    "titulo": d["titulo"],
                    "tipo": TIPO_UI.get(d["tipo"], "nota"),
                    "url": d.get("url_principal") or None,
                    "fontes": int(d.get("n_fontes") or 0),
                    "politicos": int(d.get("n_politicos") or 0),
                })
            ate = ate_global if ano == 2026 and total else None
            resumo = resumo_ano(sec, ano, {
                "total": total, "problemas": problemas, "positivas": positivas, "notas": notas,
            }, by_titles[sec].get(ano, []), tops, ate)
            anos_out[str(ano)] = {
                "total": total,
                "problemas": problemas,
                "positivas": positivas,
                "notas": notas,
                "nivel": nivel,
                "resumo": resumo,
                "destaques": destaques,
            }
        payload = {
            "id": sec,
            "nome": nome,
            "periodo": [2011, 2026],
            "atualizado": ate_global,
            "fonte": "Banco Noticias Foz (Supabase), leitura em 2026-11-29",
            "total": total_sec,
            "anos": anos_out,
        }
        path = HERE / f"{sec}.json"
        path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
        out_files.append(path)

    # tiny index for the client (names only)
    index = {
        "atualizado": ate_global,
        "anos": ANOS,
        "secretarias": {k: {"id": k, "nome": v[0], "arquivo": f"{k}.json"} for k, v in NOMES.items()},
        "fora_do_mapa": FORA_DO_MAPA,
        "sem_secretaria": 350,
    }
    (HERE / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    return out_files


def main():
    files = build()
    total = sum(p.stat().st_size for p in files) + (HERE / "index.json").stat().st_size
    print(f"{len(files)} secretarias + index = {total} bytes")
    # print a few summaries for review
    for sec, ano in [("prefeitura", 2026), ("prefeitura", 2013), ("hospital", 2026), ("hospital", 2013), ("foztrans", 2026), ("planejamento", 2011), ("guarda", 2026)]:
        d = json.loads((HERE / f"{sec}.json").read_text())
        y = d["anos"][str(ano)]
        print(f"\n==== {sec} {ano} total={y['total']} nivel={y['nivel']} ====")
        print(y["resumo"])
        for i, it in enumerate(y["destaques"], 1):
            print(f"  {i}. [{it['tipo']}] {it['data']} f={it['fontes']} {it['titulo'][:80]}")


if __name__ == "__main__":
    main()
