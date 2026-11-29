#!/usr/bin/env python3
"""Gera data/noticias-secretarias.json para a faixa de notícias da barra.

Lê o pipeline já usado em 'Pautas de Foz agora':
  - /workspace/site-corrida/pautas.json  (problemas, positivas, notas)
  - /workspace/formula-lab/problemas/stories_diario.csv

Regras de fonte (iguais às do levantamento):
  - Tribuna Foz é excluída e não é nomeada
  - paranapop_, edhqueiroz, portaltrivox e vejafozagora só entram como problema
  - Itaipu, AEN e Câmara não entram como notícia positiva

Seleção por secretaria (relógio de Foz, America/Sao_Paulo):
  1. se houver item de hoje, escolhe o evento de hoje com mais fontes/menções
  2. senão, o evento mais recente ranqueado por número de fontes/menções
     (empate: recência)
  3. se não houver nada, item = null ('Sem notícias recentes' no mapa)

Pode ser rodado todo dia depois da atualização de pautas/stories.
"""
from __future__ import annotations

import csv
import json
import os
import re
import unicodedata
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

FOZ = ZoneInfo("America/Sao_Paulo")
ROOT = Path(__file__).resolve().parent
PAUTAS = Path("/workspace/site-corrida/pautas.json")
STORIES = Path("/workspace/formula-lab/problemas/stories_diario.csv")
OUT = Path(os.environ.get("NOTICIAS_SECRETARIAS_OUT") or (ROOT / "data" / "noticias-secretarias.json"))

# botão da barra -> ids no pautas.json / stories_diario.csv
ORGAO_MAP = {
    "prefeitura": ["gabinete"],
    "administracao": ["administracao"],
    "fundacao": ["cultura"],
    "meio_ambiente": ["meio_ambiente"],
    "obras": ["obras"],
    "educacao": ["educacao"],
    "planejamento": ["planejamento"],
    "hospital": ["hospital"],
    "fozhabita": ["fozhabita"],
    "foztrans": ["foztrans"],
    "turismo": ["turismo"],
    "guarda": ["seguranca"],
    "financas": ["financas"],
    "esporte": ["esporte"],
    "saude": ["saude"],
}
NOMES = {
    "prefeitura": "Prefeitura (Gabinete)",
    "administracao": "Administração",
    "fundacao": "Fundação Cultural",
    "meio_ambiente": "Meio Ambiente",
    "obras": "Obras",
    "educacao": "Educação",
    "planejamento": "Planejamento",
    "hospital": "Hospital",
    "fozhabita": "Fozhabita",
    "foztrans": "Foztrans",
    "turismo": "Turismo",
    "guarda": "Guarda",
    "financas": "Finanças",
    "esporte": "Esporte",
    "saude": "Saúde",
}

# stories 'secretaria' typo / aliases
STORY_ALIAS = {
    "gabinete": "prefeitura",
    "cultura": "fundacao",
    "seguranca": "guarda",
    "secretaria": None,  # decide by tema
}

PROBLEM_ONLY = (
    "paranapop", "paranapop_", "edhqueiroz", "portaltrivox", "portal trivox",
    "trivox", "vejafozagora", "veja foz agora", "vejafoz",
)
NO_POSITIVE_SRC = ("itaipu", "aen", "aen-pr", "câmara", "camara")
BANNED = ("tribuna foz", "tribuna de foz", "tribunafoz")

PERFIL_NOME = {
    "paranapop_": "Instagram",
    "edhqueiroz": "Instagram",
    "portaltrivox": "Portal Trivox",
        "portal trivox": "Portal Trivox",
    "vejafozagora": "Instagram",
    "portaldacidadefoz": "Portal da Cidade",
        "portal da cidade": "Portal da Cidade",
    "radioculturafoz": "Rádio Cultura",
    "h2foz": "H2FOZ",
    "diariodefoz": "Diário de Foz",
        "diario de foz": "Diário de Foz",
    "bosco_foz": "Instagram",
    "valentinaavirginio": "Instagram",
    "yas.hachem": "Instagram",
    "arqluizhenrique": "Instagram",
    "professoramarciabachixte": "Instagram",
    "cabocassol": "Instagram",
}

# Rótulos que a triagem diária costuma escrever no resumo.
EXPLICIT_POS_RE = re.compile(r"fato positivo|not[ií]cia positiva", re.I)
EXPLICIT_NEG_RE = re.compile(
    r"\b(e cobran[cç]a|ainda sem resposta(?: da prefeitura)?|e incerteza sobre)\b",
    re.I,
)

# Entregas, sanções, doações, inaugurações, reconhecimentos.
POS_RE = re.compile(
    r"\b(pr[eê]mio|premiad[oa]|selo|inaugur|entregue|entrega\b|conclu[ií]|recorde|"
    r"conquista|lidera|reconhecid|medalha|ganha|ganhou|comemora|"
    r"sancionou|sancionad[oa]|doa[cç][aã]o|doador|capta[cç][aã]o|"
    r"transplante|autoriza(?:cao|ção)? da fam[ií]lia|"
    r"aprovad[oa]|criou|\bcria (?:o|a|um|uma)\b|habilitad|"
    r"reformula|recebeu)\b",
    re.I,
)
STRONG_POS_RE = re.compile(
    r"fato positivo|not[ií]cia positiva|"
    r"\b(pr[eê]mio|premiad[oa]|sancionou|sancionad[oa]|doa[cç][aã]o|doador|"
    r"capta[cç][aã]o|transplante|inaugur|medalha|recorde|conquista)\b",
    re.I,
)
LEAD_POS_RE = re.compile(
    r"\b(sancionou|sancionad[oa]|aprovad[oa]|criou|\bcria (?:o|a|um|uma)\b|"
    r"inaugur|entreg|habilitad|reformula|capta[cç][aã]o|doa[cç][aã]o)\b",
    re.I,
)

NEG_RE = re.compile(
    r"\b(falta|fila|buraco|den[uú]ncia|interdit|atraso|adia|adiad|crise|morre|"
    r"homic[ií]dio|tr[aá]fico|contrabando|protesto|requeri|admite falta|"
    r"cheiro|sem vaga|sem agenda|sem not[ií]cia|inc[eê]ndio|bloqueio|"
    r"desvio|erro\b|viraliza|excesso|problema|cobran|falha|"
    r"agred|agress[aã]o|socos|superlot|furtou|furto|roubo|alag|destelh|"
    r"atropel|espanc|apreend\w*|apreens\w*)\b",
    re.I,
)
STRONG_NEG_RE = re.compile(
    r"\b(fila|buraco|den[uú]ncia|interdit|atraso|crise|morre|homic[ií]dio|"
    r"tr[aá]fico|contrabando|protesto|inc[eê]ndio|bloqueio|desvio|"
    r"agred|agress[aã]o|socos|superlot|furtou|furto|roubo|alag|destelh|"
    r"atropel|espanc|apreend\w*|apreens\w*|sem luz|sem energia|sem aula)\b",
    re.I,
)

# Desmentido, fake news e nota de esclarecimento: não são entrega/conquista.
DESMENTIDO_RE = re.compile(
    r"fake\s*news|desment(?:indo|ido|iu|ir)?|\bboato\b|"
    r"nota de esclarecimento",
    re.I,
)
POLEMICA_RE = re.compile(r"pol[eê]mica", re.I)

# Veículos de alcance nacional (desempate de repercussão).
MAJOR_SRC = (
    "g1", "g1 globo", "folha", "estadao", "o globo", "oglobo", "uol",
    "cnn", "bbc", "agencia brasil", "band",
)
GRAVITY_RE = re.compile(
    r"\b(tornado|destelh|alag|homic[ií]dio|assassin|atropel|agred|agress[aã]o|"
    r"superlot|interdit|apreend\w*|apreens\w*|sem luz|sem energia|fila de)\b",
    re.I,
)
SEMANA_DIAS = 7


def strip_acc(s: str) -> str:
    return unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()


def norm_src(s: str) -> str:
    t = strip_acc(s)
    t = t.replace("instagram (", "").replace(")", "")
    t = re.sub(r"[^a-z0-9_]+", " ", t).strip()
    return t


def is_banned(fonte: str) -> bool:
    n = norm_src(fonte)
    return any(b in n for b in BANNED)


def is_problem_only_source(fonte: str) -> bool:
    n = norm_src(fonte)
    return any(p in n for p in PROBLEM_ONLY)


def is_no_positive_source(fonte: str) -> bool:
    n = norm_src(fonte)
    # 'camara' as in "Câmara de Vereadores" / SAPL legislative positive
    if any(p in n for p in ("itaipu", " aen", "aen-", "aen pr")):
        return True
    if n in ("aen", "itaipu") or n.startswith("aen ") or n.startswith("itaipu"):
        return True
    if "camara" in n or "câmara" in n:
        return True
    return is_problem_only_source(fonte)


def display_source(fonte: str, perfil: str = "") -> str:
    if perfil and perfil in PERFIL_NOME:
        return PERFIL_NOME[perfil]
    f = (fonte or "").strip()
    # keep short public names; never output Tribuna
    f = re.sub(r"^Instagram \((.+)\)$", r"Instagram", f)
    if "Clube Foz" in f:
        return "Clube Foz"
    if "Almanaque" in f:
        return "Almanaque Futuro"
    if "Guia 3" in f:
        return "Guia 3"
    if "Observatório Social" in f:
        return "Observatório Social"
    if f.startswith("Justiça"):
        return "Justiça (TJPR)"
    if "Prefeitura (nota" in f:
        return "Prefeitura"
    if f.startswith("SAPL"):
        return "Câmara (SAPL)"
    # composite "A / B" keep first known
    return f.split(" / ")[0].strip() or "Imprensa"




def first_url(text: str) -> str | None:
    m = re.search(r"https?://[^\s\])>'\"]+", text or "")
    if not m:
        return None
    return m.group(0).rstrip(".,;:")


def strip_internal_notes(text: str) -> str:
    """Remove anotações internas da triagem que não devem ir para o card.

    Exemplos: "(já no CSV)", "(já no CSV de 26/11)", "(número já no CSV)",
    "(CSV de 19/11, que citava...)", e frases só de remissão ao CSV/pautas.
    """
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
    s = re.sub(r"\(\s+", "(", s)
    s = re.sub(r"\s+\)", ")", s)
    return s.strip()

def clip_readable(s: str, min_len: int = 24, soft: int = 220, hard: int = 320) -> str:
    """Corta em frase ou no limite de palavra, nunca no meio de uma palavra."""
    s = strip_internal_notes(s)
    if not s:
        return s
    # remove links e cauda de 'Link:' que a triagem cola no resumo
    s = re.split(r"\s+Link:\s+", s, maxsplit=1)[0].strip()
    s = re.sub(r"https?://\S+", "", s).strip()

    def safe_sentence_end(left: str) -> bool:
        return not re.search(r"(Av|Dr|Dra|Sr|Sra|R\$|www|ex)$", left, re.I)

    # não inclui frases de metadados da triagem no título do card
    def is_meta_sentence(sent: str) -> bool:
        return bool(re.match(
            r"^(e release|fonte:|a fonte e a camara|stories de|divulgacao da|"
            r"e cobranca|e anuncio|e especulacao|e decisao politica|"
            r"e dinheiro autorizado|tem relacao com)",
            unicodedata.normalize("NFKD", sent).encode("ascii", "ignore").decode().lower().strip(),
        ))

    chosen = None
    for m in re.finditer(r"\.(?:\s+|$)", s):
        left = s[: m.end()].strip()
        core = s[: m.start()]
        if not safe_sentence_end(core):
            continue
        last = core.split(".")[-1].strip()
        if is_meta_sentence(last) or is_meta_sentence(core if "." not in core else last):
            # stop before this meta sentence, keep what we already had
            break
        n = len(left)
        if n < min_len:
            continue
        if n <= hard:
            chosen = left
            if n >= soft:
                break
            continue
        break
    if chosen:
        return chosen
    if len(s) <= hard:
        return s
    chunk = s[:hard]
    if hard < len(s) and s[hard] not in " \n\t.,;:)" and " " in chunk:
        chunk = chunk.rsplit(" ", 1)[0]
    chunk = chunk.rstrip(".,;: ")
    return chunk + "…"



def clean_title(titulo: str) -> str:
    s = strip_internal_notes(titulo)
    s = re.sub(r"\s*\((sem detalhe[^)]*|divulga[cç][aã]o[^)]*|an[uú]ncio do vereador[^)]*|tamb[eé]m [^)]*|segue [^)]*)\)\s*$", "", s, flags=re.I)
    s = re.sub(r"\s*\([^)]*$", "", s)
    return clip_readable(s.strip())


def headline(resumo: str, tema: str = "") -> str:
    s = " ".join((resumo or "").split())
    if not s:
        return clip_readable(((tema.split("/")[-1] if tema else tema) or "").strip())
    return clip_readable(s)


def classify_text(titulo: str, fato: str, forced: str | None = None, tema: str = "") -> str:
    if forced:
        return forced
    blob = f"{titulo} {fato} {tema}"
    # Desmentido / fake news / nota de esclarecimento: posicionamento, não "Positivo".
    if DESMENTIDO_RE.search(blob):
        return "nota"
    # Polêmica não vira conquista mesmo que o texto cite uma lei "aprovada".
    if POLEMICA_RE.search(blob) and not EXPLICIT_POS_RE.search(blob):
        return "nota"
    if EXPLICIT_POS_RE.search(blob) and not EXPLICIT_NEG_RE.search(blob):
        return "positivo"
    if EXPLICIT_NEG_RE.search(blob) and not EXPLICIT_POS_RE.search(blob):
        return "problema"
    pos, neg = bool(POS_RE.search(blob)), bool(NEG_RE.search(blob))
    strong_pos, strong_neg = bool(STRONG_POS_RE.search(blob)), bool(STRONG_NEG_RE.search(blob))
    if strong_pos and not strong_neg:
        return "positivo"
    if strong_neg:
        return "problema"
    if pos and not neg:
        return "positivo"
    if neg and not pos:
        return "problema"
    if pos and neg:
        lead = (titulo or fato or "")[:220]
        if LEAD_POS_RE.search(lead):
            return "positivo"
        return "problema"
    return "problema"


def allowed(tipo: str, fonte: str, perfil: str = "") -> bool:
    """Em fonte composta ('h2foz / portaltrivox / clubefoz'), avalia cada uma.

    Um item positivo só é barrado se nenhuma das fontes puder sustentar
    notícia positiva (ex.: só paranapop_/Trivox). Se houver também Clube Foz
    ou H2FOZ, o item entra.
    """
    parts = split_source_keys(fonte, perfil) or [fonte]
    if parts and all(is_banned(p) for p in parts):
        return False
    if not parts and is_banned(fonte):
        return False
    if tipo == "positivo":
        return any(not is_no_positive_source(p) and not is_banned(p) for p in parts)
    return True


def tokens(s: str) -> set[str]:
    stop = {
        "de", "da", "do", "das", "dos", "em", "na", "no", "nas", "nos", "a", "o",
        "e", "ou", "para", "com", "por", "um", "uma", "os", "as", "que", "se",
        "ao", "à", "the", "foz", "iguacu", "iguacu", "prefeitura", "secretaria",
        "municipio", "municipal",
    }
    words = re.findall(r"[a-z0-9]{3,}", strip_acc(s))
    return {w for w in words if w not in stop}


def similar(a: dict, b: dict) -> bool:
    # same secretaria already guaranteed; close dates and overlapping content
    try:
        da = datetime.fromisoformat(a["data"][:10])
        db = datetime.fromisoformat(b["data"][:10])
        if abs((da - db).days) > 5:
            return False
    except Exception:
        pass
    ta, tb = tokens(a["titulo"] + " " + (a.get("fato") or "")), tokens(b["titulo"] + " " + (b.get("fato") or ""))
    if not ta or not tb:
        return False
    inter = len(ta & tb)
    if inter >= 4:
        return True
    j = inter / len(ta | tb)
    return j >= 0.34 and inter >= 2


def cluster(items: list[dict]) -> list[list[dict]]:
    groups: list[list[dict]] = []
    for it in sorted(items, key=lambda x: x["data"], reverse=True):
        placed = False
        for g in groups:
            if any(similar(it, x) for x in g):
                g.append(it)
                placed = True
                break
        if not placed:
            groups.append([it])
    return groups


def score_group(g: list[dict]) -> tuple:
    fontes = {(x.get("fonte_key") or x["fonte"]) for x in g}
    newest = max(x["data"] for x in g)
    return (len(fontes), newest, len(g))


# Apelidos para o mesmo veículo/perfil não serem contados duas vezes.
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
    "portal trivox com br": "portal trivox",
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
    "prefeitura nota de esclarecimento": "prefeitura",
}


def canonical_src(key: str) -> str:
    k = (key or "").strip()
    if k in SRC_ALIASES:
        return SRC_ALIASES[k]
    # "clube foz agencia..." etc.
    for raw, canon in SRC_ALIASES.items():
        if k.startswith(raw + " "):
            return canon
    return k


def split_source_keys(*parts: str) -> list[str]:
    """Quebra 'h2foz / clubefoz / stories: bosco_foz' em fontes distintas."""
    seen: set[str] = set()
    out: list[str] = []
    raw = " / ".join(p for p in parts if p)
    for p in re.split(r"\s*/\s*", raw):
        p = re.sub(r"^stories:\s*", "", p, flags=re.I).strip()
        if not p:
            continue
        key = canonical_src(norm_src(p))
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(key)
    return out


def group_source_keys(g: list[dict]) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for x in g:
        for key in split_source_keys(
            x.get("fonte_raw") or "",
            x.get("perfil") or "",
            x.get("fonte") or "",
        ):
            if key not in seen:
                seen.add(key)
                out.append(key)
    return out


def display_fonte_key(key: str) -> str:
    for perfil, nome in PERFIL_NOME.items():
        if norm_src(perfil) == key:
            return nome if nome != "Instagram" else perfil
    # nomes curtos já normalizados
    pretty = {
        "clubefoz": "Clube Foz",
        "clube foz": "Clube Foz",
        "h2foz": "H2FOZ",
        "g1": "g1",
        "portaldacidadefoz": "Portal da Cidade",
        "radioculturafoz": "Rádio Cultura",
        "diariodefoz": "Diário de Foz",
        "portaltrivox": "Portal Trivox",
        "trivox": "Portal Trivox",
        "paranapop": "Instagram",
        "paranapop_": "Instagram",
    }
    return pretty.get(key, key)


def has_major_source(keys: list[str]) -> bool:
    for k in keys:
        if k in MAJOR_SRC or any(m == k or k.startswith(m + " ") for m in MAJOR_SRC):
            return True
    return False


def gravity_of(g: list[dict]) -> int:
    blob = " ".join((x.get("titulo") or "") + " " + (x.get("fato") or "") + " " + (x.get("tema") or "") for x in g)
    return 1 if GRAVITY_RE.search(blob) else 0


def score_repercussion(g: list[dict]) -> tuple:
    """Mais fontes/perfis primeiro; depois grande veículo, gravidade e recência."""
    keys = group_source_keys(g)
    newest = max(x["data"] for x in g)
    return (len(keys), int(has_major_source(keys)), gravity_of(g), newest, len(g))


def week_start(today: str) -> str:
    d = date.fromisoformat(today[:10]) - timedelta(days=SEMANA_DIAS - 1)
    return d.isoformat()


def pick_rep(g: list[dict]) -> dict:
    # prefer item with url, then longer factual title, then newest
    return sorted(
        g,
        key=lambda x: (1 if x.get("url") else 0, len(x.get("fato") or ""), x["data"]),
        reverse=True,
    )[0]


def today_foz() -> str:
    return datetime.now(FOZ).date().isoformat()


def load_items() -> tuple[list[dict], dict]:
    pautas = json.loads(PAUTAS.read_text())
    meta = {
        "pautas_atualizado": pautas.get("atualizado"),
        "pautas_periodo": pautas.get("periodo"),
        "pautas_path": str(PAUTAS),
        "stories_path": str(STORIES),
        "stories_mtime": datetime.fromtimestamp(STORIES.stat().st_mtime, FOZ).isoformat(timespec="seconds")
        if STORIES.exists()
        else None,
    }
    # reverse map orgao id -> barra id
    org_to_btn = {}
    for btn, orgs in ORGAO_MAP.items():
        for o in orgs:
            org_to_btn[o] = btn

    items = []

    def add(btn, titulo, fato, data, fonte, url, tipo, origem, extra=None):
        if not btn or not data or not titulo:
            return
        if not allowed(tipo, fonte, (extra or {}).get("perfil") or ""):
            return
        items.append({
            "secretaria": btn,
            "titulo": clean_title(titulo),
            "fato": strip_internal_notes(fato or ""),
            "data": data[:10],
            "fonte": display_source(fonte, (extra or {}).get("perfil") or ""),
            "fonte_raw": fonte,
            "fonte_key": norm_src(fonte),
            "url": url or None,
            "tipo": tipo,
            "origem": origem,
            **(extra or {}),
        })

    for o in pautas.get("orgaos") or []:
        btn = org_to_btn.get(o["id"])
        if not btn:
            continue
        for p in o.get("problemas") or []:
            tipo = "nota" if p.get("tipo") == "nota" else "problema"
            if p.get("tipo") == "processo":
                tipo = "problema"
            add(btn, p.get("titulo"), p.get("fato"), p.get("data"), p.get("fonte") or "", p.get("url") or p.get("link"), tipo, "pautas")
        for p in o.get("positivas") or []:
            add(btn, p.get("titulo"), p.get("fato"), p.get("data"), p.get("fonte") or "", p.get("url") or p.get("link"), "positivo", "pautas")

    for n in pautas.get("notas") or []:
        btn = org_to_btn.get(n.get("orgao"))
        add(btn, "Nota de esclarecimento: " + n.get("assunto", ""), n.get("fato"), n.get("data"), "Prefeitura (nota de esclarecimento)", n.get("url"), "nota", "pautas")

    # also global positivas (already copied onto orgaos, but some might only be global)
    for p in pautas.get("positivas") or []:
        btn = org_to_btn.get(p.get("orgao"))
        add(btn, p.get("titulo"), p.get("fato"), p.get("data"), p.get("fonte") or "", p.get("url"), "positivo", "pautas")

    stories_dates = []
    if STORIES.exists():
        with STORIES.open(encoding="utf-8") as f:
            for row in csv.DictReader(f, delimiter=";"):
                sec = (row.get("secretaria") or "").strip()
                tema = row.get("tema") or ""
                if sec == "secretaria":
                    tl = strip_acc(tema)
                    if "esporte" in tl or "ginasio" in tl:
                        btn = "esporte"
                    elif "saude" in tl:
                        btn = "saude"
                    else:
                        continue
                elif sec in STORY_ALIAS:
                    btn = STORY_ALIAS[sec]
                    if btn is None:
                        continue
                elif sec in ORGAO_MAP:
                    btn = sec
                elif sec in org_to_btn:
                    btn = org_to_btn[sec]
                else:
                    continue
                perfil = (row.get("perfil") or "").strip()
                fonte = PERFIL_NOME.get(perfil, perfil or "Instagram")
                # if mapping is Instagram for problem-only profiles, keep raw for filter
                fonte_filter = perfil or fonte
                resumo = (row.get("resumo") or "").strip()
                titulo = headline(resumo, tema)
                tipo = classify_text(titulo, resumo, tema=tema)
                add(btn, titulo, resumo, row.get("data"), fonte_filter, first_url(resumo), tipo, "stories", {"perfil": perfil, "tema": tema})
                if row.get("data"):
                    stories_dates.append(row["data"][:10])

    meta["stories_min"] = min(stories_dates) if stories_dates else None
    meta["stories_max"] = max(stories_dates) if stories_dates else None

    # dedupe exact same title+data+secretaria
    seen = set()
    uniq = []
    for it in items:
        k = (it["secretaria"], it["data"], strip_acc(it["titulo"])[:80])
        if k in seen:
            continue
        seen.add(k)
        uniq.append(it)
    return uniq, meta


def select(items: list[dict], today: str) -> dict:
    """Escolhe a matéria de maior repercussão dos últimos 7 dias.

    Repercussão = quantos sites e perfis deram o mesmo fato (o campo perfil
    da triagem, quando vem com 'a / b / c', conta cada fonte). Desempate:
    se o g1 ou outro veículo nacional deu, depois a gravidade, depois a
    mais recente. Se não houver nada na semana, cai para a mais recente
    disponível.
    """
    out = {}
    by = defaultdict(list)
    for it in items:
        by[it["secretaria"]].append(it)
    inicio = week_start(today)
    for btn in ORGAO_MAP:
        lst = by.get(btn, [])
        if not lst:
            out[btn] = {"id": btn, "nome": NOMES[btn], "item": None}
            continue
        week_items = [x for x in lst if x["data"] >= inicio]
        if week_items:
            pool = week_items
            janela = "semana"
            groups = cluster(pool)
            groups.sort(key=score_repercussion, reverse=True)
        else:
            pool = lst
            janela = "recente"
            groups = cluster(pool)
            groups.sort(key=lambda g: (max(x["data"] for x in g), score_repercussion(g)), reverse=True)
        g = groups[0]
        rep = pick_rep(g)
        keys = group_source_keys(g)
        fontes = []
        for key in keys:
            n = display_fonte_key(key)
            if n not in fontes:
                fontes.append(n)
        out[btn] = {
            "id": btn,
            "nome": NOMES[btn],
            "item": {
                "titulo": strip_internal_notes(rep["titulo"]),
                "fato": strip_internal_notes(rep["fato"]),
                "data": rep["data"],
                "fonte": rep["fonte"],
                "url": rep.get("url"),
                "tipo": rep["tipo"] if rep["tipo"] in ("problema", "positivo", "nota") else "problema",
                "quando": "hoje" if rep["data"] == today else janela,
                "mencoes": len(keys),
                "fontes": fontes,
                "janela": janela,
                "repercussao": {
                    "fontes": len(keys),
                    "grande_veiculo": has_major_source(keys),
                    "gravidade": bool(gravity_of(g)),
                    "inicio_janela": inicio if janela == "semana" else None,
                },
            },
        }
    return out


def main():
    today = today_foz()
    items, meta = load_items()
    secretarias = select(items, today)
    payload = {
        "atualizado": today,
        "gerado_em": datetime.now(FOZ).isoformat(timespec="seconds"),
        "timezone": "America/Sao_Paulo",
        "fontes_dados": meta,
        "secretarias": secretarias,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    # if data/ is full of symlinks, write next to them
    if OUT.is_symlink():
        OUT.unlink()
    # preserva o bloco do termômetro, gerado à parte por gen_termometro.py
    term_candidates = [
        Path(os.environ["NOTICIAS_TERMOMETRO_FROM"]) if os.environ.get("NOTICIAS_TERMOMETRO_FROM") else None,
        OUT,
        Path("/workspace/pub/mapa-onibus/data/noticias-secretarias.json"),
        Path("/workspace/cards-fix-wt/mapa-onibus/data/noticias-secretarias.json"),
    ]
    if "termometro" not in payload:
        for cand in term_candidates:
            if not cand or not cand.exists() or cand.is_dir():
                continue
            try:
                prev = json.loads(cand.read_text(encoding="utf-8"))
            except Exception:
                continue
            if isinstance(prev, dict) and prev.get("termometro"):
                payload["termometro"] = prev["termometro"]
                break
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    # report
    print(f"hoje (Foz) = {today}")
    print(f"itens após filtro: {len(items)}  -> {OUT}")
    print(f"pautas atualizado: {meta.get('pautas_atualizado')}  stories: {meta.get('stories_min')}..{meta.get('stories_max')}")
    for btn in ORGAO_MAP:
        s = secretarias[btn]
        it = s["item"]
        if not it:
            print(f"  {btn:16s}  SEM NOTÍCIAS")
        else:
            print(f"  {btn:16s}  {it.get('janela', it['quando']):7s}  {it['tipo']:9s}  {it['data']}  n={it['mencoes']}  {it['fonte']:16s}  {it['titulo'][:80]}")


if __name__ == "__main__":
    main()
