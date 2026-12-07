// Continuous civilian traffic — the player weaves around it. PORTED from the 2D
// reference src/entities/traffic.js: row-based spawning with one guaranteed gap
// lane (shifts ≤1 row-to-row, rare ±2 "tough rows"), the no-collision AI
// (gap-wait drift + car-following/braking), turn-signal lead-ins, and the
// evasion-friendly checkTrafficHit AABB. Only the drawing is gone — render3d/
// vehicles.js renders sys.list. Collision is pure (x, z); the road curve never
// touches it.
//
// 3D-only additions, all still pure (x, z) scalar sim:
//   • an OPPOSING carriageway in the outermost lane (cars with negative speed),
//   • NITRO canisters, biased into that lane once it is live,
//   • RAMPS on the open gap lane, which launch the player (player.js owns the arc).
import { PHYS, ROAD, RACE, SCORE, ONCOMING, NITRO, JUMP, HEAT, TRAFFIC } from "../config.js";

const LANES = ROAD.laneCount;

// Vehicle types — dimensions (w lateral, h longitudinal) match the original
// skins (collision half-sizes = w/2, h/2), plus a 3D height + colour + shape so
// vehicles.js can build the mesh. Big = slow (lower speedMul).
export const TRAFFIC_TYPES = [
  { shape: "sedan", w: 9, h: 14, height: 4.0, speedMul: 0.30, color: 0xb9c0c9 },
  { shape: "sedan", w: 9, h: 14, height: 4.0, speedMul: 0.30, color: 0x3b6fb0 },
  { shape: "sedan", w: 9, h: 14, height: 4.0, speedMul: 0.32, color: 0xb02a2a },
  { shape: "sedan", w: 9, h: 14, height: 4.0, speedMul: 0.28, color: 0x3c424c},
  { shape: "sedan", w: 9, h: 14, height: 4.0, speedMul: 0.30, color: 0xe8e8ea },
  { shape: "taxi",  w: 9, h: 14, height: 4.2, speedMul: 0.32, color: 0xf5c518 },
  { shape: "suv",   w: 9, h: 16, height: 5.6, speedMul: 0.24, color: 0xe8e8ea },
  { shape: "suv",   w: 9, h: 16, height: 5.6, speedMul: 0.22, color: 0x3c424c},
  { shape: "suv",   w: 9, h: 16, height: 5.6, speedMul: 0.24, color: 0x35506f },
  { shape: "truck", w: 9, h: 18, height: 7.5, speedMul: 0.18, color: 0x2f5a8f },
  { shape: "truck", w: 9, h: 18, height: 7.5, speedMul: 0.18, color: 0xe8e8ea },
  { shape: "truck", w: 9, h: 18, height: 7.5, speedMul: 0.20, color: 0xc8631f },
  { shape: "bus",   w: 10, h: 22, height: 8.5, speedMul: 0.16, color: 0xe8e8ea },
  { shape: "bus",   w: 10, h: 22, height: 8.5, speedMul: 0.16, color: 0xd2691e },
];

function skinHalfX(s) { return s.w / 2; }
function skinHalfZ(s) { return s.h / 2; }
// THE MIX. Trucks and buses are the road's weight: a sector's `heavy` share
// (stages.js) sets how much of the traffic they are, so the opening is light,
// quick saloons and GRIDLOCK is lorries. The old mix was uniform over the types
// (5 of 14 heavy) everywhere.
const isHeavy = (s) => s.shape === "truck" || s.shape === "bus";
const HEAVY = TRAFFIC_TYPES.filter(isHeavy), LIGHT = TRAFFIC_TYPES.filter((s) => !isHeavy(s));
const BASE_HEAVY = HEAVY.length / TRAFFIC_TYPES.length;
function pickSkin(sys) {
  const pool = Math.random() < (sys?.heavyShare ?? BASE_HEAVY) ? HEAVY : LIGHT;
  return pool[(Math.random() * pool.length) | 0];
}
// Mean civilian pace (as a fraction of cruise) for a heavy share — the spawner
// adds U(-0.02, +0.06) to each type's speedMul. tools/densitytest.mjs uses it.
export function avgTrafficSpeedMul(heavyShare = BASE_HEAVY) {
  const mean = (a) => a.reduce((s, t) => s + t.speedMul, 0) / a.length;
  return heavyShare * mean(HEAVY) + (1 - heavyShare) * mean(LIGHT) + 0.02;
}
const LANE_W = (ROAD.halfWidth * 2) / LANES;
function laneToX(laneIdx) { return -ROAD.halfWidth + LANE_W * (laneIdx + 0.5); }
function laneOf(x) { return Math.max(0, Math.min(LANES - 1, Math.floor((x + ROAD.halfWidth) / LANE_W))); }

// Once the opposing lane is live, same-direction cars must never wander into it —
// this is the inner edge of their world.
const WITH_FLOW_MIN_X = -ROAD.halfWidth + LANE_W * (ONCOMING.lane + 1) + 4;

export function makeTrafficSystem(opts = {}) {
  return {
    list: [],
    coins: [],                   // gold coins scattered down the open gap lane
    nitros: [],                  // nitro canisters (gap lane, or the risky one)
    ramps: [],                   // launch ramps on the open gap lane
    nextRowZ: 80,
    lastGapLane: 2,
    rowGapZ: opts.rowGapZ || SPAWN_ROW_GAP,
    densityMul: 1.0,
    passedCount: 0,
    rowsSpawned: 0,
    oncomingOn: false,           // is the opposing carriageway live yet?
    nextOncomingZ: 0,
    lastRampZ: -1e9,
  };
}
// BASE SPACING BETWEEN ROWS — the number that decides whether the game can be
// played at all. Density divides it, so it has to be generous enough that even
// the tightest sector at full heat leaves time to see a row, pick the gap and
// get there. At 80 it did not: the worst case was 17 units, which at 108 u/s is
// a fifth of a second, against a ~0.40s lane change. See tools/densitytest.mjs —
// that tool exists because this was wrong for months and nothing measured it.
export const SPAWN_ROW_GAP = TRAFFIC.rowGap;
// RHYTHM. Rows used to arrive at one spacing (±3 units), a metronome. They now
// come in SETS: `setLen` rows (stages.js — longer in later sectors) a touch
// closer than the base spacing, then a BREATHER sized so the mean spacing is
// exactly the base, so the traffic per minute — the fuel — is unchanged.
// The swing SCALES WITH HEAT (`sys.rhythm`, 0..1, set from main.js): a breather
// is a stretch with nothing to shave, and to a player near empty that is a
// flameout, not a breath — measured, the full swing for everyone doubled the
// competent bots' heat deaths. Cold, the road stays a steady lifeline; hot, it
// presses and lets go. The tightest gap (full heat) is SET_TIGHT × base;
// tools/densitytest.mjs audits it.
export const SET_TIGHT = 0.9;
export function secondCarChance(dm = 1) { return Math.max(0, Math.min(1, TRAFFIC.secondCar + 0.5 * (dm - 1))); }
export function setTightAt(rhythm = 1) { return 1 - (1 - SET_TIGHT) * Math.max(0, Math.min(1, rhythm)); }
export function breatherMul(setLen, rhythm = 1) { return setLen - (setLen - 1) * setTightAt(rhythm); }
// WHERE TRAFFIC IS BORN. ~250 units from the lens, where the dusk fog still
// shows 56% of a car — so render3d/vehicles.js FADES each one up out of the fog
// colour over its first TRAFFIC_FADE units instead of letting it materialise.
// Do NOT just spawn further out: density answers HEAT when a row is spawned
// (heat.js heatDensity — the busier road that pulls a cold player back), and
// rows born at 440 answered ~3 s late. Cold players starved: the bots died
// twice as often over 21 worlds. See tools/trafficaudit.mjs.
export const SPAWN_AHEAD = 220;

function spawnRow(sys) {
  const r = Math.random();
  let shift;
  // The gap lane jumps TWO lanes only on the first row after a breather: the one
  // row with the time to make two lane changes. Same ~5% of rows overall.
  const n = sys.setLen || 4, fresh = (sys.setPos || 0) === 0 && sys.rowsSpawned >= 4;
  if (fresh && r < Math.min(0.5, 0.05 * n)) shift = Math.random() < 0.5 ? -2 : 2;
  else {
    const r2 = 0.05 + Math.random() * 0.95;
    shift = r2 < 0.35 ? -1 : r2 < 0.65 ? 0 : 1;
  }
  let gap = sys.lastGapLane + shift;
  // The guaranteed gap can never be the opposing lane — that lane is not a way
  // through, it is the hazard, and every row must stay threadable without it.
  const minLane = sys.oncomingOn ? ONCOMING.lane + 1 : 0;
  if (gap < minLane) gap = minLane;
  if (gap >= LANES) gap = LANES - 1;
  sys.lastGapLane = gap;

  const wide = sys.rowsSpawned < 4;
  const gap2 = wide ? (gap + (Math.random() < 0.5 ? -1 : 1)) : -99;

  const candidateLanes = [];
  for (let i = 0; i < LANES; i++) {
    if (i === gap || i === gap2) continue;
    if (sys.oncomingOn && i === ONCOMING.lane) continue;   // reserved for opposing traffic
    candidateLanes.push(i);
  }
  for (let i = candidateLanes.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [candidateLanes[i], candidateLanes[j]] = [candidateLanes[j], candidateLanes[i]];
  }

  // HOW MANY CARS PER ROW. Once it was one, which was too few to weave through.
  // Then it was "density fills every lane but the guaranteed gap", which was far
  // too many: with the opposing lane live there are only three usable lanes left,
  // so a full row left exactly ONE way through, and the gap moves between rows.
  // Threading a single shifting slot at a fifth of a second per row is not
  // difficulty, it is a coin flip.
  //
  // So: ALWAYS LEAVE A SPARE. Besides the guaranteed gap there is at least one
  // more open lane, which means a row can be read and driven rather than
  // memorised — and the guaranteed gap goes back to being the IDEAL line rather
  // than the only survivable one.
  // LIGHTER (2026-12-07, the race): one car a row, sometimes two. It used to be
  // two or three — a wall to thread. With five rivals on the road the race is
  // against them; the traffic is the weave and the fuel.
  const dm = sys.densityMul || 1;
  let carsInRow = 1;
  if (!wide) carsInRow = 1 + (Math.random() < secondCarChance(dm) ? 1 : 0);
  const spare = candidateLanes.length >= 3 ? 1 : 0;
  const cap = Math.max(1, candidateLanes.length - spare);
  const lanesToFill = candidateLanes.slice(0, Math.min(carsInRow, cap));

  for (const lane of lanesToFill) {
    const skin = pickSkin(sys);
    const x = laneToX(lane);
    const jitter = (Math.random() - 0.5) * 4;
    const speed = PHYS.cruiseSpeed * (skin.speedMul + (Math.random() * 0.08 - 0.02));
    const drift = Math.random() < 0.60 ? (Math.random() < 0.5 ? -1 : 1) : 0;
    sys.list.push({
      skin, z: sys.nextRowZ + jitter, x, laneIdx: lane,
      speed, cruise: speed, passed: false, nearMissed: false, smashed: false,
      driftVx: 0, pendingDriftVx: drift * (6 + Math.random() * 5),
      signalT: drift ? 0.7 + Math.random() * 0.8 : 0,
      sigPhase: Math.random() * 560,
    });
  }

  // Occasional COIN TRAIL down the open gap lane — the ideal weaving line. The
  // gap shifts ≤1 lane/row, so successive trails form a dotted line that follows
  // the weave. Skipped during the gentle opening rows.
  if (!wide && Math.random() < RACE.coinRowChance) {
    const cx = laneToX(gap);
    const n = RACE.coinsPerTrail || 3;
    for (let i = 0; i < n; i++) {
      sys.coins.push({ x: cx, z: sys.nextRowZ - i * (sys.rowGapZ / n), got: false });
    }
  }

  // NITRO. Before the opposing lane is live it sits on the safe weaving line, so
  // the player learns what a canister is for free; afterwards most of them move
  // into the opposing lane, and the same grab becomes a genuine gamble.
  if (!wide && Math.random() < NITRO.chance) {
    const risky = sys.oncomingOn && Math.random() < NITRO.riskyLaneChance;
    sys.nitros.push({ x: laneToX(risky ? ONCOMING.lane : gap), z: sys.nextRowZ, got: false, risky });
  }

  // RAMP, on the open gap lane. Deliberately on the SAFE line rather than buried
  // in traffic: a ramp is a reward for reading the weave, not a trap, and the air
  // it buys (no collisions up there) is the payoff.
  if (!wide && sys.nextRowZ - sys.lastRampZ > JUMP.minGapZ && Math.random() < JUMP.chance) {
    sys.ramps.push({ x: laneToX(gap), z: sys.nextRowZ, used: false });
    sys.lastRampZ = sys.nextRowZ;
  }

  let mul = 1;
  if (!wide) {
    const k = sys.setPos || 0;
    if (k < n - 1) { mul = setTightAt(sys.rhythm ?? 1); sys.setPos = k + 1; }
    else { mul = breatherMul(n, sys.rhythm ?? 1); sys.setPos = 0; }
  }
  sys.nextRowZ += sys.rowGapZ * mul + (Math.random() * 6 - 3);
  sys.rowsSpawned++;
}

// One car on the opposing carriageway: same skins, negative speed, no lane AI.
function spawnOncoming(sys) {
  const skin = pickSkin(sys);
  const speed = -PHYS.cruiseSpeed * (ONCOMING.speedMul + Math.random() * 0.06);
  sys.list.push({
    skin, z: sys.nextOncomingZ, x: laneToX(ONCOMING.lane) + (Math.random() - 0.5) * 3,
    laneIdx: ONCOMING.lane, oncoming: true,
    speed, cruise: null, passed: false, nearMissed: false, smashed: false,
    driftVx: 0, pendingDriftVx: 0, signalT: 0, sigPhase: 0,
  });
  const dm = sys.densityMul || 1;
  sys.nextOncomingZ += (ONCOMING.gap + Math.random() * ONCOMING.gapJitter) / dm;
}

// Flip the opposing carriageway on, seeding it far enough out that the first car
// arrives as a visible approach rather than a materialisation.
//
// Cars already in that lane have to leave it, or the first opposing car will
// drive straight through one. Anything still out in the fog is simply moved;
// anything close enough to see pulls over under its own steam.
export function startOncoming(sys, playerZ) {
  if (sys.oncomingOn) return;
  sys.oncomingOn = true;
  sys.nextOncomingZ = playerZ + ONCOMING.spawnAhead;
  if (sys.lastGapLane <= ONCOMING.lane) sys.lastGapLane = ONCOMING.lane + 1;
  for (const c of sys.list) {
    if (c.lcDur && c.lcLane <= ONCOMING.lane) { c.lcDur = 0; c.driftVx = 0; }   // not into THAT lane now
    if (c.smashed || c.oncoming || c.x >= WITH_FLOW_MIN_X) continue;
    if (c.z > playerZ + 150) c.x = WITH_FLOW_MIN_X;
    else { c.driftVx = 11; c.pendingDriftVx = 11; c.signalT = 0; c.evadeTo = WITH_FLOW_MIN_X; }
  }
}

export function prepopulateTraffic(sys, distance = 600) {
  while (sys.nextRowZ < distance) spawnRow(sys);
}

function driftBlocked(cars, c, dir = c.driftVx > 0 ? 1 : -1) {
  const cHx = skinHalfX(c.skin), cHz = skinHalfZ(c.skin);
  for (const o of cars) {
    if (o === c || o.smashed) continue;
    if (Math.abs(o.z - c.z) >= cHz + skinHalfZ(o.skin) + 6) continue;
    const dx = (o.x - c.x) * dir;
    if (dx <= 0) continue;
    if (dx < cHx + skinHalfX(o.skin) + 8) return true;
  }
  return false;
}

// A LANE CHANGE: one lane, signalled, checked, and driven as an S-curve — out
// of the old lane, across, and settled in the new one. Civilians used to slide
// sideways at a constant rate, nose straight ahead, until they hit something or
// the barrier: in the audit they were crabbing 36% of the time they were on
// screen and off a lane centre 38% of it. A driver who signals and then thinks
// better of it (the lane is taken, or there is no lane there) just stays put.
function startLaneChange(sys, c) {
  const dir = Math.sign(c.pendingDriftVx || 0);
  if (!dir) return;
  const lane = laneOf(c.x), to = lane + dir;
  const minLane = sys.oncomingOn ? ONCOMING.lane + 1 : 0;
  if (to < minLane || to >= LANES || driftBlocked(sys.list, c, dir)) return;
  c.lcFrom = c.x; c.lcTo = laneToX(to); c.lcLane = to; c.lcDir = dir; c.lcT = 0;
  c.lcDur = Math.abs(c.lcTo - c.lcFrom) / Math.abs(c.pendingDriftVx);   // ~2-4 s, like a real one
  c.driftVx = dir * 0.01;                         // keeps the indicator going until it is done
}

export function smashCar(c, fromX = 0) {
  if (c.smashed) return;
  c.smashed = true;
  const dir = c.x >= fromX ? 1 : -1;
  c.vx = dir * (140 + Math.random() * 70);
  c.vz = -(20 + Math.random() * 25);
}

// THE TRAFFIC NOTICES YOU. A car you shave tight flinches: the driver lifts
// (its brake lamps flare — vehicles.js lights them whenever a car is under its
// cruise speed) and jinks half a lane away from you, nose first. Until now a
// civilian took a pixel-close pass with total indifference, which made the best
// move in the game feel like it happened to nobody. It only ever moves a car you
// are already alongside or past, and always AWAY from you, so it can never close
// the road ahead. Deterministic on purpose: no Math.random, so the seeded
// harness worlds play out exactly as they did.
const FLINCH_TIGHT = 0.35;     // how close a shave has to be to rattle the driver
const FLINCH_T = 0.4;          // seconds the swerve lasts
const FLINCH_VX = 24;          // peak lateral speed of it (~5 units in total)
const FLINCH_LIFT = 0.92;      // the driver comes off the throttle
export { FLINCH_T };

export function updateTraffic(sys, dt, playerZ, cbs, clearAheadDist = 0) {
  const ahead = playerZ + SPAWN_AHEAD;
  if (clearAheadDist > 0 && sys.nextRowZ < playerZ + clearAheadDist) sys.nextRowZ = playerZ + clearAheadDist;
  while (sys.nextRowZ < ahead) spawnRow(sys);
  if (sys.oncomingOn) {
    while (sys.nextOncomingZ < playerZ + ONCOMING.spawnAhead) spawnOncoming(sys);
  }

  if (clearAheadDist > 0) {
    for (const c of sys.list) {
      if (!c.smashed && c.z > playerZ + 2 && c.z < playerZ + clearAheadDist) smashCar(c, 0);
    }
  }

  // Flying over a row is not a near miss — the shave has to happen at road level.
  const playerY = cbs?.playerY ?? 0;
  const atRoadLevel = playerY < 8;
  const halfRoad = ROAD.halfWidth;
  for (const c of sys.list) {
    if (c.smashed) { c.x += c.vx * dt; c.z += c.vz * dt; continue; }
    c.z += c.speed * dt;               // negative speed = opposing traffic

    if (c.flinchT > 0) {
      c.flinchT = Math.max(0, c.flinchT - dt);
      const lim = halfRoad - 6;
      const lo = (!c.oncoming && sys.oncomingOn) ? WITH_FLOW_MIN_X : -lim;
      if (!driftBlocked(sys.list, c, c.flinchDir)) {
        c.x = Math.max(lo, Math.min(lim, c.x + c.flinchDir * FLINCH_VX * (c.flinchT / FLINCH_T) * dt));
      }
    }

    if (!c.oncoming) {
      if (c.signalT > 0) {
        c.signalT -= dt;
        if (c.signalT <= 0 && c.evadeTo == null) startLaneChange(sys, c);
      }
      if (c.lcDur) {
        // Mid-change, a car that suddenly finds the lane taken holds where it is
        // (indicator still on) until it clears.
        if (!driftBlocked(sys.list, c, c.lcDir)) {
          c.lcT = Math.min(c.lcDur, c.lcT + dt);
          const k = c.lcT / c.lcDur, e = k * k * (3 - 2 * k);
          const nx = c.lcFrom + (c.lcTo - c.lcFrom) * e;
          c.driftVx = dt > 0 ? (nx - c.x) / dt : 0;     // what vehicles.js turns the nose by
          if (Math.abs(c.driftVx) < 0.01) c.driftVx = c.lcDir * 0.01;
          c.x = nx;
          if (c.lcT >= c.lcDur) { c.lcDur = 0; c.driftVx = 0; c.laneIdx = c.lcLane; }
        }
      }
      // An evading car (cleared out of the newly-live opposing lane) drifts to a
      // set target and ignores the blocked test — nudging through is a far better
      // outcome than being stranded in the path of a head-on.
      else if (c.driftVx && c.evadeTo != null) {
        c.x += c.driftVx * dt;
        const lim = halfRoad - 6;
        const limNeg = sys.oncomingOn ? WITH_FLOW_MIN_X : -lim;
        if (c.evadeTo != null && c.x >= c.evadeTo) { c.x = c.evadeTo; c.driftVx = 0; c.evadeTo = null; }
        else if (c.x >= lim) { c.x = lim; c.driftVx = 0; }
        else if (c.x <= limNeg) { c.x = limNeg; c.driftVx = 0; }
      }
    }

    if (!c.passed && c.z < playerZ - 4) {
      c.passed = true; sys.passedCount++; cbs?.onPassed?.(c);
    }
    if (!c.nearMissed && c.passed && Math.abs(c.z - playerZ) < 18) {
      const dx = Math.abs(c.x - (cbs?.playerX ?? 0));
      if (dx < 18 && atRoadLevel) {
        c.nearMissed = true;
        // Edge-to-edge lateral clearance → tightness 0..1 (1 = a pixel-close shave).
        const clearance = Math.max(0, dx - (skinHalfX(c.skin) + PHYS.carHalfWidth));
        const tightness = Math.max(0, 1 - clearance / SCORE.precisionPx);
        if (tightness >= FLINCH_TIGHT) {
          c.flinchT = FLINCH_T;
          c.flinchDir = c.x >= (cbs?.playerX ?? 0) ? 1 : -1;
          if (!c.oncoming) c.speed *= FLINCH_LIFT;
        }
        cbs?.onNearMiss?.(tightness, c);
      }
    }
  }

  resolveTrafficSeparation(sys, dt);
  sys.list = sys.list.filter(c => c.z > playerZ - 50);
  // Drop pickups/props once used or scrolled past.
  sys.coins = sys.coins.filter(c => !c.got && c.z > playerZ - 20);
  sys.nitros = sys.nitros.filter(n => !n.got && n.z > playerZ - 20);
  sys.ramps = sys.ramps.filter(r => r.z > playerZ - 60);
}

// Grab any coins the player overlaps this frame — returns how many. Generous
// window (coins are a reward), collectible always (even mid-rampage / invuln),
// but not from mid-air: a coin on the tarmac is out of reach 15 units up.
export function checkCoinGrab(sys, box, playerY = 0) {
  if (playerY > 6) return 0;
  let got = 0;
  for (const c of sys.coins) {
    if (c.got) continue;
    if (box.x1 < c.x + 5 && box.x2 > c.x - 5 && box.z1 < c.z + 6 && box.z2 > c.z - 6) { c.got = true; got++; }
  }
  return got;
}

// Same deal for nitro canisters — returns how many were taken this frame.
export function checkNitroGrab(sys, box, playerY = 0) {
  if (playerY > 6) return 0;
  let got = 0;
  for (const n of sys.nitros) {
    if (n.got) continue;
    if (box.x1 < n.x + 6 && box.x2 > n.x - 6 && box.z1 < n.z + 7 && box.z2 > n.z - 7) { n.got = true; got++; }
  }
  return got;
}

// SLIPSTREAM. The nearest same-direction car directly ahead of the player, or
// null. This is the mechanic that turns traffic from an obstacle into fuel: heat
// pours in while you are tucked in behind someone, and faster the closer you get.
//
// The player is much quicker than any civilian car, so a draft cannot be HELD —
// you close on the bumper, hold it as long as your nerve lasts, and swerve out at
// the last moment, which hands you a near-miss on the way past. Two mechanics,
// one fluid move, and no extra button: the ideal line is now a chain rather than
// a dodge. Returns { car, closeness } with closeness 0..1 at the bumper.
export function draftTarget(sys, playerX, playerZ, playerY = 0) {
  if (playerY > 3) return null;
  let best = null, bestDz = Infinity;
  for (const c of sys.list) {
    if (c.smashed || c.oncoming) continue;
    const dz = c.z - playerZ;
    if (dz <= 1 || dz > HEAT.draftRange) continue;
    if (Math.abs(c.x - playerX) > HEAT.draftLateral) continue;
    if (dz < bestDz) { bestDz = dz; best = c; }
  }
  if (!best) return null;
  return { car: best, closeness: 1 - bestDz / HEAT.draftRange };
}

// Did the player just cross a ramp lip at road level? Returns the ramp (once).
const RAMP_HALF_X = LANE_W / 2 - 1;
export function checkRampHit(sys, box, playerY = 0) {
  if (playerY > 0.5) return null;
  for (const r of sys.ramps) {
    if (r.used) continue;
    if (box.z2 < r.z || box.z1 > r.z + 10) continue;
    if (Math.abs((box.x1 + box.x2) / 2 - r.x) > RAMP_HALF_X) continue;
    r.used = true;
    return r;
  }
  return null;
}

function resolveTrafficSeparation(sys, dt) {
  const cars = sys.list;
  cars.sort((a, b) => a.z - b.z);
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    // Opposing traffic has its own empty lane — it neither follows nor is followed.
    if (c.smashed || c.oncoming) continue;
    let leader = null, gap = 0, minGap = 0;
    for (let j = i + 1; j < cars.length; j++) {
      const o = cars[j];
      if (o.smashed || o.oncoming) continue;
      const dz = o.z - c.z;
      if (dz > 45) break;
      const latClear = skinHalfX(c.skin) + skinHalfX(o.skin) + 1.5;
      if (Math.abs(o.x - c.x) >= latClear) continue;
      leader = o; gap = dz;
      minGap = (skinHalfZ(c.skin) + skinHalfZ(o.skin)) * 0.95;
      break;
    }
    const followGap = minGap + 10;
    if (leader && gap < followGap) {
      if (c.speed > leader.speed) {
        const urgency = Math.min(1, (followGap - gap) / 10);
        c.speed += (leader.speed - c.speed) * Math.min(1, dt * (2 + 8 * urgency));
      }
      if (gap < minGap) {
        if (c.speed > leader.speed) c.speed = leader.speed;
        c.z -= Math.min(minGap - gap, 18 * dt);
      }
    } else if (c.cruise != null && c.speed < c.cruise) {
      c.speed = Math.min(c.cruise, c.speed + 6 * dt);
    }
  }
}

// Player-vs-traffic — evasion-friendly: collidable size 8% smaller than the
// model, snug box factors (esp. longitudinal 0.34) so clipping a corner reads as
// a great dodge, not a cheap death. Ported verbatim; airborne cars pass under.
const HIT_SCALE = 0.92;
export function checkTrafficHit(sys, box, playerY = 0) {
  if (playerY > 3) return null;
  for (const c of sys.list) {
    if (c.smashed) continue;
    const hx = skinHalfX(c.skin) * HIT_SCALE, hz = skinHalfZ(c.skin) * HIT_SCALE;
    const x1 = c.x - hx * 0.70, x2 = c.x + hx * 0.70;
    const z1 = c.z - hz * 0.34, z2 = c.z + hz * 0.34;
    if (box.x1 < x2 && box.x2 > x1 && box.z1 < z2 && box.z2 > z1) return c;
  }
  return null;
}
