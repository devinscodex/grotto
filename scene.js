// your creatures are the ones in the pond; kinds the pond cannot draw well yet stay in the Grotto
let mine = null;
const DRAWN = ['koi', 'hammerhead', 'frog', 'turtle', 'jellyfish', 'manta_ray', 'anemone', 'kelp', 'coral'];
// a youngster is smaller than the grown animal; the pond takes sizes 0.7 to 1.75
const spec = c => ({id: c.id, species: c.species, genome: c.genome, temperament: c.temperament, variety: c.variety, stage: c.level, art: c.art, size: Math.min(1.75, Math.max(0.7, c.genome.size * (0.7 + 0.08 * c.level)))});
function swim(creatures) {
  const list = creatures.filter(c => DRAWN.includes(c.species) && c.genome && !c.resting).map(spec);
  // with everyone resting, the pond is empty water rather than the default cast
  const next = list.length || creatures.some(c => c.resting) ? list : null;
  // the same cast again (a note was recorded) leaves the water as it is
  if (JSON.stringify(next) === JSON.stringify(mine)) return;
  mine = next;
  window.aquarium?.populate?.(mine);
}
const scene = {
  portrait(canvas, c, tries = 40) {
    // the pond script may still be loading, and the card has no size until it is on the page
    if (window.aquarium?.portrait && canvas.clientWidth) window.aquarium.portrait(canvas, spec(c));
    else if (tries) setTimeout(() => scene.portrait(canvas, c, tries - 1), 150);
  },
  draws: species => DRAWN.includes(species),
  still: () => !(JSON.parse(localStorage.getItem('grotto-pond') || '{}').swim ?? !matchMedia('(prefers-reduced-motion: reduce)').matches),
  at: (x, y) => window.aquarium?.at?.(x, y) ?? null,
  resident: id => window.aquarium?.resident?.(id) ?? null,
  residents: () => window.aquarium?.residents?.() ?? [],
  above: on => window.aquarium?.above?.(on) ?? false,
  plankton: next => window.aquarium?.plankton?.(next) ?? 2,
  dress: (id, key, value) => window.aquarium?.dress?.(id, key, value) ?? {},
  colours: species => window.aquarium?.colours?.(species) ?? [],
  population: (species, n) => window.aquarium?.population?.(species, n) ?? {},
  meadow: next => window.aquarium?.meadow?.(next) ?? false,
  daytime: next => window.aquarium?.daytime?.(next) ?? null,
  critters: (name, n) => window.aquarium?.critters?.(name, n) ?? {},
  small: (kind, n) => window.aquarium?.small?.(kind, n) ?? {},
  land: next => window.aquarium?.land?.(next),
  fishArt: next => window.aquarium?.fishArt?.(next) ?? 'shade',
  ecosystem: () => window.aquarium?.ecosystem?.(),
  restore: file => window.aquarium?.restore?.(file),
  depth: next => window.aquarium?.depth?.(next) ?? 'sunlit',
  zoom: next => window.aquarium?.zoom?.(next) ?? 1,
  focus: id => window.aquarium?.focus?.(id),
  where: id => window.aquarium?.where?.(id) ?? null,
  version: () => window.aquarium?.version,
  // what the server would load now: scripts are never cached, but an open tab keeps what it has
  latest: () => fetch('/aquarium.js').then(r => r.text()).then(js => js.match(/VERSION = '(v[\d.]+)'/)?.[1]),
  ripple: (x, y) => window.aquarium?.ripple?.(x, y),
  doing: id => window.aquarium?.doing?.(id) ?? null,
  look: (id, art) => window.aquarium?.look?.(id, art) ?? 'line',
  looks: (species, level) => window.aquarium?.looks?.(species, level) ?? ['line'],
  drawing: (species, file) => window.aquarium.drawing(species, file),
};
