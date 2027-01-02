// Grotto view: the creatures swim in a tank, each with a record, and a dex of every species and stage.
// The water fills the element; one button opens a drawer with everything else.
// Pondmates.mount(element, {call, earn, unit, menu, pond}) draws it. call(action, payload) resolves to the server's view,
// `earn` is a sentence saying what makes a creature grow and `unit` names one such step, menu(event, [[label, act]]) shows
// a context menu, the optional everyone() resolves to {rows} of all owners' creatures and `extras` is an element of the
// host's own for the drawer. pond is the live scene: at, ripple, portrait. Sketches, facts and tints come with the data.
// Text is only ever set as text, never parsed as HTML.
(() => {
const make = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const btn = (text, onclick, cls) => make('button', {type: 'button', textContent: text, onclick, className: cls || 'sx-btn'});
// stretch by repeating the middle column and row, then add the marks, eyes, tail and crest of this genome
function body_of(sketch, g) {
  const width = Math.max(...sketch.map(l => l.length)), mid = width >> 1;
  let rows = sketch.map(l => l.padEnd(width)).map(l => l.slice(0, mid) + l[mid].repeat(g.shape[0]) + l.slice(mid + 1));
  const row = rows.length >> 1;
  rows.splice(row, 1, ...Array(g.shape[1]).fill(rows[row]));
  const marked = {plain: () => false, spots: (x, y) => (x * 3 + y * 5) % 7 === 0, stripes: x => x % 3 === 0,
    band: (x, y) => y === rows.length >> 1, patches: (x, y) => ((x >> 2) + y) % 2 === 0}[g.marks];
  return rows.map((l, y) => {
    const first = l.search(/\S/), last = l.trimEnd().length - 1;
    const parts = [...l].map((ch, x) => {
      if (ch === ' ' && x > first && x < last && marked(x, y)) return [g.glyph, true];
      return [ch === 'o' ? g.eyes : ch, false];
    });
    parts.unshift([(y === rows.length >> 1 ? g.tail : '').padStart(1), true]);
    return parts;
  });
}
const art = c => {
  const kind = data.dex[c.species], sketch = kind.stages[c.level].art, g = c.genome;
  const pre = make('pre', {});
  pre.setAttribute('aria-hidden', 'true');
  if (!g) {
    pre.textContent = sketch.join('\n');
    pre.style.color = kind.tint;
    return pre;
  }
  const [main, mark] = g.colours;
  pre.style.color = main;
  // sizes are far apart, and a creature keeps growing with its stage and its age (to 90 days)
  const age = Math.min(Math.max((Date.now() - Date.parse(c.born)) / 864e5, 0) / 90, 1);
  pre.style.fontSize = 11 * g.size * (0.85 + 0.08 * c.level + 0.25 * age) + 'px';
  const rows = body_of(sketch, g), code = make('code', {});
  pre.append(code);
  if (g.crest) code.append(make('span', {textContent: ' '.repeat(rows[0].length >> 1) + g.crest.repeat(3) + '\n', style: 'color:' + mark}));
  rows.forEach((row, y) => {
    row.forEach(([ch, accent]) => code.append(accent ? make('span', {textContent: ch, style: 'color:' + mark}) : ch));
    if (y < rows.length - 1) code.append('\n');
  });
  return pre;
};

let body, data, host, shelf, toggle, water, view = 'tank';
// how marine biology sorts water life by the way it lives, in the order of the dex
const GROUPS = {Driftlings: 'Plankton: drifters that the water carries.', Deeplings: 'Nekton: swimmers that go where they choose.',
  Tidekin: 'Benthos: life on the bottom and the shore.', Pondkin: 'Fresh water.'};
const inOrder = () => Object.keys(data.dex).sort((a, b) => Object.keys(GROUPS).indexOf(data.dex[a].group) - Object.keys(GROUPS).indexOf(data.dex[b].group));
let story = null;  // {key, at} while a scene is open

const complain = e => shelf.prepend(make('p', {className: 'sx-err', textContent: e.message}));
async function send(action, payload) {
  try { data = await host.call(action, payload); draw(); }
  catch (e) { draw(); complain(e); }
}

const find = key => body.querySelector(`[data-id="${CSS.escape(key)}"]`);
const called = c => c.alias || c.name;
const nickname = c => { const alias = prompt(`Nickname for ${c.name} (empty to clear)`, c.alias); if (alias !== null) send('alias', {id: c.id, alias}); };
const rest = c => send('rest', {id: c.id});
let picked = '', freed = '';  // whose card is open, and who was just set free
const reveal = on => {
  body.classList.toggle('shelf', on);
  toggle.ariaExpanded = String(on);
  if (on && data) draw();
};
// one creature's card, whether it was picked in the water or from its tile; '' goes back to the tiles
const openCard = id => {
  picked = id;
  view = 'tank';
  reveal(true);
  shelf.scrollTop = 0;
};
// the last one set free is kept, so there is an undo in place of a question
const release = c => {
  freed = called(c);
  picked = '';
  reveal(true);
  send('release', {id: c.id});
};
// this one creature's art, stepped through whatever its kind has at this stage
const ARTS = {shade: 'Shaded', moss: 'Textured', line: 'Line', classic: 'Classic', over: 'Overhead', real: 'Realistic', stars: 'Starry'};
const swaps = c => host.pond.draws(c.species) && host.pond.looks(c.species, c.level).length > 1;
// below a young adult the Realistic drawing cannot be read, so the line one shows: say so
const artName = c => `Art: ${ARTS[host.pond.look(c.id)]}${host.pond.look(c.id) === 'real' && c.level < 2 ? ' (line until grown)' : ''}`;
// a resident's choice stays in this browser; your own creature's is kept with its record
const keepArt = (c, art) => host.call('art', {id: c.id, art}).then(d => { data = d; }, complain);
const nextArt = c => {
  const all = host.pond.looks(c.species, c.level), art = all[(Math.max(0, all.indexOf(host.pond.look(c.id))) + 1) % all.length];
  host.pond.look(c.id, art);
  c.art = art;
  if (!c.nobody) keepArt(c, art);
};
const swapArt = c => { nextArt(c); draw(); };

const creatureMenu = c => e => host.menu(e, [
  ['Open record', () => openCard(c.id)],
  ['Dex entry', () => guide(c.species)],
  ['Nickname', () => nickname(c)],
  ...(swaps(c) ? [[artName(c), () => swapArt(c)]] : []),
  [c.resting ? 'Let it swim' : 'Rest', () => rest(c)],
  ['Set free', () => release(c)],
]);
const guide = species => { view = 'dex'; story = null; chosen = species; reveal(true); find(species)?.scrollIntoView(); };

// a creature the pond can draw gets the same drawing on its card
function likeness(c) {
  if (!host.pond.draws(c.species)) return art(c);
  const canvas = make('canvas', {className: 'pm-portrait'});
  host.pond.portrait(canvas, c);
  return canvas;
}

// What a creature is like stays sealed in its hash; watching it records one sourced note on its kind
const WATCHED = 'grotto-watched', WATCH_S = 20;
// only kinds the tank draws can be watched; the others have their note from the start
const recorded = c => !host.pond.draws(c.species) || c.seen.length > 0;
function note(c) {
  const fact = data.dex[c.species].notes?.behaviour;
  if (!fact) return '';
  if (!recorded(c)) return make('div', {className: 'sx-note', textContent: 'No note yet. Watch it in the tank for a while.'});
  return make('div', {className: 'pm-note'}, fact.fact + ' ', make('a', {href: fact.source, target: '_blank', rel: 'noopener', className: 'sx-note', textContent: 'Source'}));
}

// What this one does, counted in this browser while the tank is up: where it swims, who is beside it, how it reacts
const HABITS = 'grotto-habits';
const WHERE = {top: 'near the surface', middle: 'in the middle water', floor: 'low over the floor'};
const REACTS = {glass: 'came to the glass', bolt: 'darted off', hide: 'took cover', edge: 'kept to the edge', rest: 'settled to rest', breathe: 'came up for air', cross: 'crossed the tank'};
const habits = () => JSON.parse(localStorage.getItem(HABITS) || '{}');
function tally(was) {
  const all = habits(), kept = {};
  for (const c of data.creatures) {
    const h = kept[c.id] = all[c.id] || {s: 0, at: {}, near: {}, did: {}};
    const doing = host.pond.doing(c.id), at = doing && host.pond.where(c.id);
    if (!at) continue;
    h.s += 1;
    // from above there is no depth to speak of
    if (!host.pond.above?.()) h.at[at.place] = (h.at[at.place] || 0) + 1;
    if (at.near) h.near[at.near] = (h.near[at.near] || 0) + 1;
    if (doing !== was.get(c.id) && REACTS[doing]) h.did[doing] = (h.did[doing] || 0) + 1;
    was.set(c.id, doing);
  }
  localStorage.setItem(HABITS, JSON.stringify(kept));
}

// the notes on this individual, in words; only what has been seen
function habitNotes(c) {
  const h = habits()[c.id], top = counts => Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const long = s => (s < 120 ? `${s} seconds` : `${Math.round(s / 60)} minutes`);
  const lines = [];
  if (h && h.s >= 60) {
    const place = top(h.at), all = Object.values(h.at).reduce((a, b) => a + b, 0);
    if (place) lines.push(`Usually ${WHERE[place[0]]}, ${Math.round(100 * place[1] / all)}% of the time.`);
    const friend = data.creatures.find(x => x.id === top(h.near)?.[0]);
    if (friend) lines.push(`Most often beside ${called(friend)}.`);
    const did = Object.entries(h.did).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${REACTS[k]} ×${n}`);
    if (did.length) lines.push(`Seen: ${did.join(', ')}.`);
    lines.push(`From ${long(h.s)} of watching.`);
  } else lines.push(`Habits show after a minute in the water with you${h?.s ? `; ${h.s} seconds so far` : ''}.`);
  return make('div', {className: 'pm-habits'}, make('h5', {textContent: 'About this one'}), ...lines.map(textContent => make('div', {textContent})));
}

// once a second while the tank is up, count what each creature does and how long it has swum in view
function watch(learned) {
  const sending = new Set(), was = new Map(), tank = water;
  const timer = setInterval(() => {
    if (!tank.isConnected) return clearInterval(timer);
    if (document.hidden || !tank.offsetParent) return;
    label();
    tally(was);
    const time = JSON.parse(localStorage.getItem(WATCHED) || '{}');
    for (const c of data.creatures) {
      if (recorded(c) || !host.pond.doing(c.id)) continue;
      time[c.id] = (+time[c.id] || 0) + 1;
      if (time[c.id] < WATCH_S || sending.has(c.id)) continue;
      sending.add(c.id);
      host.call('observe', {id: c.id, note: 'habit'}).then(d => {
        data = d;
        const now = d.creatures.find(x => x.id === c.id);
        if (!now || !tank.isConnected) return;
        if (picked === c.id) draw();
        learned.textContent = `Note recorded for ${called(now)}.`;
      }).catch(e => { learned.textContent = e.message; }).finally(() => sending.delete(c.id));
    }
    const next = JSON.stringify(time);
    if (next !== localStorage.getItem(WATCHED)) localStorage.setItem(WATCHED, next);
  }, 1000);
}

// the field entry, for a host that sends the whole hash: the specimen, its genes, its kind, and what the hash decided
function fieldEntry(c) {
  const kind = data.dex[c.species], list = rows => make('dl', {className: 'pm-data'}, ...rows.flatMap(([k, ...v]) => [make('dt', {textContent: k}), make('dd', {}, ...v)]));
  const swatch = ink => { const s = make('i', {className: 'pm-swatch', title: ink}); s.style.background = ink; return s; };
  const part = (title, ...kids) => [make('h5', {textContent: title}), ...kids];
  return make('details', {className: 'pm-entry-field'}, make('summary', {textContent: 'Field entry'}),
    ...part('Specimen', list([
      ['Number', `No. ${String(inOrder().indexOf(c.species) + 1).padStart(2, '0')} · ${kind.group}`],
      ['Species', kind.label + ' · ', make('em', {textContent: kind.latin})],
      ['Age here', `${c.known} day${c.known === 1 ? '' : 's'} · ${c.points} ${host.unit}${c.points === 1 ? '' : 's'} · ${c.stage}`],
      ['Traits (play)', [c.temperament, c.traits].filter(Boolean).join(', ')]])),
    ...part('Genome', list(c.genes.map(([k, v, odds]) => [k, ...(Array.isArray(v) ? v.flatMap(ink => [swatch(ink), ink + ' ']) : [v + ' ']), make('small', {textContent: `(${odds})`})]))),
    ...part('Marine biology · sourced', facts(kind)),
    ...part('Hash', make('code', {textContent: c.hash}), list(c.stats),
      make('p', {className: 'sx-note', textContent: c.sealed})));
}

// a fold that stays as it was left when the card is drawn again
const opened = new Set();
function fold(details, name) {
  details.open = opened.has(name);
  details.ontoggle = () => opened[details.open ? 'add' : 'delete'](name);
  return details;
}

function record(c) {
  const next = c.next ? `${c.points} of ${c.next.at} to ${c.next.stage}` : `${c.points} done, fully grown`;
  const bar = make('progress', {max: c.next ? c.next.at : 1, value: c.next ? c.points : 1});
  bar.setAttribute('aria-label', next);
  const card = make('div', {className: 'pm-card', oncontextmenu: creatureMenu(c)}, likeness(c), make('strong', {textContent: called(c)}),
    make('div', {className: 'sx-note', textContent: c.alias ? `given name ${c.name}` : ''}),
    make('div', {className: 'sx-note', textContent: [data.dex[c.species].label, c.variety, c.stage, `born ${c.born}`].filter(Boolean).join(' · ')}),
    bar, make('div', {className: 'sx-note', textContent: next}),
    note(c),
    habitNotes(c),
    make('div', {className: 'pm-note', textContent: c.log?.findLast(entry => entry.includes(' Watched: ')) ?? ''}),
    ...(c.hash ? [fold(fieldEntry(c), 'entry')] : []),
    fold(make('details', {}, make('summary', {textContent: 'Life log'}), ...c.log.map(line => make('p', {textContent: line}))), 'log'),
    make('div', {className: 'pm-actions'},
      ...(inWater(c) ? [showMe(c.id), btn('Watch', () => { reveal(false); study(c); })] : []),
      ...(swaps(c) ? [btn(artName(c), () => swapArt(c))] : []),
      btn('Nickname', () => nickname(c)),
      btn('Set free', () => release(c))));
  card.dataset.id = c.id;
  return card;
}

function drawing(species, level) {
  if (!host.pond.draws(species)) return art({species, level});
  const canvas = make('canvas', {className: 'pm-portrait'});
  host.pond.portrait(canvas, {id: species, species, level, genome: {size: 1}});
  return canvas;
}

function stageCard(key, kind, stage, level) {
  const open = inMuseum() || level < kind.raised;
  const state = inMuseum() ? '' : open ? 'Raised' : 'Unseen';
  return make('div', {className: open ? 'pm-card' : 'pm-card pm-unseen'},
    drawing(key, level), make('strong', {textContent: stage.name}),
    make('div', {className: 'sx-note', textContent: [state, stage.group && `${stage.group} at this stage`].filter(Boolean).join(' · ')}),
    make('div', {textContent: stage.fact}),
    make('a', {href: stage.source, target: '_blank', rel: 'noopener', className: 'sx-note', textContent: 'Source'}));
}

// A species told as a visual novel: one stage at a time, the ranger's text box under the picture.
function scene(key, at = 0) {
  const kind = data.dex[key], stage = kind.stages[at], keys = inOrder();
  const go = (k, i) => { story = {key: k, at: i}; draw(); find('say').focus(); };
  const line = stage.fact, words = make('span', {ariaHidden: 'true'});
  const say = make('button', {type: 'button', className: 'pm-say', ariaLive: 'polite'},
    make('strong', {textContent: '17'}), words, make('span', {className: 'pm-hidden', textContent: line}));
  say.dataset.id = 'say';
  let shown = matchMedia('(prefers-reduced-motion: reduce)').matches ? line.length : 0;
  const type = () => {
    words.textContent = line.slice(0, shown);
    if (shown < line.length && words.isConnected) { shown += 1; setTimeout(type, 22); }
  };
  setTimeout(type);
  const last = at === kind.stages.length - 1;
  // the first click finishes the sentence, the next turns the page
  say.onclick = () => {
    if (shown < line.length) { shown = line.length; words.textContent = line; }
    else if (!last) go(key, at + 1);
  };
  const next = keys[(keys.indexOf(key) + 1) % keys.length];
  return [make('div', {className: 'pm-scene' + (at < kind.raised ? '' : ' pm-unseen')},
    make('div', {className: 'pm-plate', textContent: `${kind.label} · ${stage.name} · ${at + 1} of ${kind.stages.length}${at < kind.raised ? '' : ' · not raised yet'}`}),
    drawing(key, at), say),
    make('div', {className: 'pm-actions pm-choices'},
      ...(at ? [btn('Back', () => go(key, at - 1))] : []),
      last ? btn(`Next: ${data.dex[next].label}`, () => go(next, 0)) : btn('Go on', () => go(key, at + 1)),
      btn('Close the notes', () => guide(key)),
      make('a', {href: stage.source, target: '_blank', rel: 'noopener', className: 'sx-note', textContent: 'Source'}))];
}

// Field notes fill in as you raise a kind: [field, heading, stages raised to read it]
const NOTE_ROWS = [['size', 'Size', 0], ['habitat', 'Habitat', 0], ['status', 'Conservation', 0],
  ['diet', 'Diet', 1], ['behaviour', 'Behaviour', 1], ['watch', 'Watch for', 2]];

// the field data a person has unlocked for a kind
function facts(kind, rows = NOTE_ROWS) {
  return make('dl', {className: 'pm-data'}, ...rows.flatMap(([field, heading, need]) => {
    const fact = kind.notes[field];
    return [make('dt', {textContent: heading}), kind.raised >= need
      ? make('dd', {}, fact.fact + ' ', make('a', {href: fact.source, target: '_blank', rel: 'noopener', className: 'sx-note', textContent: 'Source'}))
      : make('dd', {className: 'sx-note', textContent: `??? · raise ${need === 1 ? 'one stage' : need + ' stages'}`})];
  }));
}

const number = key => `No. ${String(inOrder().indexOf(key) + 1).padStart(2, '0')}`;
let chosen = null;  // the kind whose page is open

// The museum face, for a visitor: the biology in full and a signature, nothing to raise or collect
const MUSEUM = 'grotto-museum';
const inMuseum = () => localStorage.getItem(MUSEUM) === 'yes';
// a kind's signature: the first 12 characters of the SHA-256 of its scientific name
function signature(latin) {
  const line = make('div', {className: 'pm-sign', textContent: 'signature …'});
  crypto.subtle.digest('SHA-256', new TextEncoder().encode(latin)).then(d => {
    line.textContent = 'signature ' + [...new Uint8Array(d, 0, 6)].map(b => b.toString(16).padStart(2, '0')).join('');
  });
  return line;
}
function exhibit(key) {
  const kind = data.dex[key];
  const section = make('article', {className: 'pm-entry'},
    make('header', {}, make('h3', {textContent: kind.label}), make('em', {textContent: kind.latin}), make('span', {className: 'pm-chip', textContent: kind.group, title: GROUPS[kind.group]})),
    drawing(key, kind.stages.length - 1),
    signature(kind.latin),
    make('dl', {className: 'pm-data'}, ...NOTE_ROWS.filter(([field]) => kind.notes?.[field]).flatMap(([field, heading]) => {
      const fact = kind.notes[field];
      return [make('dt', {textContent: heading === 'Watch for' ? 'Look for' : heading}),
        make('dd', {}, fact.fact + ' ', make('a', {href: fact.source, target: '_blank', rel: 'noopener', className: 'sx-note', textContent: 'Source'}))];
    })),
    make('details', {className: 'pm-cycle'}, make('summary', {textContent: 'Life cycle'}),
      make('div', {className: 'pm-grid'}, ...kind.stages.map((stage, level) => stageCard(key, kind, stage, level)))));
  section.dataset.id = key;
  return section;
}

// the hunter's page on one kind: what is on record, your own specimens and the life cycle
function entry(key) {
  const kind = data.dex[key], stages = kind.stages.length;
  const seen = data.creatures.filter(c => c.species === key);
  const rows = NOTE_ROWS.filter(([field]) => kind.notes?.[field]);
  const section = make('article', {className: 'pm-entry' + (kind.raised ? '' : ' pm-unseen')},
    make('header', {}, make('span', {className: 'pm-no', textContent: number(key)}), make('h3', {textContent: kind.label}),
      make('em', {textContent: kind.latin}), make('span', {className: 'pm-chip', textContent: kind.group})),
    drawing(key, Math.max(kind.raised - 1, 0)),
    make('div', {className: 'pm-rank', title: `${kind.raised} of ${stages} stages raised`},
      `Research ${'★'.repeat(kind.raised)}${'☆'.repeat(stages - kind.raised)} `,
      make('span', {className: 'sx-note', textContent: kind.raised ? `${kind.stages[kind.raised - 1].name} raised` : 'not yet raised'})),
    make('div', {className: 'pm-actions'}, btn('Tell me about it', () => { story = {key, at: 0}; draw(); find('say').focus(); })),
    make('h4', {textContent: 'Field data'}),
    facts(kind, rows),
    make('h4', {textContent: 'Your specimens'}),
    ...(seen.length ? seen.map(c => make('p', {textContent: [called(c), c.stage, `born ${c.born}`, c.fingerprint].filter(Boolean).join(' · ')}))
      : [make('p', {className: 'sx-note', textContent: 'None of yours yet.'})]),
    make('details', {className: 'pm-cycle'}, make('summary', {textContent: `Life cycle · ${kind.raised} of ${stages} raised`}),
      make('div', {className: 'pm-grid'}, ...kind.stages.map((stage, level) => stageCard(key, kind, stage, level)))));
  section.dataset.id = key;
  return section;
}

function dex() {
  if (story) return scene(story.key, story.at);
  const keys = inOrder(), kinds = Object.values(data.dex);
  const stages = kinds.reduce((n, k) => n + k.stages.length, 0), raised = kinds.reduce((n, k) => n + k.raised, 0);
  if (!keys.includes(chosen)) chosen = keys.find(k => data.dex[k].raised) || keys[0];
  const list = make('nav', {className: 'pm-index', ariaLabel: 'Kinds'}, ...Object.entries(GROUPS).flatMap(([group, means]) => {
    const mine = keys.filter(key => data.dex[key].group === group);
    return mine.length ? [make('h2', {className: 'pm-group', textContent: group, title: means}), ...mine.map(key => {
      const row = btn('', () => { chosen = key; draw(); body.querySelector('.pm-index [aria-current]').focus(); }, 'pm-row');
      row.append(make('span', {className: 'pm-no', textContent: number(key)}), make('span', {textContent: data.dex[key].label}),
        inMuseum() ? '' : make('span', {textContent: data.dex[key].raised ? '●' : '○', title: data.dex[key].raised ? 'raised' : 'not yet raised'}));
      if (key === chosen) row.ariaCurrent = 'true';
      return row;
    })] : [];
  }));
  const face = (text, on) => Object.assign(btn(text, () => { localStorage.setItem(MUSEUM, on ? 'yes' : ''); draw(); }), {ariaPressed: String(inMuseum() === on)});
  const about = inMuseum() ? `${keys.length} kinds on show. Facts are real and sourced. `
    : `${kinds.filter(k => k.raised).length} of ${keys.length} kinds raised, ${raised} of ${stages} stages. Facts are real and sourced; colours, sketches and growth are made up for play. `;
  return [make('div', {className: 'pm-actions pm-tabs'}, face('Hunter notes', false), face('Museum', true)),
    make('p', {className: 'sx-note'}, about,
      make('a', {href: 'https://oceanservice.noaa.gov/facts/plankton.html', target: '_blank', rel: 'noopener', textContent: 'How the kinds are sorted'})),
    make('div', {className: 'pm-guide'}, list, (inMuseum() ? exhibit : entry)(chosen))];
}

// The tank is a window onto the host's live pond (host.pond): click water to ripple it, a creature for its card,
// right-click it for its menu.
let studying = 0;

// the small life of the Grotto: [name, what the source says, source]
const WILD = {
  school: ['Small schooling fish', 'Small fish such as sardines gather in large schools, which defends them against predators.', 'https://ocean.si.edu/ocean-life/fish/inside-sardine-tornado'],
  sucker: ['Suckermouth catfish', 'Plecostomus feed on algae, plants, invertebrates and small fish, and live in fresh and brackish water.', 'https://nationalzoo.si.edu/animals/suckermouth-catfish'],
  blacktip: ['Blacktip reef shark', 'A small to medium shark with white-edged black tips on its fins.', 'https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/blacktip-reef-shark'],
  white: ['White shark', 'White sharks are about 4 feet long at birth and can reach 21 feet as adults.', 'https://www.fisheries.noaa.gov/species/white-shark'],
  whale: ['Whale shark', 'The largest fish in the sea, a filter feeder that takes in plankton and other small life with each gulp of water.', 'https://www.floridamuseum.ufl.edu/discover-fish/species-profiles/whale-shark'],
  plankton: ['Plankton', 'Plankton drift with tides and currents; they cannot swim well enough to move against them.', 'https://oceanservice.noaa.gov/facts/plankton.html'],
};
// the small life has no record: a short card in the water beside it
Object.defineProperty(WILD, 'moon', {get: () => ['The Moon', `${moon()}. ${moonFacts()}`, 'https://science.nasa.gov/moon/moon-phases/']});
const WATERS = {meadow: 'the meadow', reef: 'the reef', river: 'the river', pond: 'the pond', deep: 'the deep sea', cave: 'fresh water and caves'};
function about(wild, x, y, home) {
  // a visitor has a name and where it is from; facts wait until each has a source
  const named = wild[0].toUpperCase() + wild.slice(1).replaceAll('-', ' ');
  const [name, fact, href] = WILD[wild] ?? [named, `A visitor from ${WATERS[home]}, passing through. No field notes yet.`], box = water.getBoundingClientRect();
  const card = make('div', {className: 'pm-peek', role: 'dialog', ariaLabel: `About ${name}`},
    make('strong', {textContent: name}),
    make('p', {textContent: fact}),
    ...(href ? [make('a', {href, target: '_blank', rel: 'noopener', textContent: 'Source'})] : []),
    make('div', {className: 'pm-actions'}, btn('Close', () => card.remove())));
  card.onpointerdown = e => e.stopPropagation();
  water.append(card);
  card.style.left = Math.max(8, Math.min(x - box.left + 16, box.width - card.offsetWidth - 8)) + 'px';
  card.style.top = Math.max(8, Math.min(y - box.top + 16, box.height - card.offsetHeight - 8)) + 'px';
}

// twenty seconds with one creature: it is marked in the water, and a note on it goes in its life log
function study(c) {
  clearInterval(studying);
  const say = body.querySelector('.pm-learned'), tank = water;
  let left = WATCH_S;
  host.pond.focus(c.id);
  say.textContent = `Watching ${called(c)}… ${left}`;
  studying = setInterval(() => {
    const at = tank.isConnected && host.pond.where(c.id);
    if (!at) {
      clearInterval(studying);
      host.pond.focus(null);
      return void (say.textContent = tank.isConnected ? `Lost sight of ${called(c)}.` : '');
    }
    if (document.hidden || --left > 0) return void (say.textContent = `Watching ${called(c)}… ${left}`);
    clearInterval(studying);
    host.pond.focus(null);
    host.call('watched', {id: c.id, ...at}).then(d => {
      data = d;
      say.textContent = d.creatures.find(x => x.id === c.id).log.findLast(entry => entry.includes(' Watched: ')) ?? '';
    }, e => { say.textContent = e.message; });
  }, 1000);
}

// which Grotto this is, and a nudge when the server has a newer one than this tab loaded
function version(bar) {
  const mine = host.pond?.version?.();
  if (!mine) return;
  bar.append(make('span', {className: 'pm-chip pm-version', textContent: `${host.name ?? 'Grotto'} ${mine}`}));
  host.pond.latest?.().then(theirs => { if (theirs && theirs !== mine) bar.append(btn(`${host.name ?? 'Grotto'} ${theirs} is ready: reload`, () => location.reload())); }, () => {});
}

function listen() {
  const creature = e => data?.creatures.find(c => c.id === host.pond.at(e.clientX, e.clientY));
  // creatures swim past the edges of the box, so the whole view listens, not the box alone
  const free = e => water.offsetParent && !e.target.closest('button,a,input,select,label,summary,.pm-card,.pm-peek,.pm-shelf');
  const around = body.parentElement || body; // the floor's creatures lie below the view itself
  around.onpointerdown = e => {
    if (e.button !== 0 || !free(e)) return;
    const id = host.pond.at(e.clientX, e.clientY), mine = creature(e), r = !mine && id && host.pond.resident?.(id);
    water.querySelector('.pm-peek')?.remove();
    if (r?.wild) about(r.wild, e.clientX, e.clientY, r.home);
    else if (mine || r) openCard(id);
    else host.pond.ripple(e.clientX, e.clientY);
  };
  around.oncontextmenu = e => { const c = free(e) && creature(e); if (c) creatureMenu(c)(e); };
}

// phase of the real moon, counted in 29.53-day cycles from the new moon of 2000-01-06 18:14 UTC
const moon = (now = Date.now()) => {
  const p = (now - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530589 % 1, i = Math.round(p * 8) % 8;
  return `${'🌑🌒🌓🌔🌕🌖🌗🌘'.match(/./gu)[i]} ${['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'][i]} · ${Math.round((1 - Math.cos(p * 2 * Math.PI)) * 50)}% lit`;
};

// one labelled row of choices; the one in force is pressed
const choose = (label, options, at, set) => make('div', {className: 'pm-row', role: 'group', ariaLabel: label}, make('span', {textContent: label}), make('div', {className: 'pm-opts'},
  ...options.map(([value, text, title]) => {
    const b = Object.assign(btn('', () => { set(value); draw(); }), {ariaPressed: String(value === at), title: title || ''});
    b.replaceChildren(text);
    return b;
  })));

// the places to visit: [key, name, how to show it]. A new biome is one more line here
const biomes = pond => [
  ['ocean', 'Ocean', () => pond.meadow(false)],
  ['meadow', 'Meadow', () => pond.meadow(true)],
];
const biomeRow = pond => choose('Biome', biomes(pond).map(([key, name]) => [key, name]), pond.meadow() ? 'meadow' : 'ocean', key => {
  biomes(pond).find(b => b[0] === key)[2]();
  if (audio) sound(true);
});

// a count with its two buttons
function stepper(name, note, n, most, set) {
  const step = (text, to, off) => Object.assign(btn(text, () => { set(to); draw(); }), {disabled: off, ariaLabel: `${text === '+' ? 'More' : 'Fewer'} ${name}`});
  return make('div', {className: 'pm-count', role: 'group', ariaLabel: name},
    make('span', {}, name, make('small', {className: 'sx-note', textContent: note})),
    step('−', n - 1, n <= 0), make('b', {textContent: n}), step('+', n + 1, n >= most));
}

// the moon tonight: phase, how much is lit, its age and what comes next
const LUNATION = 29.530589, NEW_MOON = Date.UTC(2000, 0, 6, 18, 14);
const moonAge = now => ((now - NEW_MOON) / 864e5) % LUNATION;
const dayName = t => new Date(t).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
function moonFacts(now = Date.now()) {
  const age = moonAge(now), until = at => now + ((at - age + LUNATION) % LUNATION) * 864e5;
  return `Day ${Math.floor(age) + 1} of 29. Next full moon ${dayName(until(LUNATION / 2))}, next new moon ${dayName(until(0))}.`;
}

// the place: where you are looking from, its light and sound, and the land itself
function place() {
  const pond = host.pond, dry = pond.meadow(), up = pond.above();
  const light = Object.entries(DEPTHS).map(([k, [name, metres]]) => [k, name, metres]);
  const rows = [
    ...(dry ? [choose('Light', [[null, 'Clock', 'Follows your time of day'], ...light.map(([k, name]) => [k, name])], pond.daytime(), pond.daytime)]
      : [choose('Fish art', [['shade', 'Shaded'], ['moss', 'Textured', 'The meadow\'s texture']], pond.fishArt(), pond.fishArt), choose('View', [[false, 'Side'], [true, 'Above']], up, pond.above), ...(up ? [] : [choose('Depth', light, pond.depth(), pond.depth)])]),
    choose(dry ? 'Fireflies' : 'Plankton', [[0, 'None'], [1, 'Few'], [2, 'Some'], [3, 'Lots']], pond.plankton(), pond.plankton),
    ...sizes(),
    soundRow(dry),
  ];
  const art = sharkArt(text => { said.textContent = text; }), said = make('span', {className: 'sx-note', role: 'status'});
  return [make('div', {className: 'pm-care', role: 'toolbar', ariaLabel: 'Place controls'}, ...rows),
    make('h4', {textContent: 'Moon'}),
    make('p', {}, make('strong', {textContent: moon()}), make('br'), make('span', {className: 'sx-note', textContent: moonFacts()})),
    ...landRows(),
    ...(art.length ? [make('details', {}, make('summary', {textContent: 'Your own shark drawing'}), make('div', {className: 'pm-actions'}, ...art), said)] : []),
    host.extras ?? ''];
}

// the land and who lives on it, kept in the browser by name or carried as a plain file
const KEPT = 'vivarium-lands';
const kept = () => { try { return JSON.parse(localStorage.getItem(KEPT)) ?? []; } catch { return []; } };
const keep = list => localStorage.setItem(KEPT, JSON.stringify(list.slice(-12)));
function landRows() {
  const pond = host.pond, said = make('p', {className: 'sx-note', role: 'status'});
  const name = make('input', {className: 'sx-input', placeholder: 'Name this land', maxLength: 30, ariaLabel: 'Name this land'});
  const save = () => {
    const title = name.value.trim() || `Land ${kept().length + 1}`, eco = pond.ecosystem();
    delete eco.picture;
    keep([...kept().filter(k => k.name !== title), {name: title, ecosystem: eco}]);
    draw();
  };
  const download = () => {
    const eco = pond.ecosystem(), link = make('a', {href: URL.createObjectURL(new Blob([JSON.stringify(eco, null, 1)], {type: 'application/json'})),
      download: `vivarium-${eco.biome}-${new Date().toISOString().slice(0, 10)}.json`});
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const pick = make('input', {type: 'file', accept: '.json,application/json', hidden: true});
  pick.onchange = async () => {
    try {
      if (pick.files[0].size > 500000) throw new Error('That file is too large.');
      pond.restore(JSON.parse(await pick.files[0].text()));
      draw();
    } catch (e) { said.textContent = e instanceof SyntaxError ? 'That is not a Vivarium ecosystem file.' : e.message; }
  };
  return [make('h4', {textContent: 'Land'}),
    make('p', {className: 'sx-note', textContent: 'Every land is grown from a seed. Randomizing reshapes the hills, plants and landmarks of both biomes; this browser remembers yours.'}),
    make('div', {className: 'pm-actions'}, btn('Randomize terrain', () => { pond.land(''); draw(); }), btn('Save land file', download), btn('Load land file', () => pick.click()), pick),
    make('div', {className: 'pm-actions'}, name, btn('Keep in browser', save)),
    ...kept().map(k => make('div', {className: 'pm-actions'}, btn(`${k.name} · ${k.ecosystem.biome}`, () => { pond.restore(k.ecosystem); draw(); }),
      Object.assign(btn('✕', () => { keep(kept().filter(other => other.name !== k.name)); draw(); }), {ariaLabel: `Forget ${k.name}`}))),
    said];
}

// everything else that lives here, by biome: how many, and when and where to look
const HABITS_OF = {
  hammerhead: ['Hammerhead', 'open water, ranges at night', 5], blacktip: ['Blacktip', 'shallow reef', 5], white: ['White shark', 'open water', 3],
  whale: ['Whale shark', 'near the surface', 3], koi: ['Koi', 'slow at night', 8], turtle: ['Turtle', 'surfaces to breathe', 5], manta_ray: ['Manta', 'middle water', 4],
  school: ['Schooling fish', 'follow the plankton', 14], sucker: ['Sucker fish', 'graze the floor', 6], visitor: ['Passing visitors', 'swimmers and creepers', 2],
  butterfly: ['Butterflies', 'by day', 12], dragonfly: ['Dragonflies', 'by day', 12], cricket: ['Crickets', 'in the grass, day and night', 12],
  lizard: ['Lizards', 'by day, in bursts', 12], fairy: ['Fairies', 'after dark', 12],
  bee: ['Bees', 'by day', 12], snail: ['Snails', 'slow, day and night', 12], bird: ['Birds', 'by day', 12], rabbit: ['Rabbits', 'day and night', 12],
};
function ecosystemRows() {
  const pond = host.pond, groups = pond.meadow() ? [['Meadow life', pond.critters(), pond.critters]]
    : [['Large', pond.population(), pond.population], ...(pond.above() ? [] : [['Small', pond.small(), pond.small]])];
  return [make('h4', {textContent: 'Ecosystem'}),
    ...groups.flatMap(([title, counts, set]) => [make('div', {className: 'sx-note', textContent: title}),
      ...Object.entries(counts).map(([kind, n]) => stepper(HABITS_OF[kind][0], HABITS_OF[kind][1], n, HABITS_OF[kind][2], v => set(kind, v)))])];
}

// how it looks (age, size, colour) and whether it swims. Looks are only what is drawn: the hash and record stand
function stateRows(id, species, level, c) {
  const stages = data.dex[species]?.stages; // the sharks with no dex page have a size, and no ages
  if (!host.pond.dress) return [];
  const now = host.pond.dress(id), set = key => value => host.pond.dress(id, key, value), own = [null, 'Own'];
  const named = name => name[0].toUpperCase() + name.slice(1);
  const colours = host.pond.colours(species).map(([value, name, ink]) => {
    if (!ink) return [value, named(name)];
    const dot = make('i', {className: 'pm-swatch'});
    dot.style.background = ink;
    return [value, make('span', {}, dot, named(name))];
  });
  // the drawing styles this kind has at the age shown
  const arts = host.pond.looks(species, now.stage ?? level);
  const restyle = art => { host.pond.look(id, art); if (c) { c.art = art; keepArt(c, art); } };
  return [make('div', {className: 'pm-state'},
    ...(arts.length > 1 ? [choose('Art', arts.map(a => [a, ARTS[a]]), arts.includes(host.pond.look(id)) ? host.pond.look(id) : arts[0], restyle)] : []),
    ...(stages ? [choose('Age', [own, ...stages.map((s, i) => [i, s.name])], now.stage ?? null, set('stage'))] : []),
    choose('Size', [own, [-1, 'Small'], [0, 'Medium'], [1, 'Large'], [2, 'Huge']], now.size ?? null, set('size')),
    ...(colours.length > 1 ? [choose('Colour', [own, ...colours], now.colour ?? null, set('colour'))] : []),
    ...(c ? [choose('State', [[false, 'Swimming'], [true, 'Resting', 'Out of the water but still yours']], !!c.resting, v => { if (v !== !!c.resting) rest(c); })] : []),
    make('small', {className: 'sx-note', textContent: 'Age, size and colour change only how it is drawn. Own is what its hash and growth gave it.'}))];
}

// sound, made in the browser, off until asked for; a browser only lets it start from a click. A bed of soft
// filtered noise (water, breeze, stream) and now and then a call (bubble, bird, cricket)
const SOUNDS = {water: {bed: 340, loud: 0.32, call: 'bubble'}, breeze: {bed: 520, loud: 0.16}, stream: {bed: 1500, loud: 0.12, call: 'bubble', every: 0.15},
  birds: {bed: 420, loud: 0.07, call: 'bird'}, crickets: {bed: 300, loud: 0.07, call: 'cricket', every: 0.2}};
let audio = null, calls = 0;
const meadowSound = () => localStorage.getItem('grotto-meadow-sound') || 'auto';
// 'auto' is birds by day and crickets after dark, by the light on the land
const playing = () => {
  if (!host?.pond.meadow()) return 'water';
  const chosen = meadowSound(), hour = {sunlit: 12, twilight: 19, midnight: 23}[host.pond.daytime()] ?? new Date().getHours();
  return chosen !== 'auto' ? chosen : hour >= 7 && hour < 19 ? 'birds' : 'crickets';
};
function chirp(kind) {
  const note = (from, to, at, long, loud) => {
    const now = audio.currentTime + at, tone = audio.createOscillator(), gain = audio.createGain();
    tone.frequency.setValueAtTime(from, now);
    tone.frequency.exponentialRampToValueAtTime(to, now + long * 0.9);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(loud, now + long * 0.2);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + long);
    tone.connect(gain).connect(audio.destination);
    tone.start(now);
    tone.stop(now + long + 0.02);
  };
  const pitch = Math.random();
  if (kind === 'bubble') note(300 + pitch * 500, (300 + pitch * 500) * 2.2, 0, 0.1, 0.014);
  if (kind === 'bird') for (let i = 0; i < 2 + Math.floor(pitch * 4); i++) note(2200 + pitch * 1400, (2200 + pitch * 1400) * (i % 2 ? 0.75 : 1.3), i * 0.13, 0.09, 0.012);
  if (kind === 'cricket') for (let i = 0; i < 5; i++) note(4200 + pitch * 300, 4200 + pitch * 300, i * 0.045, 0.03, 0.006);
}
function hush() {
  clearTimeout(calls);
  audio?.close();
  audio = null;
}
function sound(on) {
  localStorage.setItem('grotto-sound', on ? '1' : '');
  hush();
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!on || !Ctx) return;
  audio = new Ctx();
  const {bed, loud} = SOUNDS[playing()];
  const hiss = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate), data = hiss.getChannelData(0);
  for (let i = 0, last = 0; i < data.length; i++) data[i] = last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
  const noise = Object.assign(audio.createBufferSource(), {buffer: hiss, loop: true});
  const low = Object.assign(audio.createBiquadFilter(), {type: 'lowpass'});
  low.frequency.value = bed;
  const level = audio.createGain();
  // eases in over six seconds
  level.gain.setValueAtTime(0.0001, audio.currentTime);
  level.gain.exponentialRampToValueAtTime(loud, audio.currentTime + 6);
  const swell = audio.createOscillator(), depth = audio.createGain();
  swell.frequency.value = 0.07;
  depth.gain.value = loud * 0.3;
  swell.connect(depth).connect(level.gain);
  noise.connect(low).connect(level).connect(audio.destination);
  noise.start();
  swell.start();
  // what calls is asked each time, so dusk changes the birds for crickets without a restart
  const next = () => {
    const {call, every = 1} = SOUNDS[playing()];
    if (call && !document.hidden) chirp(call);
    calls = setTimeout(next, (3000 + Math.random() * 9000) * every);
  };
  next();
}
function soundRow(dry) {
  const on = !!localStorage.getItem('grotto-sound');
  if (!dry) return choose('Sound', [[false, 'Off'], [true, 'Water']], on, sound);
  return choose('Sound', [['', 'Off'], ['auto', 'Auto', 'Birds by day, crickets by night'], ['breeze', 'Breeze'], ['birds', 'Birds'], ['crickets', 'Crickets'], ['stream', 'Stream']],
    on ? meadowSound() : '', kind => { if (kind) localStorage.setItem('grotto-meadow-sound', kind); sound(!!kind); });
}
// silent while the tab is out of sight
document.addEventListener?.('visibilitychange', () => audio?.[document.hidden ? 'suspend' : 'resume']());
// left on last time: start again at the first click
if (localStorage.getItem('grotto-sound')) document.addEventListener?.('click', () => { if (localStorage.getItem('grotto-sound') && !audio) sound(true); }, {once: true});

// the ocean's layers, from the side: light goes as you go down
const DEPTHS = {sunlit: ['Sunlit', '0 to 200 m'], twilight: ['Twilight', '200 to 1,000 m'], midnight: ['Midnight', '1,000 to 4,000 m']};

// how large the creatures are drawn
function sizes() {
  if (!host.pond.zoom) return [];
  const step = (label, title, by) => Object.assign(btn(label, () => host.pond.zoom(host.pond.zoom() * by)), {title});
  return [make('div', {className: 'pm-row', role: 'group', ariaLabel: 'Size'}, make('span', {textContent: 'Size'}),
    make('div', {className: 'pm-opts'}, step('Smaller', 'Draw everything smaller', 1 / 1.2), step('Bigger', 'Draw everything bigger', 1.2)))];
}

// a drawing of one's own for the sharks, kept in this browser
function sharkArt(tell) {
  if (!host.pond.drawing) return [];
  const use = file => host.pond.drawing('hammerhead', file).then(() => { draw(); }, e => tell(e.message));
  const pick = make('input', {type: 'file', accept: 'image/*', hidden: true});
  pick.onchange = () => { if (pick.files[0]) use(pick.files[0]); };
  return [pick, btn('Use a shark drawing', () => pick.click()),
    ...(localStorage.getItem('grotto-art-hammerhead') ? [btn('Built-in shark', () => use(null))] : [])];
}

const inWater = c => host.pond.draws(c.species) && !c.resting;
// close the drawer and bracket that one in the water for a few seconds
const showMe = id => btn('Show me', () => {
  reveal(false);
  host.pond.focus(id);
  setTimeout(() => host.pond.focus(null), 6000);
});

// one card, for yours and for a resident
function card(c, r) {
  const back = btn('‹ Back', () => openCard(''), 'sx-btn pm-back');
  if (c) return [back, ...stateRows(c.id, c.species, c.level, c), record(c)];
  if (r.wild) { // a kind with no dex page: a name, one sourced fact
    const [name, fact, href] = WILD[r.wild];
    return [back, ...(r.nobody ? stateRows(r.id, r.species, r.level) : []), make('div', {className: 'pm-card'}, make('strong', {textContent: name}), make('div', {className: 'sx-note', textContent: 'A resident of the Grotto, not one of yours.'}),
      make('p', {textContent: fact}), make('a', {href, target: '_blank', rel: 'noopener', textContent: 'Source'}), make('div', {className: 'pm-actions'}, showMe(r.id)))];
  }
  const kind = data.dex[r.species];
  return [back, ...stateRows(r.id, r.species, r.level), make('div', {className: 'pm-card'}, make('strong', {textContent: kind.label}), make('em', {textContent: kind.latin}),
    make('div', {className: 'sx-note', textContent: 'A resident of the Grotto, not one of yours.'}), facts(kind),
    make('div', {className: 'pm-actions'}, showMe(r.id), btn('Field guide', () => guide(r.species)),
      ...(swaps(r) ? [btn(artName(r), () => swapArt(r))] : [])))];
}

// every creature as a small picture: yours in their twelve places, then the residents
function tiles() {
  const species = make('select', {className: 'sx-input', ariaLabel: 'Species'}, ...Object.entries(data.dex).filter(([k]) => host.pond.draws(k)).map(([k, v]) => new Option(v.label, k)));
  const form = make('form', {className: 'pm-adopt', hidden: data.creatures.length > 0}, species, make('button', {type: 'submit', className: 'sx-btn', textContent: 'Welcome one'}));
  form.onsubmit = e => { e.preventDefault(); send('adopt', {species: species.value}); };
  const tile = (picture, name, extra, onclick) =>
    make('button', {type: 'button', className: 'pm-tile', onclick}, picture, make('span', {textContent: name}), make('small', {textContent: extra}));
  const portrait = spec => {
    const canvas = make('canvas', {className: 'pm-portrait'});
    host.pond.portrait(canvas, spec);
    return canvas;
  };
  const yours = data.creatures.map(c => tile(likeness(c), called(c), c.resting ? 'resting' : c.stage, () => openCard(c.id)));
  // one empty place stands for all of them
  const empty = Array.from({length: Math.min(1, data.most - yours.length)}, () => tile(make('span', {className: 'pm-plus', textContent: '+'}), 'Welcome', 'one', () => {
    form.hidden = false;
    form.scrollIntoView({block: 'nearest'});
    species.focus();
  }));
  const others = (host.pond.meadow() ? [] : host.pond.residents?.() ?? []).map(r => tile(portrait({...r, genome: {size: 1}}), r.wild ? WILD[r.wild][0] : data.dex[r.species].label, 'resident', () => openCard(r.id)));
  return [freed ? make('p', {role: 'status'}, `${freed} was set free. `, btn('Undo', () => { freed = ''; send('restore', {}); })) : '',
    make('h4', {textContent: `Yours · ${yours.length} of ${data.most}`}),
    make('div', {className: 'pm-tiles'}, ...yours, ...empty),
    form,
    make('p', {className: 'sx-note', textContent: `${host.earn} Nothing is ever lost if you are away.`}),
    ...(host.pond.meadow() ? [make('p', {className: 'sx-note', textContent: 'Your creatures wait in the water.'})] : []),
    ...ecosystemRows(),
    make('div', {className: 'pm-tiles'}, ...others)];
}

function everyone() {
  const table = make('table', {className: 'sx-table'}, make('tr', {}, ...['Owner', 'Species', 'Category', 'Born', 'Stage'].map(t => make('th', {textContent: t}))));
  host.everyone().then(out => {
    table.append(...out.rows.map(r => make('tr', {}, ...[r.owner, data.dex[r.species].label, data.dex[r.species].group, r.born, r.stage].map(t => make('td', {textContent: t})))));
  }, e => table.replaceWith(make('p', {className: 'sx-err', textContent: e.message})));
  return [table, make('p', {className: 'sx-note', textContent: 'Each look at this list is logged.'})];
}

// the drawer's contents; the water behind it is never redrawn
function draw() {
  const tab = (text, id) => Object.assign(btn(text, () => { view = id; picked = ''; story = null; draw(); }), {ariaPressed: String(view === id)});
  const row = make('div', {className: 'pm-actions pm-tabs'}, tab('Life', 'tank'), tab('Place', 'place'), tab('Dex', 'dex'), ...(host.everyone ? [tab('Everyone', 'all')] : []));
  version(row);
  const c = data.creatures.find(x => x.id === picked), r = !c && picked && host.pond.resident?.(picked);
  const tank = view === 'tank', open = tank && (c || r);
  const scrolled = shelf.scrollTop;
  shelf.className = 'pm-shelf' + (tank ? '' : ' wide');
  shelf.replaceChildren(row, biomeRow(host.pond), ...(open ? card(c, r) : {tank: tiles, place, dex, all: everyone}[view]()));
  shelf.scrollTop = scrolled;
  label();
}
const label = () => { toggle.textContent = `≡ ${host.name ?? 'Grotto'} ${host.pond.version?.() ?? ''}`.trim(); };

// the button dims while nothing is happening, and never goes away
let idle = 0;
const stir = () => { clearTimeout(idle); toggle?.classList.remove('idle'); idle = setTimeout(() => toggle?.classList.add('idle'), 4000); };
for (const event of ['pointermove', 'pointerdown', 'keydown']) addEventListener(event, stir);
addEventListener('keydown', e => { if (e.key === 'Escape' && body?.classList.contains('shelf')) { reveal(false); toggle.focus(); } });

function mount(element, options) {
  body = element;
  host = options;
  data = null;
  view = 'tank';
  picked = freed = '';
  body.classList.add('pm-glass');
  body.classList.remove('shelf');
  water = make('div', {className: 'pm-tank'});
  const learned = make('p', {className: 'pm-learned', role: 'status'});
  shelf = make('div', {className: 'pm-shelf'});
  toggle = btn('≡ Grotto', () => reveal(!body.classList.contains('shelf')), 'sx-btn pm-menu');
  toggle.ariaExpanded = 'false';
  body.replaceChildren(water, learned, shelf, toggle);
  listen();
  label();
  stir();
  host.call().then(d => {
    data = d;
    watch(learned);
    if (body.classList.contains('shelf')) draw();
    // choices made before they were kept with the creature go up once
    for (const c of d.creatures) if (!c.art && host.pond.look(c.id) !== host.pond.fishArt?.()) keepArt(c, host.pond.look(c.id));
  }, e => { learned.textContent = 'Could not open your grotto: ' + e.message; });
}

document.head.append(make('style', {textContent: `
.pm-glass{position:relative;height:100%;min-height:0;overflow:hidden}
.pm-count{display:grid;grid-template-columns:1fr auto 2ch auto;gap:.5rem;align-items:center;margin:.2rem 0;text-align:center}
.pm-count>span{text-align:left}.pm-count small{display:block}
.pm-count>button{min-width:2.2rem;min-height:2.2rem}
.pm-glass .pm-tank{height:100%;cursor:pointer;touch-action:manipulation;background:transparent !important}
.pm-menu{position:absolute;z-index:5;top:max(10px,env(safe-area-inset-top));left:10px;min-height:44px;transition:opacity .6s}
.pm-menu.idle{opacity:.45}
.pm-menu:focus-visible{opacity:1}
.pm-shelf{position:absolute;z-index:4;top:62px;left:0;bottom:0;box-sizing:border-box;width:min(400px,100%);overflow-y:auto;padding:6px 14px 24px;
  border-right:1px solid var(--line);background:color-mix(in srgb,var(--card) 60%,transparent);backdrop-filter:blur(10px);visibility:hidden}
.pm-shelf.wide{width:min(900px,100%)}
.shelf .pm-shelf{visibility:visible}
.pm-shelf h4{margin:16px 0 6px;font-size:.8rem;text-transform:uppercase;letter-spacing:.06em}
.pm-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.pm-tile{display:flex;flex-direction:column;align-items:center;gap:2px;min-width:0;padding:6px;font:inherit;color:inherit;cursor:pointer;border:1px solid var(--line);border-radius:10px;background:color-mix(in srgb,var(--card) 60%,transparent)}
.pm-tile .pm-portrait,.pm-view .pm-tile pre,.pm-plus{width:100%;height:56px;min-height:0;overflow:hidden;font-size:8px}
.pm-plus{display:grid;place-items:center;font-size:24px;opacity:.6}
.pm-tile span:not(.pm-plus){max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:.85rem}
.pm-tile small{opacity:.7}
.pm-back{margin-bottom:8px}
.pm-shelf .pm-care,.pm-shelf .pm-state{display:flex;flex-direction:column;align-items:stretch;gap:8px;margin:10px 0}
.pm-row{display:grid;grid-template-columns:68px minmax(0,1fr);align-items:start;gap:8px}
.pm-row>span{line-height:36px;font-size:.8rem;opacity:.75}
.pm-opts{display:flex;flex-wrap:wrap;gap:4px}
.pm-opts button{flex:1 0 auto;min-height:36px;padding:4px 9px}
.pm-row button[aria-pressed=true]{border-color:var(--moss-solid);background:color-mix(in srgb,var(--moss-solid) 28%,transparent)}
.pm-habits{font-size:.85rem}
.pm-habits h5,.pm-entry-field h5{margin:10px 0 4px;font-size:.72rem;text-transform:uppercase;letter-spacing:.06em;color:var(--moss-solid)}
.pm-entry-field code{display:block;overflow-wrap:anywhere;font-size:.72rem;margin:4px 0}
.pm-entry-field .pm-data{font-size:.76rem}
.pm-entry-field small{opacity:.65}
.pm-swatch{display:inline-block;width:11px;height:11px;border-radius:3px;margin:0 4px 0 0;vertical-align:-1px}
.pm-view pre{margin:0;font:12px/1.15 ui-monospace,Menlo,Consolas,monospace}
.pm-tabs>.pm-version{margin-left:4px;align-self:center;font-weight:600;font-size:.95rem;padding:3px 12px}
.pm-notes{margin-top:8px;padding:8px 12px;border:1px solid var(--line);border-radius:12px;background:color-mix(in srgb,var(--card) 25%,transparent)}
.pm-notes dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:8px 0}
.pm-notes dt{font-weight:600}
.pm-notes dd{margin:0}
.pm-notes p{margin:4px 0}
.pm-cycle{margin-top:8px}
.pm-cycle>summary,.pm-notes>summary{cursor:pointer}
.pm-note{font-size:.85rem}
.pm-learned{position:absolute;left:12px;bottom:12px;margin:0;font-weight:600;text-shadow:0 0 6px var(--bg)}
.pm-learned:empty{display:none}
.pm-guide{display:grid;grid-template-columns:minmax(200px,260px) minmax(0,1fr);gap:14px;align-items:start}
.pm-view.open .pm-index .pm-group{margin:10px 0 2px;font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;border:0}
.pm-index{display:flex;flex-direction:column;gap:2px}
.pm-row{display:grid;grid-template-columns:max-content 1fr max-content;gap:8px;align-items:center;text-align:left;font:inherit;color:inherit;cursor:pointer;
  padding:6px 8px;border:1px solid transparent;border-radius:8px;background:color-mix(in srgb,var(--card) 25%,transparent)}
.pm-row[aria-current]{border-color:var(--moss-solid);font-weight:600}
.pm-entry{min-width:0;padding:14px 16px;border:2px solid var(--line);border-radius:14px;background:color-mix(in srgb,var(--card) 35%,transparent);text-shadow:0 0 6px var(--bg)}
.pm-entry header{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;border-bottom:1px solid var(--line);padding-bottom:8px;margin-bottom:10px}
.pm-entry h3{margin:0;font-size:1.3rem}
.pm-entry h4{margin:16px 0 4px;font-size:.8rem;text-transform:uppercase;letter-spacing:.06em;color:var(--moss-solid)}
.pm-no{font-family:ui-monospace,Menlo,Consolas,monospace;opacity:.7}
.pm-chip{margin-left:auto;border:1px solid var(--moss-solid);border-radius:999px;padding:1px 10px;font-size:.8rem}
.pm-entry>pre{min-height:180px;display:flex;align-items:center;justify-content:center;border-radius:10px;background:rgb(8 32 47 / .35);font-size:16px !important}
.pm-entry>.pm-portrait{height:200px}
.pm-entry.pm-unseen>pre,.pm-entry.pm-unseen>.pm-portrait{opacity:.7}
.pm-sign{font-family:ui-monospace,Menlo,Consolas,monospace;margin:8px 0;letter-spacing:.08em}
.pm-entry>.pm-data{margin-bottom:10px}
.pm-actions{flex-wrap:wrap}
.pm-rank{margin:8px 0;letter-spacing:.05em}
.pm-data{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:0}
.pm-data dt{font-weight:600}
.pm-data dd{margin:0}
.pm-entry p{margin:4px 0}
@media(max-width:760px){.pm-guide{grid-template-columns:minmax(0,1fr)}}
.pm-tank{position:relative}
.pm-peek{position:absolute;z-index:3;width:340px;max-width:calc(100% - 16px);max-height:calc(100% - 16px);overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:12px;cursor:default;
  border:1px solid var(--moss-solid);border-radius:12px;background:color-mix(in srgb,var(--card) 82%,transparent);backdrop-filter:blur(8px)}
.pm-portrait{width:100%;height:120px;background:#08202f;border-radius:8px}
.pm-adopt{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.pm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.pm-view pre code{font:inherit;background:none;padding:0}
.pm-card{min-width:0;overflow:hidden;background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px;display:flex;flex-direction:column;gap:6px}
.pm-card pre{min-height:96px;display:flex;align-items:center;justify-content:center;background:#08202f;border-radius:8px}
.pm-unseen pre,.pm-unseen .pm-portrait{opacity:.75}
.pm-scene{display:flex;flex-direction:column;gap:10px;max-width:760px;margin:0 auto}
.pm-scene pre{min-height:300px;display:flex;align-items:center;justify-content:center;background:#08202f;border-radius:12px;font-size:22px !important}
.pm-scene .pm-portrait{height:300px}
.pm-scene.pm-unseen pre,.pm-scene.pm-unseen .pm-portrait{opacity:.7}
.pm-plate{font-weight:600}
.pm-say{display:block;width:100%;min-height:110px;text-align:left;font:inherit;font-size:1.05rem;line-height:1.5;color:inherit;background:var(--card);border:2px solid var(--moss-solid);border-radius:12px;padding:12px 16px;cursor:pointer}
.pm-say strong{display:block;color:var(--moss-solid)}
.pm-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.pm-choices{max-width:760px;margin:10px auto;flex-wrap:wrap;align-items:center}
.pm-card progress{width:100%;accent-color:var(--moss-solid)}
.pm-card details p{margin:4px 0;font-size:.76rem}
.pm-actions{display:flex;gap:8px}
.pm-tabs{margin-bottom:12px}
.pm-tabs [aria-pressed=true]{border-color:var(--moss-solid);font-weight:600}
.pm-view .pm-group{margin:22px 0 0;font-size:1.05rem;border-bottom:1px solid var(--line)}
.pm-kind h3{margin:18px 0 0;font-size:1rem}
.pm-kind .pm-grid{margin-top:8px}
.pm-view .pm-card{background:color-mix(in srgb,var(--card) 12%,transparent);text-shadow:0 0 3px var(--bg),0 0 8px var(--bg)}
.pm-view .pm-portrait,.pm-view .pm-card pre{background:rgb(8 32 47 / .14);text-shadow:none}
body[data-theme$="-light"] .pm-view .pm-card{background:color-mix(in srgb,var(--bg) 70%,transparent)}
body[data-theme$="-light"] .pm-view .pm-portrait,body[data-theme$="-light"] .pm-view .pm-card pre{background:rgb(8 32 47 / .75)}
`}));
window.Pondmates = {mount};
})();
