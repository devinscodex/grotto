#!/usr/bin/env python3
"""snapshot.py RECORDS.md: assets/creatures.js from one person's pondmates.md. Names and looks only, no owner or log."""
import json, sys
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE.parent))
import pondmates

view = pondmates._view(*pondmates.parse(Path(sys.argv[1]).read_text(encoding="utf-8"))[:2])
creatures = [{"id": c["id"], "name": c["alias"] or c["name"], "species": c["species"], "stage": c["level"], "genome": c["genome"],
              "temperament": c["temperament"], "variety": c["variety"], "art": c["art"]}
             for c in view["creatures"] if c["genome"] and not c["resting"]]
kinds = {k: {"label": v["label"], "fact": v.get("notes", {}).get("behaviour", {}).get("fact", "")} for k, v in view["dex"].items()}
(HERE / "assets/creatures.js").write_text(f"const CREATURES = {json.dumps(creatures)};\nconst KINDS = {json.dumps(kinds)};\n", encoding="utf-8")
print(len(creatures), "creatures")
