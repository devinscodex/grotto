// The Grotto: a side-view tank on one character grid. Creatures are frames from sprites.txt (SPRITES, added by
// build.mjs) swapped as they swim; nothing is rotated. The same canvas is the pond behind the chats.
// The host calls populate, at, ripple and pointer; no listeners of its own on the page's pointer.

const VERSION = 'v4.18'; // shown in the Grotto; a host can compare it with the server's to spot a stale tab
const FRAME_MS = 50;
const FONT = 'bold 13px ui-monospace, Menlo, Consolas, monospace';
const ROW = 14; // px per text line
const SAVED = 'grotto-pond', ART = 'grotto-art-', LOOK = 'grotto-look';
const TURN_S = 0.8, RIPPLE_S = 1.2;

// ── sprites ──
const sheet = {}; // 'koi.4' -> {s0: {rows, mask}, ...}
for (const block of SPRITES.split(/^@ /m).slice(1)) {
  const [head, ...lines] = block.split('\n');
  const [name, frame] = head.split(' ');
  const cut = lines.indexOf('---');
  const trim = list => { while (list.length && !list.at(-1).trim()) list.pop(); return list; };
  const rows = trim(lines.slice(0, cut < 0 ? undefined : cut));
  (sheet[name] ||= {})[frame] = {rows, mask: cut < 0 ? [] : lines.slice(cut + 1)};
}

// px per second at pace 1
const SPEED = {koi: 34, hammerhead: 26, blacktip: 30, white: 24, whale: 13, turtle: 20, manta_ray: 24, jellyfish: 7, frog: 16};
const SPECIES = Object.entries({koi: 'Koi', hammerhead: 'Hammerhead', frog: 'Frog', turtle: 'Green turtle',
  jellyfish: 'Moon jellyfish', manta_ray: 'Manta ray'}).map(([key, label]) => ({key, label}));
const ROOTED = {anemone: '#ff9fb2', kelp: '#9db35a', coral: '#ef7f8f'};
const stagesOf = species => Object.keys(sheet).filter(k => k.startsWith(species + '.')).length;
const stageOf = spec => Math.min(stagesOf(spec.species) - 1, Math.max(0, Math.floor(spec.stage ?? 9)));
// eggs, spawn, the polyp on its rock, the unborn manta and everything rooted stay put
const isStill = spec => spec.species in ROOTED
  || (spec.stage !== undefined && (spec.species === 'jellyfish' ? spec.stage === 1 : spec.species !== 'hammerhead' && spec.stage <= 0));

// ── colour ──
// repeatable numbers for one creature, so its markings stay put and no two share them
function seeded(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
const hex = n => Math.round(n).toString(16).padStart(2, '0');
const mix = (a, b, k) => '#' + [1, 3, 5].map(i => hex(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k)).join('');

const [WHITE, HI, SUMI, ORANGE, GOLD, PLATINUM, TEA, TEA_DARK, BLUE, SKY, NAVY] = Array.from({length: 11}, (_, i) => i);
// black is lifted so it reads on dark water
const KOI_TINTS = ['#ffffff', '#ff5232', '#616d85', '#ff9436', '#f4bc2c', '#dfe7ee', '#b8894f', '#8a6436', '#7b98b8', '#b9d6ea', '#4f74a6'];

// a patch: centre and radii, f from snout (0) to tail (1), v from back (-1) to belly (1)
function patched(base, patches) {
  return (f, v) => {
    let tint = base;
    const rough = 1 + 0.22 * Math.sin(f * 37 + v * 5) * Math.sin(v * 7 - f * 11);
    for (const [pf, pv, rf, rv, c] of patches) if (((f - pf) / rf) ** 2 + ((v - pv) / rv) ** 2 < rough) tint = c;
    return tint;
  };
}
// one fish's own placing and sizing of its breed's patches; now and then one is missing
const own = (r, patches) => {
  const lost = r() < 0.4 ? 1 + Math.floor(r() * (patches.length - 1)) : -1;
  return patches.filter((_, i) => i !== lost).map(([f, v, rf, rv, c]) => [f + (r() - 0.5) * 0.13, v + (r() - 0.5) * 0.7, rf * (0.65 + r() * 0.75), rv * (0.7 + r() * 0.6), c]);
};
const scales = (f, v) => (Math.floor(f * 15) + Math.floor((v + 2) * 2.6)) & 1;
// koi breeds: [fin tint, tint at one point of the flank]
const KOI = {
  kohaku: r => {
    const kind = Math.floor(r() * 5), steps = [];
    const step = (f, v, rf, rv) => steps.push([f, v, rf, rv, HI]);
    if (kind === 3) for (let i = 0; i < 6; i++) step(0.1 + i * 0.15, i % 2 ? 0.45 : -0.45, 0.11, 0.55);
    else if (kind === 4) { step(0.08, 0, 0.065, 0.55); step(0.5 + r() * 0.15, r() - 0.5, 0.24, 1); }
    else for (let i = 0, n = kind + 2; i < n; i++) step(0.09 + (i / n) * 0.82 + r() * 0.05, (r() - 0.5) * (i ? 1.1 : 0.4), (0.3 / n) * (0.8 + r() * 0.45), 0.55 + r() * 0.5);
    return [WHITE, patched(WHITE, steps)];
  },
  sanke: r => [WHITE, patched(WHITE, [...own(r, [[0.11, 0, 0.12, 0.75, HI], [0.46, 0, 0.15, 0.85, HI], [0.78, 0, 0.1, 0.7, HI]]),
    ...[0.3, 0.45, 0.6, 0.72, 0.86].map((f, i) => [f + r() * 0.09, (i % 2 ? 1 : -1) * (0.15 + r() * 0.6), 0.04 + r() * 0.025, 0.25 + r() * 0.2, SUMI]).filter(() => r() < 0.8)])],
  showa: r => [SUMI, patched(SUMI, [...own(r, [[0.12, 0.35, 0.13, 0.8, HI], [0.32, -0.55, 0.12, 0.8, WHITE], [0.52, 0.3, 0.14, 0.9, HI], [0.74, -0.3, 0.12, 1, WHITE], [0.9, 0.3, 0.1, 0.8, HI]]),
    [0.14, r() - 0.5, 0.05, 1, SUMI]])],
  tancho: r => [WHITE, patched(WHITE, [[0.11 + r() * 0.05, r() * 0.3 - 0.95, 0.1 + r() * 0.045, 0.65 + r() * 0.25, HI]])],
  asagi: r => {
    const flank = 0.45 + r() * 0.35, reach = 0.1 + r() * 0.45;
    return [ORANGE, (f, v) => (f < 0.19 ? (v > flank && f > 0.07 ? ORANGE : SKY) : v > flank && f < 1 - reach ? HI : scales(f, v) ? NAVY : BLUE)];
  },
  shusui: r => {
    const flank = 0.35 + r() * 0.25, every = 7 + Math.floor(r() * 7), gap = r() * 0.5;
    return [ORANGE, (f, v) => (f > 0.2 && v < -0.4 ? ((f * every) % 1 < 0.75 && !(f > gap + 0.3 && f < gap + 0.45) ? NAVY : BLUE) : v > flank && f > 0.1 ? ORANGE : SKY)];
  },
  ogon: r => {
    const tint = r() < 0.6 ? GOLD : PLATINUM, from = 0.1 + r() * 0.3, to = 0.55 + r() * 0.35;
    return [tint, (f, v) => (v < -0.5 && f > from && f < to ? (tint === GOLD ? ORANGE : SKY) : tint)];
  },
  bekko: r => [WHITE, patched(WHITE, own(r, [0.3, 0.42, 0.55, 0.68, 0.82].map((f, i) => [f, i % 2 ? 0.35 : -0.35, 0.07, 0.48, SUMI])))],
  utsuri: r => {
    const tint = r() < 0.65 ? WHITE : HI;
    return [SUMI, patched(SUMI, own(r, [[0.09, 0.45, 0.14, 0.85, tint], [0.4, -0.45, 0.13, 1, tint], [0.64, 0.5, 0.12, 0.95, tint], [0.86, -0.3, 0.09, 0.9, tint]]))];
  },
  chagoi: r => {
    const from = 0.15 + r() * 0.3, wide = 0.4 + r() * 0.5;
    return [TEA, (f, v) => (f > from && Math.abs(v) < wide && scales(f, v) ? TEA_DARK : TEA)];
  },
  kumonryu: r => [SUMI, patched(SUMI, own(r, [[0.05, 0, 0.09, 0.75, WHITE], [0.38, 0.65, 0.17, 0.7, WHITE], [0.62, -0.6, 0.15, 0.75, WHITE], [0.85, 0.2, 0.08, 0.9, WHITE]]))],
};
const BREEDS = Object.keys(KOI);

// hammerhead shades: [body, belly, fin, mark, eye]
const SHARKS = {
  slate: ['#b4c6dc', '#eaf4fb', '#93a8c0', '#66788c', '#ffd166'], silver: ['#d0d8de', '#ffffff', '#adb6bd', '#7d878f', '#ffd166'],
  bronze: ['#cdbb9e', '#f6efdc', '#ab9a80', '#7e6e5a', '#ffd166'], albino: ['#f1ece4', '#ffffff', '#ead9d4', '#d5a59c', '#e8557a'],
  leucistic: ['#cfd2cc', '#eef0ea', '#bfc2bc', '#858a83', '#ffd166'], melanistic: ['#626b7e', '#97a1b4', '#525c72', '#39415a', '#ffd166'],
  xanthic: ['#eaa622', '#fbe08a', '#cc8a16', '#8c5a08', '#ffd166'],
};
// [body, belly, fin, accent]
const SKINS = {
  blacktip: [['#c2b296', '#f4eee2', '#ad9c80', '#727b86']], white: [['#93a1b0', '#f2f5f7', '#78879a', '#33414f']], whale: [['#6488ad', '#d9e4ea', '#4f6f92', '#e4f4ff']],
  turtle: [['#7a9a68', '#e0d29c', '#5d8a66', '#b98a3a'], ['#8a9860', '#e2cc9a', '#6a8c5a', '#c07a40'], ['#5f8a78', '#d2cca0', '#4c7a6c', '#8a8a3c']],
  jellyfish: [['#8fb4d0', '#e2f0f8', '#8fb4d0', '#d07ac4'], ['#aea0c8', '#ece4f4', '#aea0c8', '#a868d4'], ['#c89ea6', '#f6e6e4', '#c89ea6', '#e06890']],
  manta_ray: [['#6c7c96', '#eef1f0', '#54688a', '#3c4c68'], ['#7890aa', '#d9e4ea', '#5c7490', '#40566e'], ['#8a7660', '#e2d8c4', '#6e5c48', '#54463a']],
  frog: [['#7cbc44', '#d6e69a', '#5f9a32', '#2a3d12'], ['#8fb055', '#d8dc9c', '#6f8f3f', '#2f3d1a'], ['#aaaa3c', '#e0da8c', '#8a8a30', '#3a3a12']],
};
const pickBy = (spec, list) => list[Math.floor(seeded(spec.id + '#' + (spec.genome?.colours ?? spec.colours ?? ''))() * list.length)];

function sharkMarks(spec) {
  const rnd = seeded(spec.id + '%');
  for (let i = 0; i < 3; i++) rnd(); // build, head and tail genes, drawn by the sprite's stage
  rnd();
  const marks = ['plain', 'saddles', 'freckles', 'blotches', 'stripe', 'scar'][Math.floor(rnd() * 6)];
  rnd();
  const shift = rnd();
  const test = {
    plain: () => false,
    saddles: (s, v) => s > 0.3 && s < 0.75 && (s * 8 + shift) % 1 < 0.34 && v < 0,
    freckles: (s, v) => ((Math.imul(Math.floor(s * 44) + Math.floor(shift * 997), 73856093) ^ Math.imul(Math.floor(v * 20) + 40, 19349663)) >>> 0) % 100 < 14,
    blotches: (s, v) => [0.3, 0.48, 0.66].some((at, i) => (s - at - shift * 0.07) ** 2 / 0.004 + (v - (i % 2 ? -0.5 : 0.1)) ** 2 / 0.12 < 1),
    stripe: (s, v) => s > 0.22 && s < 0.82 && Math.abs(v) < 0.14,
    scar: (s, v) => s > 0.25 && s < 0.6 && Math.abs(v - (s - 0.42) * 4) < 0.18,
  };
  return test[marks];
}

// colour of one cell of one creature: (code from the mask, s: 0 snout..1 tail, v: -1 top..1 bottom)
function paintFor(spec, stage) {
  const {species} = spec;
  if (species === 'koi') {
    const name = KOI[spec.variety] ? spec.variety : BREEDS[Math.floor(seeded(spec.id + '^')() * BREEDS.length)];
    const [fin, at] = KOI[name](seeded(spec.id));
    const pale = c => (stage === 3 && !spec.nobody ? mix(c, '#a9ae92', 0.2) : c);
    return (code, s, v) => (code === 'e' ? '#fff2b0' : code === 'a' ? '#d8a84a' : pale(KOI_TINTS[code === 'f' ? fin : at(s, v)]));
  }
  if (species === 'hammerhead') {
    const [body, belly, fin, mark, eye] = SHARKS[spec.variety] ?? SHARKS[['slate', 'silver', 'bronze'][Math.floor(seeded(spec.id + '^')() * 3)]];
    const marked = sharkMarks(spec);
    return (code, s, v) => (code === 'e' ? eye : code === 'f' ? fin : code === 'w' ? belly : code === 'a' ? mark : marked(s, v) ? mark : body);
  }
  if (species in ROOTED) return () => ROOTED[species];
  const [body, belly, fin, accent] = SKINS[species][spec.skin] ?? pickBy(spec, SKINS[species]);
  return code => ({e: '#fff2b0', f: fin, w: belly, a: accent})[code] ?? body;
}

// the size gene of a grown creature: -1 small, 0, 1 big, 2 biggest
function sizeStep(spec, stage) {
  if (spec.fit !== undefined && !(spec.species in ROOTED)) return spec.fit;
  const size = spec.genome?.size ?? 1;
  if (spec.species in ROOTED || stage !== stagesOf(spec.species) - 1) return 0;
  return size < 0.9 ? -1 : size > 1.5 ? 2 : size > 1.2 ? 1 : 0;
}

// which drawing that is: koi and sharks have their own, a small one being the young adult's in grown colours
function drawingFor(species, stage, step) {
  // any shark is larger than any koi: grown koi use the drawing one stage down, pups the juvenile's
  if (species === 'koi' && stage >= 3) return ['koi.3', step];
  if (species === 'hammerhead' && stage <= 1) return ['hammerhead.1', 1];
  if (step < 0 && stage >= 2 && (species === 'koi' || species === 'hammerhead')) return [`${species}.${stage - 1}`, 0];
  if (step > 0 && sheet[`${species}+.${stage}`]) return [`${species}+.${stage}`, step - 1];
  return [`${species}.${stage}`, step]; // the rest, and any step left over, by repeating or dropping columns
}

// each creature's art, chosen one by one and kept in this browser: line (drawn), classic or real
let chosen = null;
const choices = () => (chosen ||= JSON.parse(localStorage.getItem(LOOK) || '{}'));
// read with no value; a name chooses, for this one creature
function look(id, name) {
  if (name !== undefined) {
    const all = choices();
    if (name === fishArt()) delete all[id]; else all[id] = name;
    localStorage.setItem(LOOK, JSON.stringify(all));
    baked.clear();
    build();
  }
  const saved = choices()[id];
  return saved === 1 ? 'classic' : saved ?? fishArt();
}
// how fish are drawn unless one has its own choice: 'shade', or 'moss', the meadow's texture
function fishArt(next) {
  if (next !== undefined) {
    localStorage.setItem(SAVED, JSON.stringify({...settings(), art: next}));
    baked.clear();
    build();
  }
  return settings().art === 'moss' ? 'moss' : 'shade';
}
// the shaded drawing in the meadow's leaves: dense at the heart, loose at the edge, lit from above and dappled
function textured({cells, ...art}) {
  const top = art.height * 0.45;
  return {...art, cells: cells.map(([x, y, ch, ink, bg]) => {
    const tone = RAMP.indexOf(ch);
    if (!ink || tone < 0 || ch === ' ') return [x, y, ch, ink, bg];
    const dapple = (x * 5 + y * 3) % 7 === 0, glyph = '::%%&'[Math.min(4, Math.max(0, Math.floor((tone / RAMP.length) * 5) + (dapple ? 1 : 0)))];
    return [x, y, glyph, y < top ? mix(ink, '#f4f6c0', dapple ? 0.4 : 0.2) : dapple ? mix(ink, '#3f7466', 0.25) : ink, bg];
  })};
}
// a creature that brings its own choice (a host that keeps it for you) wins over this browser's
function learn(spec) {
  if (!spec.art || spec.art === look(spec.id)) return;
  const all = choices();
  if (spec.art === fishArt()) delete all[spec.id]; else all[spec.id] = spec.art;
  localStorage.setItem(LOOK, JSON.stringify(all));
  baked.clear();
}
// Realistic frames: below a young adult the cells are too few to read, so those wear the line drawing
const realOf = (species, stage) => REAL.art[`${species}.${stage}`];
// the arts a species has at a life stage
const looksFor = (species, stage) => [...(sideAt(species, stage) ? ['shade', 'moss'] : []), 'line', ...(sheet[`${species}~.${stage}`] ? ['classic'] : []), ...(overAt(species, stage) ? ['over'] : []), ...(species === 'hammerhead' ? ['real'] : []), ...(species === 'whale' ? ['stars'] : [])];

// a Classic drawing has one pose: its tail end a row up or down makes the beat
function wag(rows, lift) {
  const wide = Math.max(...rows.map(r => r.length)), tail = Math.floor(wide / 4);
  return Array.from({length: rows.length + 2}, (_, y) =>
    (rows[y - 1 + lift] ?? '').padEnd(tail).slice(0, tail) + (rows[y - 1] ?? '').slice(tail));
}

// ── overhead: koi and sharks seen from above, drawn along a spine that bends ──
const SPINE = 14, CW = 7.8;
// length in px by life stage; half-width along the body as a share of length, snout 0 .. tail 1
const OVER = {
  koi: {len: [0, 30, 50, 76, 105], sway: 0.09, head: 0, fin: 0.14,
    half: [[0, 0.04], [0.07, 0.12], [0.22, 0.17], [0.45, 0.17], [0.66, 0.1], [0.82, 0.035], [0.88, 0.04], [1, 0.13]]},
  hammerhead: {len: [220, 260, 310, 370], sway: 0.07, head: 0.035, fin: 0.18,
    half: [[0, 0.14], [0.03, 0.21], [0.08, 0.19], [0.11, 0.05], [0.3, 0.095], [0.5, 0.08], [0.75, 0.035], [0.92, 0.014], [1, 0.014]]},
  // the residents of other kinds, grown
  blacktip: {len: [170], sway: 0.08, head: 0.02, fin: 0.16, half: [[0, 0.02], [0.12, 0.08], [0.35, 0.1], [0.6, 0.06], [0.9, 0.015], [1, 0.012]]},
  white: {len: [330], sway: 0.06, head: 0.015, fin: 0.19, half: [[0, 0.02], [0.1, 0.09], [0.32, 0.13], [0.6, 0.08], [0.9, 0.018], [1, 0.014]]},
  whale: {len: [480], sway: 0.05, head: 0.008, fin: 0.17, half: [[0, 0.075], [0.08, 0.11], [0.3, 0.13], [0.6, 0.075], [0.9, 0.018], [1, 0.012]]},
  turtle: {len: [0, 38, 70, 125], sway: 0.012, head: 0, fin: 0.42, rear: 0.2, tail: 'none', solid: true,
    half: [[0, 0.03], [0.05, 0.07], [0.14, 0.05], [0.2, 0.15], [0.36, 0.28], [0.56, 0.29], [0.72, 0.19], [0.84, 0.05], [0.94, 0.012], [1, 0.008]]},
  manta_ray: {len: [0, 100, 220], sway: 0.012, head: 0, fin: 0, tail: 'none',
    half: [[0, 0.1], [0.12, 0.13], [0.3, 0.4], [0.42, 0.62], [0.5, 0.34], [0.64, 0.07], [0.72, 0.014], [1.2, 0.006]]},
  // a tadpole is a head and a beating tail; a froglet keeps the tail and grows legs; a frog loses the tail
  frog: {len: [0, 44, 66, 92], sway: 0.01, head: 0, fin: 0.26, legs: true, tail: 'none', solid: true,
    half: [[0, 0.06], [0.1, 0.17], [0.22, 0.12], [0.36, 0.2], [0.52, 0.2], [0.64, 0.09], [0.7, 0.02], [1, 0.004]],
    at: {1: {fin: 0, legs: false, sway: 0.16, half: [[0, 0.08], [0.15, 0.2], [0.35, 0.16], [0.5, 0.05], [1, 0.012]]},
      2: {sway: 0.1, half: [[0, 0.07], [0.12, 0.17], [0.4, 0.18], [0.6, 0.07], [1, 0.012]]}}},
  // a bell, drawn by its own routine
  jellyfish: {len: [0, 0, 38, 80]},
};
const kindAt = (table, species, stage) => ({...table[species], ...table[species].at?.[stage]});
const overAt = (species, stage) => !!OVER[species]?.len[stage];
function halfWidth(half, s) {
  let i = 1;
  while (i < half.length - 1 && half[i][0] < s) i++;
  const [a, wa] = half[i - 1], [b, wb] = half[i];
  return wa + (wb - wa) * clamp((s - a) / (b - a), 0, 1);
}
// how long this creature is, with its size and length genes
const overLength = (spec, stage) => (window.innerWidth < 700 ? 0.67 : 1) * OVER[spec.species].len[stage] * [0.82, 1, 1.18, 1.35][sizeStep(spec, stage) + 1] * (1 + 0.12 * ((spec.genome?.shape?.[0] ?? 1) - 1));
const straightSpine = (x, y, dir, len) => Array.from({length: SPINE}, (_, i) => [x - Math.cos(dir) * (i * len) / (SPINE - 1), y - Math.sin(dir) * (i * len) / (SPINE - 1)]);
// dense at the spine, thinning to dots at the edge; no '@', which would read as an eye
const RAMP = '%##*+=-:.';
const shade = d => RAMP[Math.min(RAMP.length - 1, Math.floor(clamp(d, 0, 1) ** 1.6 * RAMP.length))];

// a turtle's shell: a pale rim, dark seams between the plates, each plate lit in its middle
function shell(paint, s, v, on) {
  const d = Math.abs(v), body = paint(' ', s, v);
  if (!on) return [shade(d * 0.5), mix(body, '#ffffff', 0.18)]; // head, neck and tail
  if (d > 0.78) return ['=', paint('a', s, v)];
  const along = (s * 6.5 + (d > 0.4 ? 0.5 : 0)) % 1;
  if (along < 0.16 || Math.abs(d - 0.4) < 0.09) return ['+', mix(body, '#101c0c', 0.38)];
  return along > 0.4 && along < 0.8 ? ['%', mix(body, paint('a', s, v), 0.55)] : ['#', body];
}
// a manta's back: dark, with the pale shoulder patches, and the wings fading toward their tips
function mantle(paint, s, v) {
  const d = Math.abs(v), body = mix(paint(' ', s, v), '#ffffff', 0.14); // lifted, or it sinks into the water
  if (s > 0.17 && s < 0.38 && d > 0.08 && d < 0.55) return [d < 0.34 ? '#' : '%', paint('w', s, v)];
  if (d < 0.07) return ['%', mix(body, '#0a1220', 0.45)];
  if (d > 0.72) return [d > 0.9 ? '+' : '%', mix(body, '#0a1220', 0.2)];
  return [Math.round(s * 30 + d * 12) % 5 ? '#' : '=', mix(body, '#0a1220', 0.12 * d)];
}
// a moon jelly: four rings in a bell; from above a disc, from the side a dome trailing threads
function jelly(spec, stage, beat, above) {
  const paint = paintFor(spec, stage), r = (overLength(spec, stage) / 2) * (1 + 0.08 * beat), map = new Map();
  const put = (px, py, ch, ink) => {
    const x = Math.floor(px / CW), y = Math.floor(py / ROW);
    map.set(x + ',' + y, [x, y, ch, ink]);
  };
  const body = paint(' ', 0.5, 0), ring = paint('a', 0.5, 0), tall = above ? r : r * 0.85;
  for (let y = -tall; y <= (above ? tall : 0); y += 5) for (let x = -r; x <= r; x += 4) {
    const d = Math.hypot(x / r, y / tall);
    if (d <= 1) put(x, y, d > 0.82 ? '+' : d > 0.6 ? ':' : '.', d > 0.82 ? mix(body, '#ffffff', 0.35) : body);
  }
  const rings = above ? [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]] : [[-0.34, -0.42], [0.34, -0.42]];
  for (const [ox, oy] of rings) for (let a = 0; a < 6.3; a += 0.6) put(ox * r + Math.cos(a) * r * 0.2, oy * tall + Math.sin(a) * tall * 0.2, 'o', ring);
  if (!above) for (let i = -3; i <= 3; i++) for (let y = 8; y < r * (1.5 - Math.abs(i) * 0.12); y += 7)
    put((i / 3.3) * r + Math.sin(y / 11 + beat * 2 + i) * 4, y, y < r * 0.7 ? ':' : '.', mix(body, '#ffffff', i % 2 ? 0 : 0.2));
  return framed([...map.values()]);
}
// cells moved to start at 0,0, with the reach of each row
function framed(cells) {
  const left = Math.min(...cells.map(c => c[0])), top = Math.min(...cells.map(c => c[1])), span = [];
  let width = 0, height = 0;
  for (const c of cells) {
    c[0] -= left;
    c[1] -= top;
    const row = (span[c[1]] ||= [c[0], c[0]]);
    row[0] = Math.min(row[0], c[0]);
    row[1] = Math.max(row[1], c[0]);
    width = Math.max(width, c[0] + 1);
    height = Math.max(height, c[1] + 1);
  }
  return {cells, span, width, height, left, top};
}

// cells for one fish along `spine` (px, head first); no backgrounds, the shading draws the shape
function overhead(spec, stage, spine, phase, cw) {
  if (spec.species === 'jellyfish') return jelly(spec, stage, Math.sin(phase), true);
  const kind = kindAt(OVER, spec.species, stage), paint = paintFor(spec, stage), shark = !['koi', 'turtle', 'manta_ray', 'frog'].includes(spec.species);
  const len = overLength(spec, stage), girth = (spec.genome?.shape?.[1] ?? 1) > 1 ? 1.3 : 1;
  // a point on the body: s along it, v across (-1..1 is inside), with the beat of the tail added
  const point = (s, v) => {
    const k = clamp(s * (SPINE - 1), 0, SPINE - 1.001), i = Math.floor(k), [ax, ay] = spine[i], [bx, by] = spine[i + 1];
    const d = Math.hypot(ax - bx, ay - by) || 1, tx = (ax - bx) / d, ty = (ay - by) / d, over = s * (SPINE - 1) - k;
    const side = v * halfWidth(kind.half, clamp(s, 0, 1)) * len * girth
      + len * (kind.sway * s * s * Math.sin(phase - s * 5) + kind.head * (1 - s) ** 4 * Math.sin(phase));
    return [ax + (bx - ax) * (k - i) - tx * over * (len / (SPINE - 1)) - ty * side, ay + (by - ay) * (k - i) - ty * over * (len / (SPINE - 1)) + tx * side];
  };
  const map = new Map();
  const put = ([px, py], ch, ink) => {
    const x = Math.floor(px / cw), y = Math.floor(py / ROW);
    map.set(x + ',' + y, [x, y, ch, ink]);
  };
  // a thin triangle of light characters, for fins and tails
  const web = (a, b, c, ink) => {
    const n = Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1])) / 3) + 1;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= i; j++) {
      const u = i / n, v = i ? j / i : 0;
      put([a[0] + (b[0] + (c[0] - b[0]) * v - a[0]) * u, a[1] + (b[1] + (c[1] - b[1]) * v - a[1]) * u], kind.solid ? (u < 0.6 ? '#' : u < 0.88 ? '%' : '+') : u < 0.5 ? '=' : u < 0.8 ? ':' : '.', ink);
    }
  };
  // fins first, so the body covers their roots: two pectorals that flick, and a turtle's hind pair
  if (kind.rear) for (const side of [-1, 1]) web(point(0.68, side), point(0.9, side * 7), point(0.78, side), paint('f', 0.8, side));
  if (kind.legs) for (const side of [-1, 1]) { // folded hind legs, kicking out with the beat
    const kick = 1 + 0.25 * Math.sin(phase), knee = point(0.7, side * 14 * kick), foot = point(1.02, side * 34 * kick);
    web(point(0.52, side * 0.7), knee, point(0.64, side * 2), paint('f', 0.7, side));
    web(knee, foot, point(0.82, side * 9), paint('f', 0.9, side));
  }
  if (kind.fin) for (const side of [-1, 1]) {
    const root = point(0.24, side), back = point(0.34, side), out = point(0.24, side * 2), aft = point(0.45, side);
    const reach = Math.hypot(out[0] - root[0], out[1] - root[1]) || 1, lean = 0.55 + 0.25 * Math.sin(phase * 1.7 + side);
    const span = len * kind.fin;
    const tip = [root[0] + (((out[0] - root[0]) / reach) * (1 - lean * 0.5) + ((aft[0] - root[0]) / (len * 0.21)) * lean) * span,
      root[1] + (((out[1] - root[1]) / reach) * (1 - lean * 0.5) + ((aft[1] - root[1]) / (len * 0.21)) * lean) * span];
    web(root, tip, back, paint('f', 0.3, side));
  }
  // the tail: a shark's two long lobes, a koi's soft fan
  if (shark) for (const v of [-1, 1]) web(point(0.9, 0), point(1.08, v * 7), point(0.98, 0), paint('f', 0.9, 0));
  else if (!kind.tail) for (const v of [-1, 1]) web(point(0.9, 0), point(1.14, v * 1.3), point(1.02, 0), paint('f', 1, 0));
  // the body, each cell shaded by its distance from the spine
  const body = new Map();
  const steps = Math.ceil(len / 3);
  for (let i = 0; i <= steps; i++) {
    const s = i / steps, across = Math.ceil((halfWidth(kind.half, s) * len * girth) / 3) || 1;
    for (let j = -across; j <= across; j++) {
      const p = point(s, j / across), key = Math.floor(p[0] / cw) + ',' + Math.floor(p[1] / ROW), d = Math.abs(j / across);
      if (!body.has(key) || d < body.get(key)[0]) body.set(key, [d, p, s, j / across]);
    }
  }
  for (const [d, p, s, v] of body.values()) {
    const spot = spec.species === 'whale' && d < 0.8 && (Math.round(s * 40) + 2 * Math.round(v * 5)) % 5 === 0;
    const [ch, ink] = spec.species === 'turtle' ? shell(paint, s, v, s > 0.2 && s < 0.82 && d < 0.94)
      : spec.species === 'manta_ray' ? mantle(paint, s, v)
        : [spot ? 'o' : shade(shark && s < 0.1 ? d * 0.55 : d), paint(spot ? 'a' : ' ', s, v)]; // a shark's head stays solid
    put(p, ch, ink);
  }
  // on a shark the dark ridge of the tall dorsal
  if (shark) for (let s = 0.3; s <= 0.52; s += 0.012) put(point(s, 0), '#', mix(paint('f', s, 0), '#1c2b3a', 0.55));
  if (spec.genome?.crest) put(point(0.19, 0), spec.genome.crest, mix(paint('f', 0.2, 0), '#ffffff', 0.5));
  if (spec.genome?.tail) put(point(1.12, 0), spec.genome.tail, paint('f', 1, 0));

  return framed([...map.values()]);
}

// ── from the side: the same shading on a profile, no outlines ──
// outline: [s along the body from the snout, height above the midline, depth below], shares of the length
// fins: three corners [s, y] (y down) and how they are inked: d dark, f fin
const SIDE = {
  koi: {eye: [0.1, -0.025],
    body: [[0, 0.015, 0.015], [0.08, 0.09, 0.075], [0.28, 0.15, 0.12], [0.5, 0.13, 0.11], [0.72, 0.06, 0.055], [0.84, 0.028, 0.028]],
    fins: [[[0.3, -0.13], [0.52, -0.22], [0.62, -0.08]], [[0.27, 0.07], [0.43, 0.2], [0.37, 0.07]], [[0.62, 0.08], [0.72, 0.15], [0.74, 0.05]],
      [[0.8, 0], [1.06, -0.15], [0.96, 0]], [[0.8, 0], [1.06, 0.15], [0.96, 0]]]},
  hammerhead: {eye: [0.015, -0.005],
    body: [[0, 0.022, 0.012], [0.07, 0.03, 0.02], [0.1, 0.045, 0.04], [0.28, 0.09, 0.07], [0.48, 0.08, 0.06], [0.72, 0.038, 0.03], [0.88, 0.016, 0.014]],
    fins: [[[0.27, -0.08], [0.34, -0.25], [0.45, -0.07]], [[0.25, 0.05], [0.44, 0.17], [0.36, 0.05]], [[0.68, -0.035], [0.74, -0.08], [0.77, -0.03]],
      [[0.86, -0.012], [1.07, -0.18], [0.94, 0.005]], [[0.86, 0.01], [0.99, 0.085], [0.94, 0]]]},
  blacktip: {eye: [0.06, -0.012],
    body: [[0, 0.008, 0.008], [0.09, 0.05, 0.042], [0.3, 0.092, 0.072], [0.52, 0.076, 0.058], [0.74, 0.036, 0.028], [0.88, 0.016, 0.014]],
    fins: [[[0.3, -0.08], [0.42, -0.23], [0.47, -0.07]], [[0.27, 0.05], [0.46, 0.17], [0.38, 0.05]], [[0.68, -0.035], [0.74, -0.075], [0.77, -0.03]],
      [[0.86, -0.012], [1.06, -0.16], [0.94, 0.005]], [[0.86, 0.01], [0.99, 0.08], [0.94, 0]]]},
  white: {eye: [0.07, -0.018],
    body: [[0, 0.012, 0.012], [0.08, 0.06, 0.055], [0.3, 0.125, 0.115], [0.55, 0.095, 0.085], [0.76, 0.04, 0.035], [0.88, 0.018, 0.016]],
    fins: [[[0.31, -0.11], [0.43, -0.27], [0.49, -0.1]], [[0.28, 0.08], [0.48, 0.24], [0.4, 0.09]], [[0.7, -0.04], [0.76, -0.08], [0.79, -0.03]],
      [[0.86, -0.012], [1.04, -0.16], [0.94, 0]], [[0.86, 0.012], [1.03, 0.15], [0.94, 0]]]},
  whale: {eye: [0.035, 0.01],
    body: [[0, 0.052, 0.046], [0.04, 0.076, 0.062], [0.2, 0.11, 0.092], [0.45, 0.105, 0.08], [0.7, 0.05, 0.04], [0.88, 0.017, 0.015]],
    fins: [[[0.44, -0.1], [0.55, -0.2], [0.6, -0.08]], [[0.26, 0.07], [0.46, 0.2], [0.38, 0.07]], [[0.73, -0.035], [0.78, -0.07], [0.8, -0.03]],
      [[0.86, -0.012], [1.07, -0.17], [0.95, 0]], [[0.86, 0.012], [1.01, 0.1], [0.95, 0]]]},
  turtle: {eye: [0.035, -0.035],
    body: [[0, 0.02, 0.015], [0.05, 0.065, 0.04], [0.15, 0.055, 0.035], [0.22, 0.09, 0.08], [0.38, 0.22, 0.11], [0.58, 0.23, 0.11], [0.76, 0.14, 0.08], [0.88, 0.035, 0.03], [0.94, 0.012, 0.012]],
    fins: [[[0.3, 0.06], [0.56, 0.36], [0.46, 0.08]], [[0.72, 0.06], [0.93, 0.22], [0.84, 0.04]]]},
  manta_ray: {eye: [0.08, -0.005],
    body: [[0, 0.02, 0.02], [0.08, 0.055, 0.05], [0.3, 0.085, 0.075], [0.52, 0.06, 0.05], [0.68, 0.018, 0.018], [0.74, 0.007, 0.007], [1.15, 0.005, 0.005]],
    fins: [[[0.18, -0.04], [0.48, -0.4], [0.52, -0.02]], [[0.2, 0.04], [0.5, 0.28], [0.54, 0.02]], [[0, 0], [-0.07, 0.07], [0.05, 0.02]]]},
};
Object.assign(SIDE, {
  // swimming frog: eye raised on top, hind legs trailing; the young ones carry a finned tail
  frog: {eye: [0.1, -0.11],
    body: [[0, 0.03, 0.03], [0.08, 0.1, 0.07], [0.2, 0.11, 0.1], [0.4, 0.15, 0.13], [0.6, 0.1, 0.1], [0.68, 0.03, 0.03]],
    fins: [[[0.52, 0], [0.8, 0.2], [0.66, 0.12]], [[0.74, 0.14], [1.08, 0.06], [0.82, 0.21]], [[1, 0.06], [1.2, 0.14], [1.14, -0.02]], [[0.22, 0.07], [0.4, 0.24], [0.32, 0.08]]],
    at: {1: {body: [[0, 0.05, 0.05], [0.12, 0.16, 0.14], [0.35, 0.14, 0.13], [0.5, 0.05, 0.05], [0.95, 0.02, 0.02]], fins: [[[0.45, -0.05], [1.05, -0.12], [1, 0]], [[0.45, 0.05], [1.05, 0.12], [1, 0]]]},
      2: {body: [[0, 0.04, 0.04], [0.1, 0.13, 0.1], [0.4, 0.15, 0.13], [0.62, 0.06, 0.06], [0.95, 0.02, 0.02]], fins: [[[0.6, -0.03], [1.05, -0.1], [1, 0]], [[0.5, 0.08], [0.74, 0.24], [0.64, 0.12]], [[0.22, 0.08], [0.36, 0.22], [0.3, 0.09]]]}}},
  jellyfish: {},
});
const DEEP = 1.5;
const sideAt = (species, stage) => !!SIDE[species] && overAt(species, stage);

// `beat` is the tail's swing, -1..1; `squeeze` foreshortens it in a turn
// `stars` is the whale shark by night: a dim body, lit by its spots
function profile(spec, stage, beat, face, squeeze, stars) {
  if (spec.species === 'jellyfish') return jelly(spec, stage, beat, false);
  const kind = kindAt(SIDE, spec.species, stage), paint = paintFor(spec, stage);
  const len = overLength(spec, stage), girth = (spec.genome?.shape?.[1] ?? 1) > 1 ? 1.15 : 1;
  const map = new Map();
  const put = (s, y, ch, ink, deep = DEEP) => {
    // drawn deeper than life: a character grid loses a slender fish
    const px = (face > 0 ? 1 - s : s) * len * squeeze, py = (y * deep + 0.045 * beat * Math.max(0, s - 0.35) ** 2 * 2.5) * len;
    const x = Math.floor(px / CW), row = Math.floor(py / ROW);
    map.set(x + ',' + row, [x, row, ch, ink]);
  };
  const back = '#0b1c2c';
  // fins first, so the body covers their roots
  for (const [a, b, c] of kind.fins) {
    const n = Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - a[0], c[1] - a[1])) * len / 3) + 1;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= i; j++) {
      const u = i / n, v = i ? j / i : 0, s = a[0] + (b[0] + (c[0] - b[0]) * v - a[0]) * u, y = a[1] + (b[1] + (c[1] - b[1]) * v - a[1]) * u;
      const tip = spec.species === 'blacktip' && u > 0.78;
      put(s, y, u < 0.55 ? '#' : u < 0.8 ? '%' : u < 0.93 ? '+' : ':', tip ? '#3a444e' : mix(paint('f', clamp(s, 0, 1), b[1] < 0 ? -0.9 : 0.9), '#ffffff', spec.species === 'manta_ray' ? 0.22 : 0), 1.1); // fins and tail keep nearer their own height
    }
  }
  const end = kind.body.at(-1)[0], steps = Math.ceil(len / 3);
  const edge = (s, i) => halfWidth(kind.body.map(p => [p[0], p[i]]), s);
  for (let k = 0; k <= steps; k++) {
    const s = (end * k) / steps, up = edge(s, 1) * girth, down = edge(s, 2) * girth;
    for (let y = -up; y <= down; y += 4 / len / DEEP) {
      const v = y < 0 ? y / (up || 1) : y / (down || 1), d = Math.abs(v);
      // countershaded: dark along the back, pale underneath
      let ink = paint(v > 0.35 && spec.species !== 'koi' ? 'w' : ' ', clamp(s, 0, 1), v);
      if (v < -0.4) ink = mix(ink, back, 0.12);
      const spot = spec.species === 'whale' && v < 0.25 && (Math.round(s * 44) + 2 * Math.round(v * 5)) % 5 === 0;
      // pale bars between the rows of spots
      const bar = spec.species === 'whale' && !spot && v < 0.1 && s > 0.14 && s < 0.74 && Math.round(s * 44) % 7 === 3;
      if (spot) ink = paint('a', s, v);
      if (bar) ink = mix(ink, paint('a', s, v), 0.6);
      // the shell domes over the top; a manta shows its shoulder patch above
      const plated = spec.species === 'turtle' && s > 0.22 && s < 0.84 && v < 0.3 ? shell(paint, s, v < 0 ? v : 0.85, true) : null;
      const patch = spec.species === 'manta_ray' && s > 0.16 && s < 0.36 && v < -0.1 && v > -0.8;
      if (patch) ink = paint('w', s, v);
      else if (spec.species === 'manta_ray' && v < 0.35) ink = mix(ink, '#ffffff', 0.14);
      if (plated) put(s, y, plated[0], plated[1]);
      else if (stars) put(s, y, spot ? '*' : bar ? ':' : d > 0.72 ? ':' : '.', spot ? '#f4fbff' : mix(ink, back, d > 0.72 ? 0.2 : 0.55));
      else put(s, y, spot ? 'o' : bar ? '|' : shade(d * 0.68), ink);
    }
  }
  // gill slits, then the eye
  if (!['koi', 'turtle', 'frog'].includes(spec.species)) for (const s of [0.2, 0.23, 0.26]) for (let y = -0.015; y <= 0.035; y += 4 / len) put(s, y, ':', mix(paint(' ', s, 0), back, 0.5));
  const row = ROW / len / DEEP; // one line of text, in the outline's units
  if (spec.species === 'white') {
    // the open grin: two rows of teeth with dark gum between them
    for (let s = 0.035; s <= 0.17; s += CW / len / squeeze) {
      const tooth = Math.round((s * len * squeeze) / CW) % 2;
      put(s, 0.035, tooth ? 'V' : 'v', '#ffffff');
      put(s, 0.035 + row, tooth ? '^' : ' ', '#f2e6e0');
    }
    put(0.18, 0.035, '<', '#8a2f38');
  }
  if (spec.species === 'whale') for (let s = 0.002; s <= 0.085; s += CW / len / squeeze) put(s, 0.018, '=', '#14283c');
  put(kind.eye[0], kind.eye[1], '@', paint('e', kind.eye[0], 0));
  if (spec.genome?.crest) put(0.2, -edge(0.2, 1) - ROW / len / DEEP, spec.genome.crest, mix(paint('f', 0.2, 0), '#ffffff', 0.5));
  if (spec.genome?.tail) put(1.1, 0, spec.genome.tail, paint('f', 1, 0));

  return framed([...map.values()]);
}

// ── one frame of one creature, as coloured cells ──
const MIRROR = {'/': '\\', '\\': '/', '(': ')', ')': '(', '<': '>', '>': '<', '{': '}', '}': '{', '[': ']', ']': '[', '`': "'"};
const EYE = /[@]/;

// a picture of one's own, kept in this browser as text (see takeDrawing)
function drawnFrames(species) {
  const saved = localStorage.getItem(ART + species);
  return saved?.startsWith('{') ? JSON.parse(saved) : null;
}

const baked = new Map();
// cells: [column, row, char, colour]; a blank inside the outline hides what is behind it (colour null)
function bake(spec, stage, frame, face) {
  const art = looksFor(spec.species, stage).includes(look(spec.id)) ? look(spec.id) : 'line';
  if (art === 'moss' || art === 'shade' || art === 'stars') {
    const up = spec.species === 'jellyfish' && tank?.pond; // seen from above it is a disc
    const key = [art, up, spec.id, stage, frame, face, spec.variety, spec.skin, spec.fit, JSON.stringify(spec.genome)].join('|');
    if (!baked.has(key)) {
      if (baked.size > 600) baked.clear();
      const drawn = up ? jelly(spec, stage, {s0: 1, s2: -1}[frame] ?? 0, true) : profile(spec, stage, {s0: 1, s2: -1}[frame] ?? 0, face, {t0: 0.72, t1: 0.5}[frame] ?? 1, art === 'stars');
      baked.set(key, art === 'moss' ? textured(drawn) : drawn);
    }
    return baked.get(key);
  }
  if (art === 'over') {
    const key = ['over', spec.id, stage, frame, face, spec.variety, spec.skin, spec.fit, JSON.stringify(spec.genome)].join('|');
    if (!baked.has(key)) baked.set(key, overhead(spec, stage, straightSpine(0, 0, face > 0 ? 0 : Math.PI, overLength(spec, stage)), {s0: 1, s2: -1}[frame] ?? 0, CW));
    return baked.get(key);
  }
  const classic = art === 'classic';
  const real = art === 'real' && realOf(spec.species, stage);
  const step = sizeStep(spec, stage);
  const key = [spec.id, spec.species, stage, frame, face, spec.variety, spec.genome?.shape, spec.genome?.tail, spec.genome?.crest, step, art, spec.skin].join('|');
  let out = baked.get(key);
  if (out) return out;
  const custom = art === 'line' && stage > 0 && drawnFrames(spec.species);
  let rows, mask, inks, bgs;
  if (custom) ({rows, inks} = custom);
  const [name, stretch] = classic ? [`${spec.species}~.${stage}`, step] : real ? ['real', step] : drawingFor(spec.species, stage, step);
  if (real) {
    // captured frames in their own shading, leaning toward this shark's colour
    const beat = real[{s0: 0, s2: 2}[frame] ?? 1];
    const body = paintFor(spec, stage)(' ', 0.5, 0);
    const colour = k => row => Array.from(row, i => (i < 0 ? null : mix(REAL.palette[i], body, k)));
    rows = beat.rows;
    inks = beat.inks.map(colour(0.35));
    bgs = beat.bgs.map(colour(0.2));
  } else if (!custom) {
    const set = sheet[name];
    ({rows, mask} = set[frame] ?? set.s1 ?? set.s0);
    if (classic && spec.species !== 'jellyfish') rows = wag(rows, frame === 's0' ? 1 : frame === 's2' ? -1 : 0);
  }
  let width = Math.max(...rows.map(r => r.length));
  const grid = rows.map((r, y) => Array.from({length: width}, (_, x) => [r[x] ?? ' ', mask?.[y]?.[x] ?? ' ', inks?.[y]?.[x], bgs?.[y]?.[x]]));
  // the length gene: a grown koi or shark is longer by repeating its middle column; so is a size with no drawing
  const long = (spec.species === 'koi' || spec.species === 'hammerhead') && stage >= 3 ? (spec.genome?.shape?.[0] ?? 1) - 1 : 0;
  const extra = long + Math.max(0, stretch) * 3;
  if (stretch < 0 && frame !== 't1') {
    for (let y = 0; y < grid.length; y++) grid[y] = grid[y].filter((_, x) => x % 6 !== 3);
    width = grid[0].length;
  }
  if (extra > 0 && frame !== 't1') {
    // stretch at the plainest column near the middle, so no fin or gill gets doubled
    const edges = x => grid.reduce((n, line) => n + ('|\\/(){}<>@'.includes(line[x][0]) ? 1 : 0), 0);
    let mid = width >> 1;
    for (let x = Math.floor(width * 0.3); x < width * 0.7; x++) if (edges(x) < edges(mid)) mid = x;
    for (const line of grid) line.splice(mid, 0, ...Array.from({length: extra}, () => line[mid]));
    width += extra;
  }
  // no turn frame: foreshorten what there is
  let cols = grid;
  if (frame[0] === 't' && !sheet[name]?.[frame]) {
    const keep = frame === 't0' ? x => x % 3 !== 1 : x => x % 2 === 0;
    cols = grid.map(line => line.filter((_, x) => keep(x)));
    width = cols[0].length;
  }
  // girth, tail and crest each leave a mark: a doubled plain row, a glyph behind the tail, one above the back
  const grown = stage >= 2 && !(spec.species in ROOTED) && frame[0] !== 't';
  if (grown && (spec.genome?.shape?.[1] ?? 1) > 1 && !custom) {
    const busy = y => cols[y].reduce((n, c) => n + ('@|()'.includes(c[0]) ? 1 : 0), 0);
    let mid = cols.length >> 1;
    for (let y = Math.floor(cols.length * 0.3); y < cols.length * 0.7; y++) if (busy(y) < busy(mid)) mid = y;
    cols = [...cols.slice(0, mid + 1), cols[mid].map(c => [...c]), ...cols.slice(mid + 1)];
  }
  if (grown && spec.genome?.crest) {
    let at = -1, top = cols.length;
    for (let x = Math.floor(width * 0.4); x < width * 0.75; x++) {
      const y = cols.findIndex(line => line[x][0] !== ' ');
      if (y >= 0 && y < top) [at, top] = [x, y];
    }
    if (at >= 0) {
      if (!top) cols = [Array.from({length: width}, () => [' ', ' ']), ...cols], top = 1;
      cols[top - 1][at] = [spec.genome.crest, 'f'];
    }
  }
  if (grown && spec.genome?.tail) {
    const mid = cols.findIndex((line, y) => y >= (cols.length - 1) >> 1 && line.some(c => c[0] !== ' '));
    cols = cols.map((line, y) => [[y === mid ? spec.genome.tail : ' ', y === mid ? 'f' : ' '], ...line]);
    width += 1;
  }
  const paint = paintFor(spec, stage);
  const cells = [], span = [];
  cols.forEach((line, y) => {
    const first = line.findIndex(c => c[0] !== ' '), last = line.findLastIndex(c => c[0] !== ' ');
    if (first < 0) return;
    for (let x = first; x <= last; x++) {
      let [ch, code, ink, bg] = line[x];
      if (EYE.test(ch)) code = 'e';
      // seen from above, a Classic shark's fins are what sticks out to the sides
      else if (classic && spec.species === 'hammerhead' && Math.abs(y / Math.max(1, rows.length - 1) - 0.5) > 0.25 && x < width * 0.75) code = 'f';
      const s = 1 - x / Math.max(1, width - 1), v = (y / Math.max(1, rows.length - 1)) * 2 - 1;
      const col = face > 0 ? x : width - 1 - x;
      if (face < 0) ch = MIRROR[ch] ?? ch;
      cells.push([col, y, ch, ch === ' ' ? null : ink ?? paint(code, s, v), bg]);
    }
    span[y] = face > 0 ? [first, last] : [width - 1 - last, width - 1 - first];
  });
  out = {cells, span, width, height: cols.length};
  if (baked.size > 600) baked.clear();
  baked.set(key, out);
  return out;
}

// ── the tank ──
let watched = null;
let canvas = null, tank = null, timer = 0, custom = null, pointed = null, debounce = 0, resized = null, themed = null;
const still = window.matchMedia('(prefers-reduced-motion: reduce)');

function settings() {
  const usual = {off: [], glow: 65, above: true, depth: 'sunlit'};
  try { return {...usual, ...JSON.parse(localStorage.getItem(SAVED) || '{}')}; } catch { return usual; }
}

const WATER = {dark: ['#0f4f63', '#08304a', '#051a2a'], light: ['#e4f4f6', '#cbe6ec', '#b4d4dd'],
  twilight: ['#0a2c48', '#061a2e', '#030d19'], midnight: ['#050d18', '#03070f', '#010308'],
  seaDark: ['#0b3a5e', '#072c4c', '#041c36'], seaLight: ['#d6ebf8', '#c3def1', '#aecfe8'],
  'meadow-day': HEAVEN.day, 'meadow-dusk': HEAVEN.dusk, 'meadow-night': HEAVEN.night};

// colours on this theme's water; far: how deep in the haze, 0 near .. 1 gone
function tinter(light, depth) {
  const seen = new Map();
  return (colour, far = 0) => {
    const key = colour + far;
    let out = seen.get(key);
    if (!out) {
      const base = light ? mix(colour, '#0b2430', 0.45) : colour;
      seen.set(key, (out = far ? mix(base, WATER[depth || (light ? 'light' : 'dark')][1], far) : base));
    }
    return out;
  };
}

// a character grid; later writes cover earlier ones
function screen(cols, rows) {
  const chars = new Array(cols * rows), inks = new Array(cols * rows), tints = new Array(cols * rows);
  return {
    cols, rows,
    clear() { chars.fill(' '); inks.fill(null); tints.fill(null); },
    put(x, y, ch, ink, tint = null) {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return;
      tints[y * cols + x] = tint;
      chars[y * cols + x] = ch;
      inks[y * cols + x] = ink;
    },
    text(x, y, string, ink) {
      for (let i = 0; i < string.length; i++) if (string[i] !== ' ') this.put(x + i, y, string[i], ink);
    },
    // one fillText per run of one colour
    show(ctx, cw, ch) {
      for (let i = 0; i < tints.length; i++)
        if (tints[i]) {
          ctx.fillStyle = tints[i];
          ctx.fillRect((i % cols) * cw, Math.floor(i / cols) * ch, cw - 1, ch - 1);
        }
      for (let y = 0; y < rows; y++) {
        let run = '', from = 0, ink = null;
        const flush = () => { if (ink) { ctx.fillStyle = ink; ctx.fillText(run, from * cw, y * ch + ch / 2); } };
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x, next = inks[i];
          if (next && next !== ink) { flush(); run = ''; from = x; ink = next; }
          run += chars[i];
        }
        flush();
      }
    },
  };
}

// the sea floor, grown from your seed; `cover` is the arch, where the shy ones go
function scenery(cols, rows, plain) {
  const land = terrain(cols, rows, landSeed(), 'sea');
  if (plain) Object.assign(land, {hills: [], trees: [], props: []});
  const arch = land.props.find(p => p.name === 'arch');
  return {...land, cover: arch ? {x: (arch.x + 6) / cols, y: (land.ground - 2) / rows} : {x: 0.5, y: 0.9}};
}

function newSwimmer(spec, W, H, i, n) {
  const rnd = seeded(spec.id + '!');
  const face = i % 2 ? -1 : 1;
  return {spec, stage: stageOf(spec), // three lanes, filled in turn, so the water starts spread out
    x: W * (0.12 + 0.76 * ((Math.floor(i / 3) + 0.5 + (i % 3) / 4) / Math.ceil(n / 3))), y: H * (0.17 + 0.25 * (i % 3)),
    vx: face * 8, vy: 0, face, turn: 0, cool: 0, beat: rnd() * 4, seed: rnd(), z: rnd() * 0.18,
    temper: ['shy', 'curious', 'lazy', 'bold'].includes(spec.temperament) ? spec.temperament : ['shy', 'curious', 'lazy', 'bold'][Math.floor(rnd() * 4)]};
}

const REEF = ['><>', '<><'];

// ── visitors: small animals that swim or creep through, a few at a time, by the water they are in ──
// Nobody's own. Each leaves one side before the next one enters, so none appears or turns in plain view.
const MARGIN = 100, AWAY = 700, CREEPS = ['octopus', 'nudibranch', 'crayfish', 'pond-snail', 'cave-shrimp'];
const HOMES = {sunlit: ['reef', 'river', 'pond'], deep: ['deep', 'cave']};
function visits(depth, width) {
  const homes = HOMES[depth ? 'deep' : 'sunlit'];
  const here = floor => homes.flatMap(home => Object.keys(VISITORS).filter(n => VISITORS[n].home === home && CREEPS.includes(n) === floor));
  const slot = (names, i, x, dir) => ({names, i, x, dir, band: 0.22 + 0.24 * i, floor: names.every(n => CREEPS.includes(n))});
  const swim = here(false), creep = here(true);
  return [slot(swim, 0, width * 0.25, 1), slot(creep, 0, width * 0.7, -1)].slice(width < 600 ? 1 : 0);
}
function travel(t, v, dt) {
  const kind = VISITORS[v.names[v.i % v.names.length]];
  // the angler drifts, then lunges; crawlers stop and start
  const pace = v.names[v.i % v.names.length] === 'anglerfish' ? (part(t.time / 7) > 0.86 ? 4 : 0.5)
    : v.floor ? (Math.sin(t.time * 0.4 + v.band * 9) > -0.3 ? 1 : 0) : 1;
  v.x += kind.speed * pace * v.dir * dt;
  if (v.dir > 0 ? v.x > t.width + MARGIN : v.x < -MARGIN) {
    v.i++;
    v.dir = -v.dir;
    v.x = v.dir > 0 ? -AWAY : t.width + AWAY;
  }
}
// its drawing now, and where that sits on the grid
function visitor(t, v) {
  const name = v.names[v.i % v.names.length], kind = VISITORS[name];
  // 0.6 of the drawn rate: calmer
  const rows = kind.frames[Math.floor(t.time * kind.fps * 0.6) % kind.frames.length];
  const wide = Math.max(...rows.map(r => r.length));
  const top = v.floor ? t.rows - 1 - rows.length : Math.round((t.height * v.band + Math.sin(t.time * 0.6 + v.band * 11) * 9) / ROW);
  return {name, kind, rows, wide, left: Math.round(v.x / t.cw - wide / 2), top};
}
function drawVisitor(t, v) {
  const {kind, rows, wide, left, top} = visitor(t, v), flip = v.dir !== kind.faces;
  rows.forEach((row, y) => {
    const line = flip ? [...row.padEnd(wide)].reverse().map(ch => MIRROR[ch] ?? ch) : [...row.padEnd(wide)];
    line.forEach((ch, x) => ch !== ' ' && t.grid.put(left + x, top + y, ch, t.tint(ch === 'o' ? '#f4f4ea' : kind.ink, 0.08)));
  });
}

function makeTank(width, height, cw, light) {
  const cols = Math.ceil(width / cw), rows = Math.ceil(height / ROW);
  const {off} = settings();
  if (settings().meadow) {
    const tints = Object.fromEntries(Object.keys(HEAVEN).map(k => [k, tinter(false, 'meadow-' + k)]));
    const cols = Math.ceil(width / cw), rows = Math.ceil(height / ROW);
    return makeMeadow({width, height, cw, light: false, cols, rows, grid: screen(cols, rows), tints,
      fish: [], eggs: [], visits: [], school: [], plankton: [], bubbles: [], time: 0, fixed: HOURS[settings().time], hour: HOURS[settings().time] ?? clockHour(), splash: null, ripples: []},
      landSeed(), settings().plankton ?? 2, settings().critters ?? {});
  }
  const land = scenery(cols, rows, off.includes('Scenery'));
  // nobody's own creatures: a small cast, and a grown hammerhead that simply lives here
  const list = custom?.map(dressed).filter(c => c.species in ROOTED || SPECIES.some(k => k.key === c.species))
    ?? ['koi', 'koi', 'koi', 'jellyfish'].map((species, i) => ({id: 'pond' + i, species}));
  const pond = !!settings().above; // seen from above
  // nobody's own; how many of each is the viewer's choice, and a narrow screen starts with none
  const resident = Object.entries(population(undefined, undefined, width)).flatMap(([species, n]) => {
    const [id, stage] = RESIDENTS[species];
    return Array.from({length: n}, (_, i) => dressed({id: i ? id + (i + 1) : id, species, stage, nobody: true}));
  });
  const moving = [...resident, ...list.filter(c => !isStill(c))];
  const fish = moving.map((spec, i) => newSwimmer(spec, width, height, i, moving.length));
  // everyone keeps a depth of its own, spread top to bottom in an order its genome and temperament decide
  const lean = {curious: -0.25, bold: 0, lazy: 0.25, shy: 0.4};
  const order = f => seeded(f.spec.id + JSON.stringify(f.spec.genome ?? ''))() + lean[f.temper];
  [...fish].sort((a, b) => order(a) - order(b)).forEach((f, i) => {
    f.band = 0.17 + 0.64 * ((i + 0.5) / fish.length);
    f.y = height * f.band;
  });
  // the small swim in front of the big, and the farther back the dimmer
  const long = f => bake(f.spec, f.stage, 's1', 1).width;
  const longest = Math.max(1, ...fish.map(long));
  for (const f of fish) f.z = 0.02 + 0.26 * (long(f) / longest) + f.z / 4;
  const resting = list.filter(isStill);
  // below the sunlit layer there is no surface or sunbeam, and the drifting life glows
  const depth = !pond && settings().depth !== 'sunlit' ? settings().depth : undefined;
  if (depth) light = false;
  const eggs = resting.map((spec, i) => ({spec, stage: stageOf(spec), x: width * (0.08 + (0.84 * (i + 0.2 + 0.6 * seeded(spec.id)())) / resting.length)}));
  const rnd = seeded('life');
  return {
    width, height, cw, light, cols, rows, land, pond, top: pond || depth ? ROW * 2 : skyRows(rows) * ROW, depth, fish, eggs, visits: pond ? [] : visits(depth, width).slice(0, small().visitor), suckers: small().sucker, time: 0, hour: clockHour(), splash: null, ripples: [], tint: tinter(light, depth), grid: screen(cols, rows),
    // small life that is nobody's: a school, drifting plankton, bubbles
    school: Array.from({length: Math.round(small().school * (width < 700 ? 0.6 : 1))}, (_, i) => ({x: width * 0.3 + rnd() * 90, y: height * 0.3 + rnd() * 50, vx: 20, vy: 0, speed: 20 + rnd() * 14, ink: ['#b9d2e0', '#f2c14e', '#ef7f8f'][i % 3]})),
    // how much drifts is the viewer's choice: none, few, some or lots
    plankton: Array.from({length: Math.round(Math.min(60, (width * height) / 18000) * [0, 0.35, 1, 2.5][settings().plankton ?? 2])}, () => ({x: rnd() * width, y: rnd() * height, phase: rnd() * 6.3, ch: ".'*+:"[Math.floor(rnd() * 5)]})),
    bubbles: Array.from({length: width < 700 ? 10 : 24}, (_, i) => ({vent: width * [0.12, 0.47, 0.83][i % 3], y: rnd() * height, speed: 18 + rnd() * 24, phase: rnd() * 6.3})),
  };
}

const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
const part = n => n - Math.floor(n);

// what kind of animal it is decides what it does; temperament (above) only how
const AIR = {turtle: [110, 20], frog: [55, 18]}; // seconds between breaths and for the trip up; play timing, not real
const CRUISERS = ['hammerhead', 'manta_ray', 'blacktip', 'white', 'whale']; // they never hang still
const NIGHT_PACE = {koi: 0.6, turtle: 0.6, frog: 1.3, hammerhead: 1.3};
const day = hour => clamp((hour - 6) / 2, 0, 1) * clamp((20 - hour) / 2, 0, 1); // 1 by day, 0 by night
const clockHour = () => window.grottoHour ?? new Date().getHours() + new Date().getMinutes() / 60;

function mind(t, f) {
  const {width: W, height: H, time} = t;
  const {x, y, seed, temper} = f, kind = f.spec.species;
  // a jellyfish pulses and drifts, and neither notices a tap nor follows a pointer
  if (kind === 'jellyfish') {
    return {goal: {x: clamp(x + Math.sin(time * 0.05 + seed * 6.3) * 200, W * 0.06, W * 0.94), y: H * f.band + Math.sin(time * 0.6 + seed * 6.3) * 45},
      pace: 0.4 + 1.2 * Math.max(0, Math.sin(time * 2.4 + seed * 9)), doing: 'swim', own: true};
  }
  // a tap travels: it is noticed when its ring gets there
  const tap = t.splash, reach = tap ? Math.hypot(x - tap.x, y - tap.y) : Infinity, since = tap ? time - tap.at - reach / 500 : -1;
  if (since >= 0 && since < 1.2 && temper !== 'shy' && temper !== 'curious' && temper !== 'bold' && reach < (temper === 'lazy' ? 70 : 130)) {
    const away = (x - tap.x) / (reach || 1);
    return {goal: {x: clamp(x + away * 120, W * 0.06, W * 0.94), y: clamp(y + (kind === 'frog' ? 120 : (y - tap.y) / (reach || 1) * 80), H * 0.08, H * 0.92)},
      pace: kind === 'turtle' ? 0.9 : 1.4, doing: 'bolt', own: true};
  }
  const night = 1 - day(t.hour);
  // air breathers go up now and then, and come back to where they were
  if (AIR[kind] && !t.pond) { // from above there is no up to swim to
    const [every, trip] = AIR[kind], at = part(time / every + seed) * every;
    if (at < trip) {
      if (f.doing !== 'breathe') [f.home, f.gulped] = [{x, y}, false];
      return {goal: {x: x + f.face * 120, y: t.top - ROW * 2}, pace: 1.3, doing: 'breathe', own: true, climb: 2.2};
    }
    if (f.home && at < trip * 2) return {goal: f.home, pace: 1, doing: 'swim', own: true, climb: 1.8};
  }
  let want = temperament(t, f);
  if (since < 0 && tap && temper === 'shy' && want.doing === 'bolt') want = temperament({...t, splash: null}, f);
  if (want.doing !== 'bolt') {
    // turtles lie up on their ledge at night
    if (kind === 'turtle' && night > 0.5 && !t.pond) {
      const ledge = {x: t.land.cover.x * W + (seed - 0.5) * 160, y: H * 0.85};
      const there = Math.hypot(x - ledge.x, y - ledge.y) < 90;
      want = {goal: ledge, pace: there ? 0.08 : 0.6, doing: there ? 'rest' : 'swim', own: true, climb: 1};
    }
  }
  let {pace} = want;
  pace *= 1 + ((NIGHT_PACE[kind] ?? 1) - 1) * night;
  // koi kick and glide
  if (kind === 'koi' && want.doing !== 'bolt' && want.doing !== 'rest') pace *= 1.6 - 1.2 * part(time / (2.4 + seed) + seed);
  if (!CRUISERS.includes(kind)) return {...want, pace};
  // a cruiser with nowhere to be makes a long slow pass
  if (temper === 'lazy' || want.doing === 'rest') {
    const leg = Math.floor(time / 40 + seed * 2) % 2;
    return {goal: {x: W * (leg ? 0.9 : 0.1), y: H * f.band}, pace: Math.max(0.55, pace), doing: 'swim', own: true};
  }
  return {...want, pace: Math.max(0.6, pace)};
}

// where a creature wants to be and how fast, by its temperament
function temperament(t, f) {
  const {width: W, height: H, time} = t;
  const cover = {x: t.land.cover.x * W, y: t.land.cover.y * H};
  const {temper, seed, x, y} = f;
  if (temper === 'shy') {
    const from = t.splash;
    if (from && time < from.until - 3.5 && Math.hypot(x - from.x, y - from.y) < 320) {
      const d = Math.hypot(x - from.x, y - from.y) || 1;
      return {goal: {x: clamp(x + ((x - from.x) / d) * 260, W * 0.06, W * 0.94), y: clamp(y + ((y - from.y) / d) * 260, H * 0.08, H * 0.92)}, pace: 2.6, doing: 'bolt'};
    }
    // by the rock arch for a while, then along the floor and the glass
    if (part(time / 50 + seed) < 0.35) return {goal: {x: cover.x, y: H * 0.9}, pace: 0.7, doing: 'hide'};
    const side = part(time / 70 + seed) < 0.5;
    return {goal: {x: side ? W * 0.04 : W * 0.96, y: H * 0.9}, pace: 0.8, doing: 'edge'};
  }
  if (temper === 'curious') {
    const focus = pointed ?? (t.splash && time < t.splash.until ? t.splash : null);
    if (focus) return {goal: {x: focus.x + Math.cos(seed * 6.3) * (35 + seed * 45), y: focus.y + Math.sin(seed * 6.3) * (25 + seed * 30)}, pace: 1.3, doing: 'glass'};
    const k = Math.floor(time / 16 + seed * 5);
    return {goal: {x: W * (0.08 + 0.84 * part(seed + k * 0.61)), y: H * (0.12 + 0.66 * part(seed * 7 + k * 0.37))}, pace: 0.9, doing: 'swim'};
  }
  if (temper === 'lazy') {
    const rest = seed < 0.6 ? {x: cover.x + (seed - 0.3) * 200, y: H * 0.88} : {x: W * (0.12 + 0.76 * seed), y: H * 0.85};
    const there = Math.hypot(x - rest.x, y - rest.y) < 90;
    return {goal: rest, pace: there ? 0.08 : 0.3, doing: there ? 'rest' : 'swim', own: true};
  }
  // bold: straight across the open water and back
  const leg = Math.floor(time / 26 + seed * 2);
  return {goal: {x: W * (leg % 2 ? 0.86 : 0.14), y: H * (0.25 + 0.4 * part(seed + leg * 0.37))}, pace: 1.6, doing: 'cross'};
}

// a jelly drifts the same either way: it has no spine to follow
const isOver = (t, f) => f.spec.species !== 'jellyfish' && overAt(f.spec.species, f.stage) && (t.pond || look(f.spec.id) === 'over');

// seen from above: always moving forward, turning in wide arcs, the body following the head
function glide(t, f, dt) {
  const {width: W, height: H} = t;
  const len = overLength(f.spec, f.stage), shark = f.spec.species !== 'koi';
  f.spine ||= straightSpine(f.x, f.y, (f.dir ??= f.face > 0 ? 0 : Math.PI), len);
  let {goal, pace, doing, own} = mind(t, f);
  const round = t.time / 19 + f.seed * 6.3; // each resident on its own part of a wide circle
  if (f.spec.nobody) [goal, pace] = [{x: W * (0.5 + 0.4 * Math.cos(round)), y: H * (0.5 + 0.34 * Math.sin(round))}, 0.8];
  else if (!own && (doing === 'swim' || doing === 'cross')) goal = {x: goal.x, y: f.band * H};
  f.doing = doing;
  const speed = (shark ? 30 : 34) * clamp(pace, 0.45, 2.2), radius = len * (shark ? 0.55 : 0.5);
  const turnTo = a => Math.atan2(Math.sin(a - f.dir), Math.cos(a - f.dir));
  const far = Math.hypot(goal.x - f.x, goal.y - f.y);
  let turn = turnTo(Math.atan2(goal.y - f.y, goal.x - f.x));
  // a goal too close to reach in one arc is passed, not circled
  if (far < len || (far < radius * 2 && Math.abs(turn) > 1.6)) turn = 0;
  let koi = 0, hx = 0, hy = 0;
  if (!shark) for (const o of t.fish) if (o !== f && o.spec.species === 'koi' && o.dir !== undefined) {
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    if (d < len * 0.6) turn += turnTo(Math.atan2(f.y - o.y, f.x - o.x)) * 0.3;
    else if (d < len * 3) koi++, hx += Math.cos(o.dir), hy += Math.sin(o.dir);
  }
  if (koi) turn += turnTo(Math.atan2(hy, hx)) * 0.25;
  // sharks give each other room
  if (shark) for (const o of t.fish) if (o !== f && o.spec.species !== 'koi' && o.dir !== undefined) {
    const d = Math.hypot(o.x - f.x, o.y - f.y);
    if (d < len * 1.3) turn += turnTo(Math.atan2(f.y - o.y, f.x - o.x)) * 1.2 * (1 - d / (len * 1.3));
  }
  const edge = Math.min(radius, W * 0.2, H * 0.2);
  const ahead = [f.x + Math.cos(f.dir) * radius, f.y + Math.sin(f.dir) * radius];
  if (ahead[0] < edge || ahead[0] > W - edge || ahead[1] < edge || ahead[1] > H - edge) turn = turnTo(Math.atan2(H / 2 - f.y, W / 2 - f.x)) * 2;
  const most = (speed / radius) * dt * (ahead[0] < 0 || ahead[0] > W || ahead[1] < 0 || ahead[1] > H ? 2 : 1);
  f.dir += clamp(turn * dt, -most, most);
  f.x = clamp(f.x + Math.cos(f.dir) * speed * dt, 4, W - 4);
  f.y = clamp(f.y + Math.sin(f.dir) * speed * dt, 4, H - 4);
  [f.vx, f.vy, f.face] = [Math.cos(f.dir) * speed, Math.sin(f.dir) * speed, Math.cos(f.dir) >= 0 ? 1 : -1];
  f.spine[0] = [f.x, f.y];
  const seg = len / (SPINE - 1);
  for (let i = 1; i < SPINE; i++) {
    const [ax, ay] = f.spine[i - 1], [bx, by] = f.spine[i], d = Math.hypot(bx - ax, by - ay) || 1;
    f.spine[i] = [ax + ((bx - ax) / d) * seg, ay + ((by - ay) / d) * seg];
  }
  f.beat += dt * (shark ? 2.2 : 4) * (0.5 + pace / 2);
}

function swim(t, f, dt) {
  f.art = null;
  if (isOver(t, f)) return glide(t, f, dt);
  f.spine = null;
  f.dir = undefined;
  const {width: W, height: H} = t;
  const pose = bake(f.spec, f.stage, 's1', f.face);
  const halfW = (pose.width * t.cw) / 2, halfH = (pose.height * ROW) / 2;
  let {goal, pace, doing, own, climb} = mind(t, f);
  if (f.spec.nobody) { // a resident cruises the whole tank, slowly and wide
    goal = {x: f.face > 0 ? W * 0.94 : W * 0.06, y: H * (f.band + 0.08 * Math.sin(t.time / 23))};
    pace = 0.8;
  } else if (!own && (doing === 'swim' || doing === 'cross')) goal = {x: goal.x, y: f.band * H}; // each keeps its own depth
  f.doing = doing;
  // koi keep loosely together, and everyone gives way up or down to whoever is in the way
  let aside = 0;
  for (const o of t.fish) {
    if (o === f) continue;
    const dx = f.x - o.x, dy = f.y - o.y;
    const other = bake(o.spec, o.stage, 's1', o.face);
    const reach = halfH + (other.height * ROW) / 2;
    if (Math.abs(dx) < halfW + (other.width * t.cw) / 2 && Math.abs(dy) < reach) aside += (dy < 0 || (!dy && f.spec.id < o.spec.id) ? -1 : 1) * (1 - Math.abs(dy) / reach);
    else if (f.spec.species === 'koi' && o.spec.species === 'koi' && doing === 'swim') goal = {x: goal.x - dx * 0.04, y: goal.y};
  }
  const speed = (SPEED[f.spec.species] ?? 20) * pace;
  const ahead = (goal.x - f.x) * f.face;
  f.cool -= dt;
  const atWall = f.face > 0 ? f.x > W - halfW - 6 : f.x < halfW + 6;
  // a deliberate turn: only at the glass, or when where it wants to be is well behind
  if (f.turn <= 0 && f.cool <= 0 && (atWall || ahead < -Math.max(60, halfW))) {
    f.turn = TURN_S;
    f.cool = TURN_S + 3;
    f.turned = false;
  }
  let want = f.face * speed * clamp(ahead / Math.max(60, halfW), CRUISERS.includes(f.spec.species) ? 0.6 : 0.15, 1);
  if (f.turn > 0) {
    f.turn -= dt;
    want = f.face * speed * 0.25; // it carries a little way through the turn
    if (!f.turned && f.turn < TURN_S / 2) { f.face = -f.face; f.turned = true; }
  }
  f.vx += (want - f.vx) * Math.min(1, dt * 1.8);
  const rise = Math.max(8, speed * (climb ?? 0.35));
  f.vy += (clamp((goal.y - f.y) * 0.2 + aside * 16, -rise, rise) - f.vy) * Math.min(1, dt * 1.2);
  f.x = clamp(f.x + f.vx * dt, halfW, Math.max(halfW, W - halfW));
  f.y = clamp(f.y + f.vy * dt, t.top + halfH, Math.max(t.top + halfH, H - ROW * 2 - halfH));
  if (doing === 'breathe' && !f.gulped && f.y < t.top + ROW * 2 + halfH) {
    t.ripples.push({x: f.x, y: t.top, age: 0});
    f.gulped = true;
  }
  // the tail beats faster the faster it goes
  f.beat += dt * (1.2 + Math.abs(f.vx) / 16);
}

function step(t, dt) {
  t.time += dt;
  t.hour = clockHour();
  if (t.meadow) return stepMeadow(t, dt);
  for (const f of t.fish) swim(t, f, dt);
  for (const v of t.visits) travel(t, v, dt);
  for (const r of t.ripples) r.age += dt;
  while (t.ripples.length && t.ripples[0].age >= RIPPLE_S) t.ripples.shift();
  const {width: W, height: H, time} = t;
  for (const p of t.plankton) {
    p.x += (Math.sin(time * 0.7 + p.phase) * 5) * dt;
    p.y += (Math.cos(time * 0.5 + p.phase) * 3 - 1) * dt;
    if (p.y < t.top) p.y = H - ROW * 3;
  }
  const cx = t.school.reduce((n, e) => n + e.x, 0) / t.school.length, cy = t.school.reduce((n, e) => n + e.y, 0) / t.school.length;
  for (const e of t.school) {
    let food, best = 110;
    for (const p of t.plankton) {
      const d = Math.hypot(p.x - e.x, p.y - e.y);
      if (d < best) [best, food] = [d, p];
    }
    // swallowed: another drifts in from an edge
    if (food && best < 12) Object.assign(food, {x: food.phase < 3 ? 4 : W - 4, y: H * part(food.phase * 7)});
    let tx = food ? food.x : cx + e.vx * 3, ty = food ? food.y : cy + Math.sin(time * 0.3 + e.speed) * 40;
    for (const o of t.school) if (o !== e && Math.hypot(o.x - e.x, o.y - e.y) < 30) [tx, ty] = [tx + (e.x - o.x) * 3, ty + (e.y - o.y) * 3];
    const d = Math.hypot(tx - e.x, ty - e.y) || 1;
    e.vx += (((tx - e.x) / d) * e.speed - e.vx) * dt * 1.5;
    e.vy += (((ty - e.y) / d) * e.speed * 0.5 - e.vy) * dt * 1.5;
    if (e.x < 24 || e.x > W - 40) e.vx = Math.abs(e.vx) * (e.x < 24 ? 1 : -1);
    e.x = clamp(e.x + e.vx * dt, 5, W - 24);
    e.y = clamp(e.y + e.vy * dt, t.top + ROW, H - ROW * 4);
  }
  for (const b of t.bubbles) {
    b.y -= b.speed * dt;
    if (b.y < ROW) b.y = H - ROW * 2;
  }
}

const BEAT = ['s0', 's1', 's2', 's1'];

// where a swimmer's frame sits on the grid: top-left cell, and the lift of each column as it pitches
function pose(t, f) {
  if (isOver(t, f)) {
    f.spine ||= straightSpine(f.x, f.y, (f.dir ??= f.face > 0 ? 0 : Math.PI), overLength(f.spec, f.stage));
    f.art ||= overhead(f.spec, f.stage, f.spine, f.beat, t.cw);
    return {art: f.art, left: f.art.left, top: f.art.top, lift: () => 0};
  }
  const turning = f.turn > 0;
  const frame = turning ? (Math.abs(f.turn - TURN_S / 2) < TURN_S / 6 ? 't1' : 't0') : BEAT[Math.floor(f.beat) % 4];
  const art = bake(f.spec, f.stage, frame, f.face);
  const left = Math.round(f.x / t.cw - art.width / 2), top = Math.round(f.y / ROW - art.height / 2);
  const slope = f.spec.species === 'jellyfish' ? 0 : clamp(f.vy / Math.max(Math.abs(f.vx), 14), -0.1, 0.1) * (t.cw / ROW);
  // a little pitch only: more shears the drawing apart
  const lift = x => Math.round((x - art.width / 2) * f.face * slope);
  return {art, left, top, lift};
}

function stillPose(t, e) {
  const art = bake(e.spec, e.stage, Math.floor(t.time * 1.3 + e.x) % 2 ? 's1' : 's0', 1);
  return {art, left: Math.round(e.x / t.cw - art.width / 2), top: t.rows - 1 - art.height, lift: () => 0};
}

function put(t, {art, left, top, lift}, far) {
  for (const [x, y, ch, ink, bg] of art.cells) t.grid.put(left + x, top + y + lift(x), ch, ink && t.tint(ink, far), bg && t.tint(bg, far));
}

// where the two sucker fish are on the grid
const suckers = t => [0.3, 0.75, 0.15, 0.88, 0.52, 0.64].slice(0, t.suckers ?? 2).map((at, i) => ({x: Math.round(t.cols * (at + Math.sin(t.time * 0.02 + i * 3) * 0.12)), y: t.rows - 3, way: Math.cos(t.time * 0.02 + i * 3) >= 0}));

// the ocean floor seen from above: coral heads and rock round the edges, clear water in the middle
// [across, down, half width, half height, colour, coral or rock]
const REEF_AT = [[0.04, 0.9, 13, 5, '#b96a78', true], [0.13, 0.97, 9, 4, '#6d7f8a'], [0.01, 0.55, 6, 4, '#c98a4a', true], [0.94, 0.94, 12, 5, '#b9884a', true],
  [0.84, 0.99, 10, 3, '#61747f'], [0.99, 0.42, 7, 5, '#8a6aa8', true], [0.62, 0.99, 11, 3, '#4f8f7a', true], [0.9, 0.04, 8, 3, '#61747f'], [0.33, 0.02, 6, 2, '#4f8f7a', true]];
function reefBed(t) {
  REEF_AT.forEach(([ax, ay, rx, ry, colour, coral], i) => {
    const cx = Math.round(t.cols * ax), cy = Math.round(t.rows * ay), rnd = seeded('reef' + i);
    for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) {
      // a ragged edge, branching for coral and blocky for rock
      const d = (x / rx) ** 2 + (y / ry) ** 2 + (rnd() - 0.5) * (coral ? 0.7 : 0.25);
      if (d > 1) continue;
      const ch = coral ? (d < 0.3 ? '*' : d < 0.7 ? 'Y+*'[Math.floor(rnd() * 3)] : '.:'[Math.floor(rnd() * 2)]) : d < 0.4 ? '%' : d < 0.75 ? '#' : ':';
      t.grid.put(cx + x, cy + y, ch, t.tint(colour, 0.3 + 0.25 * d));
    }
  });
}

function compose(t) {
  if (t.meadow) return composeMeadow(t);
  const {grid, cols, rows, time, tint, land, light} = t;
  grid.clear();
  const night = !light && day(t.hour) < 0.5;
  const surface = Math.round(t.top / ROW); // rows of air above the water, none from above or in the deep
  const mx = surface && cols > 40 ? drawSeaSky(t, surface) : Math.round(cols * 0.8);
  if (!surface) t.moon = null;
  // light falling from the surface, fading with depth; by night it is the moon's, and thins with it
  if (!light && !t.pond && !t.depth) {
    for (let n = 0; n < 5; n++) {
      const top = cols * (n + 0.3) / 5 + Math.sin(time * 0.2 + n * 2.1) * 5, slant = (0.5 - skyAt(t.hour).across) * 1.4; // the beams lean with the light
      for (let y = surface + 2; y < rows * 0.7; y++)
        if ((y + n) % 2 === 0 || y < rows * 0.3)
          grid.put(Math.round(top + (y - surface) * slant), y, y < rows * 0.3 ? ':' : '.', tint(night ? '#b8c8ff' : '#8fe0ee', Math.min(0.92, (y < rows * 0.3 ? 0.55 : y < rows * 0.5 ? 0.7 : 0.82) + (night ? 0.3 * (1 - moonlight()) : 0))));
    }
    drawGlade(t, mx, surface);
  }
  // from above the moon lies on the water, broken into bands
  if (t.pond && night && cols > 40) {
    const orb = skyAt(t.hour);
    t.moon = {x: Math.round(cols * (0.1 + 0.8 * orb.across)), y: Math.round(rows * (0.35 - 0.2 * orb.up)), r: 4};
    drawMoon(grid, tint, t.moon.x, t.moon.y, 4, 0.25, time, true);
  }
  // in the twilight only a trace of it comes down; at midnight none does
  if (t.depth === 'twilight' && night) for (let x = -8; x <= 8; x++) grid.put(mx + x, 1 + Math.abs(x) % 3, '.', tint('#dfeaff', 0.75 + 0.15 * (1 - moonlight())));
  if (!t.pond) {
    // dimmer in twilight; at midnight near-silhouettes with a few slow glints
    const dim = t.depth === 'midnight' ? 0.62 : t.depth ? 0.35 : 0.06;
    drawTerrain(land, cols, time, (x, y, ch, ink, far) => {
      const glint = t.depth === 'midnight' && (x * 7 + y * 13 + Math.floor(time * 0.5)) % 97 === 0;
      if (y > surface) grid.put(x, y, ch, glint ? '#8ff6e8' : tint(ink, Math.min(0.85, far + dim)));
    }, Math.round(Math.sin(time * 0.05) * 2));
    // coral polyps come out after dark
    if (day(t.hour) < 0.5) for (const coral of land.trees) coral.leaves.forEach(([x, y], i) => i % 7 === 0 && grid.put(x, y - 1, Math.sin(time * 1.5 + x) > 0 ? '*' : '+', tint('#ffc9e0', 0.15)));
    // the waterline: a long swell with a short chop on it; crests stand a row higher and catch the light
    for (let x = 0; surface && x < cols; x++) {
      const wave = 0.7 * Math.sin(x * 0.17 - time * 1.1) + 0.3 * Math.sin(x * 0.41 + time * 0.9), silver = night && Math.abs(x - mx) < 10 * moonlight();
      grid.put(x, surface + (wave > 0.35 ? -1 : 0), wave > 0.7 ? '~' : wave > -0.3 ? '-' : '_', tint(silver ? '#f4f1d8' : '#bff2fa', wave > 0.7 || silver ? 0 : 0.45));
    }
    for (const b of t.bubbles)
      if (b.y > t.top + ROW) grid.put(Math.round((b.vent + Math.sin(time * 2 + b.phase) * 6) / t.cw), Math.round(b.y / ROW), '.oO'[Math.floor(b.phase) % 3], tint('#c8f4ff', 0.35));
  }
  for (const p of t.plankton) {
    const glows = t.depth ? p.phase < (t.depth === 'midnight' ? 4 : 2.5) : night && p.phase < 2.5;
    if (p.y > t.top) grid.put(Math.round(p.x / t.cw), Math.round(p.y / ROW), p.ch, glows ? '#7ff6e8' : tint('#9fc4c8', 0.45));
  }
  if (!t.pond) {
    // sucker fish graze along the floor: crawl, stop, crawl
    for (const s of suckers(t)) grid.text(s.x, s.y, s.way ? '>=##(o' : 'o)##=<', tint('#c3d67a', 0.1));
  }
  if (!t.pond) for (const e of t.school) grid.text(Math.round(e.x / t.cw) - 1, Math.round(e.y / ROW), REEF[e.vx >= 0 ? 0 : 1], tint(e.ink, 0.15));
  for (const v of t.visits) drawVisitor(t, v);
  // the far ones first
  const near = [...t.fish].sort((a, b) => b.z - a.z);
  if (t.pond) reefBed(t);
  // seen from above, each fish casts a soft shadow on the bed
  if (t.pond) for (const f of near) {
    const {art, left, top, lift} = pose(t, f);
    for (const [x, y] of art.cells) if ((x + y) % 3 === 0) grid.put(left + x + 2, top + y + lift(x) + 1, '.', tint('#02121a', 0.2));
  }
  for (const f of near) put(t, pose(t, f), f.z);
  // brackets round the one being watched
  const eye = t.fish.find(f => f.spec.id === watched);
  if (eye) {
    const {art, left, top} = pose(t, eye), mid = top + (art.height >> 1);
    grid.put(left - 2, mid, '[', tint('#ffe58a', 0));
    grid.put(left + art.width + 1, mid, ']', tint('#ffe58a', 0));
  }
  for (const e of t.eggs) put(t, stillPose(t, e), 0.05);
  // a tap: a small ring of characters, widening as it fades
  for (const r of t.ripples) {
    const x = Math.round(r.x / t.cw), y = Math.round(r.y / ROW), wide = 1 + Math.floor(r.age * 4);
    const ink = tint('#cdf2fa', r.age / RIPPLE_S / 1.4);
    grid.put(x - wide, y, '(', ink);
    grid.put(x + wide, y, ')', ink);
  }
}

function draw() {
  if (!canvas || !tank) return;
  const ctx = canvas.getContext('2d');
  const dpr = scale() * tank.zoom;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const water = ctx.createLinearGradient(0, 0, 0, tank.height);
  WATER[tank.meadow ? 'meadow-' + skyKey(tank) : tank.pond ? (tank.light ? 'seaLight' : 'seaDark') : tank.depth || (tank.light ? 'light' : 'dark')].forEach((c, i) => water.addColorStop(i / 2, c));
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, tank.width, tank.height);
  if (!tank.meadow && !tank.pond && !tank.depth) { // the air above the waterline
    const air = ctx.createLinearGradient(0, 0, 0, tank.top);
    HEAVEN[skyKey(tank)].forEach((c, i) => air.addColorStop(i / 2, c));
    ctx.fillStyle = air;
    ctx.fillRect(0, 0, tank.width, tank.top);
  }
  compose(tank);
  ctx.font = FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  tank.grid.show(ctx, tank.cw, ROW);
}

const scale = () => Math.min(window.devicePixelRatio || 1, 2);

function build() {
  if (!canvas) return;
  // swim above the composer, not under it
  const composer = canvas.parentElement?.querySelector('.inputbar')?.offsetHeight ?? 0;
  canvas.style.height = `calc(100% - ${composer}px)`;
  const {width, height} = canvas.getBoundingClientRect();
  if (width < 300 || height < 200) return void (tank = null);
  canvas.width = Math.round(width * scale());
  canvas.height = Math.round(height * scale());
  const ctx = canvas.getContext('2d');
  ctx.font = FONT;
  const before = tank;
  baked.clear();
  const size = zoomed();
  tank = makeTank(width / size, height / size, ctx.measureText('M').width, (document.body.dataset.theme || '').endsWith('-light'));
  tank.zoom = size;
  // whoever was already in the water stays where it was
  for (const f of tank.fish) {
    const was = before?.fish.find(o => o.spec.id === f.spec.id);
    if (was) Object.assign(f, {x: was.x, y: was.y, vx: was.vx, vy: was.vy, face: was.face, dir: was.dir, spine: was.spine});
  }
  dim();
  draw();
}

// how large everything is drawn: the same water in bigger or smaller characters
const ZOOM = [0.7, 2];
const zoomed = () => clamp(Number(settings().zoom) || 1, ...ZOOM);
// read with no value; a number is the new size, kept in this browser
function zoom(next) {
  if (next !== undefined) {
    localStorage.setItem(SAVED, JSON.stringify({...settings(), zoom: clamp(Math.round(next * 20) / 20, ...ZOOM)}));
    build();
  }
  return zoomed();
}

// half as bright behind a conversation; full strength in the Grotto, which is for looking at them
function dim() {
  const grotto = document.body.classList.contains('grotto-open');
  const reading = !grotto && !document.getElementById('hero')?.offsetParent;
  canvas.style.opacity = String(grotto ? 1 : Math.min(1, settings().glow / 80) * (reading ? 0.6 : 1));
}

function tick() {
  // no boxes means hidden; offsetParent would also be null for a canvas placed fixed, which is very much on screen
  if (!tank || !canvas || !canvas.getClientRects().length) return;
  step(tank, FRAME_MS / 1000);
  dim();
  draw();
}

function run() {
  clearInterval(timer);
  timer = 0;
  if (tank) tank.ripples.length = 0;
  // the system's reduced-motion setting holds it still until the person asks for movement
  if (canvas && !document.hidden && (settings().swim ?? !still.matches)) timer = window.setInterval(tick, FRAME_MS);
}

// the controls under Settings > Appearance > Background
function manage(on) {
  const panel = document.getElementById('pondPanel');
  if (!panel) return;
  panel.hidden = !on;
  const now = settings();
  const change = next => {
    localStorage.setItem(SAVED, JSON.stringify({...settings(), ...next}));
    build();
    run();
  };
  const make = (tag, props, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };
  const swims = make('input', {type: 'checkbox', checked: now.swim ?? !still.matches});
  swims.onchange = () => change({swim: swims.checked});
  const scenic = make('input', {type: 'checkbox', checked: !now.off.includes('Scenery')});
  scenic.onchange = () => change({off: scenic.checked ? [] : ['Scenery']});
  const glow = make('input', {type: 'range', min: '8', max: '80', value: String(now.glow)});
  glow.onchange = () => change({glow: Number(glow.value)});
  panel.replaceChildren(make('div', {}, make('div', {className: 'l'}, 'Your Grotto'), make('label', {}, swims, ' Moving'), ' ',
    make('label', {}, scenic, ' Scenery'), ' ', make('label', {}, 'Brightness ', glow)));
}

function set(on) {
  manage(on);
  if (!on) {
    clearInterval(timer);
    clearTimeout(debounce);
    resized?.disconnect();
    themed?.disconnect();
    document.removeEventListener('visibilitychange', run);
    still.removeEventListener('change', run);
    canvas?.remove();
    canvas = tank = null;
    return;
  }
  if (canvas) return run();
  canvas = document.createElement('canvas');
  canvas.id = 'pondCanvas';
  canvas.setAttribute('aria-hidden', 'true');
  // first child of body, so every view in the same grid cell paints over it
  document.body.prepend(canvas);
  resized = new ResizeObserver(() => {
    clearTimeout(debounce);
    debounce = window.setTimeout(build, 250);
  });
  resized.observe(canvas);
  themed = new MutationObserver(build);
  themed.observe(document.body, {attributes: true, attributeFilter: ['data-theme']});
  document.addEventListener('visibilitychange', run);
  still.addEventListener('change', run);
  build();
  run();
}

// ── touch: the host owns the pointer and passes client coordinates ──
function local(clientX, clientY) {
  if (!canvas || !tank) return null;
  const r = canvas.getBoundingClientRect();
  return {x: (clientX - r.left) / tank.zoom, y: (clientY - r.top) / tank.zoom};
}

// id of the creature under the point, topmost first; one's own before the residents
function at(clientX, clientY) {
  const p = local(clientX, clientY);
  if (!p || !custom) return null;
  const x = Math.floor(p.x / tank.cw), y = Math.floor(p.y / ROW);
  const moonHit = tank.moon && Math.abs(x - tank.moon.x) <= tank.moon.r * 2 && Math.abs(y - tank.moon.y) <= tank.moon.r ? 'wild:moon' : null;
  if (tank.meadow) return meadowAt(tank, x, y) ?? moonHit;
  const under = (spot, id) => {
    const col = x - spot.left, row = y - spot.top - spot.lift(col);
    // a cell of grace round the outline, so small ones can be caught
    for (const k of [row, row - 1, row + 1]) {
      const span = spot.art.span[k];
      if (span && col >= span[0] - 1 && col <= span[1] + 1) return id;
    }
    return null;
  };
  for (const e of tank.eggs) if (under(stillPose(tank, e), e.spec.id)) return e.spec.id;
  for (const f of [...tank.fish].sort((a, b) => !!a.spec.nobody - !!b.spec.nobody || a.z - b.z)) if (under(pose(tank, f), f.spec.id)) return f.spec.id;
  // the small life that is nobody's, caught with the same cell of grace
  const near = (col, row, long) => Math.abs(y - row) <= 1 && x >= col - 1 && x <= col + long;
  for (const v of tank.visits) {
    const s = visitor(tank, v);
    if (x >= s.left - 1 && x <= s.left + s.wide && y >= s.top - 1 && y <= s.top + s.rows.length) return 'wild:' + s.name;
  }
  if (!tank.pond && tank.school.some(e => near(Math.round(e.x / tank.cw) - 1, Math.round(e.y / ROW), 3))) return 'wild:school';
  if (!tank.pond && suckers(tank).some(s => near(s.x, s.y, 6))) return 'wild:sucker';
  if (tank.plankton.some(e => near(Math.round(e.x / tank.cw), Math.round(e.y / ROW), 1))) return 'wild:plankton';
  return moonHit;
}

// mark one creature while its watcher looks at it; null lets go
function focus(id) {
  watched = id;
}

// where a creature is and who is closest by, for a note about that one
function where(id) {
  const egg = tank?.eggs.find(e => e.spec.id === id), f = tank?.fish.find(o => o.spec.id === id);
  if (egg) return {place: 'floor', near: ''};
  if (!f) return null;
  const depth = f.y / tank.height;
  let near = '', best = 260;
  for (const o of tank.fish) {
    const far = Math.hypot(o.x - f.x, o.y - f.y);
    if (o !== f && !o.spec.nobody && far < best) [best, near] = [far, o.spec.id];
  }
  return {place: depth < 0.34 ? 'top' : depth > 0.66 ? 'floor' : 'middle', near};
}

// what a resident is, for a host that has no record of it
function resident(id) {
  if (id?.startsWith('wild:')) return {id, wild: id.slice(5), home: VISITORS[id.slice(5)]?.home ?? (MEADOW.eco[id.slice(5)] && 'meadow')};
  const spec = tank?.fish.find(f => f.spec.nobody && f.spec.id === id)?.spec;
  // a kind with no dex entry is described like a visitor
  return spec ? {id, species: spec.species, level: stageOf(spec), nobody: true, ...(['blacktip', 'white', 'whale'].includes(spec.species) && {wild: spec.species})} : null;
}

// who is passing through right now, and which way each is headed
const visiting = () => (tank?.visits ?? []).map(v => ({name: v.names[v.i % v.names.length], x: v.x, dir: v.dir, floor: v.floor}));

// everyone who lives here and is nobody's, for a host that lists them
const residents = () => (tank?.fish ?? []).filter(f => f.spec.nobody).map(f => ({...resident(f.spec.id), variety: f.spec.variety}));

// read with no value; a boolean switches the whole tank between side view and the pond seen from above
function plankton(next) {
  if (next !== undefined) {
    localStorage.setItem(SAVED, JSON.stringify({...settings(), plankton: next}));
    build();
  }
  return settings().plankton ?? 2;
}
// how a creature is drawn, if the viewer chose otherwise: age, size and colour. Looks only: its hash and record stand
const DRESS = 'grotto-dress';
const dresses = () => JSON.parse(localStorage.getItem(DRESS) || '{}');
function dressed(spec) {
  const o = dresses()[spec.id];
  if (!o) return spec;
  const colour = o.colour === undefined ? {} : spec.species === 'koi' || spec.species === 'hammerhead' ? {variety: o.colour} : {skin: o.colour};
  return {...spec, ...colour, stage: o.stage ?? spec.stage, fit: o.size};
}
// read with an id; a key and a value set one thing, and null goes back to the creature's own
function dress(id, key, value) {
  if (key !== undefined) {
    const all = dresses(), one = {...all[id], [key]: value ?? undefined};
    if (Object.values(one).some(v => v !== undefined)) all[id] = one; else delete all[id];
    localStorage.setItem(DRESS, JSON.stringify(all));
    baked.clear();
    build();
  }
  return dresses()[id] ?? {};
}
// the colourings a kind comes in, as [value, name, swatch]
const colours = species => species === 'koi' ? BREEDS.map(k => [k, k])
  : species === 'hammerhead' ? Object.entries(SHARKS).map(([k, v]) => [k, k, v[0]])
    : (SKINS[species] ?? []).map((v, i) => [i, `${i + 1}`, v[0]]);
// who lives here besides your own: [id, stage, how many unless told otherwise]. 'resident' is the brown hammerhead
const RESIDENTS = {hammerhead: ['resident', 2, 1], blacktip: ['blacktip', 0, 1], white: ['white', 0, 1], whale: ['whale', 0, 1],
  koi: ['resident-koi', 4, 0], turtle: ['resident-turtle', 3, 0], manta_ray: ['resident-manta', 2, 0]};
const MOST_OF = {hammerhead: 5, blacktip: 5, white: 3, whale: 3, koi: 8, turtle: 5, manta_ray: 4};
// how many of each kind live here; with a kind and a number, sets it
function population(species, n, width = window.innerWidth) {
  if (species !== undefined) {
    localStorage.setItem(SAVED, JSON.stringify({...settings(), residents: {...settings().residents, [species]: n}}));
    build();
  }
  const told = settings().residents ?? {};
  return Object.fromEntries(Object.entries(RESIDENTS).map(([k, [, , usual]]) => [k, told[k] ?? (width < 600 ? 0 : usual)]));
}
// the meadow biome, on or off
function meadow(next) {
  if (next !== undefined) {
    localStorage.setItem(SAVED, JSON.stringify({...settings(), meadow: next}));
    build();
  }
  return !!settings().meadow;
}
// what your landscape grows from: your first creature's record, kept from then on so it never changes under you
function landSeed() {
  const {land} = settings(), first = custom?.[0];
  if (land) return land;
  if (!first) return 'grotto';
  const seed = first.id + JSON.stringify(first.genome ?? '');
  localStorage.setItem(SAVED, JSON.stringify({...settings(), land: seed}));
  return seed;
}
// ── the place as data: counts, light, land and the file that holds them ──
const HOURS = {sunlit: 12, twilight: 19, midnight: 23}; // the meadow's fixed lights; unset follows the clock
const SMALL = {school: [7, 14], sucker: [2, 6], visitor: [2, 2]}; // [usual, most]
const store = next => {
  localStorage.setItem(SAVED, JSON.stringify({...settings(), ...next}));
  build();
};
// how much small life the sea holds; with a kind and a number, sets it
function small(kind, n) {
  if (kind !== undefined) store({small: {...settings().small, [kind]: n}});
  return Object.fromEntries(Object.entries(SMALL).map(([k, [usual]]) => [k, settings().small?.[k] ?? usual]));
}
// how many of each meadow animal are about; with a kind and a number, sets it
function critters(name, n) {
  if (name !== undefined) store({critters: {...settings().critters, [name]: n}});
  return Object.fromEntries(WILDLIFE.map(([k, least]) => [k, settings().critters?.[k] ?? tank?.meadow?.critters.filter(c => c.name === k).length ?? least]));
}
// the meadow's light: 'sunlit', 'twilight', 'midnight', or null for the clock
function daytime(next) {
  if (next !== undefined) store({time: next});
  return settings().time ?? null;
}
// the land grows from one seed; give one to change it, or '' for a new one
function land(next) {
  if (next !== undefined) store({land: next || Math.random().toString(36).slice(2, 10)});
  return landSeed();
}
// everything about the place that is the viewer's, in plain text; the picture is for reading without this app
function ecosystem() {
  const s = settings(), biome = s.meadow ? 'meadow' : 'ocean', cols = 100, rows = 30;
  const art = Array.from({length: rows}, () => Array(cols).fill(' '));
  drawTerrain(terrain(cols, rows, landSeed(), s.meadow ? 'meadow' : 'sea'), cols, 0, (x, y, ch) => { if (art[y]?.[x] !== undefined) art[y][x] = ch; });
  return {vivarium: 1, generator: 1, biome, land: landSeed(), light: s.time ?? null, depth: s.depth, view: s.above ? 'above' : 'side',
    plankton: s.plankton ?? 2, art: fishArt(), residents: population(), small: small(), critters: s.critters ?? {},
    looks: choices(), dressed: dresses(), picture: art.map(r => r.join('').trimEnd())};
}
// takes only what ecosystem() could have written
function restore(file) {
  const e = file?.ecosystem ?? file;
  if (e?.vivarium !== 1 || typeof e.land !== 'string' || !/^[ -~]{1,300}$/.test(e.land)) throw new Error('That is not a Vivarium ecosystem file.');
  const counts = (from, most) => Object.fromEntries(Object.entries(most).flatMap(([k, m]) => Number.isInteger(from?.[k]) ? [[k, clamp(from[k], 0, m)]] : []));
  const map = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  localStorage.setItem(DRESS, JSON.stringify(map(e.dressed)));
  localStorage.setItem(LOOK, JSON.stringify(map(e.looks)));
  chosen = null;
  store({land: e.land, meadow: e.biome === 'meadow', above: e.view === 'above', time: HOURS[e.light] ? e.light : null,
    depth: HOURS[e.depth] ? e.depth : 'sunlit', plankton: [0, 1, 2, 3].includes(e.plankton) ? e.plankton : 2, art: e.art === 'moss' ? 'moss' : 'shade',
    residents: counts(e.residents, MOST_OF), small: counts(e.small, Object.fromEntries(Object.entries(SMALL).map(([k, v]) => [k, v[1]]))),
    critters: counts(e.critters, Object.fromEntries(WILDLIFE.map(([k]) => [k, 12])))});
}

function depth(next) {
  if (next !== undefined) {
    localStorage.setItem(SAVED, JSON.stringify({...settings(), depth: next}));
    build();
  }
  return settings().depth;
}

function above(on) {
  if (on !== undefined) {
    localStorage.setItem(SAVED, JSON.stringify({...settings(), above: on}));
    build();
  }
  return !!settings().above;
}

// one creature, large and still, on the caller's canvas (record cards and the dex)
function portrait(target, spec) {
  learn(spec);
  spec = dressed(spec);
  const box = target.getBoundingClientRect();
  const width = box.width || target.width, height = box.height || target.height;
  if (!width || !height || !stagesOf(spec.species)) return;
  target.style.width = `${width}px`;
  target.style.height = `${height}px`;
  target.width = Math.round(width * scale());
  target.height = Math.round(height * scale());
  const ctx = target.getContext('2d');
  ctx.setTransform(scale(), 0, 0, scale(), 0, 0);
  const art = bake(spec, stageOf(spec), 's1', 1);
  ctx.font = 'bold 20px ui-monospace, Menlo, Consolas, monospace';
  const size = Math.max(6, Math.min(22, (20 * width * 0.92) / (art.width * ctx.measureText('M').width), (height * 0.9) / (art.height * 1.08))) * [0.75, 0.9, 1, 1][sizeStep(spec, stageOf(spec)) + 1];
  ctx.font = `bold ${size}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const cw = ctx.measureText('M').width, ch = size * 1.08;
  const left = (width - art.width * cw) / 2, top = (height - art.height * ch) / 2;
  for (const [x, y, c, ink, bg] of art.cells) {
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(left + x * cw, top + y * ch, cw - 1, ch - 1);
    }
    if (!ink) continue;
    ctx.fillStyle = ink;
    ctx.fillText(c, left + x * cw, top + y * ch + ch / 2);
  }
}

// what a listed creature is doing right now; null when it is not in view
function doing(id) {
  if (!tank || !timer) return null;
  if (tank.eggs.some(e => e.spec.id === id)) return 'still';
  return tank.fish.find(f => f.spec.id === id)?.doing ?? null;
}

function ripple(clientX, clientY) {
  const p = local(clientX, clientY);
  if (!p || !timer) return;
  if (tank.ripples.length >= 6) tank.ripples.shift();
  tank.ripples.push({x: p.x, y: p.y, age: 0});
  if (tank.meadow) startle(tank, p.x / tank.cw, p.y / ROW);
  // shy ones flee for the first 2.5 s, curious ones look for 6
  tank.splash = {x: p.x, y: p.y, at: tank.time, until: tank.time + 6};
}

function pointer(clientX, clientY) {
  pointed = clientX === null ? null : local(clientX, clientY);
}

// ── someone's own drawing of a species: a picture on light paper becomes coloured characters ──
async function takeDrawing(species, file) {
  if (!file) localStorage.removeItem(ART + species);
  else {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((done, fail) => Object.assign(new Image(), {onload() { done(this); }, onerror: fail, src: url}));
      const cols = 44, lines = Math.max(3, Math.round((cols * img.height) / img.width / 1.8));
      const c = Object.assign(document.createElement('canvas'), {width: cols, height: lines});
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, cols, lines);
      const d = g.getImageData(0, 0, cols, lines).data;
      const rgb = i => [d[i * 4], d[i * 4 + 1], d[i * 4 + 2]];
      const paper = rgb(0);
      const blank = i => d[i * 4 + 3] < 60 || rgb(i).every((v, k) => Math.abs(v - paper[k]) < 40);
      const rows = [], inks = [];
      for (let y = 0; y < lines; y++) {
        let row = '';
        inks.push([]);
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          if (blank(i)) { row += ' '; continue; }
          const open = (dx, dy) => x + dx < 0 || x + dx >= cols || y + dy < 0 || y + dy >= lines || blank(i + dx + dy * cols);
          const [r, gr, b] = rgb(i);
          // the outline draws itself; inside, darker paint takes a denser character
          row += open(0, -1) ? (open(-1, 0) ? '/' : open(1, 0) ? '\\' : '_') : open(0, 1) ? (open(-1, 0) ? '\\' : open(1, 0) ? '/' : '-')
            : open(-1, 0) || open(1, 0) ? '|' : '.:-=+*#'[6 - Math.min(6, Math.floor((r + gr + b) / 110))];
          inks[y][x] = mix('#' + [r, gr, b].map(hex).join(''), '#ffffff', 0.4);
        }
        rows.push(row);
      }
      if (!rows.some(r => r.trim())) throw new Error('Nothing is left after clearing the paper.');
      localStorage.setItem(ART + species, JSON.stringify({rows, inks}));
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  baked.clear();
}

// null brings back the default cast
function populate(list) {
  custom = list && list.slice();
  custom?.forEach(learn);
  build();
  run();
}

// the page and the Grotto can each load this file; the first copy keeps the one canvas
window.aquarium ??= {version: VERSION, residents, set, focus, where, above, meadow, daytime, critters, small, land, fishArt, ecosystem, restore, population, plankton, dress, colours, depth, visiting, zoom, populate, portrait, pointer, at, resident, ripple, doing, look, looks: (species, stage) => looksFor(species, stageOf({species, stage})), drawing: takeDrawing, species: SPECIES};
