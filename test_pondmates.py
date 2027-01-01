import json
from pathlib import Path

import pondmates

SPRITES = (Path(__file__).parent / "sprites.txt").read_text()


def test_each_finished_card_counts_once_and_the_dex_remembers(tmp_path):
    pond = tmp_path / "pondmates.md"
    old = [(f"o{i}", "2026-01-01") for i in range(4)]
    mine = pondmates.handle(pond, old, "adopt", {"species": "frog", "name": "Button"}, today="2026-12-30")[1]["creatures"][0]
    assert mine["points"] == 0
    new = [(f"n{i}", "2026-12-31") for i in range(2)]
    assert pondmates.handle(pond, old + new, today="2026-12-31")[1]["creatures"][0]["points"] == 2
    # a card reopened or its project deleted, then another finished: nothing stalls and nothing counts twice
    got = pondmates.handle(pond, [("n0", "2027-01-02"), ("n9", "2027-01-02")], today="2027-01-02")[1]["creatures"][0]
    assert (got["points"], got["stage"], got["log"][-1]) == (3, "Tadpole", "2027-01-02 Grew into: Tadpole.")
    pond.write_text("future: keep me\n" + pond.read_text())
    released = pondmates.handle(pond, [], "release", {"id": got["id"]})[1]
    assert released["creatures"] == [] and released["dex"]["frog"]["raised"] == 2
    text = pond.read_text()
    assert text.startswith("version: 1\nfuture: keep me\n") and pondmates.emit(*pondmates.parse(text)) == text


def test_bad_input_is_refused(tmp_path):
    for body in ({"species": "cat"}, {"species": ["koi"]}, {}):
        assert pondmates.handle(tmp_path / "pondmates.md", [], "adopt", body)[0] == 400, body
    assert pondmates.handle(tmp_path / "pondmates.md", [], "release", {"id": "nope"})[0] == 404
    assert not (tmp_path / "pondmates.md").exists()


def test_the_name_comes_from_the_genome_and_nobody_can_change_it(tmp_path):
    pond = tmp_path / "pondmates.md"
    got = pondmates.handle(pond, [], "adopt", {"species": "koi", "name": "Mochi"})[1]["creatures"][0]
    assert got["name"].isalpha() and got["name"] != "Mochi" and got["created"]
    assert got["name"] == pondmates.word(pondmates.fingerprint(got["genome"], got["owner"], got["created"]))
    mine = pondmates.handle(pond, [], "adopt", {"species": "koi"}, owner="me@x.test")[1]["creatures"][-1]
    assert mine["owner"] == "me@x.test" and "owner: me@x.test" in pond.read_text()
    assert mine["fingerprint"] != pondmates.fingerprint(mine["genome"], "you@x.test", mine["created"])[:12]
    assert pondmates.handle(pond, [], "rename", {"id": got["id"], "name": "Mochi"})[0] == 404


def test_dex_entries_are_complete():
    for key, kind in pondmates.DEX.items():
        at = [s["at"] for s in kind["stages"]]
        assert kind["group"] in ("Driftlings", "Deeplings", "Tidekin", "Pondkin") and len(kind["traits"]) >= 2, key
        assert at[0] == 0 and at == sorted(set(at)), key
        assert all(s["fact"] and s["source"].startswith("http") for s in kind["stages"]), key
        # the tank draws these from sprites.txt, one drawing per stage; the rest keep a sketch in the data
        drawn = f"@ {key}.0 " in SPRITES
        assert all((f"@ {key}.{i} " in SPRITES) if drawn else s["art"] for i, s in enumerate(kind["stages"])), key


def test_a_nickname_sits_beside_the_given_name(tmp_path):
    pond = tmp_path / "pondmates.md"
    got = pondmates.handle(pond, [], "adopt", {"species": "koi"})[1]["creatures"][0]
    named = pondmates.handle(pond, [], "alias", {"id": got["id"], "alias": " Mochi "})[1]["creatures"][0]
    assert (named["alias"], named["name"]) == ("Mochi", got["name"])
    for bad in ("a\n# b", "x" * 31, 5):
        assert pondmates.handle(pond, [], "alias", {"id": got["id"], "alias": bad})[0] == 400, bad
    assert pondmates.handle(pond)[1]["creatures"][0]["alias"] == "Mochi"
    assert pondmates.handle(pond, [], "alias", {"id": got["id"], "alias": ""})[1]["creatures"][0]["alias"] == ""


def test_a_creature_can_rest_without_being_released(tmp_path):
    pond = tmp_path / "pondmates.md"
    got = pondmates.handle(pond, [], "adopt", {"species": "koi"})[1]["creatures"][0]
    assert pondmates.handle(pond, [], "rest", {"id": got["id"]})[1]["creatures"][0]["resting"] == "yes"
    assert pondmates.handle(pond)[1]["creatures"][0]["resting"] == "yes"
    assert pondmates.handle(pond, [], "rest", {"id": got["id"]})[1]["creatures"][0]["resting"] == ""


def test_temperament_is_fixed_by_the_fingerprint(tmp_path):
    pond = tmp_path / "pondmates.md"
    first = pondmates.handle(pond, [], "adopt", {"species": "koi"}, owner="me@x.test")[1]["creatures"][0]
    assert first["temperament"] in pondmates.TEMPERAMENTS
    assert pondmates.handle(pond)[1]["creatures"][0]["temperament"] == first["temperament"]


def test_variety_is_a_real_one_fixed_by_the_fingerprint(tmp_path):
    pond = tmp_path / "pondmates.md"
    got = pondmates.handle(pond, [], "adopt", {"species": "koi"})[1]["creatures"][0]
    assert got["variety"] in pondmates.VARIETIES["koi"]
    assert pondmates.handle(pond)[1]["creatures"][0]["variety"] == got["variety"]
    assert pondmates.handle(pond, [], "adopt", {"species": "jellyfish"})[1]["creatures"][-1]["variety"] == ""


def test_rare_shark_colours_are_rare():
    marks = [pondmates.fingerprint({"n": n}) for n in range(4000)]
    rare = sum(pondmates.variety("hammerhead", m) in pondmates.RARE["hammerhead"] for m in marks) / len(marks)
    assert 0.03 < rare < 0.07
    assert all(pondmates.variety("koi", m) in pondmates.VARIETIES["koi"] for m in marks[:200])


def test_watching_records_a_note_once_and_keeps_it(tmp_path):
    pond = tmp_path / "pondmates.md"
    got = pondmates.handle(pond, [], "adopt", {"species": "koi"})[1]["creatures"][0]
    assert got["seen"] == []
    for note in ("habit", "temperament", "habit"):
        pondmates.handle(pond, [], "observe", {"id": got["id"], "note": note})
    assert pondmates.handle(pond, [])[1]["creatures"][0]["seen"] == ["habit", "temperament"]
    assert pondmates.emit(*pondmates.parse(pond.read_text())) == pond.read_text()
    assert pondmates.handle(pond, [], "observe", {"id": got["id"], "note": "x\nowner: y"})[0] == 400
    assert pondmates.handle(pond, [], "observe", {"id": "nope", "note": "habit"})[0] == 404


def test_art_travels_with_the_creature(tmp_path):
    pond = tmp_path / "pondmates.md"
    got = pondmates.handle(pond, [], "adopt", {"species": "koi"})[1]["creatures"][0]
    assert got["art"] == ""
    assert pondmates.handle(pond, [], "art", {"id": got["id"], "art": "over"})[1]["creatures"][0]["art"] == "over"
    assert pondmates.handle(pond, [], "art", {"id": got["id"], "art": "x\nowner: y"})[0] == 400
    assert pondmates.emit(*pondmates.parse(pond.read_text())) == pond.read_text()


def test_watching_one_creature_logs_one_note_a_day(tmp_path):
    pond = tmp_path / "pondmates.md"
    one = pondmates.handle(pond, [], "adopt", {"species": "koi"})[1]["creatures"][0]
    two = pondmates.handle(pond, [], "adopt", {"species": "koi"})[1]["creatures"][-1]
    for place in ("top", "floor"):
        view = pondmates.handle(pond, [], "watched", {"id": one["id"], "place": place, "near": two["id"]}, today="2027-01-02")[1]
    notes = [e for e in view["creatures"][0]["log"] if "Watched:" in e]
    assert notes == [f"2027-01-02 Watched: swam in the open water near the surface, beside {two['name']}."]
    assert pondmates.handle(pond, [], "watched", {"id": one["id"], "place": "x\nowner: y"})[0] == 400
    assert pondmates.handle(pond, [], "watched", {"id": one["id"], "place": ["top"]})[0] == 400


def test_the_field_entry_agrees_with_the_hash(tmp_path):
    pond = tmp_path / "pondmates.md"
    got = pondmates.handle(pond, [], "adopt", {"species": "hammerhead"}, owner="me@x.test", today="2027-01-01")[1]["creatures"][0]
    assert got["hash"].startswith(got["fingerprint"]) and got["known"] == 0
    rows = dict(got["stats"])
    assert rows["Temperament"].endswith(f"{got['temperament']} (25% each)") and got["name"] in rows["Name"]
    assert got["variety"] in rows["Colouring"] and [g[0] for g in got["genes"]][:2] == ["Colours", "Size"]


def test_the_last_one_set_free_can_come_back(tmp_path):
    pond = tmp_path / "pondmates.md"
    got = pondmates.handle(pond, [], "adopt", {"species": "koi"})[1]["creatures"][0]
    assert pondmates.handle(pond, [], "release", {"id": got["id"]})[1]["creatures"] == []
    back = pondmates.handle(pond, [], "restore")[1]["creatures"]
    assert [(c["id"], c["name"], c["hash"]) for c in back] == [(got["id"], got["name"], got["hash"])]
    assert len(pondmates.handle(pond, [], "restore")[1]["creatures"]) == 1
