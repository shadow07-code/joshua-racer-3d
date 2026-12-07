// THE RACE, headless — `node tools/racetest.mjs [worlds]`.
//
// Since 2026-12-07 the game is a race against five rivals, and the one balance
// question that matters is: does how you drive decide where you finish? A
// driver who never takes a risk should watch the pack leave; a competent one
// should be in the fight for the podium; a great one should win. This runs the
// same bots heattest uses (now able to see the rivals) through whole races over
// seeded worlds, mirroring main.js stepRace, and reports where they finish.
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const imp = (p) => import(pathToFileURL(join(SRC, p)).href);

const { PHYS, HEAT, CHAIN, SLINGSHOT, SCORE, RACE, RIVALS, ROAD } = await imp("config.js");
const ST = await imp("stages.js");
const H = await imp("heat.js");
const { makePlayer, updatePlayer, playerBox } = await imp("entities/player.js");
const T = await imp("entities/traffic.js");
const R = await imp("entities/rivals.js");

const DT = 1 / 60;
const N = +(process.argv[2] || process.env.NSEED || 63);
// Tuning overrides for sweeps: `node tools/racetest.mjs 63 drainBase=0.02 pace=0.97`
// (HEAT.* by name; `pace` scales every rival's pace).
for (const kv of process.argv.slice(3)) {
  const [k, v] = kv.split("=");
  if (k === "pace") RIVALS.cars.forEach((c) => { c.pace *= +v; });
  else if (k in HEAT) HEAT[k] = +v;
  else if (k in RIVALS) RIVALS[k] = +v;
}
const line = (s) => console.log(s);
const _rnd = Math.random;
const seed = (s) => { let a = s >>> 0; Math.random = () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const median = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[(a.length - 1) >> 1] : 0; };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const LANE_W = (ROAD.halfWidth * 2) / ROAD.laneCount;

// ── Bots (heattest's, reading traffic AND rivals as cars on the road) ──
// Holds the middle of its lane and never goes near anything on purpose. (Left on
// the grid's lane line it would farm a near miss off every car in BOTH lanes —
// a real tactic, but a risk-free one only until a car changes lane into you.)
const coward = (road, p) => {
  const lc = Math.round((p.x + ROAD.halfWidth - LANE_W / 2) / LANE_W) * LANE_W - ROAD.halfWidth + LANE_W / 2;
  return Math.abs(lc - p.x) < 1.2 ? 0 : Math.sign(lc - p.x);
};
function novice(road, p) {
  let threat = null, best = Infinity;
  for (const c of road.list) {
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
function racer(road, p) {
  let target = null, bestDz = Infinity;
  for (const c of road.list) {
    if (c.smashed) continue;
    const dz = c.z - p.z;
    if (dz > 5 && dz < 140 && dz < bestDz) { bestDz = dz; target = c; }
  }
  if (!target) return 0;
  const dz = target.z - p.z, dx = target.x - p.x;
  if (dz > 15) return Math.abs(dx) < 1.5 ? 0 : Math.sign(dx);
  return dx >= 0 ? -1 : 1;
}
function expert(road, p) {
  let target = null, bestDz = Infinity;
  for (const c of road.list) {
    if (c.smashed) continue;
    const dz = c.z - p.z;
    if (dz > 5 && dz < 140 && dz < bestDz) { bestDz = dz; target = c; }
  }
  if (!target) return 0;
  const lim = ROAD.halfWidth - 8;
  const blocked = (x) => {
    if (Math.abs(x) > lim) return true;
    for (const c of road.list) {
      if (c.smashed || c === target) continue;
      const dz = c.z - p.z;
      if (dz > -12 && dz < 60 && Math.abs(c.x - x) < 13) return true;
    }
    return false;
  };
  const dz = target.z - p.z, dx = target.x - p.x;
  if (dz > 22) { if (blocked(target.x)) return 0; return Math.abs(dx) < 1.5 ? 0 : Math.sign(dx); }
  const L = target.x - 16, Rx = target.x + 16;
  const side = !blocked(Rx) ? Rx : !blocked(L) ? L : (Math.abs(Rx) < Math.abs(L) ? Rx : L);
  const e = side - p.x;
  return Math.abs(e) < 1.5 ? 0 : Math.sign(e);
}

// PRO — a careful, skilled driver: the model of a good human. It reads the road
// the way the rivals do (how far each nearby lane is clear), tucks in behind a
// rival to tow when there is a clean lane to pass in, and passes everything at a
// shaving distance (~15 units off its centre) rather than a full lane away.
function pro(road, p) {
  const st = p._pro || (p._pro = { car: null, x: 0 });
  const lim = ROAD.halfWidth - 8;
  const go = (x) => { const e = x - p.x; return Math.abs(e) < 1.2 ? 0 : Math.sign(e); };
  const near = (x, dzLo, dzHi, skip) => {
    for (const c of road.list) {
      if (c.smashed || c === skip) continue;
      const dz = c.z - p.z;
      if (dz > dzLo && dz < dzHi && Math.abs(c.x - x) < (c.skin.w / 2) + 8.5) return true;
    }
    return false;
  };
  // Finish a pass once committed: hold the shaving line until the car is behind.
  if (st.car && (st.car.smashed || st.car.z < p.z - 10)) st.car = null;
  if (st.car) {
    if (near(st.x, -6, 40, st.car)) st.car = null;      // the line closed: rethink
    else return go(st.x);
  }
  let ahead = null, bestDz = Infinity;
  for (const c of road.list) {
    if (c.smashed) continue;
    const dz = c.z - p.z;
    if (dz > 4 && dz < 170 && Math.abs(c.x - p.x) < (c.skin.w / 2) + 9 && dz < bestDz) { bestDz = dz; ahead = c; }
  }
  // A rival up the road with a clear run to it: get in its tow.
  if (!ahead || ahead.rival) {
    let tow = null, tz = Infinity;
    for (const c of road.list) {
      if (!c.rival) continue;
      const dz = c.z - p.z;
      if (dz > 20 && dz < 160 && dz < tz && Math.abs(c.x) < lim && !near(c.x, -10, dz - 12, c)) { tz = dz; tow = c; }
    }
    if (tow) {
      if (tz > 34) return go(tow.x);                   // line up and close in
      ahead = tow; bestDz = tz;                        // ...then slingshot past
    }
  }
  if (!ahead) return go(Math.round((p.x + ROAD.halfWidth - LANE_W / 2) / LANE_W) * LANE_W - ROAD.halfWidth + LANE_W / 2);
  if (bestDz > 46) return 0;                           // not yet: hold the line
  const sides = [ahead.x + 15, ahead.x - 15].filter((x) => Math.abs(x) < lim && !near(x, -14, 70, ahead));
  if (!sides.length) return 0;
  sides.sort((a, b) => Math.abs(a - p.x) - Math.abs(b - p.x));
  st.car = ahead; st.x = sides[0];
  return go(st.x);
}

// ── One race, mirroring main.js stepRace ──
export function runRace(policy) {
  const sys = T.makeTrafficSystem();
  sys.nextRowZ = RIVALS.firstRowZ;
  T.prepopulateTraffic(sys, 600);
  const rivals = R.makeRivals();
  const p = makePlayer();
  p.x = RIVALS.playerGrid[0]; p.z = RIVALS.playerGrid[1];
  const h = H.makeHeat();
  const road = { list: [], oncomingOn: false };
  let t = 0, crashes = 0, shaves = 0, overtakes = 0, rivalCrashes = 0, heatSum = 0, frames = 0, contacts = 0, overdrives = 0;
  let chain = 0, chainTimer = 0, stageIdx = 1, place = 6, draftStreak = 0;
  let draftCar = null, draftHeldFor = 0, draftSince = 1e9;
  const chainMul = () => 1 + Math.min(chain, CHAIN.cap) * CHAIN.step;
  const link = () => { chain++; chainTimer = CHAIN.window; };
  const passes = [], hits = [];
  const shave = (tight, c) => {
    shaves++;
    const slung = !!c && c === draftCar && draftHeldFor >= SLINGSHOT.minDraft && draftSince <= SLINGSHOT.window;
    if (slung) draftCar = null;
    if (!h.overdrive) H.addHeat(h, (HEAT.nearMiss + HEAT.nearMissTight * tight) * (slung ? SLINGSHOT.heatMul : 1) * chainMul());
    link();
  };
  while (!p.finished && t < 400) {
    const idx = ST.sectorIndexAt(p.z);
    if (idx !== stageIdx) { stageIdx = idx; H.addHeat(h, HEAT.sectorBonus); }
    const sector = ST.sectorAt(idx);
    road.list = sys.list.concat(rivals);
    const steer = policy(road, p);
    p.throttle01 = H.heatSpeed01(h);
    updatePlayer(p, DT, { steer }, {});
    sys.densityMul = H.heatDensity(h) * sector.density;
    sys.setLen = sector.set; sys.rhythm = h.v; sys.heavyShare = sector.heavy;
    sys.rowGapZ = (T.SPAWN_ROW_GAP / sys.densityMul) * (1 + RACE.densityWaveAmp * Math.sin(t * (2 * Math.PI / RACE.densityWavePeriod)));
    T.updateTraffic(sys, DT, p.z, { playerX: p.x, playerY: p.y, onPassed: () => {}, onNearMiss: (tight, c) => shave(tight, c) });
    R.updateRivals(rivals, DT, { traffic: sys, player: p, raceT: t, length: RIVALS.length, mode: "race", onCrash: () => rivalCrashes++ });
    for (const e of R.rivalPasses(rivals, p, SCORE.precisionPx, passes)) {
      if (e.dir > 0 && e.tightness > 0 && !p.airborne) shave(e.tightness, e.rival);
    }
    contacts += R.resolveContacts(rivals, p, h.overdrive, hits).length;
    // Slipstream: the stronger of a civilian's tow and a rival's.
    const dT = T.draftTarget(sys, p.x, p.z, p.y);
    const dR = R.rivalDraft(rivals, p.x, p.z, p.y, HEAT.draftRange, HEAT.draftLateral);
    const d = !dT ? dR : !dR ? dT : dR.closeness > dT.closeness ? dR : dT;
    draftSince += DT;
    if (d) { draftStreak += DT; draftCar = d.car; if (!h.overdrive) H.addHeat(h, HEAT.draftRate * d.closeness * DT); }
    else if (draftStreak > 0) { if (draftStreak > CHAIN.draftMin) link(); draftHeldFor = draftStreak; draftSince = 0; draftStreak = 0; }
    if (chainTimer > 0) { chainTimer -= DT; if (chainTimer <= 0) chain = 0; }
    if (h.overdrive) {
      let hit, guard = 0;
      while ((hit = T.checkTrafficHit(sys, playerBox(p), p.y)) && guard++ < 8) { T.smashCar(hit, p.x); link(); H.addHeat(h, HEAT.smash); }
    } else if (p.invuln <= 0) {
      const hit = T.checkTrafficHit(sys, playerBox(p), p.y);
      if (hit) {
        T.smashCar(hit, p.x); crashes++;
        p.speed = Math.max(PHYS.startSpeed * 0.5, p.speed * 0.5); p.invuln = 1.4;
        H.addHeat(h, -HEAT.crash); chain = 0; chainTimer = 0;
      }
    }
    const now = R.placeOf(rivals, p);
    if (now < place) { overtakes += place - now; H.addHeat(h, RIVALS.overtakeHeat * (place - now)); }
    place = now;
    const ev = {};
    H.updateHeat(h, DT, ev, 0, true);
    if (ev.overdriveStart) overdrives++;
    heatSum += h.v; frames++;
    t += DT;
    if (p.z >= RIVALS.length) { p.finished = true; p.finishT = t - (p.z - RIVALS.length) / Math.max(1, p.speed); }
  }
  const finalPlace = R.placeOf(rivals, p);
  // Let the rest of the field finish so the winner's time is known.
  let t2 = t;
  while (rivals.some((r) => !r.finished) && t2 < t + 120) {
    R.updateRivals(rivals, DT, { traffic: sys, player: null, raceT: t2, length: RIVALS.length, mode: "race" });
    T.updateTraffic(sys, DT, Math.min(...rivals.map((r) => r.z)), { playerX: 9999, playerY: 0 });
    t2 += DT;
  }
  const winner = Math.min(p.finishT || 1e9, ...rivals.map((r) => r.finishT || 1e9));
  return { place: finalPlace, time: p.finishT || t, gap: (p.finishT || t) - winner, crashes, shaves, overtakes,
    rivalCrashes, contacts, overdrives, avgHeat: heatSum / Math.max(1, frames), winner, rivalTimes: rivals.map((r) => r.finishT) };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  line(`THE RACE — ${N} seeded worlds, ${RIVALS.length} m, ${RIVALS.cars.length} rivals (median unless stated)`);
  line("   bot       places P1..P6                 median  time    gap     crashes shaves overtakes heat  overdrives rival-crashes");
  const fmt = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
  const summary = {};
  for (const [name, pol] of [["NOVICE", novice], ["RACER", racer], ["EXPERT", expert], ["PRO", pro]]) {
    const runs = [];
    for (let s = 1; s <= N; s++) { seed(s); runs.push(runRace(pol)); Math.random = _rnd; }
    const dist = [1, 2, 3, 4, 5, 6].map((k) => runs.filter((r) => r.place === k).length);
    summary[name] = { median: median(runs.map((r) => r.place)), mean: mean(runs.map((r) => r.place)) };
    line(`   ${name.padEnd(8)}  ${dist.map((n) => String(n).padStart(3)).join(" ")}   P${median(runs.map((r) => r.place))} (${mean(runs.map((r) => r.place)).toFixed(1)})  ` +
      `${fmt(median(runs.map((r) => r.time)))}  ${("+" + median(runs.map((r) => r.gap)).toFixed(1) + "s").padStart(7)}  ` +
      `${String(median(runs.map((r) => r.crashes))).padStart(4)}   ${String(median(runs.map((r) => r.shaves))).padStart(5)}  ${String(median(runs.map((r) => r.overtakes))).padStart(6)}    ` +
      `${(median(runs.map((r) => r.avgHeat)) * 100).toFixed(0).padStart(3)}%  ${String(median(runs.map((r) => r.overdrives))).padStart(5)}      ${mean(runs.map((r) => r.rivalCrashes)).toFixed(1)}`);
    if (name === "EXPERT") {
      const rt = runs.flatMap((r) => r.rivalTimes);
      line(`   rivals: winner's time ${fmt(median(runs.map((r) => r.winner)))}, every rival finished in ${rt.filter((x) => x > 0).length}/${rt.length} cases`);
    }
  }
  // The checks: does driving decide the result?
  const ok = (b) => (b ? "✔" : "✘");
  const best = Math.min(summary.EXPERT.mean, summary.PRO.mean);
  line(`\n   ${ok(summary.NOVICE.mean >= 4.5)} never looking for a risk loses (NOVICE mean P${summary.NOVICE.mean.toFixed(1)}, want >= 4.5)`);
  line(`   ${ok(summary.NOVICE.mean > best + 1)} better driving finishes higher (NOVICE P${summary.NOVICE.mean.toFixed(1)} vs best skilled P${best.toFixed(1)}; RACER P${summary.RACER.mean.toFixed(1)} crashes too much to count)`);
  line(`   ${ok(best <= 3.6)} a skilled driver is in the podium fight (best of EXPERT/PRO mean P${best.toFixed(1)}, want <= 3.6)`);
}
