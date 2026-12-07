// RIVALS — five AI cars racing you to the finish line.
//
// Pure (x, z) sim like the rest of the game: no Three.js, no DOM, so
// tools/racetest.mjs can run whole races headless. render3d/rivals3d.js draws
// them; main.js wires them to the player (slipstream, shaves, contact, places).
//
// A rival is a simple, honest driver: it holds a target pace (its personality),
// looks ahead along its lane, and when something slower is in the way it either
// changes lane — only into a lane that is clear alongside AND ahead — or, boxed
// in, it lifts and follows. That is exactly when you get past it. Lower-skill
// rivals look less far ahead and have moments of inattention, so now and then
// one rear-ends a truck in front of you: the race has incidents, not scripts.
import { PHYS, ROAD, RIVALS } from "../config.js";
import { checkTrafficHit, smashCar } from "./traffic.js";

const LANES = ROAD.laneCount;
const LANE_W = (ROAD.halfWidth * 2) / LANES;
const laneX = (i) => -ROAD.halfWidth + LANE_W * (i + 0.5);
const laneOf = (x) => Math.max(0, Math.min(LANES - 1, Math.floor((x + ROAD.halfWidth) / LANE_W)));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// The rivals drive the player's car, so they share its drawn size: ±4.95 wide,
// ±9.1 long (render3d/models.js). Traffic is drawn at 0.85 of its skin.
export const RIVAL_HX = 4.95, RIVAL_HZ = 9.1;
export const RIVAL_SKIN = { shape: "rival", w: RIVAL_HX * 2, h: RIVAL_HZ * 2 };
const X_LIM = ROAD.halfWidth - 7;

export function makeRivals() {
  return RIVALS.cars.map((c, i) => ({
    id: i, name: c.name, color: c.color, pace: c.pace, skill: c.skill,
    skin: RIVAL_SKIN, rival: true,
    x: c.grid[0], z: c.grid[1], vx: 0, speed: PHYS.startSpeed, targetX: c.grid[0],
    crashT: 0, lapseT: 0, contactT: 0,
    finished: false, finishT: 0,
    ahead: true,              // which side of the player it was last frame (pass detection)
  }));
}

// Put the field back on the grid for a fresh race.
export function resetRivals(rivals) {
  RIVALS.cars.forEach((c, i) => {
    Object.assign(rivals[i], {
      x: c.grid[0], z: c.grid[1], vx: 0, speed: PHYS.startSpeed, targetX: c.grid[0],
      crashT: 0, lapseT: 0, contactT: 0, finished: false, finishT: 0, ahead: true,
    });
  });
}

// Everything a rival has to drive around: civilians, the other rivals, you.
function obstaclesFor(r, ctx, out) {
  out.length = 0;
  for (const c of ctx.traffic.list) {
    if (c.smashed || c.oncoming) continue;
    out.push({ x: c.x, z: c.z, speed: c.speed, hx: (c.skin.w / 2) * 0.85, hz: (c.skin.h / 2) * 0.85 });
  }
  for (const o of ctx.rivals) {
    if (o !== r) out.push({ x: o.x, z: o.z, speed: o.speed, hx: RIVAL_HX, hz: RIVAL_HZ });
  }
  if (ctx.player) out.push({ x: ctx.player.x, z: ctx.player.z, speed: ctx.player.speed, hx: RIVAL_HX, hz: RIVAL_HZ });
  return out;
}

// How far down lane-x the road is clear of anything, from alongside out to
// `range` (Infinity = clear); -1 if something is RIGHT BESIDE us in that lane,
// which rules the move out however clear it is further on.
function clearRun(r, x, range, obs) {
  let best = Infinity;
  for (const o of obs) {
    if (Math.abs(o.x - x) >= o.hx + RIVAL_HX + 2.5) continue;
    const dz = o.z - r.z;
    if (dz < -(o.hz + RIVAL_HZ) || dz > range) continue;
    if (dz < o.hz + RIVAL_HZ + 4) return -1;          // alongside, or about to be
    best = Math.min(best, dz);
  }
  return best;
}

const _obs = [];

// One step for the whole field. ctx:
//   traffic, player, raceT, length (finish line z), mode ("race" | "attract"),
//   paceSpeed (attract only: the speed the field cruises at),
//   onCrash(rival, car) — a rival hit traffic; onFinish(rival).
export function updateRivals(rivals, dt, ctx) {
  ctx.rivals = rivals;
  const attract = ctx.mode === "attract";
  for (const r of rivals) {
    // ── Pace ── a personality, nudged (not leashed) toward the player.
    let target;
    const dz = r.z - (ctx.player ? ctx.player.z : r.z);
    if (attract) {
      target = ctx.paceSpeed * (0.96 + 0.1 * r.pace) * (1 - 0.25 * clamp(dz / 160, -1, 1));
    } else {
      target = PHYS.maxSpeed * r.pace;
      const over = Math.abs(dz) - RIVALS.bandFrom;
      if (over > 0 && !r.finished) target *= 1 - Math.sign(dz) * RIVALS.band * Math.min(1, over / RIVALS.bandSpan);
    }

    // ── Look ahead ── lower skill sees less far, and now and then not at all.
    if (r.lapseT > 0) r.lapseT -= dt;
    else if (Math.random() < RIVALS.lapse * (1 - r.skill) * dt) r.lapseT = 0.35;
    const look = r.lapseT > 0 ? RIVALS.lookBase
      : RIVALS.lookBase + r.speed * RIVALS.lookS * (0.6 + 0.4 * r.skill);
    const obs = obstaclesFor(r, ctx, _obs);
    const here = clearRun(r, r.x, look, obs);
    if (here !== Infinity) {
      // Something in the way: the best of this lane and its neighbours.
      const li = laneOf(r.x);
      let bestX = null, bestRun = here === -1 ? 0 : here;
      for (const d of [-1, 1]) {
        const ln = li + d;
        if (ln < 0 || ln >= LANES) continue;
        const lx = laneX(ln);
        const run = clearRun(r, lx, look * 1.5, obs);
        // A move has to be worth it: clearly more road, and not into a side-by-side.
        if (run > bestRun * 1.25 + 8 || (run === Infinity && bestRun !== Infinity)) {
          if (bestX === null || run > bestRun || (run === bestRun && Math.abs(lx) < Math.abs(bestX))) { bestX = lx; bestRun = run; }
        }
      }
      if (bestX !== null) r.targetX = bestX;
      // Boxed in (nowhere better to go, or the move will not be made in time):
      // lift and follow — the moment a player gets past.
      const lead = here === -1 ? 0 : here;
      if (bestX === null && lead < 26 + r.speed * 0.45) {
        let slowest = Infinity;
        for (const o of obs) {
          const oz = o.z - r.z;
          if (oz > 0 && oz <= lead + 1 && Math.abs(o.x - r.x) < o.hx + RIVAL_HX + 2.5) slowest = Math.min(slowest, o.speed);
        }
        if (slowest < Infinity) target = Math.min(target, Math.max(0, slowest - 1));
      }
    } else if (Math.abs(r.targetX - r.x) < 0.5) {
      r.targetX = laneX(laneOf(r.x));          // settle onto the lane centre
    }

    // ── Steer ── ease toward the target line; a knock briefly takes the wheel.
    const want = clamp((r.targetX - r.x) * 3.2, -RIVALS.latMax, RIVALS.latMax) * (r.crashT > 0 ? 0.3 : 1);
    r.vx += (want - r.vx) * Math.min(1, dt * 7);
    r.x = clamp(r.x + r.vx * dt, -X_LIM, X_LIM);

    // ── Speed ──
    if (r.crashT > 0) r.crashT -= dt;
    if (r.contactT > 0) r.contactT -= dt;
    if (r.speed < target) r.speed = Math.min(target, r.speed + RIVALS.accel * dt);
    else r.speed = Math.max(target, r.speed - RIVALS.brake * dt);
    r.z += r.speed * dt;

    // ── Traffic ── a rival that hits a civilian smashes it aside and loses
    // half its speed: an incident you can see, and a place you can take.
    if (r.crashT <= 0) {
      const hit = checkTrafficHit(ctx.traffic, { x1: r.x - 5, x2: r.x + 5, z1: r.z - 4, z2: r.z + 4 }, 0);
      if (hit) {
        smashCar(hit, r.x);
        r.speed *= RIVALS.crashKeep;
        r.crashT = RIVALS.crashRecover;
        r.vx = (r.x > hit.x ? 1 : -1) * 18;
        if (ctx.onCrash) ctx.onCrash(r, hit);
      }
    }

    // ── The line ──
    if (!attract && !r.finished && r.z >= ctx.length) {
      r.finished = true;
      r.finishT = ctx.raceT - (r.z - ctx.length) / Math.max(1, r.speed);
      if (ctx.onFinish) ctx.onFinish(r);
    }
  }

  // ── Rival vs rival ── no passing through each other: side by side they lean
  // apart; nose to tail the follower is held off the leader's bumper.
  for (let i = 0; i < rivals.length; i++) {
    for (let j = i + 1; j < rivals.length; j++) {
      const a = rivals[i], b = rivals[j];
      const dx = b.x - a.x, dzz = b.z - a.z;
      if (Math.abs(dx) >= RIVAL_HX * 2 || Math.abs(dzz) >= RIVAL_HZ * 2) continue;
      if (Math.abs(dzz) < RIVAL_HZ) {
        const push = (RIVAL_HX * 2 - Math.abs(dx)) / 2, s = Math.sign(dx) || 1;
        a.x = clamp(a.x - s * push, -X_LIM, X_LIM); b.x = clamp(b.x + s * push, -X_LIM, X_LIM);
      } else {
        const [lead, tail] = dzz > 0 ? [b, a] : [a, b];
        tail.speed = Math.min(tail.speed, lead.speed);
        tail.z = lead.z - RIVAL_HZ * 2;
      }
    }
  }
}

// ── Player ↔ rivals ── shared by main.js and the harness. ──────────────────────

// The nearest rival directly ahead inside the tow — same shape as traffic's
// draftTarget, so a rival's slipstream feeds the same heat. You are often only a
// touch quicker than a rival, so this is the tow you can actually HOLD: sit in
// it, the heat builds, the speed comes, and you slingshot past.
export function rivalDraft(rivals, px, pz, py, range, lateral) {
  if (py > 3) return null;
  let best = null, bestDz = Infinity;
  for (const r of rivals) {
    const dz = r.z - pz;
    if (dz <= RIVAL_HZ * 1.2 || dz > range + RIVAL_HZ * 2) continue;
    if (Math.abs(r.x - px) > lateral) continue;
    if (dz < bestDz) { bestDz = dz; best = r; }
  }
  if (!best) return null;
  return { car: best, closeness: Math.max(0, Math.min(1, 1 - (bestDz - RIVAL_HZ * 2) / range)) };
}

// Overtakes since last frame: dir +1 = you passed it, -1 = it passed you. `dx`
// (its x minus yours) and `tightness` (0..1, as traffic.js scores a shave: edge
// clearance against SCORE.precisionPx) come with each.
export function rivalPasses(rivals, player, precisionPx, out = []) {
  out.length = 0;
  for (const r of rivals) {
    const ahead = r.z > player.z;
    if (ahead !== r.ahead) {
      const dx = r.x - player.x;
      const clearance = Math.max(0, Math.abs(dx) - (RIVAL_HX + PHYS.carHalfWidth));
      out.push({ rival: r, dir: ahead ? -1 : 1, dx, tightness: Math.abs(dx) < 18 ? Math.max(0, 1 - clearance / precisionPx) : 0 });
      r.ahead = ahead;
    }
  }
  return out;
}

// Racing contact. Bodies never pass through each other and nobody is wrecked:
// side by side you lean apart (both lose a little), nose to tail the car behind
// is held off the bumper at the leader's pace. In OVERDRIVE you are the heavier
// car — a rival you hit is shoved aside and loses its momentum instead of you.
export function resolveContacts(rivals, player, overdrive, out = []) {
  out.length = 0;
  for (const r of rivals) {
    const dx = r.x - player.x, dz = r.z - player.z;
    if (Math.abs(dx) >= RIVAL_HX * 2 || Math.abs(dz) >= RIVAL_HZ * 2) continue;
    const side = Math.sign(dx) || 1;
    let kind;
    if (overdrive) {
      kind = "shove";
      r.vx = side * 46; r.targetX = clamp(r.x + side * LANE_W, -X_LIM, X_LIM);
      r.speed *= 0.82; r.crashT = Math.max(r.crashT, 0.5);
      r.x = clamp(player.x + side * RIVAL_HX * 2, -X_LIM, X_LIM);
    } else if (Math.abs(dz) < RIVAL_HZ) {
      kind = "side";
      const push = (RIVAL_HX * 2 - Math.abs(dx)) / 2;
      r.x = clamp(r.x + side * push, -X_LIM, X_LIM);
      player.x -= side * push;
      player.vx = -side * Math.min(30, Math.abs(player.vx) + 12);
      r.vx = side * 14;
      r.speed *= 0.995; player.speed *= 0.99;
    } else if (dz > 0) {
      kind = "rear";                          // you ran into the back of it
      player.speed = Math.min(player.speed, r.speed - 2);
      player.z = r.z - RIVAL_HZ * 2;
    } else {
      kind = "rearYou";                       // it ran into the back of you
      r.speed = Math.min(r.speed, player.speed - 2);
      r.z = player.z - RIVAL_HZ * 2;
    }
    const fresh = r.contactT <= 0;
    r.contactT = 0.3;
    if (fresh) out.push({ rival: r, kind, side, dx, dz });
  }
  return out;
}

// Where everybody finishes (or, still running, is projected to). The player is
// { z, speed, finished, finishT }. Returns the field sorted by finish order.
export function standings(rivals, player, raceT, length) {
  const eta = (z, speed) => raceT + Math.max(0, length - z) / Math.max(1, speed);
  const rows = rivals.map((r) => ({ name: r.name, color: r.color, isPlayer: false,
    time: r.finished ? r.finishT : eta(r.z, r.speed), done: r.finished, z: r.z }));
  rows.push({ name: "YOU", color: null, isPlayer: true,
    time: player.finished ? player.finishT : eta(player.z, player.speed), done: !!player.finished, z: player.z });
  // Before the line, order by distance; after it, by time.
  rows.sort((a, b) => (a.done || b.done) ? a.time - b.time : b.z - a.z);
  return rows;
}

// Your place right now: 1 + every rival that has beaten you to the line, or is
// still ahead of you on the road.
export function placeOf(rivals, player) {
  let p = 1;
  for (const r of rivals) {
    if (player.finished) { if (r.finished && r.finishT < player.finishT) p++; }
    else if (r.finished || r.z > player.z) p++;
  }
  return p;
}
