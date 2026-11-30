#!/usr/bin/env python3
"""Gera JSON estático de histórico por secretaria (anos presentes no banco, a partir de 2008).

Fonte: exportações somente-leitura do Supabase 'Noticias Foz'
(tabelas noticias, noticia_fontes, noticia_politicos).

Saldo do ano (nivel 0–100): 100 * problemas / (problemas + positivas),
na mesma direção do termômetro (100 = vermelho / mais problemas,
0 = verde / mais positivas). Só notas → 50. Sem notícia → null.

Top 3: mais fontes (noticia_fontes, acrescidas das fontes da
triagem diária / pautas, no mesmo critério do card da semana),
depois políticos citados; desempate pela data mais recente.
Itens da mesma cobertura (títulos parecidos, até 5 dias) entram
como um só fato, para não perder matérias com muitas fontes na
triagem e poucas linhas em noticia_fontes.

Resumo: 2–3 frases factuais a partir de contagens, temas que se
repetem nos títulos e o destaque; nada é inventado.
"""
from __future__ import annotations

import json
import re
import unicodedata
from collections import Counter, defaultdict
import csv
from datetime import date, datetime, timedelta
from pathlib import Path

HERE = Path(__file__).resolve().parent
RAW = Path("/tmp/hist-src")
ANOS = list(range(2008, 2027))  # ajustado em build() pelos anos existentes no banco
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



SEC_ALIAS = {
    "gabinete": "prefeitura",
    "cultura": "fundacao",
    "seguranca": "guarda",
    "prefeitura": "prefeitura",
    "administracao": "administracao",
    "fundacao": "fundacao",
    "meio_ambiente": "meio_ambiente",
    "obras": "obras",
    "educacao": "educacao",
    "planejamento": "planejamento",
    "hospital": "hospital",
    "fozhabita": "fozhabita",
    "foztrans": "foztrans",
    "turismo": "turismo",
    "guarda": "guarda",
    "financas": "financas",
    "esporte": "esporte",
    "saude": "saude",
}

SRC_ALIASES = {
    "radioculturafoz": "radio cultura",
    "radio cultura": "radio cultura",
    "h2foz": "h2foz",
    "clubefoz": "clube foz",
    "clube foz": "clube foz",
    "clube foz agencia municipal de noticias": "clube foz",
    "portaldacidadefoz": "portal da cidade",
    "portal da cidade": "portal da cidade",
    "portaltrivox": "portal trivox",
    "portal trivox": "portal trivox",
    "trivox": "portal trivox",
    "diariodefoz": "diario de foz",
    "diario de foz": "diario de foz",
    "paranapop": "paranapop_",
    "paranapop_": "paranapop_",
    "vejafozagora": "vejafozagora",
    "veja foz agora": "vejafozagora",
    "vejafoz": "vejafozagora",
    "g1 globo": "g1",
    "g1": "g1",
    "edhqueiroz": "edhqueiroz",
}

STORIES_CSV = Path("/workspace/formula-lab/problemas/stories_diario.csv")
PAUTAS_JSON = Path("/workspace/historico-wt/pautas.json")
SEMANA_JSON = HERE.parent / "noticias-secretarias.json"


def strip_acc(s: str) -> str:
    s = unicodedata.normalize("NFD", (s or "").lower())
    return "".join(c for c in s if unicodedata.category(c) != "Mn")



def strip_internal_notes(text: str) -> str:
    """Remove anotações internas da triagem, como '(já no CSV)'."""
    s = " ".join((text or "").split())
    if not s:
        return s
    s = re.sub(
        r"\s*\(\s*(?:"
        r"(?:n[uú]mero\s+)?j[aá]\s+no\s+csv(?:\s+de\s+[^)]*)?"
        r"|csv\s+de\s+[^)]+"
        r"|j[aá]\s+no\s+pautas[^)]*"
        r"|j[aá]\s+no\s+banco[^)]*"
        r"|[eé]\s+autoavalia[cç][aã]o[^)]*"
        r"|sem\s+informa[cç][aã]o\s+de\s+[^)]*"
        r"|baseados?\s+em\s+release[^)]*"
        r")\s*\)",
        "",
        s,
        flags=re.I,
    )
    parts = re.split(r"(?<=[.!?])\s+", s)
    kept = []
    for part in parts:
        n = strip_acc(part)
        if re.search(r"\bja no csv\b|\bja no pautas\b|\bja no banco\b|\bcsv de \d", n, re.I):
            continue
        kept.append(part)
    s = " ".join(kept)
    s = re.sub(r"\s{2,}", " ", s)
    s = re.sub(r"\s+([,.:;])", r"\1", s)
    return s.strip()


def canonical_src(key: str) -> str:
    k = strip_acc(key or "").strip()
    k = re.sub(r"^stories:\s*", "", k)
    k = re.sub(r"\s+", " ", k)
    if k in SRC_ALIASES:
        return SRC_ALIASES[k]
    for raw, canon in SRC_ALIASES.items():
        if k.startswith(raw + " "):
            return canon
    return k


def split_perfis(raw: str) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for p in re.split(r"\s*/\s*", raw or ""):
        p = re.sub(r"^stories:\s*", "", p, flags=re.I).strip()
        if not p:
            continue
        key = canonical_src(p)
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(key)
    return out


def content_tokens(s: str) -> set[str]:
    stop = {
        "de", "da", "do", "das", "dos", "em", "na", "no", "nas", "nos", "a", "o",
        "e", "ou", "para", "com", "por", "um", "uma", "os", "as", "que", "se",
        "ao", "a", "the", "foz", "iguacu", "prefeitura", "secretaria",
        "municipio", "municipal", "atualizacao", "csv", "ja", "ainda",
    }
    return {w for w in re.findall(r"[a-z0-9]{3,}", strip_acc(s)) if w not in stop}


def similar_item(a: dict, b: dict, max_days: int = 5, use_fato: bool = True) -> bool:
    try:
        da = datetime.fromisoformat(str(a["data"])[:10])
        db = datetime.fromisoformat(str(b["data"])[:10])
        if abs((da - db).days) > max_days:
            return False
    except Exception:
        return False
    # Mesma linha de atualização (ex.: "Atualização do temporal de 20/11...")
    sa, sb = strip_acc(a.get("titulo") or ""), strip_acc(b.get("titulo") or "")
    pref = 0
    for ca, cb in zip(sa, sb):
        if ca != cb:
            break
        pref += 1
    if pref >= 40:
        return True
    ta = content_tokens((a.get("titulo") or "") + (" " + (a.get("fato") or "") if use_fato else ""))
    tb = content_tokens((b.get("titulo") or "") + (" " + (b.get("fato") or "") if use_fato else ""))
    if not ta or not tb:
        return False
    inter = len(ta & tb)
    if inter >= 4:
        return True
    j = inter / len(ta | tb)
    return j >= 0.34 and inter >= 2


def first_url(text: str) -> str | None:
    m = re.search(r"https?://[^\s\]\)>]+", text or "")
    if not m:
        return None
    return m.group(0).rstrip(".,;:)")


def map_sec(raw: str) -> str | None:
    return SEC_ALIAS.get((raw or "").strip())


def load_triagem() -> list[dict]:
    """Fontes da triagem diária e do pautas.json, o mesmo insumo do card da semana."""
    items: list[dict] = []
    if STORIES_CSV.exists():
        with STORIES_CSV.open(encoding="utf-8") as f:
            for row in csv.DictReader(f, delimiter=";"):
                sec = map_sec(row.get("secretaria") or "")
                if not sec or not row.get("data"):
                    continue
                fontes = split_perfis(row.get("perfil") or "")
                resumo = (row.get("resumo") or "").strip()
                tema = (row.get("tema") or "").strip()
                titulo = " ".join(resumo.split()) or tema
                items.append({
                    "sec": sec,
                    "data": row["data"][:10],
                    "titulo": titulo,
                    "fato": resumo,
                    "fontes": set(fontes),
                    "url": first_url(resumo),
                })
    if PAUTAS_JSON.exists():
        pautas = json.loads(PAUTAS_JSON.read_text())
        org_to_sec = {}
        # pautas uses orgao ids (gabinete, seguranca...)
        for o in pautas.get("orgaos") or []:
            sec = map_sec(o.get("id") or "")
            if not sec:
                continue
            org_to_sec[o["id"]] = sec
            for key in ("problemas", "positivas"):
                for p in o.get(key) or []:
                    if not p.get("data") or not p.get("titulo"):
                        continue
                    items.append({
                        "sec": sec,
                        "data": str(p["data"])[:10],
                        "titulo": p.get("titulo") or "",
                        "fato": p.get("fato") or "",
                        "fontes": set(split_perfis(p.get("fonte") or "")),
                        "url": p.get("url") or p.get("link") or first_url(p.get("fato") or ""),
                    })
    # card da semana já consolidado (14 fontes do temporal, etc.)
    if SEMANA_JSON.exists():
        week = json.loads(SEMANA_JSON.read_text())
        for sec, rec in (week.get("secretarias") or {}).items():
            if sec not in NOMES:
                continue
            it = rec.get("item") or {}
            if not it.get("data") or not it.get("titulo"):
                continue
            fontes = []
            for f in it.get("fontes") or []:
                fontes.extend(split_perfis(str(f)))
            items.append({
                "sec": sec,
                "data": str(it["data"])[:10],
                "titulo": it.get("titulo") or "",
                "fato": it.get("fato") or "",
                "fontes": set(fontes),
                "url": it.get("url"),
                "origem": "semana",
                "tipo_ui": it.get("tipo"),
            })
    return items


def cluster(items: list[dict]) -> list[list[dict]]:
    groups: list[list[dict]] = []
    for it in sorted(items, key=lambda x: str(x.get("data") or ""), reverse=True):
        placed = False
        for g in groups:
            if any(similar_item(it, x) for x in g):
                g.append(it)
                placed = True
                break
        if not placed:
            groups.append([it])
    return groups


def load_news() -> list[dict]:
    raw = json.loads((RAW / "hist-news.json").read_text())
    news = []
    for row in raw:
        sec, ano, data, tipo, n_fontes, n_politicos, nid, url, titulo = row
        news.append({
            "sec": sec,
            "ano": int(ano),
            "data": data,
            "tipo": tipo,
            "n_fontes_db": int(n_fontes or 0),
            "n_fontes": int(n_fontes or 0),
            "n_politicos": int(n_politicos or 0),
            "id": nid,
            "url": url,
            "titulo": titulo or "",
            "fato": "",
            "fontes_extra": set(),
        })
    return news


def enrich(news: list[dict], triagem: list[dict]) -> list[dict]:
    by_sec: dict[str, list[dict]] = defaultdict(list)
    for it in triagem:
        by_sec[it["sec"]].append(it)
    for n in news:
        matches = []
        probe = {"data": n["data"], "titulo": n["titulo"], "fato": ""}
        for it in by_sec.get(n["sec"], []):
            # Casa pelo título (não pelo fato longo do card da semana,
            # que misturaria dias diferentes da mesma cobertura).
            if similar_item(probe, {"data": it["data"], "titulo": it["titulo"], "fato": ""}, use_fato=False):
                matches.append(it)
        if not matches:
            continue
        extra: set[str] = set()
        fatos = []
        for it in matches:
            extra |= set(it.get("fontes") or [])
            if it.get("fato"):
                fatos.append(it["fato"])
        n["fontes_extra"] = extra
        n["fato"] = " ".join(fatos)[:800]
        n["n_fontes"] = max(n["n_fontes_db"], len(extra))
        week = [it for it in matches if it.get("origem") == "semana"]
        if week:
            w = sorted(week, key=lambda x: len(x.get("titulo") or ""), reverse=True)[0]
            n["titulo_semana"] = w.get("titulo")
            n["tipo_ui"] = w.get("tipo_ui")
            if w.get("url"):
                n["url"] = w["url"]
        if not n.get("url"):
            for it in matches:
                if it.get("url"):
                    n["url"] = it["url"]
                    break
    return news


def top3_for(rows: list[dict]) -> list[dict]:
    """Agrupa a mesma cobertura e escolhe 3 fatos de maior repercussão."""
    if not rows:
        return []
    groups = cluster(rows)
    scored = []
    for g in groups:
        fontes: set[str] = set()
        for it in g:
            fontes |= set(it.get("fontes_extra") or [])
        n_fontes = max([it["n_fontes"] for it in g] + [len(fontes)])
        n_politicos = max(it["n_politicos"] for it in g)
        # representante: mais fontes, mais políticos, mais recente
        def rep_key(x):
            tit = strip_acc(x.get("titulo") or "")
            weekly = 1 if x.get("titulo_semana") and "defesa civil" in tit else 0
            # prefere o texto original da Defesa Civil (23/11) ao de outros dias do mesmo fato
            exact = 1 if "defesa civil" in tit and "temporal" in tit else 0
            has_url = 1 if x.get("url") else 0
            return (x["n_fontes"], exact, weekly, has_url, x["n_politicos"], str(x["data"]), x["id"])
        rep = sorted(g, key=rep_key, reverse=True)[0]
        if rep.get("titulo_semana") and "defesa civil" in strip_acc(rep.get("titulo") or ""):
            rep = dict(rep)
            rep["titulo"] = rep["titulo_semana"]
        rep = dict(rep)
        rep["titulo"] = strip_internal_notes(rep.get("titulo") or "")
        scored.append((n_fontes, n_politicos, str(rep["data"]), rep, g))
    scored.sort(key=lambda x: (x[0], x[1], x[2]), reverse=True)
    out = []
    for n_fontes, n_politicos, _dt, rep, g in scored[:3]:
        item = dict(rep)
        item["n_fontes"] = n_fontes
        item["n_politicos"] = n_politicos
        # Se o fato é o mesmo do card da semana, usa o título/tipo/url já conferidos lá.
        week = [x for x in g if x.get("origem") == "semana"]
        # week items are triagem, not in g (g is news). Use fontes_extra match via attached fato/title.
        if item.get("tipo_ui"):
            ui = item["tipo_ui"]
            inv = {"problema": "ruim", "positivo": "bom", "nota": "neutro"}
            if ui in inv:
                item["tipo"] = inv[ui]
        out.append(item)
    return out


def build():
    global ANOS
    news = enrich(load_news(), load_triagem())
    by_counts: dict[str, dict[int, dict[str, int]]] = defaultdict(lambda: defaultdict(lambda: {"ruim": 0, "bom": 0, "neutro": 0}))
    by_rows: dict[str, dict[int, list]] = defaultdict(lambda: defaultdict(list))
    by_titles: dict[str, dict[int, list[str]]] = defaultdict(lambda: defaultdict(list))
    anos_existentes = sorted({int(n["ano"]) for n in news if n.get("ano")})
    if anos_existentes:
        ANOS = list(range(anos_existentes[0], anos_existentes[-1] + 1))
    for n in news:
        if n["sec"] not in NOMES:
            continue
        by_counts[n["sec"]][n["ano"]][n["tipo"] or "neutro"] += 1
        by_rows[n["sec"]][n["ano"]].append(n)
        by_titles[n["sec"]][n["ano"]].append(n["titulo"])

    ate_global = "2026-11-29"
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
            tops = top3_for(by_rows[sec].get(ano, []))
            destaques = []
            for d in tops:
                destaques.append({
                    "data": d["data"],
                    "titulo": d["titulo"],
                    "tipo": TIPO_UI.get(d["tipo"], "nota"),
                    "url": d.get("url") or None,
                    "fontes": int(d.get("n_fontes") or 0),
                    "politicos": int(d.get("n_politicos") or 0),
                })
            ate = ate_global if ano == 2026 and total else None
            resumo = resumo_ano(sec, ano, {
                "total": total, "problemas": problemas, "positivas": positivas, "notas": notas,
            }, by_titles[sec].get(ano, []), tops, ate)
            todas = []
            for n in sorted(by_rows[sec].get(ano, []), key=lambda x: (str(x.get("data") or ""), x.get("id") or ""), reverse=True):
                item = {
                    "data": n["data"],
                    "tipo": TIPO_UI.get(n["tipo"], "nota"),
                    "titulo": strip_internal_notes(n.get("titulo") or ""),
                }
                if n.get("url"):
                    item["url"] = n["url"]
                todas.append(item)
            anos_out[str(ano)] = {
                "total": total,
                "problemas": problemas,
                "positivas": positivas,
                "notas": notas,
                "nivel": nivel,
                "resumo": resumo,
                "destaques": destaques,
                "todas": todas,
            }
        payload = {
            "id": sec,
            "nome": nome,
            "periodo": [ANOS[0], ANOS[-1]],
            "atualizado": ate_global,
            "fonte": "Banco Noticias Foz (Supabase) + triagem/pautas, leitura em 2026-11-30",
            "total": total_sec,
            "anos": anos_out,
        }
        path = HERE / f"{sec}.json"
        path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
        out_files.append(path)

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
    for sec, ano in [("prefeitura", 2026), ("hospital", 2008), ("hospital", 2009), ("hospital", 2010), ("hospital", 2013), ("hospital", 2026), ("planejamento", 2008), ("guarda", 2026)]:
        d = json.loads((HERE / f"{sec}.json").read_text())
        y = d["anos"][str(ano)]
        print(f"\n==== {sec} {ano} total={y['total']} nivel={y['nivel']} ====")
        print(y["resumo"])
        for i, it in enumerate(y["destaques"], 1):
            print(f"  {i}. [{it['tipo']}] {it['data']} f={it['fontes']} {it['titulo'][:90]}")
        todas = y.get("todas") or []
        print(f"  todas={len(todas)} (total={y['total']})")


if __name__ == "__main__":
    main()
