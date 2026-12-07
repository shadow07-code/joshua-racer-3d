// STAGES — the chapters of the race.
//
// Since 2026-12-07 the game is a RACE: five rivals, a finish line at
// RIVALS.length (config.js). The sectors that used to shape an endless run are
// now the stages of that race — announced as you reach them, each a little
// darker and a little busier, so the run still has an arc: the lights go out at
// dusk and the last stage is a sprint in the dark.
//
// What a stage can set:
//   night     target nightfall level (the grade eases toward it)
//   oncoming  is the opposing carriageway live — OFF in the race (the owner's
//             call: "no incoming traffic"); the code stays for a future mode
//   cops      is the police helicopter allowed to sortie — OFF in the race
//   density   multiplier applied ON TOP of the heat-driven density
//   set       rows per SET before a breather (traffic.js RHYTHM)
//   heavy     share of the traffic that is trucks and buses — the road's weight
//   floor     heat cannot drain below this (unused in the race: no flameout)
//
// Pure data + lookup: no DOM, no Three.js.
const SECTORS = [
  { z: 0,    name: "LIGHTS OUT",   sub: "five rivals, one line",   night: 0.00, oncoming: false, cops: false, density: 1.00, set: 3, heavy: 0.36 },
  { z: 2000, name: "COAST ROAD",   sub: "find a tow",              night: 0.15, oncoming: false, cops: false, density: 1.03, set: 3, heavy: 0.36 },
  { z: 4500, name: "DUSK",         sub: "lights on",               night: 0.45, oncoming: false, cops: false, density: 1.06, set: 4, heavy: 0.40 },
  { z: 7000, name: "NIGHTFALL",    sub: "run on instinct",         night: 0.80, oncoming: false, cops: false, density: 1.10, set: 4, heavy: 0.44 },
  { z: 9500, name: "FINAL SPRINT", sub: "everything you've got",   night: 1.00, oncoming: false, cops: false, density: 1.14, set: 5, heavy: 0.48 },
];

// Past the authored table the game keeps escalating on its own, so there is
// always a next sector to chase and no ceiling to brag against.
const ENDLESS_EVERY = 6000;
const ENDLESS_DENSITY_STEP = 0.03;
const ENDLESS_DENSITY_MAX = 1.45;

export const SECTOR_COUNT = SECTORS.length;

// 1-based sector index for a distance. Sector 1 is the opening.
export function sectorIndexAt(z) {
  let i = 0;
  for (let k = 0; k < SECTORS.length; k++) if (z >= SECTORS[k].z) i = k;
  if (z < SECTORS[SECTORS.length - 1].z) return i + 1;
  const past = z - SECTORS[SECTORS.length - 1].z;
  return SECTORS.length + Math.floor(past / ENDLESS_EVERY);
}

// Full rule set for a sector index (1-based). Beyond the table, OVERLOAD N.
export function sectorAt(index) {
  if (index <= SECTORS.length) {
    const s = SECTORS[Math.max(0, index - 1)];
    return { index, ...s, endless: false };
  }
  const over = index - SECTORS.length;
  const last = SECTORS[SECTORS.length - 1];
  return {
    index,
    name: "OVERLOAD " + over,
    sub: "how far can you take it",
    night: 1.0,
    oncoming: false,
    cops: false,
    density: Math.min(ENDLESS_DENSITY_MAX, last.density + over * ENDLESS_DENSITY_STEP),
    set: last.set, heavy: last.heavy,
    floor: 0,
    endless: true,
    z: last.z + over * ENDLESS_EVERY,
  };
}

// Distance at which the NEXT sector starts, for the HUD progress readout.
export function nextSectorZ(index) {
  if (index < SECTORS.length) return SECTORS[index].z;
  const over = index - SECTORS.length + 1;
  return SECTORS[SECTORS.length - 1].z + over * ENDLESS_EVERY;
}

// Where the CURRENT sector started — the pair gives you a 0..1 progress bar.
export function sectorStartZ(index) {
  if (index <= SECTORS.length) return SECTORS[Math.max(0, index - 1)].z;
  const over = index - SECTORS.length;
  return SECTORS[SECTORS.length - 1].z + over * ENDLESS_EVERY;
}
