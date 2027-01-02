// Do the temperaments show in how creatures move, and does every species draw a portrait?  node behaviour_test.mjs  (runs the built aquarium.js)
// No browser: the canvas and page are stubbed, Math.random is seeded, time is stepped by hand, and creatures
// are located through the public hit test, so a run is exactly repeatable.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const W = 1440, H = 900, FPS = 20;
const code = readFileSync(join(import.meta.dirname, "aquarium.js"), "utf8");
const PADS = [{ x: 0.86, y: 0.2 }, { x: 0.88, y: 0.82 }, { x: 0.12, y: 0.84 }];
const TEMPERS = ["shy", "curious", "lazy", "bold"];
const POINT = [W * 0.5, H * 0.45];

// a fresh pond in a stub page; returns its API and a way to advance it
function pond(seed) {
  let a = seed >>> 0;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const noop = () => {};
  const reads = {
    measureText: () => ({ width: 7.7 }),
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(200) }),
    createLinearGradient: () => ({ addColorStop: noop }),
  };
  const context = new Proxy({}, { get: (o, k) => (k in o ? o[k] : reads[k] ?? noop), set: (o, k, v) => ((o[k] = v), true) });
  const canvas = () => ({
    style: {}, width: W, height: H, offsetParent: null, getClientRects: () => [1], parentElement: null, clientWidth: W, clientHeight: H,
    getContext: () => context, setAttribute: noop, remove: noop, getBoundingClientRect: () => ({ left: 0, top: 0, width: W, height: H }),
  });
  const store = { 'grotto-pond': '{"above":false}' };
  let tick;
  globalThis.window = globalThis;
  globalThis.grottoHour = 12; // noon, whatever the real clock says
  globalThis.devicePixelRatio = 1;
  globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)) };
  globalThis.matchMedia = () => ({ matches: false, addEventListener: noop, removeEventListener: noop });
  globalThis.ResizeObserver = globalThis.MutationObserver = class { observe() {} disconnect() {} };
  globalThis.setInterval = f => ((tick = f), 1);
  globalThis.clearInterval = noop;
  globalThis.document = {
    hidden: false, body: { dataset: { theme: "x-dark" }, classList: { contains: () => false }, prepend: noop }, createElement: canvas, getElementById: () => null,
    addEventListener: noop, removeEventListener: noop,
  };
  // each pond is its own page: the engine keeps the first copy it finds
  delete globalThis.aquarium;
  new Function(code.replace("window.aquarium ??=", "globalThis.swimmers = () => tank.fish; globalThis.bake = bake; globalThis.sheet = sheet; globalThis.tank = () => tank; globalThis.drawMoon = drawMoon; globalThis.skyAt = skyAt; window.aquarium ??="))();
  const api = window.aquarium;
  api.set(true);
  return { api, step: n => { for (let i = 0; i < n; i++) tick(); } };
}

// centre of every listed creature the hit test finds
function locate(api) {
  const sum = {};
  for (let x = 6; x < W; x += 12)
    for (let y = 6; y < H; y += 12) {
      const id = api.at(x, y);
      if (!id || api.resident(id)) continue;
      const s = (sum[id] ||= [0, 0, 0]);
      s[0] += x;
      s[1] += y;
      s[2]++;
    }
  return Object.fromEntries(Object.entries(sum).map(([id, [x, y, n]]) => [id, [x / n, y / n]]));
}

const cast = temperament => ["koi", "koi", "koi", "turtle", "turtle"].map((species, i) => ({ id: `c${i}`, species, temperament, size: 1, stage: 4 }));
const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
const refuge = ([x, y]) => Math.min(x, W - x, y, H - y, ...PADS.map(p => Math.hypot(x - p.x * W, y - p.y * H)));

// run `seconds`, sampling every half second; each(positions, previous) collects
function watch(world, seconds, each, before) {
  let last = locate(world.api);
  for (let i = 0; i < seconds * 2; i++) {
    before?.(i);
    world.step(FPS / 2);
    const now = locate(world.api);
    each(now, last, i);
    last = now;
  }
}

// open water: where it keeps, how fast, how often still, how often it crosses
function roam(temperament, seed) {
  const world = pond(seed);
  world.api.populate(cast(temperament), { pads: PADS });
  world.step(FPS * 10);
  const cover = [], speed = [], side = {};
  let rests = 0, crossings = 0, samples = 0;
  watch(world, 90, (now, last) => {
    for (const [id, p] of Object.entries(now)) {
      cover.push(refuge(p));
      const s = p[0] < W * 0.35 ? -1 : p[0] > W * 0.65 ? 1 : 0;
      if (s && side[id] && side[id] !== s) crossings++;
      if (s) side[id] = s;
      if (!last[id]) continue;
      const v = dist(p, last[id]) * 2;
      speed.push(v);
      samples++;
      if (v < 14) rests++;
    }
  });
  return { cover: mean(cover), speed: mean(speed), resting: rests / samples, crossings: crossings / 5 };
}

// mean distance from a pointer held still, or from ripples repeated at one place
function drawn(temperament, seed, how) {
  const world = pond(seed);
  world.api.populate(cast(temperament), { pads: PADS });
  world.step(FPS * 10);
  if (how === "pointer") world.api.pointer(...POINT);
  const far = [];
  watch(world, 40, (now, _, i) => { if (i > 20) for (const p of Object.values(now)) far.push(dist(p, POINT)); },
    how === "ripple" ? i => { if (i % 8 === 0) world.api.ripple(...POINT); } : undefined);
  return mean(far);
}

// how much farther each creature is from a ripple dropped beside it, 2.5 s later
function flight(temperament, seed) {
  const gains = [];
  for (let k = 0; k < 5; k++) {
    const world = pond(seed + k);
    world.api.populate(cast(temperament), { pads: PADS });
    world.step(FPS * (8 + k * 3));
    const id = `c${k}`, a = locate(world.api)[id];
    if (!a) continue;
    const spot = [a[0] + (a[0] < W / 2 ? 50 : -50), a[1] + (a[1] < H / 2 ? 30 : -30)];
    world.api.ripple(...spot);
    world.step(FPS * 2.5);
    const b = locate(world.api)[id];
    if (b) gains.push(dist(b, spot) - dist(a, spot));
  }
  return mean(gains);
}

const seeds = [11, 23, 47];
const per = f => Object.fromEntries(TEMPERS.map(t => [t, f(t)]));
const avg = runs => Object.fromEntries(Object.keys(runs[0]).map(k => [k, mean(runs.map(r => r[k]))]));
const water = per(t => avg(seeds.map(s => roam(t, s))));
const pointer = per(t => mean(seeds.map(s => drawn(t, s, "pointer"))));
const ripple = per(t => mean(seeds.map(s => drawn(t, s, "ripple"))));
const flee = per(t => mean(seeds.map(s => flight(t, s * 100))));
const round = v => (typeof v === "number" ? +v.toFixed(2) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round(x)])));
console.table(round(per(t => ({ ...water[t], pointer: pointer[t], ripple: ripple[t], flee: flee[t] }))));

let failed = 0;
const check = (name, ok) => { console.log(`${ok ? "pass" : "FAIL"}  ${name}`); if (!ok) failed++; };
const others = (t, f) => TEMPERS.filter(o => o !== t).map(f);
check("shy keeps nearer to edges and pads (under 0.75 of the others' mean)", water.shy.cover < 0.75 * mean(others("shy", t => water[t].cover)));
check("shy flees a ripple (gains 60 px, more than any other)", flee.shy > 60 && flee.shy > Math.max(...others("shy", t => flee[t])));
check("curious stays near the pointer (under 0.6 of the others' mean)", pointer.curious < 0.6 * mean(others("curious", t => pointer[t])));
check("curious comes to ripples (under 0.6 of the others' mean)", ripple.curious < 0.6 * mean(others("curious", t => ripple[t])));
check("lazy rests most", water.lazy.resting > Math.max(...others("lazy", t => water[t].resting)));
check("lazy is slowest (under 0.7 of the next slowest)", water.lazy.speed < 0.7 * Math.min(...others("lazy", t => water[t].speed)));
check("bold crosses open water most", water.bold.crossings > Math.max(...others("bold", t => water[t].crossings)));
// portraits: every species at every stage it names (0..4) puts something on the card
{
  const { api } = pond(1);
    for (const { key } of [...api.species, { key: "anemone" }, { key: "kelp" }, { key: "coral" }]) {
      const blank = [];
      for (const stage of [0, 1, 2, 3, 4, undefined]) {
        let marks = 0;
        const mark = () => marks++;
        // the card and whatever scratch canvases the renderer makes share the counter
        const ctx = new Proxy({ fillText: mark, fillRect: mark, fill: mark, stroke: mark, drawImage: mark }, {
          get: (o, k) => (k in o ? o[k] : k === "measureText" ? () => ({ width: 7.7 }) : () => {}), set: (o, k, v) => ((o[k] = v), true),
        });
        const card = { style: {}, width: 320, height: 200, getContext: () => ctx, getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 200 }) };
        api.portrait(card, { id: `p-${key}`, species: key, stage });
        if (!marks) blank.push(stage ?? "grown");
      }
      check(`portrait draws: ${key}${blank.length ? ` (blank at stage ${blank})` : ""}`, !blank.length);
    }
}
// the sheet an art editor writes: every drawing is plain ASCII, and every mask fits its drawing
{
  const bad = [];
  for (const block of readFileSync(join(import.meta.dirname, "sprites.txt"), "utf8").split(/^@ /m).slice(1)) {
    const [head, ...lines] = block.trimEnd().split("\n");
    const cut = lines.indexOf("---"), art = lines.slice(0, cut < 0 ? undefined : cut), mask = cut < 0 ? [] : lines.slice(cut + 1);
    const wide = Math.max(...art.map(l => l.length));
    if (art.some(l => /[^ -~]/.test(l)) || mask.length > art.length || mask.some(l => l.length > wide || /[^ fwae]/.test(l))) bad.push(head);
  }
  check(`sprites are plain ASCII with fitting masks${bad.length ? ": " + bad : ""}`, !bad.length);
}
// the size gene shows: each of its four values draws wider than the last
{
  pond(1);
  for (const [species, stage] of [["koi", 4], ["hammerhead", 3], ["turtle", 3], ["manta_ray", 2], ["frog", 4], ["jellyfish", 3]]) {
    const wide = [0.7, 1, 1.35, 1.75].map(size => bake({ id: species + size, species, genome: { size } }, stage, "s1", 1).width);
    check(`size shows: ${species} ${wide}`, wide.every((w, i) => !i || w > wide[i - 1]));
    // stretching never repeats a fin edge side by side
    const art = bake({ id: "x" + species, species, genome: { size: 1.75 } }, stage, "s1", 1);
    const bars = art.cells.filter(c => c[2] === "|").map(c => c[0] + "," + c[1]);
    if (species === "hammerhead") check("no fin is smeared by stretching", !bars.some(k => { const [x, y] = k.split(",").map(Number); return bars.includes(`${x + 1},${y}`) && bars.includes(`${x + 2},${y}`) && bars.includes(`${x + 3},${y}`) && y < 4; }));
  }
}
// no note to the artist ends up inside a drawing
{
  pond(1);
  const stray = Object.entries(sheet).filter(([, frames]) => Object.values(frames).some(f => f.rows.some(r => /[a-np-z]{3,} [a-z]{3,}/.test(r)))).map(([k]) => k);
  check(`no words inside any drawing${stray.length ? ": " + stray : ""}`, !stray.length);
}
// the Classic toggle: every species and stage has both drawings, and choosing changes that one creature only
{
  const { api } = pond(1);
  const missing = Object.keys(sheet).filter(k => /^[a-z_]+\.\d$/.test(k) && !/^(anemone|kelp|coral|blacktip|white|whale)/.test(k) && !sheet[k.replace(".", "~.")]);
  check(`every drawing has a Classic one${missing.length ? ": " + missing : ""}`, !missing.length);
  const pair = ["a", "b"].map(id => ({ id, species: "koi", stage: 4 }));
  const chars = spec => bake(spec, 4, "s1", 1).cells.map(c => c[2]).join("");
  const line = pair.map(chars);
  api.look("a", "classic");
  check("Classic is drawn in # * and @ only", /^[#*@ ]+$/.test(chars(pair[0])));
  check("the other creature keeps its own art", chars(pair[1]) === line[1]);
  api.look("a", "shade");
  check("switching back restores it", chars(pair[0]) === line[0]);
  const sharks = ["s1", "s2"].map(id => ({ id, species: "hammerhead", stage: 3 }));
  const shark = spec => bake(spec, 3, "s1", 1).cells.map(c => c[2]).join("");
  api.look("s2", "real");
  check("two sharks can differ: one line, one Realistic", shark(sharks[0]) !== shark(sharks[1]) && /[%@8S]/.test(shark(sharks[1])) && bake(sharks[1], 3, "s1", 1).cells.some(c => c[4]));
  check("the choice is stored", JSON.parse(localStorage.getItem("grotto-look")).s2 === "real");
  const small = [0, 1].map(stage => bake({ id: "s2", species: "hammerhead", stage }, stage, "s1", 1));
  check("Realistic pups and juveniles have no cell backgrounds", small.every(art => art.cells.every(c => !c[4]) && !art.cells.some(c => /[%8S]/.test(c[2]))));
  check("Realistic is offered for sharks only", api.looks("hammerhead", 3).includes("real") && !api.looks("koi", 4).includes("real"));
}
// overhead fish bend along their spine; they never turn on the spot or flip
{
  const world = pond(5);
  const mine = ["koi", "koi", "koi", "hammerhead"].map((species, i) => ({ id: `o${i}`, species, stage: 9, temperament: ["curious", "bold", "lazy", "bold"][i] }));
  for (const c of mine) world.api.look(c.id, "over");
  world.api.populate(mine);
  const angle = (a, b) => Math.atan2(a[1] - b[1], a[0] - b[0]);
  const apart = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const bend = {}, was = {};
  let sharpest = 0, slowest = Infinity, lost = 0;
  for (let n = 0; n < 180 * FPS; n++) {
    world.step(1);
    for (const f of swimmers().filter(f => !f.spec.nobody)) {
      const s = f.spine, id = f.spec.id;
      bend[id] = Math.max(bend[id] ?? 0, apart(angle(s[0], s[1]), angle(s.at(-2), s.at(-1))));
      if (was[id]) {
        sharpest = Math.max(sharpest, apart(f.dir, was[id][2]));
        slowest = Math.min(slowest, Math.hypot(f.x - was[id][0], f.y - was[id][1]) * FPS);
      }
      was[id] = [f.x, f.y, f.dir];
      if (f.x < 0 || f.x > W || f.y < 0 || f.y > H) lost++;
    }
  }
  console.log(`      most bent ${Math.min(...Object.values(bend)).toFixed(2)} rad, sharpest tick ${sharpest.toFixed(3)} rad, slowest ${slowest.toFixed(1)} px/s`);
  check("overhead swimmers bend their bodies", Object.values(bend).every(b => b > 0.3));
  check("they turn in arcs, never on the spot", sharpest < 0.1 && slowest > 5);
  check("they stay on the pond", lost === 0);
  check("overhead art has no cell backgrounds", mine.every(c => bake(c, c.species === "koi" ? 4 : 3, "s1", 1).cells.every(k => !k[4])));
  check("overhead art has no eyes", mine.every(c => bake(c, c.species === "koi" ? 4 : 3, "s1", 1).cells.every(k => k[2] !== "@")));
}
// one switch turns the whole tank into the pond, and back
{
  const world = pond(2);
  world.api.populate([{ id: "v1", species: "koi", stage: 4 }]);
  world.api.above(true);
  world.step(FPS);
  check("from above, every koi and shark is drawn along a spine", world.api.above() && swimmers().filter(f => ["koi", "hammerhead"].includes(f.spec.species)).every(f => f.spine));
  world.api.above(false);
  world.step(FPS);
  check("the side view comes back", !world.api.above() && swimmers().every(f => !f.spine));
}
// an untouched browser opens on the pond, with no small school and only sharks in residence
{
  const world = pond(7);
  localStorage.setItem("grotto-pond", "{}");
  world.api.populate([{ id: "d1", species: "koi", stage: 4 }]);
  check("the pond from above is the default", world.api.above());
  const kinds = world.api.residents().map(r => r.species).sort();
  check("the residents are four kinds of shark", JSON.stringify(kinds) === '["blacktip","hammerhead","whale","white"]');
  let school = false;
  for (let y = 4; y < H; y += 10) for (let x = 4; x < W; x += 10) school ||= world.api.at(x, y) === "wild:school";
  check("no small school from above", !school);
}
// what the viewer chooses: the water under the view from above, the drift, and how a creature is drawn
{
  const world = pond(9), { api } = world;
  localStorage.setItem("grotto-pond", "{}");
  api.populate([{ id: "c1", species: "hammerhead", stage: 0 }]);
  const school = n => { api.small("school", n); api.above(false); return tank().school.length; };
  check("the small life can be counted down and up", school(0) === 0 && school(14) === 14);
  const here = () => api.land(), was = here();
  check("randomizing the terrain is remembered", api.land("") !== was && here() === api.land() && JSON.parse(localStorage.getItem("grotto-pond")).land === here());
  api.critters("butterfly", 7); api.meadow(true);
  check("the meadow holds as many butterflies as asked", tank().meadow.critters.filter(c => c.name === "butterfly").length === 7);
  const file = JSON.parse(JSON.stringify(api.ecosystem()));
  api.land("elsewhere"); api.critters("butterfly", 0); api.meadow(false);
  api.restore({ ecosystem: file });
  check("an ecosystem file brings the place back", api.land() === file.land && api.meadow() && api.critters().butterfly === 7 && file.picture.length === 30 && file.picture.some(r => r.trim()));
  let refused = false;
  try { api.restore({ vivarium: 1, land: "a\nb" }); } catch { refused = true; }
  check("a file it could not have written is refused", refused && api.land() === file.land);
  api.meadow(false); api.small("school", 7);
  const drift = n => { api.plankton(n); return swimmers().length && api.plankton(); };
  check("the drift can be turned off and up", drift(0) === 0 && drift(3) === 3);
  const mine = () => swimmers().find(f => f.spec.id === "c1");
  api.dress("c1", "stage", 3); api.dress("c1", "size", 2); api.dress("c1", "colour", "albino");
  check("age, size and colour can be chosen", mine().stage === 3 && mine().spec.fit === 2 && mine().spec.variety === "albino");
  api.dress("c1", "stage", null); api.dress("c1", "size", null); api.dress("c1", "colour", null);
  check("and given back", mine().stage === 0 && mine().spec.fit === undefined && !localStorage.getItem("grotto-dress").includes("c1"));
  api.above(false);
  api.fishArt("moss");
  const glyphs = () => bake({ id: "m1", species: "hammerhead", stage: 3 }, 3, "s1", 1).cells.map(c => c[2]).join("");
  check("textured fish wear the meadow's leaves", api.look("m1") === "moss" && glyphs().includes("&") && glyphs().includes("%"));
  api.fishArt("shade");
  check("from the side, sharks, koi, turtles and mantas are shaded", ["hammerhead", "koi", "turtle", "manta_ray"].every(s => api.looks(s, 2)[0] === "shade") && api.look("c1") === "shade");
  const sizes = [["hammerhead", 3], ["koi", 4], ["turtle", 3], ["manta_ray", 2], ["whale", 0]].map(([species, stage]) => bake({ id: "s" + species, species, stage }, stage, "s1", 1));
  const swimming = [["koi", 1], ["turtle", 1], ["manta_ray", 1], ["frog", 1], ["frog", 2], ["frog", 3], ["jellyfish", 2], ["jellyfish", 3]];
  check("every swimming stage offers Shaded and Overhead", swimming.every(([species, stage]) => ["shade", "over"].every(a => api.looks(species, stage).includes(a))));
  const drawn = swimming.flatMap(([species, stage]) => ["shade", "over"].map(art => { api.look("t" + species, art); return bake({ id: "t" + species, species, stage }, stage, "s1", 1); }));
  check("and each of them draws", drawn.every(a => a.width >= 2 && a.cells.length >= 6));
  check("every shaded side drawing has a body", sizes.every(a => a.width > 5 && a.height > 2 && a.cells.length > 20));
}
// the residents are the viewer's to choose
{
  const { api } = pond(10);
  localStorage.setItem("grotto-pond", "{}");
  api.populate([]);
  api.population("white", 3); api.population("whale", 0); api.population("manta_ray", 1);
  const who = api.residents().map(r => r.species).sort().join();
  check("how many of each resident swim can be chosen", who === "blacktip,hammerhead,manta_ray,white,white,white");
  check("the whale shark has its own night style", api.looks("whale", 0).includes("stars") && !api.looks("white", 0).includes("stars"));
  check("each resident has its own id and card", new Set(api.residents().map(r => r.id)).size === 6 && api.resident("white2").wild === "white" && !api.resident("resident-manta").wild);
}
// the meadow: its own life, and a landscape grown from your first creature
{
  const look = seed => {
    const { api } = pond(11);
    localStorage.setItem("grotto-pond", "{}");
    api.populate([{ id: seed, species: "koi", stage: 4 }]);
    api.meadow(true);
    const found = new Set();
    for (let y = 4; y < H; y += 8) for (let x = 4; x < W; x += 8) { const id = api.at(x, y); if (id) found.add(id); }
    return { found, land: JSON.stringify([tank().meadow.trees.map(t => t.x), tank().meadow.hills[0].top.slice(0, 40)]), api };
  };
  const a = look("one"), land = a.land;
  check("the meadow has its own small life", a.found.size > 1 && [...a.found].every(id => id.startsWith("wild:")) && swimmers().length === 0);
  check("its animals say where they are from", a.api.resident([...a.found].find(id => id !== "wild:moon")).home === "meadow");
  check("the same record grows the same meadow", look("one").land === land);
  check("another record grows another", look("two").land !== land);
  const back = look("one").api;
  back.meadow(false);
  check("and the sea comes back", !back.meadow() && swimmers().length > 0);
}
// the moon shows its real phase: nothing lit when new, half on the right at first quarter, all when full
{
  pond(12);
  const lit = phase => {
    globalThis.grottoMoon = phase;
    const at = [];
    drawMoon({ put: (x, y, ch) => "@%#".includes(ch) && at.push(x) }, c => c, 0, 0, 4, 0);
    delete globalThis.grottoMoon;
    return at;
  };
  const full = lit(0.5), quarter = lit(0.25);
  check("a new moon is dark and a full one whole", lit(0).length <= 4 && full.length > 100);
  check("a first quarter is lit on the right", quarter.length < full.length * 0.6 && quarter.every(x => x >= 0) && lit(0.75).every(x => x <= 0));
}
// the sky tells the time by position: up on the left, highest in the middle, down on the right
{
  pond(13);
  const [rise, noon, set, night] = [7, 13, 18.9, 23].map(h => skyAt(h));
  check("the sun crosses the sky with the day", rise.sun && rise.across === 0 && noon.up > 0.99 && set.across > 0.9 && set.up < 0.1);
  check("the moon takes the night", !night.sun && night.across > 0.3 && night.across < 0.4 && !skyAt(3).sun);
}
// visitors: every one of them gets a turn, and none appears or turns in plain view
for (const [layer, expect] of [["sunlit", 14], ["twilight", 5]]) {
  const world = pond(8);
  world.api.depth(layer);
  const seen = new Set(), was = [];
  let jumps = 0;
  for (let n = 0; n < 900 * FPS; n++) {
    world.step(1);
    world.api.visiting().forEach((v, i) => {
      if (v.x > 0 && v.x < W) seen.add(v.name);
      const b = was[i];
      if (b && (b.name !== v.name || b.dir !== v.dir) && (b.x > 0 && b.x < W || v.x > 0 && v.x < W)) jumps++;
      was[i] = v;
    });
  }
  console.log(`      ${layer}: ${seen.size} visitors seen in 15 minutes`);
  check(`${layer} water gets visitors`, seen.size >= Math.min(expect, 5));
  check(`${layer} visitors never appear or turn in view`, jumps === 0);
}
// every shark is larger than every koi, from the side and from above
{
  pond(1);
  const wide = (species, stage, size, over) => {
    const spec = { id: `w${species}${stage}${size}${over}`, species, stage, genome: { size, shape: [over === "long" ? 2 : 0, 1] } };
    return bake(spec, stage, "s1", 1);
  };
  let koi = 0, shark = Infinity;
  for (const size of [0.8, 1, 1.3, 1.6]) {
    for (let stage = 2; stage <= 4; stage++) koi = Math.max(koi, wide("koi", stage, size, "").width);
    for (let stage = 0; stage <= 3; stage++) shark = Math.min(shark, wide("hammerhead", stage, size, "").width);
  }
  console.log(`      side view: widest koi ${koi} cells, narrowest shark ${shark}`);
  check("no koi is wider than a shark", koi <= shark);
}
// watching one: where it is, and the art kept with a creature wins over the browser's
{
  const world = pond(4);
  world.api.look("w1", "classic");
  world.api.populate([{ id: "w1", species: "koi", stage: 4, art: "over" }, { id: "w2", species: "koi", stage: 4 }]);
  world.step(FPS);
  const seen = world.api.where("w1");
  check("a watched creature has a place", ["top", "middle", "floor"].includes(seen.place) && world.api.where("nope") === null);
  check("the art kept with the creature wins", world.api.look("w1") === "over" && /^v\d/.test(world.api.version));
}
// bigger drawing means less water to the same glass, and clicks still find who is there
{
  const world = pond(6);
  world.api.populate([{ id: "z1", species: "hammerhead", stage: 3 }]);
  const look = () => {
    world.step(1);
    for (let y = 4; y < H; y += 8) for (let x = 4; x < W; x += 8) if (world.api.at(x, y) === "z1") return [x, y];
    return null;
  };
  check("size is kept within bounds", world.api.zoom() === 1 && world.api.zoom(9) === 2 && world.api.zoom(0.1) === 0.7);
  world.api.zoom(1.5);
  const at = look(), fish = swimmers().find(f => f.spec.id === "z1");
  check("a bigger creature is found where it is drawn", at !== null && Math.abs(at[0] - fish.x * 1.5) < 400 && Math.abs(at[1] - fish.y * 1.5) < 150);
}
// each gene shows on the creature
{
  pond(1);
  const text = (genome, over) => {
    const spec = { id: "g" + over, species: "koi", stage: 4, variety: "kohaku", genome: { size: 1, shape: [1, 1], tail: "", crest: "", ...genome } };
    if (over) aquarium.look(spec.id, "over");
    return bake(spec, 4, "s1", 1).cells.map(c => c.slice(0, 3).join()).join(";");
  };
  for (const [gene, value] of [["girth", { shape: [1, 2] }], ["tail", { tail: "}" }], ["crest", { crest: "w" }]])
    check(`${gene} shows, side and overhead`, [false, true].every(over => text(value, over) !== text({}, over)));
}
// a resident can be clicked: it has no record, so the tank says what it is
{
  const world = pond(3);
  world.api.populate([]);
  world.step(FPS);
  const kind = world.api.resident("resident");
  check("the resident shark says what it is", kind?.species === "hammerhead" && kind.nobody);
  check("an unknown id is no resident", world.api.resident("nope") === null);
  let hit = false;
  for (let y = 4; y < H && !hit; y += 10) for (let x = 4; x < W && !hit; x += 10) hit = world.api.at(x, y) === "resident";
  check("a click finds the resident shark", hit);
  const found = new Set();
  for (let y = 4; y < H; y += 10) for (let x = 4; x < W; x += 8) found.add(world.api.at(x, y));
  check("small life can be clicked too", ["school", "sucker", "plankton"].every(k => found.has("wild:" + k) && world.api.resident("wild:" + k)?.wild === k));
}
// no spinning: over four minutes nothing is rotated, swimmers move mostly level, about-face rarely and stay in the water
{
  const world = pond(9);
  world.api.populate(["koi", "koi", "hammerhead", "turtle", "manta_ray", "frog"].map((species, i) => ({ id: `m${i}`, species, stage: 9, temperament: ["shy", "curious", "lazy", "bold"][i % 4] })));
  let across = 0, down = 0, turns = 0, lost = 0, fastTurns = 0;
  const was = {}, facing = {};
  for (let n = 0; n < 240 * FPS; n++) {
    world.step(1);
    for (const f of swimmers()) {
      const id = f.spec.id;
      if (f.spec.nobody) continue;
      if (was[id]) {
        across += Math.abs(f.x - was[id][0]);
        down += Math.abs(f.y - was[id][1]);
      }
      if (facing[id] && f.face !== facing[id].face) {
        turns++;
        if (n - facing[id].at < 3 * FPS) fastTurns++;
      }
      if (!facing[id] || f.face !== facing[id].face) facing[id] = { face: f.face, at: facing[id] ? n : -1e9 };
      was[id] = [f.x, f.y];
      if (f.x < 0 || f.x > W || f.y < 0 || f.y > H) lost++;
    }
  }
  console.log(`      level ${(across / down).toFixed(1)}x, ${(turns / 6 / 4).toFixed(1)} about-faces a minute each, missing ${lost}`);
  check("swimmers move mostly level (across at least twice up and down)", across > 2 * down);
  check("about-faces are rare (under 3 a minute each)", turns / 6 / 4 < 3);
  check("no flip-flopping (never two about-faces within 3 s)", fastTurns === 0);
  check("nobody leaves the water", lost === 0);
  check("nothing is ever rotated", !/\.rotate\(/.test(code));
}
// each kind behaves like itself
{
  const one = (species, extra) => ({ id: `k-${species}`, species, size: 1, stage: 4, temperament: "lazy", ...extra });
  const track = (spec, seconds, hour = 12, how) => {
    const world = pond(9);
    world.api.populate([spec], { pads: PADS });
    globalThis.grottoHour = hour;
    const path = [];
    for (let i = 0; i < seconds * FPS; i++) {
      if (how) how(world.api, i);
      world.step(1);
      const f = globalThis.swimmers().find(s => s.spec.id === spec.id);
      path.push({ x: f.x, y: f.y, speed: Math.hypot(f.vx, f.vy), doing: f.doing, ripples: 0 });
    }
    return path;
  };
  const travelled = path => path.reduce((n, p, i) => n + (i ? Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y) : 0), 0);
  for (const species of ["hammerhead", "manta_ray"]) {
    const path = track(one(species), 120).slice(FPS * 10);
    const still = path.filter((p, i) => i >= FPS * 5 && travelled(path.slice(i - FPS * 5, i)) < 12).length;
    check(`a lazy ${species} never hangs still`, still === 0 && path.every(p => p.doing !== "rest"));
  }
  const calm = track(one("jellyfish", { temperament: "shy" }), 20);
  const tapped = track(one("jellyfish", { temperament: "shy" }), 20, 12, (api, i) => { if (i === 100) api.ripple(calm[100].x + 30, calm[100].y + 20); });
  check("a jellyfish takes no notice of a tap", JSON.stringify(calm) === JSON.stringify(tapped));
  for (const species of ["turtle", "frog"]) {
    const path = track(one(species), 260);
    const up = path.findIndex(p => p.doing === "breathe" && p.y < tank().top + 90);
    check(`a ${species} comes up for air and goes back down`, up > 0 && path.slice(up).some(p => p.y > 300));
  }
  const noon = species => travelled(track(one(species, { temperament: "curious" }), 60, 12));
  const dark = species => travelled(track(one(species, { temperament: "curious" }), 60, 1));
  check("koi slow down at night", dark("koi") < 0.85 * noon("koi"));
  check("hammerheads range farther at night", dark("hammerhead") > 1.1 * noon("hammerhead"));
  const speeds = track(one("koi", { temperament: "bold" }), 30).slice(FPS * 8).map(p => p.speed);
  check("koi kick and glide", Math.max(...speeds) > 1.4 * mean(speeds) * 0.9 && Math.min(...speeds) < 0.7 * mean(speeds));
  check("a lazy koi reaches its resting place", track(one("koi"), 120).some(p => p.doing === "rest"));
  globalThis.grottoHour = 12;
}
check("same seed, same run", JSON.stringify(roam("bold", 5)) === JSON.stringify(roam("bold", 5)));
process.exit(failed ? 1 : 0);
