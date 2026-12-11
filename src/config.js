// Global config for Joshua Racer 3D.
//
// Gameplay tuning is COPIED VERBATIM from the 2D reference (Joshua 1 Racer
// src/config.js) so the simulation feels identical — see the project memory.
// New to 3D: WORLD/CAMERA/CURVE blocks that drive the renderer + chase cam.
// The 2D-canvas-only bits (PALETTE, W, H, PLAYER_Y) are intentionally dropped.

export const PHYS = {
  startSpeed: 14,
  // Internal max-speed; HUD shows km/h via topSpeedKmh / maxSpeed ratio.
  // Deliberately low (108, not 135) — the main lever that keeps the road-scroll
  // calm at top speed. The km/h readout = speed / maxSpeed * topSpeedKmh.
  maxSpeed: 108,
  cruiseSpeed: 108,
  // accel/drag are how quickly the car chases the speed HEAT is asking for. The
  // lag is deliberate — it makes a heat gain feel like it builds into speed.
  accel: 14,
  drag: 5,
  fenceBounce: 7,
  fenceSpeedKeep: 0.88,
  // Lateral steer feel (ported from the fun 2D game). steerSpeed is peak sideways
  // velocity; steerEase gives an asymmetric ease — GENTLE onset from rest (a light
  // touch is a small, precise, deliberate cut) but SNAPPY (×3.5) on releases and
  // reversals so emergency dodges are instant. This is the key to "crisp but
  // controllable" — a uniform smoothing made every move laggy.
  steerSpeed: 112,
  steerEase: 16,
  steerSpeedFactor: 0.65,
  // LATERAL GRIP — the x-factor. The car now carries sideways MOMENTUM: steering
  // sets a target lateral velocity and the car's actual vx chases it at this
  // rate. The gap between the two is SLIP, which over-rotates the car's nose
  // (see STEER.driftYaw) — so the car visibly points into a turn before its mass
  // follows, and counter-settles on release. That gap between where it points
  // and where it's going is what makes an arcade racer feel like driving instead
  // of sliding a cursor. Lower = looser/driftier; higher = planted/on-rails.
  grip: 10,
  carHalfWidth: 6,
  carHalfHeight: 8,
  topSpeedKmh: 200,
};

// Wide multi-lane road (lateral units == the 2D game's pixels, reused 1:1 so the
// ported (x, z) sim is unchanged).
export const ROAD = {
  halfWidth: 56,
  shoulder: 7,
  laneCount: 5,
};

// Endless-survival rules (subset used so far; rest copied as phases land).
export const RACE = {
  comboKmh: 100,
  // Police helicopter: flies in once the player crosses copTriggerKmh and drops
  // flaming barrels (a hit bills heat like any other crash).
  copTriggerKmh: 150,
  // Tension/release pacing: traffic spacing breathes ±densityWaveAmp on a
  // densityWavePeriod-second cycle (surge → breather → surge) so difficulty isn't
  // monotonic ON TOP of the heat-driven base density. The gap lane is always left
  // open, so every row stays threadable.
  // The surge half of this wave is a straight multiplier on how tight the road
  // gets, so it comes out of the same budget as everything else.
  densityWaveAmp: 0.10,
  densityWavePeriod: 22,
  // Gold coins scattered down the OPEN gap lane — the ideal weaving line. Grabbing
  // them rewards precise driving (and turns "avoid cars" into "chase a line").
  coinRowChance: 0.28,
  coinsPerTrail: 3,
};

export const SPAWN = {
};

export const SCORE = {
  distanceWeight: 1.0,
  passBonus: 25,
  nearMissBonus: 100,
  smashBonus: 150,
  coinValue: 50,           // per coin grabbed on the racing line
  // Precision (tightness) bonus on a near-miss: a closer shave pays more,
  // 1 → 1 + precisionMax. Within precisionPx lateral clearance = pixel-perfect.
  precisionMax: 0.6,
  precisionPx: 9,
};

// Game-over LETTER GRADE by final score — the instant "did I do well?" verdict
// that fuels the retry reflex. [minScore, letter, qualifier, cssColor].
// Recalibrated for the heat economy (tools/heattest.mjs section F): a bot that
// plays the slipstream line scores ~33k over two minutes, so S is a long run
// held genuinely hot rather than a long run survived.
export const GRADES = [
  [60000, "S", "LEGENDARY!", "#ffd24a"],
  [30000, "A", "GREAT RUN",  "#5ef08a"],
  [12000, "B", "SOLID",      "#9be7ff"],
  [0,     "C", "KEEP GOING", "#cfc7e6"],
];

// ── 3D presentation ──────────────────────────────────────────────────────────

export const WORLD = {
  groundY: 0,        // road surface height
};

// Damped third-person chase camera. Distances are in world units (same scale as
// the road). Higher damp-K = snappier; Comfort Mode lowers them for a held shot.
export const CAMERA = {
  // FRAMING. The chase also lags its target by speed / posDampK (~14 units at
  // top speed), so the real distance is back + backAtSpeed + that lag. At 24 +
  // 7 + 14 with a 79° lens the car was 7.5% of a phone's width, parked on the
  // horizon, with the bottom 40% of the screen showing empty road between the
  // lens and the car — and the traffic you have to read was 7-11 px tall.
  back: 16,          // distance behind the car along the road tangent
  height: 11,        // height above the road
  lookAhead: 42,     // look-at point this far ahead down the curve
  lateralFollow: 0.62, // how much the cam slides with the car's lateral offset (closer cam = more)
  lookLateral: 0.72,   // how much the look-at point tracks the car laterally
  lookLead: 0.09,      // ...plus this many seconds of the car's lateral velocity
  posDampK: 7.5,     // exponential damping rate for camera position
  lookDampK: 6.0,    // exponential damping rate for the look-at point
  // Speed-reactive dolly: as speed climbs the camera eases BACK and DROPS toward
  // the road. Low + far reads as fast (the ground rushes closer to the lens), and
  // because it's tied to speed you FEEL acceleration as the world pulls away.
  backAtSpeed: 5,    // extra distance behind at top speed
  dropAtSpeed: 2.6,  // how much lower the camera sits at top speed
  // A LITTLE ROLL. The horizon used to be welded level, which is comfortable and
  // completely inert — a racing camera that never tips reads like a camera on a
  // rail rather than a car. This is a few degrees, driven by actual lateral
  // velocity (so it arrives WITH the slide, not with the button), and Comfort
  // Mode zeroes it. Small enough to feel and too small to disorient.
  roll: 0.055,       // radians of camera roll at full lateral velocity
  fov: 62,           // FOV (Comfort Mode narrows it); + comfort.js fovKick at speed
  near: 1,
  far: 700,
};

// Steering FEEL (visual only — the sim's lateral motion is unchanged). Read by
// render3d/pose.js, which turns the sim's lateral motion into what the body of
// the car does: where the nose points, how it leans, how it shivers at speed.
export const STEER = {
  wheelMax: 0.5,     // max front-wheel yaw (radians) at full lock
  // NOSE. Mostly the direction the car is actually travelling (a fraction of
  // it: at up to 55° of real travel, all of it would look like a crash), led a
  // little by the steering so the car turns in before its mass follows, plus
  // oversteer slip on turn-ins and hard reversals. On a spring, so it has mass.
  travelYaw: 0.42,   // share of the real direction of travel the nose shows
  yawIntoTurn: 0.08, // lead from the steering itself (radians at full lock)
  driftYaw: 0.40,    // extra swing from slip — ONLY while it agrees with the steer
  yawHz: 3.0, yawDamp: 0.75,
  // LEAN. Out of the turn, from lateral ACCELERATION (turn-in, then a rock back
  // through level as you straighten), with a little held lean from lateral speed.
  bank: 0.06,        // radians of lean at full lateral speed
  bankAccel: 0.17,   // radians of lean per unit of normalised lateral load
  rollHz: 2.2, rollDamp: 0.45,
  pitch: 0.030,      // weight transfer: squat under power, dive on impact (radians)
  // ROAD BUZZ at top speed (scales with speed²): body height and lean jitter.
  buzzLift: 0.045, buzzRoll: 0.0035,
  // SCRUB: slip beyond this is the tyres being dragged sideways (smoke, screech).
  scrubFrom: 0.5,
};

// Gentle sweeping road curvature κ(z) = 1/radius, as a sum of slow sines so the
// road meanders without ever turning sharply (large radius = comfort headroom).
export const CURVE = {
  step: 4,           // centerline sample spacing (world units)
  amp1: 0.00070, freq1: 0.00160,
  amp2: 0.00045, freq2: 0.00072, phase2: 1.3,
  // ELEVATION y(z) — crests and dips, as a sum of two slow sines. A dead-flat
  // ribbon is the single loudest "this is a small web game" tell there is: the
  // horizon never moves, so nothing ever reads as distance. With a grade the
  // frame breathes — you crest a rise and the road drops out of sight, you sink
  // into a dip and the world closes in — and it pays gameplay too, because a
  // crest briefly HIDES the next row of traffic and makes reading the road a
  // skill. Unlike the curvature these are NOT integrated: elevation is a direct
  // function of distance, so it needs no sample store and can never drift.
  // Offset by (amp1+amp2) so the road is always at or above y=0 and therefore
  // always above the sea (environment.js SEA_Y).
  // WAVELENGTH MATTERS MORE THAN AMPLITUDE. The first pass used ~700-unit hills,
  // which sounds generous until you notice the view is 320 units deep: a whole
  // crest fitted inside the frame and climb cancelled descent, so the net change
  // across the visible road was 4 units and the whole effect read as flat. These
  // are ~1100 and ~2600, so you spend seconds climbing toward a horizon you
  // cannot see past, crest it, and watch the road fall away.
  elevAmp1: 9.0, elevFreq1: 0.00571,          // ~1100-unit hills
  elevAmp2: 6.0, elevFreq2: 0.00242, elevPhase2: 2.1,
};

export const FOG = {
  density: 0.0030,   // lighter haze — clearer, less murky
};

// Traffic FADES IN rather than appearing: over its first `span` units in range a
// vehicle is blended from the fog colour to itself (render3d/vehicles.js), so a
// car born ~250 units out comes up out of the haze. Same-direction cars are born
// at traffic.js SPAWN_AHEAD; opposing cars get a body at ONCOMING.cullAhead.
export const TRAFFIC_FADE = { span: 70 };

// ── THE RACE ── (2026-12-07) The game is a race now: you start last behind five
// AI rivals and the first car over the line at `length` wins. HEAT is still the
// engine — risk is speed — but running cold no longer kills you: you just watch
// the pack drive away. entities/rivals.js is the field; main.js the race.
export const RIVALS = {
  length: 12000,            // start line to finish line
  countdown: 3,             // 3-2-1 before the lights go out
  // Pace = the share of the car's top speed the rival holds on a clear road; a
  // rival loses a few % more weaving traffic. Skill = how far ahead it reads the
  // road (lower: later swerves, the odd moment of inattention, more incidents).
  cars: [
    { name: "VEGA",  color: 0x2f6bff, pace: 0.90, skill: 0.95, grid: [-11, 100] },
    { name: "RAZOR", color: 0xff7a1a, pace: 0.875, skill: 0.70, grid: [11, 82] },
    { name: "NOVA",  color: 0x9a46ff, pace: 0.845, skill: 0.85, grid: [-11, 64] },
    { name: "BLITZ", color: 0x23c96a, pace: 0.805, skill: 0.65, grid: [11, 46] },
    { name: "KAI",   color: 0x18c9d6, pace: 0.76, skill: 0.75, grid: [-11, 28] },
  ],
  playerGrid: [11, 10],     // you start at the back
  // The rubber band is a NUDGE, not a leash: a rival more than bandFrom ahead of
  // you eases off by up to `band`, one that far behind pushes on by as much. It
  // keeps the pack in sight; it cannot hand you a place you did not drive for.
  band: 0.05, bandFrom: 220, bandSpan: 600,
  latMax: 58,               // a rival's top sideways speed (u/s)
  accel: 15, brake: 22,     // how fast a rival gains / sheds speed (u/s²)
  lookBase: 26, lookS: 0.95,// it plans lookBase + speed × lookS × (0.6 + 0.4 × skill) ahead
  lapse: 0.12,              // per second × (1 − skill): a moment of inattention
  crashKeep: 0.5,           // speed a rival keeps after hitting traffic
  crashRecover: 1.1,        // seconds it wobbles afterwards
  overtakeHeat: 0.06,       // heat for every place you gain
  firstRowZ: 260,           // traffic starts past the grid
};

// LIGHTER TRAFFIC for the race: rows of one car, sometimes two, further apart
// (traffic.js). The rivals are the race; traffic is the fuel and the weave.
export const TRAFFIC = {
  rowGap: 150,              // base spacing between rows (was 125)
  secondCar: 0.35,          // chance of a second car in a row, + 0.5 × (density − 1)
};

export const KEYS = {
  left:  ["ArrowLeft", "a", "A"],
  right: ["ArrowRight", "d", "D"],
  pause: ["p", "P", " "],
};

// ── Deeper-fun systems (oncoming lane, nitro, jumps, nightfall) ───────────────

// OPPOSING TRAFFIC. The outermost lane carries cars coming the OTHER way, so the
// road stops being a uniform field of overtakes: one lane is now genuinely lethal
// but pays out roughly double on a shave, which is what makes lane choice a
// decision instead of a habit. Painted on the road as a double-yellow from the
// first frame (see render3d/road.js) so the rule is legible before it bites.
export const ONCOMING = {
  lane: 0,                 // leftmost lane (screen-left) is the opposing carriageway
  gap: 380,                // base world-space spacing between opposing cars
  gapJitter: 180,
  spawnAhead: 620,         // born this far out — beyond the fog, so they fade IN
  cullAhead: 340,          // no 3D mesh built until a car is this close (it fades in — see TRAFFIC_FADE)
  speedMul: 0.34,          // fraction of cruise speed, travelling -z
  nearMissMul: 2.4,        // head-on shaves pay far more than an overtake
  hitSeverity: 0.75,       // ... and a head-on costs far more speed than a rear-end
};

// NITRO CANISTERS — now HEAT pickups (see HEAT.canister). Placed 70% of the time
// in the opposing lane once it is live, so the reward for reading the oncoming
// rhythm is a big slug of the only resource that matters.
export const NITRO = {
  chance: 0.10,            // per spawned row (≈ one every 9s at base density)
  riskyLaneChance: 0.7,    // how often it sits in the opposing lane (once live)
  value: 120,              // score for grabbing one
};

// RAMPS. Sparse kickers on the shoulder-side lanes that launch the car into a
// real arc. Airborne = no traffic collisions (the car is above them), so a ramp
// is both a spectacle and a deliberate escape hatch from a bad row.
export const JUMP = {
  chance: 0.13,            // per spawned row
  minGapZ: 620,            // never two ramps closer than this
  takeoffVy: 34,           // launch velocity (world units/s) — ~1.6s of air
  gravity: 46,             // downward accel while airborne
  airSteer: 0.35,          // steering authority with the wheels off the road
  rampLen: 34,             // ramp footprint along z
  rampRise: 4.6,           // ramp height at the lip
  airScorePerSec: 260,     // score per second of air
  landShake: 0.34,
};

// NIGHTFALL. A one-way dusk → night grade over the run: the world darkens,
// headlights and neon take over, and a long run visibly earns its own atmosphere.
// Deliberately NOT looping — the escalation reads as progress. Menus stay at
// dusk (nightT only advances while racing), preserving the warm title shot.
// Nightfall is now driven by the SECTOR table (src/stages.js), which sets a
// target level the grade eases toward; only the exposure endpoints live here.
export const NIGHT = {
  easeRate: 0.22,          // how fast nightT chases the sector's target
  exposureDusk: 1.22,
  exposureNight: 0.74,
};

// ── HEAT ─────────────────────────────────────────────────────────────────────
// The single resource the game now runs on (src/heat.js). Everything here is
// balanced around one question: how long can you coast before the run dies?
// At the numbers below, doing NOTHING takes you from a full bar to flameout in
// about 14 seconds — long enough to reposition, far too short to relax.
export const HEAT = {
  start: 0.34,             // enough to be moving properly from the first frame

  // Decay. Hotter drains faster, so the top of the bar is a place you visit.
  // Drain. Softened slightly when the road was thinned out (v25): there is
  // simply less traffic to reach now, so the same drain left a cold player
  // losing ground even while shaving a car on every row. Still urgent — a full
  // bar and no risk is about 16 seconds.
  // THE RACE (2026-12-07) halved the traffic, and with it the fuel: at the old
  // drain (0.040 + 0.058 × heat) even a careful, skilled bot sat at 23% heat and
  // could not catch the slowest rival. Cut to match (tools/racetest.mjs).
  drainBase: 0.015,        // per second at zero heat
  drainScale: 0.022,       // extra per second at full heat

  // Gains. Tuned so a good near-miss roughly cancels 2s of decay, and a deep
  // tailgate is worth about the same — two different routes to the same fuel.
  nearMiss: 0.085,         // flat part of a shave
  nearMissTight: 0.095,    // ...plus this much, scaled by how close it was
  oncomingMul: 2.2,        // head-on shaves are the richest fuel in the game
  // The slipstream has to be a beat the player can HOLD, not a frame-perfect
  // twitch. At a ~35 u/s closing speed a 62-unit tail is about a second and a
  // half of "hold it… hold it… now bail", which is the rhythm the whole game is
  // built on. A 34-unit tail was under a second and simply read as a rear-end.
  draftRate: 0.42,         // per second at the bumper, falling off to 0 at draftRange
  draftRange: 62,          // how far back the slipstream reaches
  draftLateral: 7,         // how well lined up you have to be
  airRate: 0.16,           // per second airborne
  coin: 0.03,
  canister: 0.28,          // nitro pickups are now heat pickups
  smash: 0.05,             // per car plowed during overdrive — feeds the frenzy
  sectorBonus: 0.18,       // clean top-up for reaching a new sector

  // Costs.
  // A crash costs half your speed AND this much heat. 0.45 was sized to the
  // survival game, where it was the whole penalty; in a race the lost speed
  // and the broken chain already cost you the place.
  crash: 0.30,

  // Zero-heat grace. Long enough for one desperate lunge at a car.
  flameoutSeconds: 4.0,
  // How much heat you must genuinely claw back to escape the flameout clock.
  // Without this, ANY positive gain reset it — and in dense traffic a grazing
  // slipstream frame happens constantly, so the fire could never actually kill
  // you. The emergency has to be escaped on purpose, not survived by accident.
  flameoutClear: 0.04,
  // CLUTCH. Clawing back out of a flameout after the siren has been going this
  // long is the most desperate moment in a run, and it used to end in silence —
  // worse, the FLAMEOUT banner stayed up for its full four seconds after you had
  // already escaped it. Now it is celebrated. 1.5s keeps it special: the harness
  // bots earn about two a run; a quick dip under the line earns nothing.
  clutchAfter: 1.5,
  clutchScore: 1000,

  // Overdrive — the old rampage, now earned continuously off the top of the bar.
  // It is a BURST, and only SMASHES feed it (main.js skips shave and slipstream
  // heat while it is on). It used to be fed by everything, and a skilled player
  // out-earned its drain on shaves alone: the harness EXPERT went invincible once
  // and stayed that way for 70–155 seconds of a 180-second run. The best moment
  // in the game had become a god mode. Now it lasts a few seconds unless you go
  // hunting for cars to ram — for a moment the traffic you have been dodging all
  // run is bowling pins — and it comes back around several times a run instead.
  // The trigger sits at 95% rather than 98.5% so a good streak actually reaches
  // it: the bar reads as full, and the drain near the top was making the last
  // few percent a wall.
  overdriveAt: 0.95,
  overdriveExit: 0.55,
  overdriveDrain: 0.16,    // ~2.5s from the trigger unless you keep smashing
  overdriveSpeedMul: 1.10,
  overdriveScoreBonus: 2,

  // Derived outputs.
  speedFloor: 0.60,        // cold speed as a fraction of top — MUST outrun traffic
  speedCurve: 0.8,         // <1 so early heat pays off and cold is escapable
  scoreMul: 3.0,           // score rate at full heat vs. cold
  // TRAFFIC DENSITY vs HEAT — now INVERTED, and much smaller. See the long note
  // on heatDensity() in src/heat.js for why the old `1 + 1.25 * heat` was the
  // single worst number in the project: it made the top of the game literally
  // undriveable and the bottom of it a death spiral. This is how much BUSIER the
  // road is when stone cold than when white hot.
  densityMul: 0.28,
};

// ── CHAIN ────────────────────────────────────────────────────────────────────
// The skill ceiling. Every risk you take — a shave, a held slipstream, a landed
// jump, a canister, a smash — links the chain, and the chain multiplies BOTH the
// heat those risks pay and the score they earn. It lapses if you play safe for a
// moment and it resets to nothing if you crash.
//
// This is what turns a good run into a story. "I scored 41,880" is a number;
// "I had a 46 chain going and then hit a bus" is a thing you tell someone.
export const CHAIN = {
  window: 3.2,             // seconds of no risk before the chain lapses
  cap: 30,                 // links past this still count, but stop multiplying
  step: 0.04,              // → ×2.2 at the cap
  draftMin: 0.45,          // a slipstream must be HELD this long to link
  milestones: [10, 20, 30, 50, 75, 100],
};

// ── DRIFT ────────────────────────────────────────────────────────────────────
// Underground scored the slide, so this does too — and it costs no new button,
// because player.slip already measures exactly the right thing: the gap between
// where the wheels point and where the mass is actually going. Hard reversals
// through dense traffic produce it naturally, which means the weaving the game
// is built on now READS as driving instead of dodging.
export const DRIFT = {
  // A drift is measured on LATERAL VELOCITY, not on slip. Slip is the gap
  // between wheels and mass, which spikes for ~0.2s after a steering change and
  // then — worse — pins high while you grind along the barrier, because the wall
  // holds vx at zero. Scoring slip therefore paid out for wall-riding and gave
  // nothing for committed driving. |vx| is the honest measure: it is high exactly
  // while the car is genuinely crossing the road, and the fence kills it.
  minVx: 42,               // of a ~73 u/s maximum — a committed cut, not a nudge
  minSpeed01: 0.55,        // ... and only at real speed
  // Drift pays SCORE handsomely and heat only modestly — on purpose. Sliding
  // needs no traffic, so if it refilled the bar properly you could mash
  // left-right down an empty lane forever and never engage the game. At this
  // rate a pure slide still loses ground against decay: drifting EXTENDS a run,
  // it cannot sustain one. Traffic remains the only real fuel.
  heatPerSec: 0.03,        // cut with the race drain (2026-12-11): at 0.075 weaving an empty road out-earned the 0.015+0.022h decay
  // 1400 paid ~770/s while sliding — more than the distance score at full heat,
  // so mashing left-right down an empty road out-earned a skilled run. Drifting
  // is a flourish on top of the loop, not a replacement for it.
  scorePerSec: 260,
  graceSeconds: 0.28,      // brief dips below `min` do not end the slide
  // Slip only spikes while the mass is CATCHING UP with the wheels, so a slide
  // here is naturally short — a committed direction change, not a long corner.
  // 0.35s rejected almost every real one; 0.18 pays a committed cut and still
  // ignores a twitch.
  minBankSeconds: 0.18,
  // A slide through dense traffic can otherwise run unbroken forever and never
  // pay out at all — the better you drift, the less you got. Long slides bank
  // on this interval and carry on, which also gives them a rhythm.
  maxSeconds: 3.0,
};

// ── SLINGSHOT ────────────────────────────────────────────────────────────────
// The move the whole design was pointing at without ever naming it: sit in a
// car's wake, then break out and take the shave on the way past. Drafting and
// near-missing were two separate systems that happened to be adjacent; making
// the pair into one named, extra-paying move turns a habit into a technique.
export const SLINGSHOT = {
  // Generous on purpose: the shave has to be on the SAME car you were towing
  // off, so a wide window cannot pay out for anything else.
  window: 1.6,             // seconds after leaving a tow that the shave still counts
  minDraft: 0.5,           // ...and how long you had to have held it
  heatMul: 1.8,
  scoreMul: 2.2,
};
