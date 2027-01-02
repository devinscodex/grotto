// ── the meadow: a second biome, grown from your own seed ──
// Sky by the hour, two ranges of hills, trees branched one by one, grass, and small life. Nothing here is drawn
// twice alike: the same seed gives the same meadow, another seed another one.

const GLOW = '#f6ffb0';
const HEAVEN = {day: ['#3f7fb4', '#79b0d2', '#b9dbe0'], dusk: ['#2a2f5c', '#8a5a82', '#e09a6a'], night: ['#050a1c', '#0b1634', '#14264a']};
const skyKey = t => (day(t.hour) > 0.8 ? 'day' : day(t.hour) > 0.2 ? 'dusk' : 'night');

// ── the moon: its real phase, in every biome ──
// how far through the 29.53 days, 0 new .. 0.5 full, counted from the new moon of 2000-01-06 18:14 UTC
const moonPhase = () => window.grottoMoon ?? part((Date.now() - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530589);
const moonlight = () => (1 - Math.cos(moonPhase() * 2 * Math.PI)) / 2; // the share of the disc that is lit

// a disc r rows high at (cx, cy). The lit limb is on the right while it waxes; the dark side stays faintly there.
// `sway` bends the rows, for a moon seen through or on water
function drawMoon(grid, tint, cx, cy, r, far, sway, broken) {
  const p = moonPhase(), turn = Math.cos(p * 2 * Math.PI), wide = r * 2;
  for (let dy = -r; dy <= r; dy++) {
    if (broken && (dy + r) % 2) continue; // a reflection comes apart into bands
    const ny = dy / (r + 0.35), edge = Math.sqrt(1 - ny * ny), shift = sway ? Math.round(Math.sin(sway * 1.3 + dy * 0.9)) : 0;
    for (let dx = -wide; dx <= wide; dx++) {
      const nx = dx / (wide + 0.5);
      if (Math.abs(nx) > edge) continue;
      const lit = p < 0.5 ? nx >= turn * edge : nx <= -turn * edge, limb = Math.abs(nx) > edge - 0.18;
      const sea = Math.hypot(nx + 0.25, ny + 0.2) < 0.22 || Math.hypot(nx - 0.3, ny - 0.35) < 0.18; // the dark plains
      grid.put(cx + dx + shift, cy + dy, lit ? (sea ? '%' : limb ? '#' : '@') : limb ? ':' : '.', tint(lit ? (sea ? '#c8d0e4' : '#f4f1d8') : '#6d7894', lit ? far : Math.min(0.85, far + 0.25)));
    }
  }
}

// smooth noise along one line: random heights every `step` columns, eased between
function ridge(rnd, cols, step) {
  const knots = Array.from({length: Math.ceil(cols / step) + 2}, rnd);
  return x => {
    const i = Math.floor(x / step), u = x / step - i, e = u * u * (3 - 2 * u);
    return knots[i] + (knots[i + 1] - knots[i]) * e;
  };
}

// a tree, or a coral: a trunk that forks twice or more, with a filled clump at every tip
function grow(rnd, x, ground, tall, leaf, bark) {
  const wood = [], leaves = new Map();
  const clump = (cx, cy, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r * 2; dx <= r * 2; dx++) {
      const d = Math.hypot(dx / (r * 2), dy / r) + (rnd() - 0.5) * 0.5;
      if (d <= 1) leaves.set(`${cx + dx},${cy + dy}`, [cx + dx, cy + dy, d < 0.45 ? '&' : d < 0.75 ? '%' : ':', dy < 0 ? mix(leaf, '#f4f6c0', 0.25) : leaf]);
    }
  };
  const branch = (bx, by, long, lean, depth) => {
    let px = bx, py = by;
    for (let i = 0; i < long; i++) {
      py -= 1;
      px += lean * (0.5 + rnd() * 0.6);
      wood.push([Math.round(px), py, lean < -0.35 ? '\\' : lean > 0.35 ? '/' : depth ? '|' : '#', bark]);
      if (!depth) wood.push([Math.round(px) + 1, py, '#', mix(bark, '#000000', 0.2)]);
    }
    if (depth >= 2 || long < 2) return clump(Math.round(px), py, Math.max(1, Math.round(tall / 6)));
    const forks = 2 + (rnd() < 0.3);
    for (let f = 0; f < forks; f++) branch(px, py, Math.max(1, Math.round(long * (0.6 + rnd() * 0.25))), (f / (forks - 1) - 0.5) * 2 + (rnd() - 0.5) * 0.6, depth + 1);
  };
  branch(x, ground, Math.max(2, Math.round(tall * 0.5)), (rnd() - 0.5) * 0.2, 0);
  return {x, wood, leaves: [...leaves.values()]};
}

// what a landscape is made of, by biome
const THEMES = {
  meadow: {haze: [0.3, 0.1], hills: [[0.34, 31, '#47708a'], [0.18, 17, '#3f7466']], floor: 0.16, tall: [0.14, 0.2], apart: [20, 34],
    leaves: ['#4f8a3c', '#6aa646', '#8aa83e', '#3f7a52'], bark: () => '#7a5a3a', turf: ['#6f9c44', '#25481f'], blades: ['%#|', '|\\/', '\',.'],
    blooms: ['#ff8fa8', '#ffe06a', '#c9a0ff', '#ffffff'], bloom: '*', rocks: '#8f948c', fronds: 0},
  sea: {haze: [0.6, 0.45], hills: [[0.17, 31, '#1f5f7a'], [0.07, 15, '#2b7568']], floor: 0.09, tall: [0.11, 0.14], apart: [16, 30],
    leaves: ['#d9703c', '#d87aa8', '#cda83c', '#8a6ac0', '#e0605a'], bark: leaf => mix(leaf, '#203040', 0.35), turf: ['#c9ac72', '#6d5a3c'], blades: ['%#*', '=+:', '.,_'],
    blooms: ['#ff9fb2', '#ffb86b', '#b48cff', '#7fe8d8'], bloom: '*', rocks: '#6f98a0', fronds: 1},
};

function terrain(cols, rows, seed, name) {
  const theme = THEMES[name], rnd = seeded(name + seed);
  const ground = rows - Math.max(4, Math.round(rows * theme.floor));
  const hills = theme.hills.map(([tall, step, ink]) => {
    const wave = ridge(rnd, cols, step), fine = ridge(rnd, cols, 5);
    return {ink, top: Array.from({length: cols}, (_, x) => ground - Math.round(rows * tall * (0.35 + 0.65 * wave(x)) + 1.5 * fine(x)))};
  });
  // trees and corals stand apart, each its own height and colour
  const trees = [];
  for (let x = 6 + Math.floor(rnd() * 14); x < cols - 6; x += theme.apart[0] + Math.floor(rnd() * theme.apart[1])) {
    const leaf = theme.leaves[Math.floor(rnd() * theme.leaves.length)];
    trees.push(grow(rnd, x, ground + 1 + Math.floor(rnd() * 2), Math.round(rows * (theme.tall[0] + rnd() * theme.tall[1])), leaf, theme.bark(leaf)));
  }
  const plants = [], pieces = [];
  // kelp: tall strands in stands of a few, swaying more the higher they reach
  if (theme.fronds) for (let i = 0, stands = 2 + Math.floor(rnd() * 4); i < stands; i++) {
    const at = rnd() * cols, ink = ['#3f8a4a', '#6f9a3c', '#2f8a6a'][Math.floor(rnd() * 3)];
    for (let k = 0, strands = 2 + Math.floor(rnd() * 3); k < strands; k++) {
      const x = clamp(Math.round(at + (rnd() - 0.5) * 12), 1, cols - 2), tall = Math.round(rows * (0.1 + rnd() * 0.22)), phase = rnd() * 6.3;
      for (let h = 0; h < tall; h++) {
        plants.push([x, ground - h, (h + k) & 1 ? ')' : '(', ink, phase + h * 0.35, h * 0.14]);
        if (rnd() < 0.65) plants.push([x + (rnd() < 0.5 ? -1 : 1), ground - h, '%', mix(ink, '#d8f090', 0.2), phase + h * 0.35, h * 0.14]);
      }
    }
  }
  for (let y = ground; y < rows; y++) for (let x = 0; x < cols; x++) {
    const near = (y - ground) / (rows - ground);
    if (name === 'sea') {
      if (y === ground || rnd() < 0.55 + near * 0.4) plants.push([x, y, theme.blades[near > 0.6 ? 0 : near > 0.3 ? 1 : 2][Math.floor(rnd() * 3)], mix(theme.turf[0], theme.turf[1], near), 0, 0]);
    } else if (y === ground) plants.push([x, y, '"%;%"'[Math.floor(rnd() * 5)], mix(theme.turf[1], '#000000', 0.1), 0, 0]); // a darker, ragged edge where the land begins
    else if (rnd() < 0.16) { // a tuft, and air around it
      const ink = mix(theme.turf[0], theme.turf[1], clamp(near + (rnd() - 0.5) * 0.4, 0, 1));
      [...['\\|/', ',|,', '\\/', ' |\'', '\',.'][Math.floor(rnd() * 5)]].forEach((ch, i) => ch !== ' ' && x + i < cols && plants.push([x + i, y, ch, ink, 0, 0]));
    }
  }
  // flowers grow in drifts and rocks in clumps, never sprinkled evenly
  const clumps = (n, each, spread, put) => {
    for (let i = 0; i < n; i++) {
      const cx = rnd() * cols, cy = ground + 1 + rnd() * (rows - ground - 2);
      for (let j = 0; j < each; j++) put(clamp(Math.round(cx + (rnd() - 0.5) * spread), 0, cols - 1), clamp(Math.round(cy + (rnd() - 0.5) * 2.4), ground, rows - 1));
    }
  };
  for (let i = 0, drifts = 3 + Math.floor(rnd() * 5); i < drifts; i++) { // one colour to a drift
    const ink = theme.blooms[Math.floor(rnd() * theme.blooms.length)];
    clumps(1, 7, 9, (x, y) => plants.push([x, y, theme.bloom, ink, 0, 0]));
  }
  for (let i = 0, count = 2 + Math.floor(rnd() * 3); i < count; i++) {
    const x = Math.floor(rnd() * (cols - 6)), y = ground + 2 + Math.floor(rnd() * Math.max(1, rows - ground - 3));
    [' .--. ', '(####)'].forEach((row, dy) => [...row].forEach((ch, dx) => ch !== ' ' && plants.push([x + dx, y - 1 + dy, ch, theme.rocks, 0, 0])));
  }
  // the reef's set pieces, from the artist's sheets
  if (name === 'sea') Object.values(MEADOW.sea).sort(() => rnd() - 0.5).slice(0, cols < 80 ? 2 : 4).forEach((piece, i, all) => {
    const wide = Math.max(...piece.rows.map(r => r.length));
    pieces.push({art: piece.rows, next: piece.next, x: clamp(Math.round(cols * ((i + 0.2 + rnd() * 0.6) / all.length)), 0, cols - wide), y: ground + 2 - piece.rows.length, ink: piece.ink});
  });
  // landmarks, where there is room; the sea always has its arch
  const built = name === 'sea' ? ['arch', ...['amphora', 'boulder-stack', 'driftwood', 'rock-column'].sort(() => rnd() - 0.5).slice(0, cols < 80 ? 0 : 2)]
    : Object.keys(MEADOW.props).sort(() => rnd() - 0.5).slice(0, cols < 90 ? 0 : 1 + (rnd() < 0.5));
  const props = pieces.concat(built.map((key, i) => {
    const art = name === 'sea' ? LAND[key][0] : MEADOW.props[key];
    const wide = Math.max(...art.map(r => r.length));
    return {name: key, art, x: clamp(Math.round(cols * (0.1 + 0.75 * ((i + rnd() * 0.6) / built.length))), 0, cols - wide), y: ground + 2 - art.length,
      ink: {arch: '#8aa09a', amphora: '#c07848', driftwood: '#a09a74'}[key] ?? (name === 'sea' ? '#7a92aa' : '#c9a66b')};
  }));
  return {ground, hills, trees, plants, props, haze: theme.haze};
}

// far hills, then everything that stands on the ground; `put` paints one cell with its distance into the haze
function drawTerrain(land, cols, time, put, drift = 0) {
  land.hills.forEach((hill, k) => {
    for (let x = 0; x < cols; x++) for (let y = hill.top[x]; y <= land.ground; y++) {
      const depth = y - hill.top[x];
      put(x + drift, y, depth === 0 ? '^' : depth < 3 ? '%' : (x + 2 * y) % 3 ? ':' : ';', hill.ink, land.haze[k]);
    }
  });
  const wind = x => Math.sin(time * 0.9 + x * 0.17);
  for (const tree of land.trees) {
    for (const [x, y, ch, ink] of tree.wood) put(x, y, ch, ink, 0);
    for (const [x, y, ch, ink] of tree.leaves) put(x + (wind(tree.x + y) > 0.75 ? 1 : 0), y, ch, ink, 0);
  }
  for (const p of land.props) (p.next && Math.floor(time * 0.8 + p.x) % 2 ? p.next : p.art).forEach((row, y) => [...row].forEach((ch, x) => ch !== ' ' && put(p.x + x, p.y + y, ch, p.ink, 0)));
  for (const [x, y, ch, ink, phase, bend] of land.plants) put(x + (bend ? Math.round(Math.sin(time * 0.9 + phase) * Math.min(bend, 2.5) * 0.6) : 0), y, ch, ink, 0);
}

// [name, how many at least, how many more by the seed, colour, cells a second]
const WILDLIFE = [['butterfly', 2, 3, '#f0a94c', 5], ['dragonfly', 1, 2, '#5fd0d8', 9], ['cricket', 1, 2, '#a8c86a', 2],
  ['lizard', 1, 1, '#c8a25a', 2.5], ['fairy', 2, 2, '#ffd9f4', 3], ['bee', 1, 2, '#e8c84a', 4], ['snail', 1, 1, '#c8a878', 1],
  ['bird', 1, 2, '#8ab8d8', 6], ['rabbit', 1, 1, '#d8d0c0', 3]];
const GROUNDED = ['cricket', 'lizard', 'snail', 'rabbit'];

// `wanted` overrides the seed's own count for a kind
function makeMeadow(base, seed, drift, wanted) {
  const {cols, rows} = base, rnd = seeded('life' + seed);
  const land = terrain(cols, rows, seed, 'meadow'), {ground} = land;
  const air = name => !GROUNDED.includes(name);
  const critters = WILDLIFE.flatMap(([name, least, more, ink, speed]) => {
    const own = least + Math.floor(rnd() * more);
    return Array.from({length: wanted[name] ?? own}, () => ({name, ink, speed, x: rnd() * cols, y: air(name) ? rows * (0.35 + rnd() * 0.4) : ground + 1 + rnd() * (rows - ground - 5),
      dir: rnd() < 0.5 ? -1 : 1, phase: rnd() * 20, startled: 0}));
  });
  const clouds = Array.from({length: 2 + Math.floor(rnd() * 3)}, () => ({x: rnd() * cols, y: 2 + Math.floor(rnd() * rows * 0.22), long: 8 + Math.floor(rnd() * 16)}));
  const stars = Array.from({length: Math.round((cols * ground) / 160)}, () => [Math.floor(rnd() * cols), Math.floor(rnd() * ground * 0.8), rnd() * 6.3]);
  // fireflies follow the drift setting: none, few, some or lots
  const flies = Array.from({length: [0, 8, 24, 60][drift]}, () => ({x: rnd() * cols, y: ground - 8 + rnd() * 10, phase: rnd() * 6.3}));
  const dial = Math.round(cols * (0.3 + rnd() * 0.4));
  return {...base, meadow: {...land, critters, clouds, stars, flies, dial}};
}

// out only after dark
const DAYTIME = ['butterfly', 'dragonfly', 'bee', 'bird', 'lizard'];
const out = (t, c) => c.name === 'fairy' ? day(t.hour) < 0.5 : !DAYTIME.includes(c.name) || day(t.hour) > 0;
const MIRRORED = ['cricket', 'lizard', 'bee', 'snail', 'bird', 'rabbit']; // drawn facing one way

function stepMeadow(t, dt) {
  const m = t.meadow, {cols, rows} = t, time = t.time;
  for (const c of m.critters) {
    c.startled = Math.max(0, c.startled - dt);
    const haste = c.startled ? 3 : 1;
    // walkers stop and start; a cricket goes in hops
    const going = c.name === 'cricket' ? part(time / 3.1 + c.phase) < 0.16 : c.name === 'lizard' ? part(time / 11 + c.phase) < 0.4 : true;
    if (c.startled || going) c.x += c.dir * c.speed * haste * dt * (c.name === 'cricket' && !c.startled ? 3 : 1);
    if (c.x < -10) c.dir = 1;
    if (c.x > cols + 2) c.dir = -1;
    if (!GROUNDED.includes(c.name)) c.y = clamp(c.y + (Math.sin(time * 0.9 + c.phase) + Math.sin(time * 0.37 + c.phase * 2)) * 2.2 * dt - (c.startled ? 5 * dt : 0) + (c.y < rows * 0.3 ? dt : 0), 3, m.ground - 1);
    if (!c.startled && part(time / 17 + c.phase) < dt / 17) c.dir = -c.dir;
  }
  if (t.fixed !== undefined) t.hour = t.fixed; // a chosen time of day holds
  for (const r of t.ripples) r.age += dt;
  while (t.ripples.length && t.ripples[0].age >= RIPPLE_S) t.ripples.shift();
  for (const p of m.flies) {
    p.x = (p.x + Math.sin(time * 0.4 + p.phase) * dt + cols) % cols;
    p.y += Math.cos(time * 0.6 + p.phase * 2) * 0.6 * dt;
  }
}

// where a creature stands and what it looks like this instant
function critterPose(t, c) {
  const art = MEADOW.eco[c.name], rows_ = art.frames[Math.floor(t.time * art.fps * 0.6 + c.phase) % art.frames.length];
  const hop = c.name === 'cricket' && part(t.time / 3.1 + c.phase) < 0.16 ? Math.round(Math.sin(part(t.time / 3.1 + c.phase) / 0.16 * Math.PI) * 2) : 0;
  const flip = MIRRORED.includes(c.name) && (c.name === 'bird' ? c.dir < 0 : c.dir > 0); // the bird is drawn facing right
  return {rows: flip ? rows_.map(r => [...r].reverse().map(ch => MIRROR[ch] ?? ch).join('')) : rows_, x: Math.round(c.x), y: Math.round(c.y) - hop};
}

function composeMeadow(t) {
  const {grid, cols, rows, time} = t, m = t.meadow, tint = t.tints[skyKey(t)];
  grid.clear();
  const lit = day(t.hour), dim = 0.48 * (1 - lit) * (1 - 0.6 * moonlight()); // a fuller moon, a brighter night
  const put = (x, y, ch, ink, far = 0) => grid.put(x, y, ch, tint(ink, Math.min(0.85, far + dim)));
  if (lit < 0.5) for (const [x, y, phase] of m.stars) grid.put(x, y, Math.sin(time * 0.8 + phase) > 0.6 ? '*' : '.', tint('#dfe8ff', [0, 0.25, 0.55][(x + y) % 3]));
  // the sun by day and the moon by night rise on the left and set on the right, behind the hills
  const orb = skyAt(t.hour), low = m.ground - Math.round(rows * 0.45), sx = Math.round(cols * (0.05 + 0.9 * orb.across)), sy = Math.round(low - (low - rows * 0.1) * orb.up);
  if (orb.sun) {
    for (let dy = -3; dy <= 3; dy++) for (let dx = -6; dx <= 6; dx++) {
      const d = Math.hypot(dx / 6.3, dy / 3.2);
      if (d <= 1) grid.put(sx + dx, sy + dy, d < 0.55 ? '@' : d < 0.8 ? '%' : ':', tint(orb.up < 0.35 ? '#ffb870' : '#ffe9a0', d * 0.25));
    }
    t.moon = {x: Math.round(cols * 0.85), y: Math.round(rows * 0.12), r: 3};
    drawMoon(grid, tint, t.moon.x, t.moon.y, 3, 0.45); // pale, and only for its phase
  } else {
    t.moon = {x: sx, y: sy, r: 4};
    drawMoon(grid, tint, sx, sy, 4, 0);
  }
  for (const c of m.clouds) {
    const x0 = Math.round(((c.x + time * 0.35) % (cols + c.long * 2)) - c.long);
    for (let i = 0; i < c.long; i++) {
      const puff = Math.round(Math.sin((i / c.long) * Math.PI) * 2);
      for (let j = 0; j <= puff; j++) put(x0 + i, c.y - j, j === puff ? '.' : ':', '#f2f8ff', 0.35);
    }
  }
  drawTerrain(m, cols, time, put);
  drawShadows(t, orb);
  for (const c of m.critters) {
    if (!out(t, c)) continue;
    const pose = critterPose(t, c);
    // small life stays bright after dark enough to be found
    pose.rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== ' ' && grid.put(pose.x + x, pose.y + y, ch, tint(c.ink, c.name === 'fairy' ? 0 : dim * 0.5))));
  }
  if (lit < 0.5) for (const p of m.flies) if (Math.sin(time * 1.7 + p.phase * 3) > 0.1) grid.put(Math.round(p.x), Math.round(p.y), '*', tint(GLOW, 0));
}

// the animal at a cell, with a cell of grace
function meadowAt(t, x, y) {
  for (const c of t.meadow.critters) {
    if (!out(t, c)) continue;
    const pose = critterPose(t, c), wide = Math.max(...pose.rows.map(r => r.length));
    if (x >= pose.x - 1 && x <= pose.x + wide && y >= pose.y - 1 && y <= pose.y + pose.rows.length) return 'wild:' + c.name;
  }
  return null;
}

// a tap sends whatever is close off in the other direction
function startle(t, x, y) {
  for (const c of t.meadow.critters) if (Math.hypot(c.x - x, (c.y - y) * 2) < 14) [c.startled, c.dir] = [2.5, c.x < x ? -1 : 1];
}

// ── telling the time by the sky: no clock, only where the light stands and where the shadows fall ──
// the sun is up from 7 to 19 and the moon takes the night; `across` runs left to right, `up` is height
function skyAt(hour) {
  const sun = hour >= 7 && hour < 19, across = part((hour - (sun ? 7 : 19)) / 12);
  return {sun, across, up: Math.sin(across * Math.PI)};
}

// shadows lie away from the light, long when it is low and short when it is high; a moon's are faint.
// the sundial's is the one to read
function drawShadows(t, orb) {
  const {grid, cols} = t, m = t.meadow, tint = t.tints[skyKey(t)];
  const way = orb.across < 0.5 ? 1 : -1;
  const cast = (x, y, reach, rows) => {
    for (let dy = 0; dy < rows; dy++) for (let i = 1 + dy * 2; i <= reach; i++) {
      const px = x + way * i;
      if (px >= 0 && px < cols) grid.put(px, y + dy, orb.sun ? ':' : '.', tint('#0e2410', orb.sun ? 0 : 0.4));
    }
  };
  if (orb.sun || moonlight() > 0.2) {
    for (const tree of m.trees) cast(tree.x, m.ground + 1, Math.round(2 + (1 - orb.up) * 18), 2);
    cast(m.dial, m.ground + 3, Math.round(3 + (1 - orb.up) * 10), 1);
  }
  ['  |\\ ', '  | \\', ' (___) '].forEach((row, y) => [...row].forEach((ch, x) => ch !== ' ' && grid.put(m.dial - 3 + x, m.ground + 1 + y, ch, tint(y < 2 ? '#e0c478' : '#b8bcae', orb.sun ? 0 : 0.35))));
}

// ── the sea's sky: seen from the side in sunlit water, a strip of air above the waterline ──
const skyRows = rows => Math.max(9, Math.round(rows * 0.15));

// sun or moon above the water; returns the column it stands in
function drawSeaSky(t, rows_) {
  const {grid, cols, time, tint} = t, night = day(t.hour) < 0.5, orb = skyAt(t.hour);
  const mx = Math.round(cols * (0.05 + 0.9 * orb.across)), r = Math.max(2, Math.floor(rows_ / 2) - 1), cy = Math.round(rows_ - 1 - (rows_ - r - 2) * orb.up);
  if (night) for (let i = 0; i < cols / 7; i++) {
    const x = (i * 53) % cols, y = (i * 7) % Math.max(1, rows_ - 1);
    grid.put(x, y, Math.sin(time * 0.8 + i) > 0.6 ? '*' : '.', tint('#dfe8ff', 0.2));
  }
  const sky = {put: (x, y, ...rest) => y < rows_ && grid.put(x, y, ...rest)}; // it sets into the water
  if (orb.sun) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r * 2; dx <= r * 2; dx++) {
      const d = Math.hypot(dx / (r * 2 + 0.3), dy / (r + 0.2));
      if (d <= 1) sky.put(mx + dx, cy + dy, d < 0.55 ? '@' : d < 0.8 ? '%' : ':', tint(orb.up < 0.35 ? '#ffb870' : '#ffe9a0', d * 0.25));
    }
    t.moon = null;
  } else {
    drawMoon(sky, tint, mx, cy, r, 0);
    t.moon = {x: mx, y: cy, r};
  }
  for (let c = 0; c < 3; c++) {
    const long = 10 + c * 5, x0 = Math.round(((c * cols * 0.37 + time * 0.35) % (cols + long * 2)) - long), y = 2 + ((c * 3) % Math.max(1, rows_ - 3));
    for (let i = 0; i < long; i++) grid.put(x0 + i, y, i % (long - 1) ? ':' : '.', tint('#f2f8ff', night ? 0.7 : 0.4));
  }
  return mx;
}

// moonlight in the water: a broken path of light under the moon, longer and brighter the fuller it is
function drawGlade(t, mx, top) {
  const {grid, rows, time, tint} = t, glow = moonlight();
  if (day(t.hour) >= 0.5) return;
  const deep = Math.round(rows * 0.34 * glow);
  for (let i = 1; i < deep; i++) {
    const y = top + i, sway = Math.sin(time * 1.4 + i * 0.8) * (1 + i * 0.18), half = Math.max(0, Math.round((1 + i * 0.22) * (0.5 + 0.5 * Math.sin(time * 2.1 + i * 2.3))));
    for (let dx = -half; dx <= half; dx++) grid.put(mx + dx + Math.round(sway - i * 0.35), y, i < 4 ? '=' : i % 2 ? '~' : '-', tint('#dfeaff', Math.min(0.9, 0.2 + 0.7 * (i / deep))));
  }
}
