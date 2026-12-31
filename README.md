# Grotto

A quiet ASCII aquarium with real sea creatures. Each creature has its own genome, grows through real life-cycle
stages, and has a field guide with sourced marine biology notes. Nothing dies, expires or nags.

- One plain JavaScript engine on one character grid: side view, and a pond seen from above.
- Four art styles: Line, Classic, Overhead and Realistic (sharks).
- No packages, no framework.

Live: <https://grotto.ravenscrest.xyz>

## Run it

    node build.mjs                 # aquarium.js from tank.js, the sprites and the captured shark frames
    node behaviour_test.mjs        # deterministic checks, several minutes
    python3 -m pytest test_pondmates.py
    python3 site/build.py          # site/dist: a static page; tanks stay in the visitor's browser
    python3 -m http.server -d site/dist

## Layout

| Path | What |
|---|---|
| `tank.js`, `sprites.txt`, `classic.txt`, `realistic.json` | engine and drawings |
| `pondmates_ui.js`, `scene.js` | tank and dex screen, and which creatures swim |
| `pondmates.py`, `pond_dex.json` | creature records, genomes, species and facts |
| `site/` | static public page and its nginx setup |
| `tv/` | offline Fire TV app |

A host supplies `make` and `btn` helpers (`site/helpers.js`), the calls a server would answer (`site/local.js`) and
the scene (`scene.js`).

## Credits

Realistic shark frames are captured from [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks)
(MIT, `realistic.LICENSE`). Species facts link to their sources in `pond_dex.json`. Code and other drawings: MIT.
