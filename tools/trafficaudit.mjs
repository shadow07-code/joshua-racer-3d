// What does the traffic LOOK like it is doing? — `node tools/trafficaudit.mjs`
//
// densitytest asks whether the road can be driven and heattest whether the
// economy works. Neither asks the questions a player answers in the first ten
// seconds without being able to say why: do cars appear out of thin air, do they
// drive like drivers, and does my car pass through theirs? Each of those is a
// number, measured here over the same seeded worlds and bots as heattest.
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const imp = (p) => import(pathToFileURL(join(SRC, p)).href);

const { PHYS, ROAD, HEAT, CAMERA, FOG, TRAFFIC_FADE, RACE } = await imp("config.js");
const ST = await imp("stages.js");
const H = await imp("heat.js");
const { makePlayer, updatePlayer, playerBox } = await imp("entities/player.js");
const T = await imp("entities/traffic.js");

const DT = 1 / 60;
const line = (s) => console.log(s);
const LANE_W = (ROAD.halfWidth * 2) / ROAD.laneCount;
const laneCentre = (x) => -ROAD.halfWidth + LANE_W * (Math.floor((x + ROAD.halfWidth) / LANE_W) + 0.5);
const _rnd = Math.random;
const seed = (s) => { let a = s >>> 0; Math.random = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const median = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[(a.length - 1) >> 1] : 0; };
const pct = (xs, q) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : 0; };

// The player's MODEL (render3d/models.js: ~9.9 wide with the pods, ~18.2 long) and
// a traffic car's model (its skin, w × h, drawn at 0.85) — what the eye sees
// touching. render3d/vehicles.js nudges a touching car out by up to MAX_NUDGE.
const CAR_VIS_X = 4.95, CAR_VIS_Z = 9.1, VIS_SCALE = 0.85, MAX_NUDGE_X = 4, MAX_NUDGE_Z = 10;

// The EXPERT from heattest: plays the line, looks before it swerves.
function expert(sys, p) {
  let target = null, bestDz = Infinity;
  for (const c of sys.list) {
    if (c.smashed || c.oncoming) continue;
    const dz = c.z - p.z;
    if (dz > 5 && dz < 140 && dz < bestDz) { bestDz = dz; target = c; }
  }
  if (!target) return 0;
  const lim = ROAD.halfWidth - 8;
  const blocked = (x) => {
    if (Math.abs(x) > lim) return true;
    if (sys.oncomingOn && x < -ROAD.halfWidth + LANE_W + 2) return true;
    for (const c of sys.list) {
      if (c.smashed || c === target) continue;
      const dz = c.z - p.z;
      if (dz > -12 && dz < 60 && Math.abs(c.x - x) < 13) return true;
    }
    return false;
  };
  const dz = target.z - p.z, dx = target.x - p.x;
  if (dz > 22) { if (blocked(target.x)) return 0; return Math.abs(dx) < 1.5 ? 0 : Math.sign(dx); }
  const L = target.x - 16, R = target.x + 16;
  const side = !blocked(R) ? R : !blocked(L) ? L : (Math.abs(R) < Math.abs(L) ? R : L);
  const e = side - p.x;
  return Math.abs(e) < 1.5 ? 0 : Math.sign(e);
}
// The NOVICE: dodges whatever is in its lane.
function novice(sys, p) {
  let threat = null, best = Infinity;
  for (const c of sys.list) {
    if (c.smashed) continue;
    const dz = c.z - p.z;
    if (dz > 0 && dz < 90 && Math.abs(c.x - p.x) < 14 && dz < best) { best = dz; threat = c; }
  }
  if (!threat) return 0;
  const lim = ROAD.halfWidth - 10;
  if (p.x > lim) return -1;
  if (p.x < -lim) return 1;
  return threat.x >= p.x ? -1 : 1;
}

function audit(policy, seconds) {
  const sys = T.makeTrafficSystem(); T.prepopulateTraffic(sys, 500);
  const p = makePlayer(); const h = H.makeHeat();
  const seen = new Set(), born = [], rows = new Map(), rowSpread = [], arrivals = [];
  let t = 0, carT = 0, straddleT = 0, crabT = 0, crabYaw = 0;
  let ghostFrames = 0, ghostEps = 0, inGhost = false, ghostDepth = [], depthNow = 0, crashes = 0, residualFrames = 0;
  for (const c of sys.list) seen.add(c);
  while (t < seconds && !h.dead) {
    p.throttle01 = H.heatSpeed01(h);
    updatePlayer(p, DT, { steer: policy(sys, p) }, {});
    const sector = ST.sectorAt(ST.sectorIndexAt(p.z));
    // Mirrors main.js stepRace (see heattest trafficStep).
    if (sector.oncoming && !sys.oncomingOn) T.startOncoming(sys, p.z);
    sys.densityMul = H.heatDensity(h) * sector.density;
    sys.setLen = sector.set ?? sys.setLen;
    sys.rhythm = h.v;
    sys.heavyShare = sector.heavy ?? sys.heavyShare;
    sys.rowGapZ = (T.SPAWN_ROW_GAP / sys.densityMul) * (1 + RACE.densityWaveAmp * Math.sin(t * (2 * Math.PI / RACE.densityWavePeriod)));
    T.updateTraffic(sys, DT, p.z, { playerX: p.x, playerY: p.y, onPassed: () => {},
      onNearMiss: (tight) => { if (!h.overdrive) H.addHeat(h, HEAT.nearMiss + HEAT.nearMissTight * tight); } });
    const d = T.draftTarget(sys, p.x, p.z, p.y);
    if (d && !h.overdrive) H.addHeat(h, HEAT.draftRate * d.closeness * DT);
    // Births: where each car first exists, relative to the player; cars born on the
    // same frame are one ROW.
    let batch = null;
    for (const c of sys.list) {
      if (seen.has(c)) continue;
      seen.add(c);
      if (c.oncoming) continue;
      born.push(c.z - p.z);
      if (!batch) { batch = { cars: [], done: false, arrived: false }; rows.set(t, batch); }
      batch.cars.push(c);
    }
    // RHYTHM: when each row reaches the player (its first car passed).
    for (const [, r] of rows) {
      if (!r.arrived && r.cars.some((c) => c.passed)) { r.arrived = true; arrivals.push(t); }
    }
    // A row's z-spread at the moment the player reaches it (row 60 units ahead).
    for (const [k, r] of rows) {
      if (r.done) continue;
      const live = r.cars.filter((c) => !c.smashed);
      if (live.length < 2) { r.done = true; continue; }
      const mz = live.reduce((s, c) => s + c.z, 0) / live.length;
      if (mz - p.z < 60) {
        r.done = true;
        rowSpread.push(Math.max(...live.map((c) => c.z)) - Math.min(...live.map((c) => c.z)));
      }
    }
    // How civilians move sideways, for cars the player can actually see.
    for (const c of sys.list) {
      if (c.smashed || c.oncoming) continue;
      const dz = c.z - p.z;
      if (dz < -20 || dz > 250) continue;
      carT += DT;
      if (Math.abs(c.x - laneCentre(c.x)) > 3) straddleT += DT;
      // Moving sideways with the nose straight (the pre-2026-11 slide). A lane
      // change (c.lcDur) turns the nose — render3d/vehicles.js — so it is not a crab.
      if (c.driftVx && !c.lcDur && Math.abs(c.driftVx) > 0.5) crabT += DT;
    }
    // GHOSTING: the two MODELS overlap, but the collision box says no contact.
    let ghost = false, depth = 0, residual = false;
    if (!h.overdrive && p.invuln <= 0 && !p.airborne && !T.checkTrafficHit(sys, playerBox(p), p.y)) {
      for (const c of sys.list) {
        if (c.smashed) continue;
        const hx = VIS_SCALE * c.skin.w / 2, hz = VIS_SCALE * c.skin.h / 2;
        const ox = CAR_VIS_X + hx - Math.abs(c.x - p.x);
        const oz = CAR_VIS_Z + hz - Math.abs(c.z - p.z);
        // The shortest way out (as vehicles.js resolves it).
        if (ox > 0 && oz > 0) {
          ghost = true;
          const side = ox / (CAR_VIS_X + hx) < oz / (CAR_VIS_Z + hz);
          depth = Math.max(depth, side ? ox : oz);
          if ((side ? ox - MAX_NUDGE_X : oz - MAX_NUDGE_Z) > 0) residual = true;
        }
      }
    }
    if (ghost) { ghostFrames++; if (residual) residualFrames++; depthNow = Math.max(depthNow, depth); if (!inGhost) ghostEps++; }
    else if (inGhost) { ghostDepth.push(depthNow); depthNow = 0; }
    inGhost = ghost;
    // Crashes, as heattest bills them.
    if (!h.overdrive && p.invuln <= 0) {
      const hit = T.checkTrafficHit(sys, playerBox(p), p.y);
      if (hit) { T.smashCar(hit, p.x); crashes++; p.speed = Math.max(PHYS.startSpeed * 0.5, p.speed * 0.5); p.invuln = 1.4; H.addHeat(h, -HEAT.crash); }
    }
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - DT);
    H.updateHeat(h, DT, {}, sector.floor || 0, true);   // a race: no flameout
    t += DT;
  }
  const min = t / 60;
  return { t, born, rowSpread, straddle: straddleT / carT, crab: crabT / carT,
    spawnsPerMin: born.length / min, ghostPerMin: ghostEps / min, ghostSecPerMin: ghostFrames * DT / min,
    ghostDepth: median(ghostDepth), residualSecPerMin: residualFrames * DT / min, crashesPerMin: crashes / min,
    beats: arrivals.slice(1).map((a, i) => a - arrivals[i]).filter((g) => g > 0.25) };
}

// Fog: three.js FogExp2 shows an object at exp(-(density × distance)²) of full strength.
const vis = (dist, night = 0) => Math.exp(-Math.pow(FOG.density * (1 + 0.3 * night) * dist, 2));
const chaseDist = (sp01) => CAMERA.back + CAMERA.backAtSpeed * sp01 + (sp01 * PHYS.maxSpeed) / CAMERA.posDampK;

line("TRAFFIC AUDIT — median of 7 seeded worlds, 120s");
for (const [name, pol] of [["NOVICE", novice], ["EXPERT", expert]]) {
  const runs = [1, 2, 3, 4, 5, 6, 7].map((s) => { seed(s); const r = audit(pol, 120); Math.random = _rnd; return r; });
  const born = runs.flatMap((r) => r.born), spread = runs.flatMap((r) => r.rowSpread);
  const bornMed = median(born), cam = chaseDist(0.9);
  line(`\n${name}  (lived ${median(runs.map((r) => r.t)).toFixed(0)}s, crashes ${median(runs.map((r) => r.crashesPerMin)).toFixed(1)}/min)`);
  // render3d/vehicles.js fades a car up from the fog colour over TRAFFIC_FADE.span from its birth.
  const fadeAt = (dz) => { const k = Math.max(0, Math.min(1, (dz - (T.SPAWN_AHEAD - TRAFFIC_FADE.span)) / TRAFFIC_FADE.span)); return k * k * (3 - 2 * k); };
  const seenAt = (dz, night) => vis(dz + cam, night) * (1 - fadeAt(dz));
  line(`   POP-IN       cars appear ${bornMed.toFixed(0)} u ahead (p10 ${pct(born, 0.1).toFixed(0)}) = ${(bornMed + cam).toFixed(0)} u from the lens → ` +
       `${(seenAt(bornMed, 0) * 100).toFixed(0)}% visible at dusk, ${(seenAt(bornMed, 1) * 100).toFixed(0)}% at night  (want < 15%)`);
  line(`   ROWS         z-spread of a row when you reach it: median ${median(spread).toFixed(0)} u, p25 ${pct(spread, 0.25).toFixed(0)} u ` +
       `(a car is 14-22 long: < ~20 reads as a rank abreast)`);
  line(`   LANES        civilians off a lane centre ${(median(runs.map((r) => r.straddle)) * 100).toFixed(0)}% of the time, ` +
       `crabbing (sideways, nose straight) ${(median(runs.map((r) => r.crab)) * 100).toFixed(0)}% of the time`);
  line(`   TOUCHES      models touch with no crash ${median(runs.map((r) => r.ghostPerMin)).toFixed(1)}×/min, ` +
       `${median(runs.map((r) => r.ghostSecPerMin)).toFixed(2)} s/min, median depth ${median(runs.map((r) => r.ghostDepth)).toFixed(1)} u — ` +
       `left overlapping after the nudge: ${median(runs.map((r) => r.residualSecPerMin)).toFixed(2)} s/min`);
  line(`   CHURN        ${median(runs.map((r) => r.spawnsPerMin)).toFixed(0)} cars built + thrown away per minute`);
  // RHYTHM: seconds between rows reaching you. A metronome has a tiny spread;
  // sets + breathers show as a long tail (breathers) over a tight body (sets).
  const beats = runs.flatMap((r) => r.beats), bm = median(beats);
  const mean = beats.reduce((a, b) => a + b, 0) / Math.max(1, beats.length);
  const sd = Math.sqrt(beats.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, beats.length));
  line(`   RHYTHM       a row every ${bm.toFixed(2)} s (p10 ${pct(beats, 0.1).toFixed(2)}, p90 ${pct(beats, 0.9).toFixed(2)}), ` +
       `spread ${(sd / mean * 100).toFixed(0)}%, breathers (≥1.35× the median) ${(beats.filter((b) => b >= 1.35 * bm).length / Math.max(1, beats.length) * 100).toFixed(0)}% of gaps`);
}
