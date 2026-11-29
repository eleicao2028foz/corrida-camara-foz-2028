#!/usr/bin/env python3
"""Mescla o bloco termometro de um JSON de origem no JSON gerado, se faltar."""
import json, sys
from pathlib import Path
out, src = Path(sys.argv[1]), Path(sys.argv[2])
data = json.loads(out.read_text(encoding="utf-8"))
if data.get("termometro"):
    sys.exit(0)
if not src.exists():
    sys.exit(0)
prev = json.loads(src.read_text(encoding="utf-8"))
if prev.get("termometro"):
    data["termometro"] = prev["termometro"]
    out.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("termometro restaurado de", src)
