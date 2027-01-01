// The public Grotto: what a server does elsewhere, done in this browser. Nothing leaves it; the tank is one localStorage entry.
(async () => {
const KEY = 'grotto-tank', MOST = 12, ALIAS_MAX = 30, LOG_MOST = 200;
const DEX = await (await fetch('pond_dex.json')).json();
// the same genes as pondmates.py
const GENES = {
  colours: [['#e8923f', '#fff3e0'], ['#f2d36b', '#d9534f'], ['#7fa9c9', '#f2f6fa'], ['#8fc95a', '#f2d36b'], ['#e06c75', '#ffd9a0'],
    ['#c792ea', '#7fe0d4'], ['#5b8fd9', '#f2b830'], ['#f4f1ea', '#e8633a'], ['#4fd1c5', '#2f6fed'], ['#d9a066', '#6b4f3a']],
  shape: [[1, 1], [2, 1], [1, 2], [2, 2], [3, 1]], marks: ['plain', 'spots', 'stripes', 'band', 'patches'], glyph: ['.', ':', '*', '+', '='],
  eyes: ['o', 'O', '@', '^', "'"], tail: ['', '~', '>', '}', '='], crest: ['', '^', '~', "'", 'w'], size: [0.7, 1.0, 1.35, 1.75],
};
const VISIBLE = ['colours', 'shape', 'marks', 'tail', 'crest', 'size'];
const TEMPERS = ['shy', 'curious', 'lazy', 'bold'], NOTES = ['temperament', 'habit', 'trait1', 'trait2'], ARTS = ['line', 'classic', 'over', 'real'];
const PLACES = {top: 'in the open water near the surface', middle: 'through the middle water', floor: 'low over the floor'};
const VARIETIES = {koi: ['kohaku', 'sanke', 'showa', 'tancho', 'asagi', 'shusui', 'ogon', 'bekko', 'utsuri', 'chagoi', 'kumonryu'], hammerhead: ['slate', 'silver', 'bronze']};
const RARE = {hammerhead: ['albino', 'leucistic', 'melanistic', 'xanthic']};

const today = () => new Date().toLocaleDateString('sv'); // yyyy-mm-dd, here
const random = n => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sha = async text => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), b => b.toString(16).padStart(2, '0')).join('');
const variety = (species, mark) => {
  if (RARE[species] && parseInt(mark.slice(-6, -4), 16) * 20 < 256) return RARE[species][parseInt(mark.slice(-8, -6), 16) % RARE[species].length];
  return VARIETIES[species]?.[parseInt(mark.slice(-4, -2), 16) % VARIETIES[species].length] ?? '';
};
function word(mark) {
  const d = Array.from({length: 10}, (_, i) => parseInt(mark.slice(2 * i, 2 * i + 2), 16));
  const starts = ['', 'b', 'd', 'f', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'th', 'sh'], vowels = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'oe'], ends = ['', '', 'l', 'n', 'r', 's', 't', 'th'];
  const body = Array.from({length: 2 + (d[8] % 2)}, (_, i) => starts[d[2 * i] % starts.length] + vowels[d[2 * i + 1] % vowels.length]).join('') + ends[d[9] % ends.length];
  return body[0].toUpperCase() + body.slice(1);
}

// ── the tank in storage, and what an imported file may contain ──
const empty = () => ({grotto: 1, visits: [], raised: {}, creatures: []});
const text = (v, most) => (typeof v === 'string' && v.length <= most && !/[\r\n]/.test(v) ? v : '');
const DAY = /^\d{4}-\d\d-\d\d$/;
const days = list => [...new Set((Array.isArray(list) ? list : []).filter(d => typeof d === 'string' && DAY.test(d)))].slice(-500);
const stageAt = (species, stage) => DEX[species].stages.findIndex(s => s.name === stage);
// rebuilt field by field, so nothing from a file reaches the page unless it is something this page could have made
function clean(file) {
  if (file?.grotto !== 1 || !Array.isArray(file.creatures)) throw new Error('That is not a Grotto file.');
  const creatures = file.creatures.slice(0, MOST).map(c => {
    if (!Object.hasOwn(DEX, c?.species) || !/^p[0-9a-f]{8}$/.test(c.id)) throw new Error('That file holds a creature this Grotto does not know.');
    const genome = Object.fromEntries(Object.entries(GENES).map(([k, values]) => [k, values.find(v => same(v, c.genome?.[k])) ?? values[0]]));
    return {id: c.id, species: c.species, name: /^[A-Za-z]{1,30}$/.test(c.name) ? c.name : 'Unnamed', born: DAY.test(c.born) ? c.born : today(),
      made: text(c.made, 40), genome, stage: stageAt(c.species, c.stage) >= 0 ? c.stage : DEX[c.species].stages[0].name,
      traits: text(c.traits, 100), alias: text(c.alias, ALIAS_MAX), resting: c.resting === 'yes' ? 'yes' : '', art: ARTS.includes(c.art) ? c.art : '',
      seen: NOTES.filter(n => Array.isArray(c.seen) && c.seen.includes(n)), credited: days(c.credited),
      log: (Array.isArray(c.log) ? c.log : []).map(e => text(e, 200)).filter(Boolean).slice(-LOG_MOST)};
  });
  const raised = {};
  for (const [species, stage] of Object.entries(file.raised ?? {})) if (Object.hasOwn(DEX, species) && stageAt(species, stage) >= 0) raised[species] = stage;
  return {grotto: 1, visits: days(file.visits), raised, creatures};
}
const load = () => {
  const raw = localStorage.getItem(KEY);
  try { return clean(JSON.parse(raw)); } catch {
    if (raw) localStorage.setItem(KEY + '-unreadable', raw); // kept: the next save would overwrite it
    return empty();
  }
};
const save = tank => localStorage.setItem(KEY, JSON.stringify(tank));

// a day you come by counts once; stages only ever go up, so staying away loses nothing
function grow(tank) {
  const day = today();
  if (!tank.visits.includes(day)) tank.visits.push(day);
  for (const c of tank.creatures) {
    c.credited = [...new Set([...c.credited, ...tank.visits.filter(d => d >= c.born)])];
    const reached = DEX[c.species].stages.filter(s => c.credited.length >= s.at).at(-1).name;
    if (stageAt(c.species, reached) > stageAt(c.species, c.stage)) {
      if (c.stage) c.log.push(`${day} Grew into: ${reached}.`);
      c.stage = reached;
    }
    if (stageAt(c.species, c.stage) > stageAt(c.species, tank.raised[c.species])) tank.raised[c.species] = c.stage;
  }
}

// the same odds the code above uses, counted over all 256 values of a byte
const ways = test => Array.from({length: 256}, (_, b) => b).filter(test).length;
const pct = n => `${(100 * n / 256).toFixed(1)}%`;
// what the creature's SHA-256 decided, and what was rolled before it
function hashStats(c, mark) {
  const byte = i => parseInt(mark.slice(2 * i, 2 * i + 2), 16), hex = i => mark.slice(2 * i, 2 * i + 2);
  const rare = RARE[c.species], list = VARIETIES[c.species], isRare = rare && byte(29) * 20 < 256;
  const rows = [['Name', `bytes 0–9 (${mark.slice(0, 20)}) spell ${c.name}`],
    ['Temperament', `byte 31 = ${hex(31)} → ${byte(31)} mod 4 → ${TEMPERS[byte(31) % 4]} (25% each)`]];
  if (rare) rows.push(['Rare roll', `byte 29 = ${hex(29)} → ${byte(29)}; rare below 13 (${pct(ways(b => b * 20 < 256))}) → ${isRare ? 'rare' : 'common'}`]);
  if (isRare) rows.push(['Colouring', `byte 28 = ${hex(28)} → ${variety(c.species, mark)}`]);
  else if (list) rows.push(['Colouring', `byte 30 = ${hex(30)} → ${byte(30)} mod ${list.length} → ${variety(c.species, mark)} (${pct(ways(b => b % list.length === byte(30) % list.length))} of common ones)`]);
  rows.push(['Gene sets', Object.values(GENES).reduce((n, v) => n * v.length, 1).toLocaleString('en-US') + ' possible']);
  return rows;
}

// the rolled genes in words: [gene, value, odds]; colours come as the two inks, for swatches
function geneRows(c) {
  const g = c.genome, odds = k => `1 in ${GENES[k].length}`, painted = ['koi', 'hammerhead'].includes(c.species);
  return [
    ['Colours', g.colours, odds('colours') + (painted ? ', not shown: its colouring covers them' : '')],
    ['Size', ['small', 'medium', 'large', 'very large'][GENES.size.indexOf(g.size)], odds('size')],
    ['Build', `length ${g.shape[0]} of 3, girth ${g.shape[1]} of 2`, odds('shape')],
    ['Marks', g.marks, odds('marks') + (c.species === 'hammerhead' ? ', not shown: sharks mark by id' : '')],
    ['Tail', g.tail || 'plain', odds('tail')], ['Crest', g.crest || 'none', odds('crest')],
    ['Speckle', g.glyph, odds('glyph')], ['Eyes', g.eyes, odds('eyes')],
  ];
}

async function view(tank) {
  const creatures = [];
  for (const c of tank.creatures) {
    const kind = DEX[c.species], at = Math.max(stageAt(c.species, c.stage), 0), next = kind.stages[at + 1];
    const mark = await sha(JSON.stringify([c.genome, c.made, c.id]));
    const known = Math.max(0, Math.round((Date.parse(today()) - Date.parse(c.born)) / 864e5));
    creatures.push({...c, stats: hashStats(c, mark), genes: geneRows(c), known, created: '', owner: '', points: c.credited.length, fingerprint: mark.slice(0, 12), hash: mark, temperament: TEMPERS[parseInt(mark.slice(-2), 16) % 4],
      variety: variety(c.species, mark), level: at, next: next ? {stage: next.name, at: next.at} : null});
  }
  const dex = Object.fromEntries(Object.entries(DEX).map(([k, kind]) => [k, {...kind, raised: stageAt(k, tank.raised[k]) + 1}]));
  return {creatures, dex, most: MOST};
}

async function call(action, body = {}) {
  const tank = load(), day = today();
  if (action === 'adopt') {
    if (!Object.hasOwn(DEX, body.species)) throw new Error('unknown species');
    if (tank.creatures.length >= MOST) throw new Error(`the Grotto holds ${MOST}`);
    const id = 'p' + Array.from(crypto.getRandomValues(new Uint8Array(4)), b => b.toString(16).padStart(2, '0')).join('');
    const near = tank.creatures.filter(c => c.species === body.species);
    let genome;
    for (let n = 0; n < 100; n++) {
      genome = Object.fromEntries(Object.entries(GENES).map(([k, values]) => [k, values[random(values.length)]]));
      if (near.every(c => VISIBLE.filter(k => !same(genome[k], c.genome[k])).length >= 2)) break;
    }
    const made = new Date().toISOString(), traits = [...DEX[body.species].traits].sort(() => random(3) - 1).slice(0, 2);
    const name = word(await sha(JSON.stringify([genome, made, id])));
    tank.creatures.push({id, species: body.species, name, born: day, made, genome, stage: '', traits: traits.join(', '), alias: '', resting: '', art: '', seen: [], credited: [], log: []});
  } else if (action === 'restore') {
    // the last one set free comes back, checked like anything from a file
    const raw = localStorage.getItem(KEY + '-freed');
    if (raw && tank.creatures.length >= MOST) throw new Error(`the Grotto holds ${MOST}`);
    if (raw) tank.creatures.push(...clean({grotto: 1, creatures: [JSON.parse(raw)]}).creatures.filter(b => !tank.creatures.some(c => c.id === b.id)));
    localStorage.removeItem(KEY + '-freed');
  } else if (action) {
    const c = tank.creatures.find(x => x.id === body.id);
    if (!c) throw new Error('no such creature');
    if (action === 'release') {
      localStorage.setItem(KEY + '-freed', JSON.stringify(c));
      tank.creatures.splice(tank.creatures.indexOf(c), 1);
    }
    else if (action === 'observe' && NOTES.includes(body.note)) c.seen = [...new Set([...c.seen, body.note])];
    else if (action === 'art' && ARTS.includes(body.art)) c.art = body.art;
    else if (action === 'rest') c.resting = c.resting ? '' : 'yes';
    else if (action === 'alias') {
      if (typeof body.alias !== 'string' || /[\r\n]/.test(body.alias) || body.alias.trim().length > ALIAS_MAX) throw new Error(`a nickname is up to ${ALIAS_MAX} characters`);
      c.alias = body.alias.trim();
    } else if (action === 'watched' && Object.hasOwn(PLACES, body.place)) {
      if (!c.log.some(e => e.startsWith(`${day} Watched:`))) {
        const beside = tank.creatures.find(x => x.id === body.near && x !== c);
        c.log.push(`${day} Watched: swam ${PLACES[body.place]}${beside ? `, beside ${beside.alias || beside.name}` : ''}.`);
      }
    } else throw new Error('not found');
  }
  grow(tank);
  save(tank);
  const out = await view(tank);
  swim(out.creatures);
  if (!out.creatures.length) window.aquarium.populate([]); // the residents stay, and can still be clicked
  return out;
}

//SCENE

// ── the page ──
function menu(e, items) {
  e.preventDefault();
  document.querySelector('.menu')?.remove();
  const box = make('div', {className: 'menu', role: 'menu'}, ...items.map(([label, run]) => btn(label, () => { box.remove(); run(); })));
  document.body.append(box);
  box.style.left = Math.min(e.clientX, innerWidth - box.offsetWidth - 8) + 'px';
  box.style.top = Math.min(e.clientY, innerHeight - box.offsetHeight - 8) + 'px';
  setTimeout(() => addEventListener('pointerdown', ev => { if (!box.contains(ev.target)) box.remove(); }, {once: true}));
}

const panel = document.getElementById('grotto'), say = document.getElementById('say');
const toggle = document.getElementById('menu');
const shelve = on => { document.body.classList.toggle('shelf', on); toggle.setAttribute('aria-expanded', String(on)); };
toggle.onclick = () => shelve(!document.body.classList.contains('shelf'));
toggle.textContent = `≡ Grotto ${scene.version?.() ?? ''}`;
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('shelf')) { shelve(false); toggle.focus(); } });
// the button dims while nothing is happening, and never goes away
let idle = 0;
const stir = () => { clearTimeout(idle); toggle.classList.remove('idle'); idle = setTimeout(() => toggle.classList.add('idle'), 4000); };
for (const event of ['pointermove', 'pointerdown', 'keydown']) addEventListener(event, stir);
stir();
const extras = document.getElementById('extras');
extras.hidden = false;
const open = () => window.Pondmates.mount(panel, {call, menu, pond: scene, earn: 'Creatures grow by the days you visit.',
  glass: true, extras, reveal: (on = true) => shelve(on)});
document.getElementById('export').onclick = () => {
  const link = make('a', {href: URL.createObjectURL(new Blob([JSON.stringify(load(), null, 1)], {type: 'application/json'})), download: `grotto-${today()}.json`});
  link.click();
  URL.revokeObjectURL(link.href);
  localStorage.setItem(KEY + '-saved', today());
  lastSaved();
};
const lastSaved = () => {
  const day = localStorage.getItem(KEY + '-saved');
  document.getElementById('saved').textContent = day ? `Last saved ${day}.` : 'Not saved yet. Export keeps a copy.';
};
lastSaved();
const pick = document.getElementById('file');
document.getElementById('import').onclick = () => pick.click();
pick.onchange = async () => {
  const file = pick.files[0];
  pick.value = '';
  if (!file) return;
  try {
    if (file.size > 500000) throw new Error('That file is too large to be a Grotto.');
    const next = clean(JSON.parse(await file.text()));
    if (load().creatures.length && !confirm(`Replace your tank with the ${next.creatures.length} creatures in this file?`)) return;
    localStorage.setItem(KEY + '-before-import', JSON.stringify(load()));
    save(next);
    localStorage.removeItem('grotto-look'); // the file's own art choices apply
    say.textContent = `Imported ${next.creatures.length} creatures.`;
    open();
  } catch (e) {
    say.textContent = e instanceof SyntaxError ? 'That is not a Grotto file.' : e.message;
  }
};

// follows the system's reduced-motion setting until told otherwise
const motion = document.getElementById('motion');
const label = () => { motion.textContent = scene.still() ? 'Start swimming' : 'Pause'; };
motion.onclick = () => {
  localStorage.setItem('grotto-pond', JSON.stringify({...JSON.parse(localStorage.getItem('grotto-pond') || '{}'), swim: scene.still()}));
  window.aquarium.set(true);
  label();
};
label();
window.aquarium.set(true);
// a first visit brings a creature of one's own; its genome is new, so no two visitors' are alike
if (localStorage.getItem(KEY) === null) {
  // a hammerhead: a pup swims from its first day, where most kinds start as eggs on the floor
  const [first] = (await call('adopt', {species: 'hammerhead'})).creatures;
  say.textContent = `${first.name} is yours: ${DEX[first.species].label}, ${first.stage.toLowerCase()}. It grows on the days you visit. Tap it to meet it, or tap the water.`;
  setTimeout(() => { say.textContent = ''; }, 12000);
}
open();
})();
