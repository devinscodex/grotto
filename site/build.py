#!/usr/bin/env python3
"""build.py: dist/ for grotto.ravenscrest.xyz. The screen, tank and dex are the shared ones; local.js stands in for a server."""
import shutil
from pathlib import Path

HERE = Path(__file__).parent
SRC = HERE.parent
OUT = HERE / "dist"


shutil.rmtree(OUT, ignore_errors=True)
OUT.mkdir()
for name in ("index.html", "style.css", "helpers.js"):
    shutil.copy(HERE / name, OUT / name)
for name in ("pondmates_ui.js", "pond_dex.json"):
    shutil.copy(SRC / name, OUT / name)
shutil.copy(SRC / "aquarium.js", OUT / "aquarium.js")
# which creatures swim, portraits and pointer: shared with any other host
scene = (SRC / "scene.js").read_text(encoding="utf-8").replace("fetch('/aquarium.js')", "fetch('aquarium.js')")
(OUT / "local.js").write_text((HERE / "local.js").read_text(encoding="utf-8").replace("//SCENE\n", scene), encoding="utf-8")
print("built", OUT, sum(p.stat().st_size for p in OUT.iterdir()), "bytes")
