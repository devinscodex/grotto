"""Pondmates: a person's own creatures, kept in one Markdown file, and a dex of every species and stage.

handle(path, done, action, body, today, others) -> (status, dict). `path` is that person's creature file. `done` lists (id, ISO date)
for each thing the person finished; a creature counts each id once, if dated on or after its birth, and keeps it. The host decides what counts.
Species, stages, facts and sketches are data in pond_dex.json.

Every creature has a genome drawn from SHA-256 of its id. It differs from every genome ever issued for that species,
here or in `others` ([(species, genome)] from the host's other files), in at least two visible genes. The genome holds
the drawn values, not list positions, so a creature looks the same after GENES grows.
"""
import datetime as dt
import hashlib
import json
import math
import random
import secrets
import threading
from pathlib import Path

DEX = json.loads(Path(__file__).with_name("pond_dex.json").read_text(encoding="utf-8"))
GENES = {
    "colours": [["#e8923f", "#fff3e0"], ["#f2d36b", "#d9534f"], ["#7fa9c9", "#f2f6fa"], ["#8fc95a", "#f2d36b"], ["#e06c75", "#ffd9a0"],
                ["#c792ea", "#7fe0d4"], ["#5b8fd9", "#f2b830"], ["#f4f1ea", "#e8633a"], ["#4fd1c5", "#2f6fed"], ["#d9a066", "#6b4f3a"]],
    "shape": [[1, 1], [2, 1], [1, 2], [2, 2], [3, 1]],   # how often the middle column and middle row are repeated
    "marks": ["plain", "spots", "stripes", "band", "patches"],
    "glyph": [".", ":", "*", "+", "="],
    "eyes": ["o", "O", "@", "^", "'"],
    "tail": ["", "~", ">", "}", "="],
    "crest": ["", "^", "~", "'", "w"],
    "size": [0.7, 1.0, 1.35, 1.75],
}
VISIBLE = ("colours", "shape", "marks", "tail", "crest", "size")   # eyes and glyph do not show on every sketch
MOST = 12
TEMPERAMENTS = ("shy", "curious", "lazy", "bold")
ALIAS_MAX = 30
NOTES = ("temperament", "habit", "trait1", "trait2")   # what watching a creature can record about it
_lock = threading.Lock()


class Refused(Exception):
    def __init__(self, code, why):
        self.code, self.why = code, why


def draw_genome(seed):
    digest = hashlib.sha256(seed.encode()).digest()
    return {name: values[digest[i] % len(values)] for i, (name, values) in enumerate(GENES.items())}


def fingerprint(genome, owner="", created=""):
    return hashlib.sha256(json.dumps([genome, owner, created], sort_keys=True).encode()).hexdigest()


def temperament(mark):
    """How it carries itself, fixed for life by its fingerprint."""
    return TEMPERAMENTS[int(mark[-2:], 16) % len(TEMPERAMENTS)]


# real colour varieties; other species have none yet
VARIETIES = {"koi": ("kohaku", "sanke", "showa", "tancho", "asagi", "shusui", "ogon", "bekko", "utsuri", "chagoi", "kumonryu"),
             "hammerhead": ("slate", "silver", "bronze")}


RARE = {"hammerhead": ("albino", "leucistic", "melanistic", "xanthic")}   # colourations recorded in real sharks
RARE_IN = 20


def variety(species, mark):
    if species in RARE and int(mark[-6:-4], 16) * RARE_IN < 256:
        return RARE[species][int(mark[-8:-6], 16) % len(RARE[species])]
    kinds = VARIETIES.get(species)
    return kinds[int(mark[-4:-2], 16) % len(kinds)] if kinds else ""


def word(mark):
    """A made-up name you can say, fixed by a fingerprint."""
    d = bytes.fromhex(mark)
    starts = ("", "b", "d", "f", "k", "l", "m", "n", "p", "r", "s", "t", "v", "z", "th", "sh")
    vowels = ("a", "e", "i", "o", "u", "ae", "ia", "oe")
    ends = ("", "", "l", "n", "r", "s", "t", "th")
    body = "".join(starts[d[2 * i] % len(starts)] + vowels[d[2 * i + 1] % len(vowels)] for i in range(2 + d[8] % 2))
    return (body + ends[d[9] % len(ends)]).capitalize()


def _new_genome(seed, species, taken):
    """The first genome from seed, seed:1, ... that is two visible genes away from every one taken for the species."""
    near = [g for s, g in taken if s == species]
    for n in range(10000):
        genome = draw_genome(f"{seed}:{n}")
        if all(sum(genome[k] != other.get(k) for k in VISIBLE) >= 2 for other in near):
            return genome
    raise Refused(409, "no new look is left for this species")


ARTS = ("shade", "moss", "line", "classic", "over", "real")
PLACES = {"top": "in the open water near the surface", "middle": "through the middle water", "floor": "low over the floor"}


def _genome(text):
    try:
        value = json.loads(text)
    except ValueError:
        return None
    return value if isinstance(value, dict) else None


def parse(text):
    """(creatures, raised, issued, unknown header lines). One creature per "# name" heading: "key: value" lines, then the life log as "- " lines."""
    out, raised, issued, other = [], {}, [], []
    for line in text.replace("\r\n", "\n").split("\n"):
        if line.startswith("# "):
            out.append({"name": line[2:].strip(), "id": "", "species": "", "born": "", "credited": [], "stage": "",
                        "traits": "", "alias": "", "resting": "", "owner": "", "created": "", "art": "", "genome": None, "seen": [], "log": [], "extra": []})
        elif not out:
            words = line.split(" ", 2)
            if words[0] == "raised:" and len(words) == 3:
                raised[words[1]] = words[2]
            elif words[0] == "issued:" and len(words) == 3 and _genome(words[2]):
                issued.append((words[1], _genome(words[2])))
            elif line.strip() and words[0] != "version:":
                other.append(line)
        elif not line.strip() or line == "## Life log":
            continue
        elif line.startswith("- "):
            out[-1]["log"].append(line[2:])
        else:
            key, sep, value = line.partition(": ")
            if sep and key in ("id", "species", "born", "stage", "traits", "alias", "resting", "owner", "created", "art"):
                out[-1][key] = value
            elif sep and key == "genome" and _genome(value):
                out[-1]["genome"] = _genome(value)
            elif sep and key in ("credited", "seen"):
                out[-1][key] = value.split()
            else:
                out[-1]["extra"].append(line)
    return out, raised, issued, other


def emit(creatures, raised, issued, other):
    head = ["version: 1", *other, *(f"raised: {species} {stage}" for species, stage in raised.items())]
    head += [f"issued: {species} {json.dumps(genome, separators=(',', ':'))}" for species, genome in issued]
    blocks = ["\n".join(head)]
    for c in creatures:
        lines = [f"# {c['name']}"] + [f"{k}: {c[k]}" for k in ("id", "species", "born", "stage", "traits")]
        lines.append("credited: " + " ".join(c["credited"]))
        if c["alias"]:
            lines.append("alias: " + c["alias"])
        if c["resting"]:
            lines.append("resting: yes")
        lines += [f"{k}: {c[k]}" for k in ("owner", "created", "art") if c.get(k)]
        if c["genome"]:
            lines.append("genome: " + json.dumps(c["genome"], separators=(",", ":")))
        if c["seen"]:
            lines.append("seen: " + " ".join(c["seen"]))
        lines += c["extra"] + ["", "## Life log"] + [f"- {entry}" for entry in c["log"]]
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks) + "\n"


def _level(species, stage):
    """Position of a stage name in its species, -1 if unknown."""
    names = [s["name"] for s in DEX[species]["stages"]] if species in DEX else []
    return names.index(stage) if stage in names else -1


def _grow(creature, done, today):
    """Raise the progress count and stage. Neither ever goes down, so nothing is lost when the host's records change."""
    kind = DEX.get(creature["species"])
    if kind is None:
        return False
    new = sorted({key for key, day in done if day >= creature["born"]} - set(creature["credited"]))
    points = len(creature["credited"]) + len(new)
    reached = [s["name"] for s in kind["stages"] if points >= s["at"]][-1]
    changed = bool(new)
    creature["credited"] += new
    if _level(creature["species"], reached) > _level(creature["species"], creature["stage"]):
        creature["stage"] = reached
        creature["log"].append(f"{today} Grew into: {reached}.")
        changed = True
    return changed


def _ways(test):
    return f"{100 * sum(test(b) for b in range(256)) / 256:.1f}%"


def _hash_stats(c, mark):
    """What the creature's SHA-256 decided, as [label, words] rows."""
    b, species = bytes.fromhex(mark), c["species"]
    rare = species in RARE and b[29] * RARE_IN < 256
    rows = [["Name", f"bytes 0–9 ({mark[:20]}) spell {c['name']}"],
            ["Temperament", f"byte 31 = {b[31]:02x} → {b[31]} mod {len(TEMPERAMENTS)} → {temperament(mark)} (25% each)"]]
    if species in RARE:
        rows.append(["Rare roll", f"byte 29 = {b[29]:02x} → {b[29]}; rare below {-(-256 // RARE_IN)} ({_ways(lambda x: x * RARE_IN < 256)}) → {'rare' if rare else 'common'}"])
    if rare:
        rows.append(["Colouring", f"byte 28 = {b[28]:02x} → {variety(species, mark)}"])
    elif species in VARIETIES:
        n = len(VARIETIES[species])
        rows.append(["Colouring", f"byte 30 = {b[30]:02x} → {b[30]} mod {n} → {variety(species, mark)} ({_ways(lambda x: x % n == b[30] % n)} of common ones)"])
    rows.append(["Gene sets", f"{math.prod(len(v) for v in GENES.values()):,} possible"])
    return rows


def _gene_rows(c):
    """The rolled genes in words: [gene, value, odds]; colours come as the two inks, for swatches."""
    g, odds = c["genome"], lambda k: f"1 in {len(GENES[k])}"
    size = dict(zip(GENES["size"], ("small", "medium", "large", "very large"))).get(g.get("size"), "medium")
    return [
        ["Colours", g.get("colours", []), odds("colours") + (", not shown: its colouring covers them" if c["species"] in VARIETIES else "")],
        ["Size", size, odds("size")],
        ["Build", "length {} of 3, girth {} of 2".format(*g.get("shape", [1, 1])), odds("shape")],
        ["Marks", g.get("marks", "plain"), odds("marks") + (", not shown: sharks mark by id" if c["species"] == "hammerhead" else "")],
        ["Tail", g.get("tail") or "plain", odds("tail")],
        ["Crest", g.get("crest") or "none", odds("crest")],
        ["Speckle", g.get("glyph", "."), odds("glyph")],
        ["Eyes", g.get("eyes", "o"), odds("eyes")],
    ]


def _entry(c, today):
    """The field entry of a creature with a genome: whole hash, genes in words, days here."""
    mark = fingerprint(c["genome"], c["owner"], c["created"])
    try:
        known = max(0, (dt.date.fromisoformat(today) - dt.date.fromisoformat(c["born"])).days)
    except ValueError:
        known = 0
    return {"hash": mark, "stats": _hash_stats(c, mark), "genes": _gene_rows(c), "known": known,
            "sealed": "The genes are rolled at random when it arrives. SHA-256 of genes, owner and birth time then settles the name, colouring and temperament."}


def _view(creatures, raised, today=None):
    today = today or dt.date.today().isoformat()
    out = []
    for c in creatures:
        if c["species"] not in DEX:
            continue
        stages = DEX[c["species"]]["stages"]
        at = max(_level(c["species"], c["stage"]), 0)
        following = stages[at + 1] if at + 1 < len(stages) else None
        out.append({**{k: c[k] for k in ("id", "name", "species", "born", "stage", "traits", "alias", "resting", "owner", "created", "art", "genome", "seen", "log")},
                    "points": len(c["credited"]), "fingerprint": c["genome"] and fingerprint(c["genome"], c["owner"], c["created"])[:12],
                    "temperament": c["genome"] and temperament(fingerprint(c["genome"], c["owner"], c["created"])),
                    "variety": c["genome"] and variety(c["species"], fingerprint(c["genome"], c["owner"], c["created"])),
                    "level": at, "next": following and {"stage": following["name"], "at": following["at"]},
                    **(_entry(c, today) if c["genome"] else {})})
    dex = {key: {**kind, "raised": _level(key, raised.get(key, "")) + 1} for key, kind in DEX.items()}
    return {"creatures": out, "dex": dex, "most": MOST}


def handle(path, done=(), action="", body=None, today=None, others=(), owner=""):
    today = today or dt.date.today().isoformat()
    body = body if isinstance(body, dict) else {}
    try:
        with _lock:
            try:
                creatures, raised, issued, other = parse(path.read_text(encoding="utf-8"))
            except FileNotFoundError:
                creatures, raised, issued, other = [], {}, [], []
            except UnicodeDecodeError:
                raise Refused(409, "your Grotto file is not UTF-8 text") from None
            changed = bool(action)
            if action == "adopt":
                kind = DEX.get(body.get("species") if isinstance(body.get("species"), str) else None)
                if kind is None:
                    raise Refused(400, "unknown species")
                if len(creatures) >= MOST:
                    raise Refused(400, f"the Grotto holds {MOST}")
                pid = "p" + secrets.token_hex(4)
                created = dt.datetime.now().astimezone().isoformat(timespec="seconds")
                genome = _new_genome(f"{owner}|{created}|{pid}", body["species"], [*others, *issued])
                issued.append((body["species"], genome))
                creatures.append({"name": word(fingerprint(genome, owner, created)), "owner": owner, "created": created, "id": pid, "species": body["species"], "genome": genome, "alias": "", "resting": "",
                                  "born": today, "credited": [], "stage": "", "art": "", "traits": ", ".join(random.sample(kind["traits"], 2)),
                                  "seen": [], "log": [], "extra": []})
            elif action in ("alias", "rest", "release", "observe", "art", "watched"):
                found = next((c for c in creatures if c["id"] == body.get("id")), None)
                if found is None:
                    raise Refused(404, "no such creature")
                if action == "release":
                    # kept beside the file until the next one is set free, so it can be undone
                    creatures.remove(found)
                    _freed(path).write_text(emit([found], {}, [], []), encoding="utf-8")
                elif action == "observe":
                    if body.get("note") not in NOTES:
                        raise Refused(400, "unknown note")
                    if body["note"] not in found["seen"]:
                        found["seen"].append(body["note"])
                elif action == "art":
                    if body.get("art") not in ARTS:
                        raise Refused(400, "unknown art")
                    found["art"] = body["art"]
                elif action == "watched":
                    # a note on this one creature, at most one a day, worded here so no one can write their own
                    place = body.get("place")
                    if not isinstance(place, str) or place not in PLACES:
                        raise Refused(400, "unknown place")
                    if not any(entry.startswith(f"{today} Watched:") for entry in found["log"]):
                        beside = next((c for c in creatures if c["id"] == body.get("near") and c is not found), None)
                        found["log"].append(f"{today} Watched: swam {PLACES[place]}" + (f", beside {beside['alias'] or beside['name']}." if beside else "."))
                elif action == "rest":
                    # out of the pond but still yours and still growing
                    found["resting"] = "" if found["resting"] else "yes"
                else:
                    # the owner's own nickname; the given name never changes
                    alias = body.get("alias")
                    if not isinstance(alias, str) or "\n" in alias or "\r" in alias or len(alias.strip()) > ALIAS_MAX:
                        raise Refused(400, f"a nickname is up to {ALIAS_MAX} characters")
                    found["alias"] = alias.strip()
            elif action == "restore":
                back = [c for c in _read(_freed(path))[0] if all(c["id"] != mine["id"] for mine in creatures)]
                if back and len(creatures) >= MOST:
                    raise Refused(400, f"the Grotto holds {MOST}")
                creatures += back
                _freed(path).unlink(missing_ok=True)
            elif action:
                raise Refused(404, "not found")
            for c in creatures:
                changed = _grow(c, done, today) or changed
                if _level(c["species"], c["stage"]) > _level(c["species"], raised.get(c["species"], "")):
                    raised[c["species"]] = c["stage"]
                    changed = True
            if changed:
                path.parent.mkdir(parents=True, exist_ok=True)
                temp = path.with_name("." + path.name + ".tmp")
                temp.write_text(emit(creatures, raised, issued, other), encoding="utf-8")
                temp.replace(path)
            return 200, _view(creatures, raised, today)
    except Refused as e:
        return e.code, {"error": e.why}


def _freed(path):
    return path.with_name(path.name + ".freed")


def _read(path):
    try:
        return parse(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError):
        return [], {}, [], []


def issued(paths):
    """Every genome ever issued in these files."""
    return [pair for path in paths for pair in _read(path)[2]]


def roster(paths):
    """{owner: file} -> one row per living creature: owner, species, born date and stage, and nothing else."""
    return [{"owner": owner, "species": c["species"], "born": c["born"], "stage": c["stage"]}
            for owner, path in sorted(paths.items()) for c in _read(path)[0] if c["species"] in DEX]
