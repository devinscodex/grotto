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
function drawMoon(grid, tint, cx, cy, r, far, sway) {
  const p = moonPhase(), turn = Math.cos(p * 2 * Math.PI), wide = r * 2;
  for (let dy = -r; dy <= r; dy++) {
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

// a tree grown by branching: a trunk that forks twice or more, with a clump of leaves at every tip
function grow(rnd, x, ground, tall) {
  const wood = [], leaves = new Map();
  const leaf = ['#4f8a3c', '#6aa646', '#8aa83e', '#3f7a52'][Math.floor(rnd() * 4)];
  const clump = (cx, cy, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r * 2; dx <= r * 2; dx++) {
      const d = Math.hypot(dx / (r * 2), dy / r) + (rnd() - 0.5) * 0.5;
      if (d <= 1) leaves.set(`${cx + dx},${cy + dy}`, [cx + dx, cy + dy, d < 0.45 ? '&' : d < 0.75 ? '%' : ':', dy < 0 ? mix(leaf, '#e6f0a0', 0.25) : leaf]);
    }
  };
  const branch = (bx, by, long, lean, depth) => {
    let px = bx, py = by;
    for (let i = 0; i < long; i++) {
      py -= 1;
      px += lean * (0.5 + rnd() * 0.6);
      const ch = lean < -0.35 ? '\\' : lean > 0.35 ? '/' : depth ? '|' : '#';
      wood.push([Math.round(px), py, ch, '#7a5a3a']);
      if (!depth) wood.push([Math.round(px) + 1, py, '#', '#5f452c']);
    }
    if (depth >= 2 || long < 2) return clump(Math.round(px), py, Math.max(1, Math.round(tall / 6)));
    const forks = 2 + (rnd() < 0.3);
    for (let f = 0; f < forks; f++) branch(px, py, Math.max(1, Math.round(long * (0.6 + rnd() * 0.25))), (f / (forks - 1) - 0.5) * 2 + (rnd() - 0.5) * 0.6, depth + 1);
  };
  branch(x, ground, Math.max(3, Math.round(tall * 0.5)), (rnd() - 0.5) * 0.2, 0);
  return {x, wood, leaves: [...leaves.values()]};
}

// [name, how many at least, how many more by the seed, colour, cells a second]
const WILDLIFE = [['butterfly', 2, 3, '#f0a94c', 5], ['dragonfly', 1, 2, '#5fd0d8', 9], ['cricket', 1, 2, '#a8c86a', 2],
  ['lizard', 1, 1, '#c8a25a', 2.5], ['fairy', 2, 2, '#ffd9f4', 3]];
const GROUNDED = ['cricket', 'lizard'];

function makeMeadow(base, seed, drift) {
  const {cols, rows} = base, rnd = seeded('meadow' + seed);
  const ground = rows - Math.max(5, Math.round(rows * 0.16));
  const hills = [[0.34, 31, '#47708a'], [0.18, 17, '#3f7466']].map(([tall, step, ink]) => {
    const wave = ridge(rnd, cols, step), fine = ridge(rnd, cols, 5);
    return {ink, top: Array.from({length: cols}, (_, x) => ground - Math.round(rows * tall * (0.35 + 0.65 * wave(x)) + 1.5 * fine(x)))};
  });
  // trees stand apart, each its own height
  const trees = [];
  for (let x = 6 + Math.floor(rnd() * 14); x < cols - 6; x += 20 + Math.floor(rnd() * 34))
    trees.push(grow(rnd, x, ground + 1 + Math.floor(rnd() * 2), Math.round(rows * (0.14 + rnd() * 0.2))));
  // flowers grow in drifts and rocks in clumps, never sprinkled evenly
  const ground_ = [];
  const clumps = (n, each, spread, put) => {
    for (let i = 0; i < n; i++) {
      const cx = rnd() * cols, cy = ground + 1 + rnd() * (rows - ground - 2);
      for (let j = 0; j < each; j++) put(clamp(Math.round(cx + (rnd() - 0.5) * spread), 0, cols - 1), Math.min(rows - 1, Math.round(cy + (rnd() - 0.5) * 2.4)));
    }
  };
  for (let y = ground; y < rows; y++) for (let x = 0; x < cols; x++) {
    const near = (y - ground) / (rows - ground);
    if (y === ground || rnd() < 0.55 + near * 0.4)
      ground_.push([x, y, (near > 0.6 ? '%#|' : near > 0.3 ? '|\\/' : '\',.')[Math.floor(rnd() * 3)], mix('#6f9c44', '#25481f', near), rnd() * 6.3]);
  }
  const blooms = ['#ff8fa8', '#ffe06a', '#c9a0ff', '#ffffff'];
  clumps(3 + Math.floor(rnd() * 5), 9, 10, (x, y) => ground_.push([x, Math.max(ground, y), '*', blooms[Math.floor(x / 9) % 4], 0]));
  clumps(1 + Math.floor(rnd() * 3), 12, 7, (x, y) => ground_.push([x, Math.max(ground, y), '#%'[(x + y) & 1], '#8f948c', 0]));
  // one or two landmarks, where there is room
  const names = Object.keys(MEADOW.props).sort(() => rnd() - 0.5).slice(0, cols < 90 ? 0 : 1 + (rnd() < 0.5));
  const props = names.map((name, i) => {
    const art = MEADOW.props[name];
    return {name, art, x: Math.round(cols * (0.12 + 0.6 * ((i + rnd() * 0.7) / names.length))), y: ground + 2 - art.length};
  });
  const air = name => !GROUNDED.includes(name);
  const critters = WILDLIFE.flatMap(([name, least, more, ink, speed]) =>
    Array.from({length: least + Math.floor(rnd() * more)}, () => ({name, ink, speed, x: rnd() * cols, y: air(name) ? rows * (0.35 + rnd() * 0.4) : ground + 1 + rnd() * (rows - ground - 5),
      dir: rnd() < 0.5 ? -1 : 1, phase: rnd() * 20, startled: 0})));
  const clouds = Array.from({length: 2 + Math.floor(rnd() * 3)}, () => ({x: rnd() * cols, y: 2 + Math.floor(rnd() * rows * 0.22), long: 8 + Math.floor(rnd() * 16)}));
  const stars = Array.from({length: Math.round((cols * ground) / 160)}, () => [Math.floor(rnd() * cols), Math.floor(rnd() * ground * 0.8), rnd() * 6.3]);
  // fireflies follow the drift setting: none, few, some or lots
  const flies = Array.from({length: [0, 8, 24, 60][drift]}, () => ({x: rnd() * cols, y: ground - 8 + rnd() * 10, phase: rnd() * 6.3}));
  return {...base, meadow: {ground, hills, trees, plants: ground_, props, critters, clouds, stars, flies}};
}

// out only after dark
const out = (t, c) => c.name !== 'fairy' || day(t.hour) < 0.5;
const MIRRORED = ['cricket', 'lizard']; // drawn facing left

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
  const flip = MIRRORED.includes(c.name) && c.dir > 0;
  return {rows: flip ? rows_.map(r => [...r].reverse().map(ch => MIRROR[ch] ?? ch).join('')) : rows_, x: Math.round(c.x), y: Math.round(c.y) - hop};
}

function composeMeadow(t) {
  const {grid, cols, rows, time} = t, m = t.meadow, tint = t.tints[skyKey(t)];
  grid.clear();
  const lit = day(t.hour), dim = 0.48 * (1 - lit) * (1 - 0.6 * moonlight()); // a fuller moon, a brighter night
  const put = (x, y, ch, ink, far = 0) => grid.put(x, y, ch, tint(ink, Math.min(0.85, far + dim)));
  if (lit < 0.5) for (const [x, y, phase] of m.stars) grid.put(x, y, Math.sin(time * 0.8 + phase) > 0.6 ? '*' : '.', tint('#dfe8ff', 0.2));
  // the sun by day and the moon by night cross the sky with the hour; by day a pale moon stays up too
  const across = part((t.hour - (lit > 0.5 ? 6 : 18)) / 12), sx = Math.round(cols * (0.08 + 0.84 * across)), sy = Math.round(rows * (0.3 - 0.18 * Math.sin(across * Math.PI)));
  if (lit > 0.5) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -4; dx <= 4; dx++) {
      const d = Math.hypot(dx / 4, dy / 2);
      if (d <= 1) grid.put(sx + dx, sy + dy, d < 0.55 ? '@' : d < 0.8 ? '%' : ':', tint('#ffe9a0', d * 0.25));
    }
    drawMoon(grid, tint, Math.round(cols * 0.85), Math.round(rows * 0.16), 3, 0.45);
  } else drawMoon(grid, tint, clamp(sx, 10, cols - 11), Math.max(6, sy), 4, 0);
  for (const c of m.clouds) {
    const x0 = Math.round(((c.x + time * 0.35) % (cols + c.long * 2)) - c.long);
    for (let i = 0; i < c.long; i++) {
      const puff = Math.round(Math.sin((i / c.long) * Math.PI) * 2);
      for (let j = 0; j <= puff; j++) put(x0 + i, c.y - j, j === puff ? '.' : ':', '#f2f8ff', 0.35);
    }
  }
  m.hills.forEach((hill, k) => {
    for (let x = 0; x < cols; x++) for (let y = hill.top[x]; y <= m.ground; y++) {
      const depth = y - hill.top[x];
      put(x, y, depth === 0 ? '^' : depth < 3 ? '%' : (x + 2 * y) % 3 ? ':' : ';', hill.ink, k ? 0.05 : 0.2);
    }
  });
  const wind = x => Math.sin(time * 0.9 + x * 0.17);
  for (const tree of m.trees) {
    for (const [x, y, ch, ink] of tree.wood) put(x, y, ch, ink);
    for (const [x, y, ch, ink] of tree.leaves) put(x + (wind(tree.x + y) > 0.75 ? 1 : 0), y, ch, ink);
  }
  for (const p of m.props) p.art.forEach((row, y) => [...row].forEach((ch, x) => ch !== ' ' && put(p.x + x, p.y + y, ch, '#c9a66b')));
  for (const [x, y, ch, ink, phase] of m.plants) put(x + (phase && wind(x) > 0.8 && ch !== '#' ? 1 : 0), y, ch, ink);
  for (const c of m.critters) {
    if (!out(t, c)) continue;
    const pose = critterPose(t, c);
    // small life stays bright after dark enough to be found
    pose.rows.forEach((row, y) => [...row].forEach((ch, x) => ch !== ' ' && grid.put(pose.x + x, pose.y + y, ch, tint(c.ink, c.name === 'fairy' ? 0 : dim * 0.5))));
  }
  if (lit < 0.5) for (const p of m.flies) if (Math.sin(time * 1.7 + p.phase * 3) > 0.1) grid.put(Math.round(p.x), Math.round(p.y), '*', tint(GLOW, 0));
  for (const r of t.ripples) {
    const x = Math.round(r.x / t.cw), y = Math.round(r.y / ROW), wide = 1 + Math.floor(r.age * 4);
    grid.put(x - wide, y, '(', tint('#ffffff', r.age / RIPPLE_S / 1.4));
    grid.put(x + wide, y, ')', tint('#ffffff', r.age / RIPPLE_S / 1.4));
  }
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
