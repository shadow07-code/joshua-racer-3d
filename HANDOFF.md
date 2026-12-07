# Joshua Racer 3D — Handoff

A third-person 3D arcade racer (Need for Speed 2 SE vibe) — a remake of the finished 2D game
**Joshua 1 Racer**. Vanilla JS ES modules + Three.js via import map (vendored), **no build step**.
This doc is the single source of truth for picking the project back up.

| | |
|---|---|
| **Live game** | https://joshua-racer-3d.vercel.app |
| **Repo** | https://github.com/shadow07-code/joshua-racer-3d (public) |
| **Vercel** | project `joshua-racer-3d`, scope `antonysajan-9019` |
| **Service worker** | `jr3d-v44` — **bump on every code change** |
| **2D reference to port from** | `D:\Claude Code\Joshua racer 1\src\` |
| **Original brief** | `JOSHUA_RACER_3D_BRIEF.md` (several defaults **overridden** — see §2) |
| **Audit** | `AUDIT.md` (2026-11-03) — measured findings, what was fixed, what is recommended next |
| **Tuning log** | `TUNING_LOG.md` — one entry per change: what, why, evidence |

The game is **complete and playable**: full arcade shell, traffic, scoring, rampage, helicopter,
coins, audio, PWA install, and an online leaderboard. Persistent memory also lives in the Claude
memory dir (`joshua-racer-3d-direction.md`, `joshua-racer-3d-architecture.md`).

---

## 0. READ THIS FIRST — since 2026-12-07 it is a RACE

The owner's call: *"make this an actual racing game with lighter traffic, no
incoming traffic, AI racing rivals."* So:

- **The race.** You start at the back of a grid of five AI rivals (VEGA, RAZOR,
  NOVA, BLITZ, KAI — `RIVALS` in config.js), a 3-2-1-GO, and the first car over
  the line at `RIVALS.length` (12 km, ~2:10 for the winner) wins. Live place
  (P#/6), the car ahead and the gap, distance to go with the whole field as dots
  on a bar; a results screen with the finishing order and times.
- **HEAT is still the engine** — risk is speed — but **there is no flameout
  death**: run cold and you simply watch the pack drive away (`updateHeat(...,
  noFlameout)`). The rivals plug into the existing verbs: a rival's SLIPSTREAM
  is a tow you can actually hold (you are only a touch quicker), passing one
  close is a SHAVE (and a SLINGSHOT off its tow), every place gained pays
  `RIVALS.overtakeHeat`. Contact with a rival is racing contact — side by side
  you lean apart, nose to tail you are held off its bumper — never a wreck; in
  OVERDRIVE you shove it aside.
- **The rivals** (`entities/rivals.js`, pure sim; `render3d/rivals3d.js`) drive
  your own car in their colours with a name tag. Each holds a pace (its
  personality), reads its lane ahead and changes lane only into one clear
  alongside AND ahead, else lifts and follows — the moment you get past. Lower
  skill reads less far and has moments of inattention, so now and then one
  rear-ends a truck in front of you ("RAZOR CRASHED"). A mild rubber band (±5%,
  beyond 220 units) keeps the pack in sight without handing you places.
- **Lighter traffic, no opposing lane, no helicopter.** Rows of one car,
  sometimes two (`TRAFFIC`), 150 apart. The sectors are the race's STAGES (LIGHTS
  OUT → COAST ROAD → DUSK → NIGHTFALL → FINAL SPRINT): darker and a little busier
  as you go; `oncoming`/`cops` are off in all of them (the code remains).
- **Balance** is measured by `node tools/racetest.mjs` (seeded races, the
  heattest bots plus a careful PRO bot): never looking for risk loses (NOVICE
  mean P5.5), skilled driving is in the podium fight (EXPERT/PRO mean P3.3, the
  odd win), a crash-happy driver loses. Half the traffic is half the fuel, so
  the drain was cut to match (0.040+0.058h → 0.015+0.022h) and a crash costs
  0.30 heat, not 0.45.

What follows is the history of the endless game the race grew out of. It still
explains every system the race runs on.

## 0b. The game was fundamentally redesigned on 2026-09-10

The owner reported, after everything below was built, that the game **still was not
fun**. The diagnosis: it had **one verb and no economy**. You steered. Coins, nitro,
ramps and the opposing lane were all still "steer onto this" or "steer away from
this", so none of them added a decision. Three things actively killed tension:

1. **Speed was a clock.** `rampTarget(raceTime)` climbed to top speed over 84
   seconds regardless of play, so the central decision of any racing game —
   commit or back off — did not exist.
2. **The guaranteed gap lane** gave every row a visible correct answer.
3. **Traffic was purely an obstacle**, so the player wanted *less* of the thing
   the game is made of. And there was barely any: ONE car per 94 units across
   five lanes meant you could drive five seconds without seeing another vehicle.

The fix is **HEAT** (`src/heat.js`): one resource that is simultaneously your
speed, your score multiplier, your life, and the traffic-density dial. It drains
constantly and refills only from risk. Playing safe starves you and the run ends.
Traffic became fuel rather than obstacle — the same inversion that turns Doom
Eternal's demons into ammo. **A crash bills heat, so a hot player survives
mistakes that kill a cold one: aggression is the safe play.**

### Then, on the same day: SECTORS, CHAIN and RANK

The heat loop fixed *the racing*; it did not make a **game**. A run was still a
flat, nameless drive until you died, and there was nothing to say afterwards and
no reason to start a second one. Three additions, each aimed at a different gap:

- **SECTORS** (`src/stages.js`) give a run its shape. Eight named, announced,
  distance-gated chapters — COAST RUN → RUSH HOUR → NIGHTFALL → WRONG WAY → AIR
  PATROL → GRIDLOCK → BLACKOUT → RED LINE, then endless OVERLOAD N. Each rewrites
  the rules (night level, opposing lane, cops, density). Distance-gated on
  purpose: driving hot advances you through the game faster. **"I reached
  BLACKOUT" is a sentence; "I scored 41,880" is not.**
- **CHAIN** is the skill ceiling. Every risk — a shave, a HELD slipstream, a
  landed jump, a canister, a smash — links it, and it multiplies both the heat
  those risks pay and the score they earn. A crash resets it to nothing. In the
  harness, two runs of the *same bot* in the *same world* differ 4× in score
  purely on chain preservation (chain 132 → 41k, chain 6 → 9k).
- **RANK** (`src/rank.js`) is the reason to press PLAY AGAIN. Lifetime score buys
  12 ranks, ROOKIE → JOSHUA. Deliberately NOT a power-up — an arcade leaderboard
  has to compare like with like — it is a title, shown on the title screen and
  celebrated on the result screen.

The result screen is now the shareable artefact: sector reached as the headline,
grade, score, rank bar with a rank-up flash, and eight stats.

### Then: the UNDERGROUND pass — NOS and DRIFT

> **NOS WAS REMOVED on 2026-09-25 at the owner's request** ("remove brake and NOS,
> let's keep it simple"). DRIFT survives. What follows is kept as history.

Aimed squarely at NFS Underground. Two verbs, one structural idea:

- **THE HEAT BAR IS THE NOS BOTTLE.** Holding NOS burns the same resource that is
  your speed, your score and your life. A full bar sustains it ~4.6s and then you
  are empty and dying, so "when do I burn it" is the sharpest decision in the
  game. It comes with the Underground camera: FOV yanks +20°, the chase pulls
  back 9 and drops 2.4, and the speed streaks start near the vanishing point and
  run off the edge of frame.
- **DRIFT** scores the slide, off the existing physics and with no new button.
  **Measured on lateral velocity, NOT on slip** — see the trap in §6, that
  distinction was a real bug. It pays score generously and heat only modestly, on
  purpose: sliding needs no traffic, so if it refilled the bar you could mash
  left-right down an empty road forever. Drifting extends a run; it cannot
  sustain one. Traffic stays the only real fuel.
- **DASH moved to a double-tap of a steer pad**, freeing the centre for NOS.

### Then: the FEEL pass — the BRAKE, the SLINGSHOT, and a road with hills

> **The BRAKE and the tow decay were REMOVED on 2026-09-25** — see "SIMPLIFIED"
> below. The SLINGSHOT, the hills, the audible shave, particles, camera roll,
> wind bed and haptics all survive. Kept as history.

The game had been through four redesigns without ever acquiring the most basic
verb in racing. Speed was a pure readout of HEAT: you could ask for more of it
and never for less, which is why the slipstream — the mechanic the whole economy
is built on — could not be *held*. The car outran every civilian on the road by
construction, so a tow lasted about a second and a half however well you drove
it, and the code had written that limitation up as a design feature.

- **BRAKE** (`BRAKE` in config, `btn-brake` stacked above the NOS pad, Down/S on
  the keyboard). Pulls the speed target down to `floor01` (0.30 of top = 32 u/s,
  deliberately under the *quickest* civilian car at 35 u/s so **every** car on
  the road is matchable). Weight transfers onto the nose, so the front bites:
  `steerBonus` + `gripBonus` make the car 35% sharper on the brake, measured in
  harness section L. It is not a safety valve — heat drains on a clock whatever
  your speed, and score is distance × heat, so every second on the pedal is
  points you did not bank and fuel you did not replace.
- **THE TOW NOW RUNS OUT** (`HEAT.draftFade` / `draftFadeFloor`). The instant a
  player can match pace and sit there, an undecayed draft is a heat fountain:
  park behind a bus, never take another risk, win. The value of a tow decays with
  how long it has been held, bottoming out **below** the idle drain rate — so
  holding is still correct and parking is always fatal. The PARASITE bot (section
  E) exists purely to prove that, and it dies in 6 of 7 seeded worlds.
- **SLINGSHOT** (`SLINGSHOT` in config). Ride a car's wake, break out, and shave
  it on the way past: that pair was always two adjacent systems that happened to
  reward each other, and naming it turns a habit into a technique. Worth **3.8×
  the heat and 2.2× the score** of a plain shave (harness section O).
- **Every shave is audible.** It never was. The only `sfxNearMiss()` call sat
  behind a `>= 100 km/h` gate that the 0.60 speed floor (= 120 km/h) made
  unreachable, so the most frequent and best moment in the loop happened in
  total silence. `sfxWhoosh(tightness)` is a band of noise sweeping *down* in
  pitch — that Doppler drop is most of why a near miss feels near.
- **ROAD ELEVATION** (`CURVE.elev*`, `src/curve.js`). Crests and dips. See the
  trap in §6: wavelength matters far more than amplitude here.
- Plus: a **camera that rolls** a few degrees with the slide (Comfort Mode zeroes
  it), **particles** (tyre smoke, barrier sparks, impact debris —
  `render3d/particles.js`), a **wind/road-roar bed** that opens with speed, and
  **haptics**.

### Then: SIMPLIFIED — no brake, no NOS (2026-09-25)

The owner's call after the density fix: *"remove brake and NOS… let's keep it
simple."* A day later (2026-09-26) the double-tap **DASH** went too: *"remove
the dash too."* The controls are now **steer, and nothing else** — ◀ ▶ on the
pads, arrows or A/D on the keyboard. That is where the game started.

Nothing in the balance depended on the dash: none of the harness bots ever used
it, and `tools/densitytest.mjs` measures the thread ratio with ordinary lane
changes, so the 2.79 worst case is exactly what a steer-only player gets.

Two things came out with them that were only there *because* of them:

- **The tow decay** (`draftFade`/`draftFadeFloor`) existed to stop a braking
  player parking in a wake forever. Without a brake that is physically
  impossible — the slowest the car can ever go (cold floor, 65 u/s) out-runs the
  fastest civilian (41 u/s), so no tow can last more than ~2.6s. Harness section
  B now proves that bound directly.
- **`draftLinkEvery`** kept the chain lit through a long held tow. A tow can no
  longer outlast the 3.2s chain window, so it did nothing.

**Removing them made the economy healthier, not weaker.** The decay was
quietly nerfing *every* slipstream, including for players who never touched the
brake. The racer bot went **4,725 → 11,952** and reaches a sector further. The
slingshot still works without the brake — the tow simply builds on the way in —
and still pays 3.6× the fuel of a plain shave (section O).

On a phone this is also a visual win: the BRAKE and NOS pads sat directly over
the car. The centre of the screen is now just road.

### Then: the DENSITY FIX — the road was undriveable and nothing measured it

The owner's verdict after playing the feel pass was "unplayable, way too much
traffic", and they were right in a way that turned out to be exactly measurable.

`tools/densitytest.mjs` exists now and computes the one number that decides
whether this game can be played at all:

> **THREAD RATIO = time between rows ÷ time to change one lane**

Below 1.0 the next wall arrives before a lane change can physically finish. On
the code as shipped, the ratio was **0.54** at full heat in the late sectors, and
already below 1.0 anywhere above roughly 50% heat. There were 35 cars in view and
95% of sampled rows had exactly one way through. It was not hard, it was a coin
flip — and nothing in three harnesses had ever asked the question.

Three compounding causes, all fixed:

1. **`HEAT.densityMul` was 1.25 — density scaled UP with heat.** Heat also buys
   speed, so a hot player met rows that were closer together *and* arriving
   faster. The game punished you for playing it well. It is now **inverted**
   (`heatDensity = 1 + 0.28 × (1 − heat)`): the cold player gets the busier road,
   which is also the fix for the **death spiral** at the other end — traffic is
   the only fuel, and the old curve handed an *emptier* road to the player who
   most needed cars. Escalation now lives entirely in the sector table, which is
   the right home for it: monotonic, announced, and reached faster when hot.
2. **`SPAWN_ROW_GAP` was 80.** Divided by the old multipliers that bottomed out
   at 17 units between rows — a fifth of a second at 108 u/s. Now **125**.
3. **A full row left exactly one gap.** With the opposing lane live only three
   lanes remain, and density filled all but one. `spawnRow` now **always leaves a
   spare** beyond the guaranteed gap, so a row can be read rather than memorised.

Plus: the sector density ramp was flattened (1.70 → 1.28 at RED LINE, endless max
2.30 → 1.45) and `densityWaveAmp` cut to 0.10, because both multiply on top.

Worst case is now **2.79** and nothing on the grid is below "fair". Cars in view
went 35 → 6-9. Drain was softened (`drainBase` 0.045 → 0.040, `drainScale` 0.065
→ 0.058) to match the thinner road, and harness section P (**COLD RECOVERY**) now
proves a starving player can still reach enough traffic to climb out.

### Then: FEEL pass 2 — the body of the car (2026-09-28)

The owner asked for the raw driving to feel better, explicitly not new
features. Nothing in the simulation changed — every harness number is identical
before and after — because the problem was never where the car went, it was
what the car LOOKED like getting there. Measured in node (scratch probes) and
then filmed frame by frame in the browser (see the debug build, §6):

- **The nose pointed the wrong way.** Yaw was `steer + slip`. Slip is largest
  the instant you press and flips sign the instant you let go, so every lane
  change was a 15° twitch in, a crab across the road with the nose at 8° while
  the car actually travelled at 34–54°, and then a **15° flick the wrong way on
  release** while still sliding. `render3d/pose.js` now points the nose along a
  share of the real direction of travel, led a touch by the steering, with slip
  added only while it agrees with the wheels (turn-ins, hard reversals) — all
  on a spring, so it has mass. Lane change: builds to ~20°, eases home.
- **The lean had no weight.** It was a straight readout of vx, so it tipped to a
  fixed angle and hung there. It is now lateral LOAD on a spring: leans out on
  turn-in, rocks back through level as you straighten; a reversal throws the
  body from −4° to +7°.
- **Smoke and screech follow the tyres, not the score.** `pose.scrub` (slip past
  `STEER.scrubFrom`) drives them, so a hard reversal smokes and an ordinary lane
  change leaves a faint haze (still enough to back up the DRIFT counter). The
  smoke sprite is a lumpy cluster, not a radial ball.
- **Small life:** the wheels roll; a speed²-scaled road buzz through the body;
  a fraction of a degree of lens shiver near top speed (`speedBuzz`, zero in
  Comfort Mode); the camera aims `lookLead` seconds along your lateral velocity;
  crashes and the barrier KICK the body instead of snapping it straight; the
  post-crash invulnerability flicker is a pulse, not a 50% strobe; and the
  post-crash steering lockout is 0.3s, down from 0.45s.

### Then: the SMILE pass — five refinements, no new controls (2026-09-27)

The owner asked for fine refinements that make the game more fun, within the
steer-only rule. Every one of these was measured first — the NOVICE and EXPERT
bots and section **Q** of `tools/heattest.mjs` were written for exactly this:

1. **COAST RUN is a real warm-up** (`floor: 0.22` on sector 1 in `stages.js`,
   applied by `updateHeat(h, dt, events, floor)`). A first-time player drives
   the way every other racer taught them — dodge — and it hit the FLAMEOUT
   siren at 6s and was dead at 10s, half-way through the opening sector. The
   NOVICE bot reached sector 2 in **0/7** worlds; it now does in **7/7** and lives
   ~30s. A player already taking risks never touches the floor.
2. **OVERDRIVE is a burst, and it comes back.** Only SMASHES feed it now (main.js
   skips shave and slipstream heat while it is on), and it triggers at 95%
   instead of 98.5%. When everything fed it, the EXPERT went invincible once and
   stayed that way for 70–155 of 180 seconds — the best moment in the game had
   become a god mode. Now: 1–6 entries a run, ~3s each, 11% of the run.
   For those few seconds the traffic you have dodged all run is bowling pins;
   a one-time tip says so.
3. **The chain SINGS** (`sfxLink`). Every link rings one step up a G major
   pentatonic scale, so a streak becomes a rising melody and a broken one drops
   back to the bottom note. Coins in a trail climb a chord (`sfxCoin(step)`).
4. **CLUTCH SAVE.** Clawing off the flameout clock after 1.5s+ of siren
   (`HEAT.clutchAfter`) gets a banner, +1,000, an arpeggio, a beat of slow-mo
   and a rumble — about twice a run for the bots. It also fixed a bug: the
   FLAMEOUT banner used to stay up for its full four seconds after you escaped.
5. **The traffic notices you.** A car shaved at ≥0.35 tightness FLINCHES — the
   driver lifts (brake lamps flare) and jinks ~5 units away, nose first
   (`FLINCH_*` in traffic.js, the yaw in vehicles.js) — and PERFECT shaves get
   an indignant double-honk, pitched by vehicle size (`sfxHonk`, rate-limited).
   Deterministic and always away from you, so it cannot close the road ahead:
   density's worst case is still 2.79.

Also: the **120 KM/H! callout is gone** — that is the cold speed floor, so it
fired four seconds into every run for doing nothing.

---

## 1. Open items (start here)

0. **`AUDIT.md` §3, §6 and §7 are the next things to do** — visible escalation
   (platoons), a less metronomic row cadence, faster civilians, merged vehicle
   meshes for phones, and the owner's call on rivals. Each moves the balance or
   adds a system, so each needs the owner's hands on the game first.

1. **🟠 Still not PLAYED, only observed.** Verified in-browser: boots clean, the
   sector banner fires and reads, the sector HUD tracks, the result screen lays
   out correctly at 800×450, rank shows on the title. Fixed during that pass: the
   sector banner was invisible against a bright sky (now sits on a dark band), and
   the rank row collided with itself. **Still unseen in motion: OVERDRIVE, the
   flameout death, a long chain, and sectors 2+ arriving naturally** — the preview
   pane composites too slowly to drive that far. Balance is from
   `tools/heattest.mjs`, not hands on it.
2. **🟠 The HEAT redesign itself has not been PLAYED either.** Verified: it boots
   clean, the HUD is right, heat visibly drains while coasting, the multiplier and
   speed track it, and all game-over element ids resolve. Fixed during that pass:
   the DASH pad was inheriting `#steer-controls button` (40% wide, 64px font) and
   swallowing the middle of the road.
   **Still unseen in motion: OVERDRIVE, the flameout death, and what high heat
   actually looks like** — the preview pane composites too slowly to reach them,
   and the balance numbers came from `tools/heattest.mjs`, not from hands on it.
   Most likely to need tuning, all single values in `HEAT` (`src/config.js`):
   `drainBase`/`drainScale` if it feels punishing, `draftRate`/`draftRange` if the
   slipstream is fiddly, `crash` (0.45) if a mistake feels fatal. The screen
   heat-wash strength is in `hud.js` (`rampTintEl`).
2. **🔴 The online leaderboard is DOWN — needs the owner.** The Upstash Redis database is
   unreachable: Vercel's runtime logs show `leaderboard upstream error: fetch failed` (a network/DNS
   failure, *not* auth — that would log `redis 401`). The env vars are still set in the project, so
   the most likely cause is the **free-tier DB was reclaimed after ~2 months idle**. Fix: create a
   new free DB at upstash.com, then update `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` in
   Vercel → Settings → Environment Variables → **Redeploy**. Details in §7. *The game degrades
   gracefully meanwhile ("OFFLINE — SHOWING CACHED") and pending scores retry on a later load.*
2. **Oil slicks: DROPPED — do not build them.** The owner cancelled this outright on 2026-08-21.
   It is not backlog, it is a decision. (The 2D reference no longer contains `entities/oilspills.js`
   at all, so there was never anything to port either.)
3. **Bridge environment: DONE** (2026-08-21) — see §4.
4. **Deeper fun roadmap: DONE** (2026-08-21) — opposing lane, nitro, ramps and nightfall are all
   built and verified. See §4/§5.
5. **Not started, in rough priority order:**
   - **A balance pass once the owner has actually played it.** The new systems were tuned against
     headless numbers (encounter rates, air time, spawn cadence), not feel. The likely dials are
     `ONCOMING.gap`, `NITRO.chance` and `JUMP.chance` — all in `config.js`.
   - **`GRADES` may now be miscalibrated.** They were set from a single *unseeded* harness run that
     happened to score 65k; the harness is seeded now and a competent bot medians ~8.7k over two
     minutes. That bot crashes 42 times in that window, so it is a floor, not a ceiling — but
     nobody has measured what a human who actually slingshots scores. Do not touch `GRADES` until
     someone has.
   - **An expert BOT — partly done.** The EXPERT policy (2026-09-27) looks before it swerves and
     survives, which is what section Q needed to measure OVERDRIVE. It still cannot time a slingshot.
     Section E's original policies are stateless one-liners and cannot execute the
     three-phase slingshot, so the harness measures the *economy* (safe dies, parking is worthless)
     and section O measures the *mechanic* in isolation. A stateful bot that strings slingshots
     together would let the two be compared directly, which is the one balance question still open.
   - **The sea barely reads as water.** At dusk it fogs to almost exactly the sky colour, so the
     causeway and the bridge both look like they cross a void. A slow scrolling normal map (or even
     a horizon-line contrast tweak) would sell "over water" for very little work.
   - **More zone types.** `render3d/zones.js` is now a 5-entry table and the segment-pool pattern is
     proven three times over (tunnel, bridge deck, ramps) — a city or mountain-pass zone is mostly
     a cross-section array and a pool.

---

## 2. Direction & locked decisions (these OVERRIDE the brief)

- **It is a RACE against five AI rivals (2026-12-07)** — lighter traffic, **no
  oncoming traffic**, no flameout death, a finish line. See §0. The endless
  survival game, the opposing lane and the helicopter are retired, not deleted.
- **No music.** The owner had the MP3 bed removed on 2026-09-27. Sound is the
  procedural engine + effects only, behind one SOUND: ON/OFF toolbar button that
  must stay reachable from the title screen and during a race. **When testing in
  a browser, keep the sound OFF** (set `localStorage["jr3d.sfx"] = "0"` before the
  page loads, and never call the sfx voices directly). To work on the SOUND, use
  the audio lab in `tools/debug/hook.js` (`__audioSuite(prefix)`): it renders
  every voice into an OfflineAudioContext — which never reaches the speakers —
  measures level, onset, spectrum and stereo, and saves WAVs to
  `tools/debug/shots/` for a human to audition.
- **Controls are STEER, nothing else.** The owner removed the brake and NOS on
  2026-09-25 ("let's keep it simple") and the dash on 2026-09-26. Do not add any
  button, held input or gesture back without asking — all three were tried and
  each made the game harder to pick up.
- **Spectacle-first.** Comfort is an **opt-in safety net** (Comfort Mode toggle), never a veto — the
  owner is fine on motion comfort.
- **Visual target:** Need for Speed 2 SE — glossy cars, atmospheric varied environments.
- **Tone:** **neutral warm dusk**. The owner rejected loud pink/synthwave. Subtle bloom only.
- **Player car:** **road supercar** (McLaren-F1-ish), not the brief's open-wheel F1. Red, with "J".
- **Road:** gentle sweeping curves, not straight.
- **⚠️ SUPERSEDED 2026-09-10: "auto-accelerate" and "the 2D game is the fun
  benchmark".** Speed is no longer a clock and no longer ported from the 2D game;
  it is a readout of heat. The 2D reference is still the benchmark for *feel*
  (steering, drift, weight) but explicitly NOT for the reward loop, which is the
  thing that was not working. The owner authorised overriding these directly.
- **Landscape-only.**
- **Nightfall is one-way, and menus never leave dusk.** `nightT` climbs 0→1 over ~95 race seconds
  and then holds; it is reset to 0 by `resetWorld()` and only advances inside `stepRace`, so the
  title/name/leaderboard attract scene keeps the art-directed warm-dusk hero shot. A looping
  day/night cycle was rejected — the one-way grade reads as *escalation*, matching how every other
  system in the game (density, cops, opposing traffic) ramps.
- **Neon stays warm.** Billboards and tower strips are amber/sand with one cool teal. The
  no-synthwave rule above still applies at night — no magenta, no grids.
- **Install funnel:** mimic the **original Joshua Racer's** — a splash shown **once**, a
  **persistent** home-screen button, and real instructions where there's no native prompt.
  (This *superseded* an earlier "heavy modal on every load" direction — nagging is out.)
- **No build step.** Three.js via import map, **vendored** under `vendor/` so the PWA works offline.
- **The 2D game is the fun benchmark.** When something feels off, diff against the reference rather
  than inventing — that is how both big feel regressions were found (see §6).

---

## 3. Architecture

**Simulate in 2D `(x, z)`, render in 3D.** Every entity is `x` (lateral offset from the road
**centerline**) and `z` (distance along the road). Collision, AI and scoring are pure scalar `(x,z)`
math that ports ~line-for-line from the 2D reference. **The curve and the 3D rendering only affect
the camera and visuals** — `render3d/road.js` owns `curveAt(z)` → a centerline path `P(z)`; an entity
maps to world `P(z) + x·normal(z)`. **Collision never sees the curve.** The chase cam follows behind
along the tangent with a locked horizon — the **car model** banks, never the camera.

### File map
```
index.html            WebGL canvas + ALL DOM overlays/HUD + CSS + import map (three, three/addons/)
vendor/three.module.js   Three.js r0.160 (vendored)  ·  vendor/jsm/  bloom addons + RoundedBox
manifest.webmanifest · sw.js (jr3d-v16) · icons/*.svg · vercel.json (cleanUrls + cache headers)
api/leaderboard.js    zero-dep Vercel serverless leaderboard (Upstash Redis REST)
.claude/launch.json   preview-server config
src/
  config.js       ALL tuning: PHYS, ROAD, RACE, SPAWN, SCORE, GRADES, CAMERA, STEER, CURVE, FOG, KEYS
  main.js         fixed-1/60 loop, the full state machine, ALL wiring/scoring/collision
  gearbox.js      pure gearAt(speed01) → {gear, rev}; shared by the engine synth AND the tachometer
  juice.js        hitstop / slow-mo / camera-shake trauma model (all Comfort-Mode aware)
  input.js        keyboard + touch + on-screen steer pads (+ clearSteer)
  audio.js        procedural Web Audio: world bus (V8 engine through the gearbox, wind + road roar,
                  tyres, traffic pass-bys, layered impacts, tunnel reverb) + ui bus, compressor +
                  limiter, one SOUND toggle. __renderInto(offlineCtx) is the silent test seam
  heat.js         THE CORE LOOP — one resource: speed + score + life + density
  stages.js       SECTORS — the named, distance-gated chapters a run moves through
  rank.js         lifetime XP → 12 ranks (persistent; deliberately not a power-up)
  tips.js         once-ever contextual coaching — teaches each system in situ
  scoring.js      score accumulator + localStorage hi-score (distance × heat mult)
  hud.js          DOM HUD, tach/gear, popups, pip meter, game-over panel + letter grade
  ui.js           menu overlay manager (title/name/leaderboard/tutorial/paused) + lb render
  leaderboard.js  leaderboard client (fetch/submit + offline cache + pending retry; jr3d.* keys)
  comfort.js      Comfort Mode parameter sets
  render3d/pose.js  what the car's BODY does: nose, lean, road buzz, wheel spin, tyre scrub (pure math)
  (tools/trafficaudit.mjs — what traffic LOOKS like it is doing: pop-in, ranks, lane changes, ghosting, churn)
  pwa.js          SW registration + install funnel (splash/button/banner) + landscape gate
  entities/
    player.js     speed ramp, asymmetric steer ease, LATERAL MOMENTUM + slip, fences, weight transfer
    traffic.js    ported (x,z) sim: spawnRow/gap-lane, no-collision AI, checkTrafficHit, smashCar,
                  TRAFFIC_TYPES, coins (+ checkCoinGrab), SPAWN_ROW_GAP
    cops.js       helicopter sortie sim + barrels + checkBarrelHit (off in the race)
    rivals.js     THE RACE: five AI rivals (pace, lane reading, follow-or-pass, incidents),
                  plus the shared player↔rival rules — rivalDraft, rivalPasses, resolveContacts,
                  placeOf, standings (pure; tools/racetest.mjs drives it headless)
  render3d/
    scene.js      renderer, dusk sky shader, sun SPRITE (layer 1 → excluded from the reflection cam),
                  lights, FogExp2, env cube map; exposes follow(cam)
    road.js       curveAt(z) centerline engine, worldPos(z,x,out), headingAt(z), dynamic road ribbon
    rivals3d.js   the rivals on screen: lite copies of your car (models.js makeCar({lite})) + name tags
    merge.js      mergeParts / mergeStatic — one mesh per material (vehicles, rival cars)
    camera.js     damped chase cam, locked horizon, speed-reactive dolly, snap() for fresh runs
    models.js     player supercar mesh + RAMPAGE aura; setSteer(a), setRampage(on,t)
    vehicles.js   traffic 3D models + makeTrafficView (brake/turn-signal lights)
    coins.js      spinning gold coin pool on the racing line
    nitro.js      glowing aqua nitro canister pool (cool, so it never reads as a coin)
    ramps.js      hazard-striped launch wedges (pooled ribbons off the centerline)
    cops3d.js     helicopter + flaming barrel + reticle pools
    scenery.js    palms + reflector posts + NEON BILLBOARDS (night-only, coast-only)
    environment.js  sea + sand causeway + tunnel pool + BRIDGE (deck/towers/cables) + setNight
    zones.js      zoneTypeAt(z) + zoneBlend(z,type): coast/tunnel/bridge (4200-unit supersection)
    effects.js    speed vignette + FOV kick + speed streaks (dashes that fly outward, `STREAK`)
    postfx.js     EffectComposer: RenderPass → UnrealBloom → OutputPass (fx.render())
```

### The loop (mental model)
`frame()` → `juice.update(dt)` returns a **time scale** (0 during hitstop, <1 during slow-mo) →
fixed-timestep accumulator → `step(dt)` → `render()`.

`step` dispatches on state: `stepRace` (full sim) or `stepAttract` (the auto-driving backdrop behind
the menus — no scoring, no collisions). `stepRace`: updatePlayer → density scaling + wave →
updateTraffic (onPassed/onNearMiss callbacks) → rampage timer/shockwave → updateCops → collisions
(rampage plow / `takeHit`) → coins → combo decay → tickScore → setEngine + upshift detection.

`render`: road.update → place/orient/bank/pitch the car → traffic/coins/cops/scenery/environment →
**shake offset → `follow(camera)` → `fx.render()` → shake restore** → `hud.update(...)`.

**States:** `TITLE → NAME_ENTRY → (TUTORIAL) → RACE ↔ PAUSED → GAMEOVER`, plus `LEADERBOARD`
(reachable from title and game-over). The 3D world keeps animating behind every menu.

---

## 4. What's built

- **HEAT (the core loop):** one bar that is speed, score multiplier, life and
  traffic density. Drains constantly (full → flameout in ~14s of coasting).
  Refills ONLY from risk: the **slipstream** (tuck in behind a car — closer fills
  faster, and you cannot hold it because you are far quicker, so the move is hold
  then swerve late), near-misses (head-on pays ×2.2), air, canisters, coins.
  Crash bills 45%. Zero heat starts a 4s flameout siren; let it run out and the
  run ends. Fill the bar and you enter **OVERDRIVE** — invincible smash-through
  that only sustains itself while you keep hitting cars.
- ~~**DASH**~~ — removed 2026-09-26 (owner). Steer is the only control.
- **Traffic density is INVERTED against heat** (see §0, the DENSITY FIX): the cold
  player gets a slightly busier road, the hot player gets room. Escalation lives
  in the sector table. Cars per row is 2+, always leaving a spare lane.
- **Core:** curved endless road, damped chase cam, rubber-fence edges, fog,
  speed vignette + FOV kick + speed lines, Comfort Mode.
- **Driving feel:** asymmetric steer ease (gentle onset / snappy reversals), **lateral momentum +
  slip → drift**, **6-speed gearbox**, weight transfer (squat/dive), speed-reactive camera dolly.
- **Traffic:** row spawn with a guaranteed shifting gap lane, no-collision AI (gap-wait drift +
  follow/brake), 14 vehicle types, brake + turn-signal lights, smash-aside on impact.
- **Scoring & reward loop:** distance + pass + survival + **precision near-misses** (tighter = up to
  ×1.6 + `PERFECT!`) + combo + **coins on the racing line** + **letter grades** (C/B/A/S).
- **Rampage:** 10 combo near-misses fill a pip meter → ~7s invincible nitrous smash-through, exit
  shockwave, 10-pass cooldown, aura + banner.
- **Threats:** police helicopter (sortie AI, drops flaming barrels above 150 km/h, single→dual) +
  compounding density scaling + a ±18% **density wave** (surge → breather → surge).
- **Juice:** hitstop, slow-mo, camera shake, floating score/milestone popups, speed + combo callouts.
- **Audio:** procedural gearbox engine, full SFX set, heli rotor, one **SOUND: ON/OFF** toggle
  (toolbar, works on the title screen and mid-race). **No music** — removed 2026-09-27 (owner).
- **Environments:** coastal causeway ↔ tunnels ↔ a **suspension BRIDGE** (deck + parapets, pylon
  towers with neon strips, parabolic main cables with hangers), zone-cycled. Bloom. The causeway
  *sinks* under the sea plane at a bridge mouth rather than narrowing, so the transition reads as a
  beach running out into the water.
- **Opposing carriageway:** the outermost lane goes two-way ~34s in (announced with a klaxon +
  banner). Painted as a double-yellow from frame one so the rule is legible before it bites. Head-on
  shaves pay ×2.4 and a head-on crash costs more speed. The gap lane can never be that lane, and any
  car caught in it when the lane opens pulls over.
- **Nitro canisters:** bank up to 6s of overspeed (the speedo genuinely reads past 200 km/h and turns
  cyan). 70% of them sit in the opposing lane once it is live — the risk *is* the reward.
- **Ramps / jumps:** hazard-striped wedges on the open weaving line launch a ~1.6s, 17-unit-high arc
  covering ~175 units (about two traffic rows). Airborne = no traffic or barrel collisions, reduced
  steering authority, air time paid out on landing. The shadow and headlight pool stay on the road.
- **Nightfall:** a one-way dusk→night grade over ~95s — sky, fog, every light and the renderer
  exposure. Headlights + beams + a ground pool + car underglow come up, traffic lamps brighten,
  opposing cars run hotter still, tunnel strips and tower neon blaze, roadside neon billboards light.
- **Shell:** title over a live attract scene, name entry, first-run tutorial, pause + auto-pause,
  game-over panel with grade/stats/actions, online leaderboard.
- **PWA:** manifest (landscape), service worker (network-first shell, `/api/` never cached),
  install splash + persistent button + instructions banner, rotate-to-landscape gate.

---

## 5. Tuning quick-reference

Everything numeric lives in **`src/config.js`**.

| What | Where | Notes |
|---|---|---|
| Drift | `DRIFT` | `minVx` 42 of ~73 max — commitment, not a nudge. `heatPerSec` MUST stay under the 0.040–0.098/s decay or drifting becomes a way to survive without traffic |
| Sectors | `src/stages.js` `SECTORS` | distance thresholds + per-sector night/oncoming/cops/density. Endless past the table |
| Chain | `CHAIN` | `window` 3.2s to lapse, `cap` 30 × `step` 0.04 → ×2.2 max, `draftMin` 0.45s to count a slipstream |
| Ranks | `src/rank.js` `RANKS` | cumulative lifetime score thresholds |
| **THE WHOLE GAME** | `HEAT` | `drainBase`/`drainScale` set how long coasting buys you; `nearMiss`, `draftRate`/`draftRange`, `airRate`, `canister` are the refills; `crash` (0.45) is why hot = safe; `speedFloor` (0.60) **must** stay above the fastest traffic or cold becomes a death spiral |
| Traffic amount | `SPAWN_ROW_GAP` (125) + `HEAT.densityMul` (0.28, inverted) | see the density dials table below — **run `tools/densitytest.mjs` after any change** |
| **Drift / looseness** | `PHYS.grip` (10) | **lower = more slide**, higher = planted/on-rails |
| Nose angle | `STEER.travelYaw` (0.42), `yawIntoTurn` (0.08), `driftYaw` (0.40), `yawHz`/`yawDamp` (3.0/0.75) | read by `render3d/pose.js`. `travelYaw` is the share of the real direction of travel the nose shows; `driftYaw` only applies while slip agrees with the steer — **never let slip drive the nose on a release** (§6) |
| Steering rate | `PHYS.steerSpeed` (112), `steerEase` (16) | ease is **×3.5 on release/reversal** — do NOT make this symmetric (§6) |
| Lean / pitch | `STEER.bank` (0.06) + `bankAccel` (0.17), `rollHz`/`rollDamp` (2.2/0.45), `.pitch` (0.030) | lean is mostly lateral **acceleration** on a spring, a little lateral speed |
| Tyre smoke / screech | `STEER.scrubFrom` (0.5) + `main.js` `skidLevel` | slip past this = scrubbing; lane changes get `0.3 × lateral` only |
| Road buzz / lens shiver | `STEER.buzzLift`/`buzzRoll`, `comfort.js` `speedBuzz` (0.0022) | both scale with speed² near the top |
| Camera look-ahead | `CAMERA.lookLead` (0.09 s) | how far the aim leads your lateral velocity |
| Speed | `PHYS.maxSpeed` (108) | the low road-scroll lever; km/h = `speed/maxSpeed*200` |
| Gears | `src/gearbox.js` `BANDS`, `REV_FLOOR` (0.55) | floor sets the shift drop (~43%); 0.34 was far too much |
| Camera | `CAMERA` back 16 / height 11 / `backAtSpeed` 5 / `dropAtSpeed` 2.6 / `lateralFollow` 0.62, fov 62 + `fovKick` 10 (comfort.js) | the chase also lags ~speed/`posDampK` (≈14 u flat out). Framing was 24/7/0.5 at 66+13 until 2026-09-29 — see TUNING_LOG |
| Rampage | `RACE.rampage*` | |
| Difficulty | `RACE.density*`, `densityWaveAmp/Period`, `copTriggerKmh` (150) | |
| Coins | `RACE.coinRowChance` (0.28), `coinsPerTrail` (3), `SCORE.coinValue` | spawn on the **open gap lane** |
| Precision | `SCORE.precisionMax` (0.6), `precisionPx` (9) | |
| Grades | `GRADES` | C/B/A/S thresholds |
| Palette / sun | `render3d/scene.js` | `toneMappingExposure` 1.22, `SUN_DIR` |
| Bloom | `render3d/postfx.js` | threshold **0.96** — high so only emissives/sun bloom |
| **Opposing lane** | `ONCOMING` | `startSeconds` 34, `gap` 380 (≈1 car every 4.3s), `nearMissMul` 2.4, `hitSeverity` 0.75. `lane` 0 is assumed by the road texture's double-yellow — changing it repaints correctly, but re-check `WITH_FLOW_MIN_X` in traffic.js |
| **Nitro** | `NITRO` | `seconds` 2.6, `maxStock` 6, `chance` 0.10/row (≈every 11s), `riskyLaneChance` 0.7 |
| **Ramps** | `JUMP` | `takeoffVy` 34 + `gravity` 46 → ~1.6s air, ~17u peak, ~175u covered. `minGapZ` 620 floors the spacing at ~1 per 1300u |
| **Nightfall** | `NIGHT` | `startAfter` 12s grace, then 0→1 over `fallSeconds` 95. Exposure 1.22→0.74 is the only lever that also dims the baked reflection cube map |
| Zone schedule | `render3d/zones.js` `PATTERN` | 4200-unit supersection: coast 0–1400, tunnel →1980, coast →2760, **bridge →3560**, coast →4200 |
| Bridge geometry | `render3d/environment.js` | `SEA_Y` −8.5 (lowered so the deck has air under it), `TOWER_SPACING` 190, `TOWER_H` 48, `CABLE_SAG` 33 |

---

### Feel dials

| Want to change | Knob | Now |
|---|---|---|
| Slingshot payout | `SLINGSHOT.heatMul` / `scoreMul` | 1.8 / 2.2 |
| How long after leaving a tow a shave still counts | `SLINGSHOT.window` | 1.6s — generous, because it only ever pays on the SAME car |
| Hill size | `CURVE.elevAmp1/2` | 9 / 6 → road spans y 0–30 |
| Hill length | `CURVE.elevFreq1/2` | ~1100 / ~2600-unit wavelengths |
| Contact nudge | `vehicles.js` `MAX_NUDGE_X` 4 / `MAX_NUDGE_Z` 10, player model ±4.95 × ±9.1, traffic drawn at 0.85 | render-only: a touching car is drawn pushed clear; `trafficView.onContact` (main.js) does the scrape + sparks |
| Traffic rhythm | `stages.js` `set` (3 → 6 rows per set), `traffic.js` `SET_TIGHT` 0.9, swing × `traffic.rhythm` (= heat) | mean spacing is preserved; the breather is `set − (set−1)·tight`. Two-lane gap jumps only on the first row after a breather |
| Traffic weight | `stages.js` `heavy` (0.36 → 0.50) | share of trucks + buses; never below the old uniform 5/14 |
| Lens punch | `effects.punchLens(deg)` calls in `main.js` | shave +1.5…+4.5 (by tightness), OVERDRIVE +9, smash −1.5, crash −5; decays at 6/s, attacks in ~2 frames; Comfort Mode ignores it |
| Slipstream on screen | `effects.update(dt, speed01, draftClose)` | tow closeness adds +0.32 vignette, +1.0 streak intensity, +0.5 streak speed; attack 10/s, release 5/s |
| Near-miss time dip | `juice.slowMo(0.18, 0.55)` on shaves ≥ 0.55 tight | eased; costs the same sim time as the old 50 ms freeze |
| Camera roll | `CAMERA.roll` | 0.055 rad (~3°); Comfort Mode sets 0 |
| Warm-up | `floor` on COAST RUN in `stages.js` | 0.22 — heat cannot drain below it in sector 1 |
| Overdrive trigger / length | `HEAT.overdriveAt` / `overdriveDrain` / `smash` | 0.95 / 0.16/s / +0.05 per car — **only smashes feed it** |
| Clutch save | `HEAT.clutchAfter` / `clutchScore` | 1.5s of siren / +1,000 |
| Traffic flinch | `FLINCH_TIGHT` / `FLINCH_VX` / `FLINCH_T` in `entities/traffic.js` | 0.35 / 24 / 0.4s |
| Speed streaks | `STREAK` in `render3d/effects.js` | `band` (speed01 fade-in 0.5→1.02), `k` (how fast they fly), `alpha`, `gap` (empty wedge over the car). Length = travel in `shutter` s, so fast = long |
| Sound mix | `audio.js` peaks; measured with `__audioSuite()` (tools/debug) | short-term loudness, dBFS: crash −18, tight shave −20, engine −20, loose shave −28, tyres/wind −29/−30, pass-by −32, chain note/coin −34. Impacts and the shave sit at or above the engine; UI sits under the world. Stress peak −4.6, the limiter at −3 |
| Smoke/spark density | `render3d/particles.js` emitter rates | smoke `10 + 64×intensity`/s (intensity = scrub), sparks 90/s |

### Density dials — **run `node tools/densitytest.mjs` after touching ANY of these**

| Want to change | Knob | Now |
|---|---|---|
| The race | `RIVALS` in config.js | 12 km; paces 0.90 / 0.875 / 0.845 / 0.805 / 0.76 of top speed; skill 0.65–0.95; band ±5% beyond 220 u; +0.06 heat per place gained |
| Traffic weight | `TRAFFIC` in config.js | rows 150 apart (`SPAWN_ROW_GAP`), 1 car + 35% chance of a 2nd (+0.5 × (density−1)) |
| How far apart rows are, before multipliers | `SPAWN_ROW_GAP` (`entities/traffic.js`) | `TRAFFIC.rowGap` (150; was 125 before the race) |
| How much busier the road is when cold than hot | `HEAT.densityMul` | 0.28, **inverted** — see `heatDensity()` |
| Per-sector escalation | `density` in `src/stages.js` | 1.00 → 1.28, endless caps at 1.45 |
| Surge/breather swing | `RACE.densityWaveAmp` | 0.10 |
| Cars in a row | `spawnRow` `extra` factor | `(dm−1) × 1.5`, floor 2, **always one spare lane** |

**The rule: worst-case THREAD RATIO must stay above ~2.2.** Below 2.0 the rows
that shift the gap two lanes at once (5% of them) become unavoidable rather than
hard; below 1.0 the game is literally impossible.

---

## 6. How to run & verify

**No build.** Serve the folder statically:

```bash
npx -y serve -l 8099 .
```

**Two verification paths — pick by what you changed:**

**A. Headless (fast, deterministic — prefer this for sim/logic).** `config.js`, `player.js`,
`traffic.js`, `gearbox.js` and `scoring.js` are **pure logic with no DOM or Three.js**, so you can
import them in plain node and assert on real numbers. This is how drift, gear shifts, weight
transfer, coins, precision and the density wave were all verified — far faster than driving a
browser, and it still works when browser tooling is unavailable:

```js
import { pathToFileURL } from "node:url";
const imp = (p) => import(pathToFileURL("D:/Claude Code/Joshua Racer 3D/src/" + p).href);
const { makePlayer, updatePlayer } = await imp("entities/player.js");
// ...step the sim and assert on the numbers
```

**B. Browser (for anything visual).** Claude-in-Chrome MCP → `tabs_context_mcp{createIfEmpty:true}`
→ `navigate` to `http://localhost:8099/?fresh=N` (bump N to bust cache) → `javascript_tool` to drive
→ `computer` screenshot.

**Always** `node --check` every changed file first — it catches typos in seconds. The headless path
now also covers the opposing lane, nitro, ramps and the jump arc — see the pattern in §6A below.

**§6R. `node tools/racetest.mjs [worlds] [overrides]`** — THE RACE harness, the
balance instrument since 2026-12-07. Seeded whole races mirroring `stepRace`
(rivals, tows, shaves on rivals, contact, places, the line) with the NOVICE,
RACER, EXPERT and PRO bots; prints each one's spread of finishing places and
three checks. Sweep a value without editing the source:
`node tools/racetest.mjs 63 drainBase=0.02 pace=0.97` (`pace` scales every rival).

**§6B. `node tools/heattest.mjs`** — the ECONOMY harness (the endless game's; its
bots no longer die of flameout, because the race has none). Sections G/H print the
sector and rank ladders (I, L and M were the NOS/brake/tow-decay checks and
went with those systems); **J** sweeps drift across
weave styles (this is what caught the slip-vs-velocity bug), and **K** asserts the
fire can actually kill: grazing must die, doing nothing must die at exactly
`flameoutSeconds`, and one real shave must visibly buy time, and the most important
test in the repo, because the design claim *is* a set of numbers. It measures:
how long coasting buys you; what shave rate holds a given heat; that a crash at
95% is survivable and at 35% is fatal; that a stone-cold car still out-runs the
fastest traffic (or cold is an inescapable death spiral); and it runs two bots
through the real sim — a COWARD that never takes a risk and a RACER that plays
the slipstream line. **The coward must die in well under a minute and the racer
must reach overdrive.** If that inverts, the loop is broken no matter how it looks.

**§6A. `node tools/simtest.mjs`** — the checked-in headless suite. What it asserts (extend it when
you touch the sim; it
caught a real fairness bug where cars stranded in the opposing lane would have been driven through
head-on): jump air time/height/distance; air-steering authority ratio; opposing cars stay in their
lane and same-direction cars never enter it; encounter cadence; the guaranteed gap lane is never the
opposing lane; pickup/ramp spawn rates; that airborne disables traffic hits, coins and nitro; and
that a ramp triggers exactly once and only in its own lane.

### Traps (hard-won — read before debugging)

- **Difficulty dials that multiply are not additive in feel — they compound into
  a wall.** Heat density × sector density × the tension wave, each individually
  "reasonable", produced a road 4× tighter than any one of them implied, at the
  exact moment the player was fastest. Whenever you add a multiplier to spacing,
  run `tools/densitytest.mjs` and read the worst-case row, not the typical one.
- **A reward that raises difficulty is a trap when the reward is also the fuel.**
  Heat bought speed, score AND traffic density; the first two are rewards and the
  third was a punishment wearing a reward's clothes. If a resource does four jobs
  (this one does), check each job separately at both ends of its range.
- **Driving the game from the devtools console blurs the window, and
  `window.addEventListener("blur", autoPause)` pauses the race.** The symptom is
  a dark screen with a live HUD whose numbers are frozen — it looks exactly like a
  render crash and is not one. Check `document.getElementById("paused").className`
  before debugging anything else.

- **The harness was UNSEEDED until the FEEL pass, and its verdicts were noise.**
  The traffic sim calls `Math.random()` dozens of times a second, so identical
  code produced "died at 48s with 3.5k" and "survived 120s with 65k" on different
  runs. Any balance claim made before that is worth exactly nothing. It now seeds
  `Math.random` per run and reports the **median of 7 fixed worlds**, and every
  bot drives the same seven. If you add a bot, run it through `SEEDS` too.
- **Road elevation: WAVELENGTH matters more than AMPLITUDE.** The first pass used
  ~700-unit hills, which sounds generous until you remember the view is only 320
  units deep — a whole crest fitted inside the frame, climb cancelled descent, and
  the net change across the visible road was **4 units**. It read as dead flat.
  At ~1100 units you spend seconds climbing toward a horizon you cannot see past.
  Measure with harness section N, not with your eyes.
- **A near miss needs the pass to be inside 18 units, and a lane is 22.4 wide.**
  So a clean one-lane-over pass scores *nothing* — you have to squeeze. This is
  deliberate (it is what makes a shave a skill) but it bites when writing bots:
  steering "until you reach the offset" overshoots, because releasing full lock at
  ~90 u/s of lateral velocity carries another ~9 units before grip bleeds it off.
  Hold the line instead of aiming at it.
- **Anything drawn on the road must add `v.y` now.** `road.worldPos()` returns a
  real height. Everything that used to write a literal `0` (or an absolute height
  like the bridge cables) has been converted, but new geometry will float or sink
  if it forgets. Anything longer than a few units also needs pitching by
  `road.gradeAt(z)` — over a bus's 22 units a 6% grade is 1.3 units of nose.
- **`navigator.vibrate` logs a console error on every call before a real user
  gesture**, so haptics are gated behind the first `pointerdown`/`keydown`
  (`src/juice.js`). A *synthetic* keydown satisfies the gate but not Chrome, so
  driving the game from the console will still print those errors — that is the
  test harness, not a bug.
- **`gl_PointSize` is in PHYSICAL pixels and scales as `300/distance`.** At the
  chase camera's ~25 units with DPR 2 that is ~24 screen pixels per unit of
  `aSize`. The first particle pass shipped smoke at `aSize` 10 — 240px beach
  balls. Smoke wants to be wide and nearly transparent; sparks small and bright.
- **The preview pane stops `requestAnimationFrame` entirely while hidden**, so
  waiting does nothing and each screenshot advances about one frame. To actually
  drive the game, replace `window.requestAnimationFrame` with a capture-only stub
  and call the stored callback in a loop — the pattern is in this session's
  transcript. Note that screenshots can lag the JS state by a frame or two, so
  read the DOM for truth and use the picture for looks.
  **Better: the DEBUG BUILD.** `_debug.html` + `src/_debug_main.js` are generated
  (both git-ignored — **delete them before `vercel --prod`**, and check the live
  site 404s on them): the page forces sound OFF, stubs rAF before the modules
  load, blocks the blur/visibility auto-pause, and loads a copy of `main.js`
  that ends with `window.__jr3d = { player, traffic, heat, pose, car, ... }`
  plus `clearTraffic()` / `setHeat()`. With that you can empty the road, pin
  the heat, steer with synthetic key events, and FILM a manoeuvre: draw the
  WebGL canvas into a 2D canvas right after each stepped frame (same task, so
  the drawing buffer is still valid) and tile the frames with state labels.
  **The tooling lives in `tools/debug/`** (it used to live in a session
  scratchpad and was wiped): `python tools/debug/mkdebug.py` writes the build
  (`--clean` removes it — do that before every deploy); `hook.js` is what it
  injects (`__boot(heat)`, `__step(n)`, `__steer(-1|0|1)`, `__film(...)`,
  `__shot(name)`, `__frame()` camera framing stats); `shotserver.py` (port
  8098, run it in the background) receives frames the page POSTs and writes
  them to `tools/debug/shots/` (git-ignored), where you can open them as
  images — **the browser pane is often hidden, and then screenshots are stale,
  so save frames to disk instead of screenshotting**; `sheet.py` tiles saved
  frames into a before/after contact sheet.
  **If the pane is hidden the stub is too late** — the pending frame was queued
  with the REAL rAF and never fires, so the stub never captures anything. Copy
  `index.html` to an untracked `_debug.html` with the stub (plus capture-phase
  `blur`/`pagehide`/`visibilitychange` blockers) in a `<script>` ahead of the
  import map, open that, and **delete it before deploying**. Step in chunks of
  ≤300 frames per call; bigger calls time out.

- **The SOUND button is drawn at boot, before any gesture**, but `initAudio()`
  only runs on the first tap. So `audio.js` reads the saved `jr3d.sfx` at module
  load; when it only read it inside `initAudio()`, the button said ON to a player
  who had switched sound off, right up until they touched the screen.

- **The debug build's frame stepper dies on a browser-pane screenshot.** The
  stub in `tools/debug/hook.js` holds one rAF callback; after a `computer`
  screenshot the next `__step` no longer advances anything (no exception). Save
  frames with `__shot()` / `__film()` instead, or reload. The real game (real
  rAF) is unaffected — verified running through a screenshot in real time.
- **A bot left on a lane LINE farms near misses** off every car in both lanes
  (11 units from each centre = a near-perfect shave, no contact). A real tactic,
  and a real risk the moment a car changes lane — but it made racetest's old
  COWARD bot look competent. Bots that mean "no risk" must hold a lane centre.

- **A breather is a stretch with nothing to shave.** Variance in when traffic
  arrives costs a player near empty more than it gives back — the first rhythm
  pass swung for everyone and doubled the competent bots' heat deaths. The swing
  is scaled by heat for that reason; keep it so. And judge traffic changes over
  ~190 seeded worlds (heattest's seeds, more of them): any change to how many
  random numbers the spawner draws reshuffles every world, and at 7 or even 21
  worlds the death counts swing by 3-4× on noise alone.

- **Never move the traffic spawn point further out to hide pop-in.** Density
  answers HEAT at the moment a row is spawned (`heatDensity`: the busier road
  that pulls a cold player back), so rows born at 440 instead of 220 arrived
  ~3 s late to a player who had gone cold, and the bots died twice as often
  over 21 worlds. Pop-in is hidden by the fog FADE in `vehicles.js` instead.

- **Never slow time through the fixed-step accumulator.** `frame()` steps the
  sim in whole `FIXED_DT` steps, so a 0.45 time scale moved the world on two
  frames in five and showed the same picture on the rest: OVERDRIVE, CLUTCH and
  every slow-mo juddered at ~27 fps. While `juice.update()` returns 0 < scale < 1
  the sim now takes fractional steps every frame. Hitstop (scale 0) is a true
  freeze and belongs only to IMPACTS — on a near miss it read as a frame hitch.

- **Never let slip drive the nose on a release.** Slip is (target lateral
  speed − actual) and flips sign the moment you let go, so a nose driven by it
  swings the wrong way while the car is still sliding the other — a fishtail on
  every single lane change. `pose.js` only adds slip while it agrees with the
  steer. Same family: roll from lateral SPEED hangs at an angle; roll from
  lateral ACCELERATION rocks, which is what weight looks like.
- **Node probes: never cache-bust a module URL** (`?v=...`). The importing
  modules load `../config.js` without the query, so you get two config objects
  and a tweak you make to one silently never reaches the code under test.

- **Anything that feeds heat during OVERDRIVE makes it permanent for a good
  player.** Its drain (0.16/s) is less than a skilled shave rate pays, so when
  shaves counted, overdrive never ended. Only smashes feed it now; if you add a
  new heat source, gate it on `!heat.overdrive` too, and check harness section Q.

- **`localhost:8080` is hijacked.** Another local project ("Just A Scanner") has a service worker and
  sometimes a server on :8080; it will serve *the wrong app* and waste a lot of time. **Use 8099.**
- **`npx serve` dies silently.** If requests start failing, just restart it.
- **A backgrounded Chrome tab pauses `rAF`** (`document.hidden === true`), so the loop freezes and
  screenshots look stale or blank. Re-navigate to wake it, then screenshot quickly. To measure the
  sim regardless, add a temporary `window.__jr3d = { tick, draw, ... }` hook — **and remove it after**.
- **Service worker serves stale code.** Bump `VERSION` in `sw.js` **and** keep its `ASSETS` list in
  sync when adding files (or offline launch breaks). To force-refresh a test tab: unregister via
  `navigator.serviceWorker.getRegistrations()` + delete `caches.keys()`, then reload.
- **A one-frame impulse gets smoothed away.** A crash's speed loss lasts a single frame; a symmetric
  ease erases it entirely (the nose-dive silently never happened). `player.accel01` uses an
  **asymmetric rate** (snap 40 down / recover 6 up). The same lesson applies to any impact response.
- **Speed changes made *outside* `updatePlayer` are invisible** unless you compare against
  `p.lastSpeed` (the previous frame's end), not `p.speed` at this frame's start — `applyCollisionLoss`
  mutates speed externally on every crash.
- **three.js: `+rotation.x` pitches the nose DOWN.** Squat under power is *negative*.
- **Anchor `index.html` `<style>` edits precisely.** An over-broad "replace from X to `</style>`"
  once deleted every menu-overlay rule and blanked the title screen.
- **A "drift" here is LATERAL VELOCITY, not `slip`.** Slip is the gap between
  where the wheels point and where the mass is going, which sounds like the right
  measure and is not: it spikes for ~0.2s after a steering change and then pins
  HIGH while you grind along the barrier, because the wall holds `vx` at zero. A
  slip-based drift therefore paid out for wall-riding and gave nothing at all for
  committed driving — the harness showed a hard weave banking **zero** drifts
  while a lazy one banked eighteen. `|vx|` is the honest measure.
- **A long slide must auto-bank.** Threading dense traffic can hold a drift open
  indefinitely, and an unbroken drift that only pays on exit pays nothing — the
  better you drifted, the less you got. `DRIFT.maxSeconds` pays out and continues.
- **The flameout clock must run BELOW a threshold, not at exactly zero.** Any
  positive gain used to clear it, and a grazing slipstream frame happens
  constantly in traffic, so the player floated at 0.001 forever and the fire
  could never kill anyone. `HEAT.flameoutClear` is the escape bar now.
- **The HUD must scale off viewport HEIGHT, not fixed px.** A landscape phone is
  ~375px tall, so every hard-coded size was roughly double what it should be
  there: the score collided with the toolbar and the NOS pad sat on the car. The
  big readouts now use `clamp(min, Nvh, max)` and the heat-bar hint hides under
  430px. **Check any new HUD element at 667×375, not just on desktop.**
- **A `nowrap` banner will clip on a phone.** The longest contextual tip is 494px
  and the 74vw cap on a landscape phone is ~493px, so it silently truncated the
  last word. Tips wrap now.
- **`road.reset()` must be called on every fresh run — and it now is.** `prune()` only ever moves
  the centerline's `baseI` FORWARD, so after ~570 units the samples for small `z` are gone. A restart
  puts the player back at `z = 0`, where `centerlineAt` clamped to `baseI` and then *extrapolated*
  thousands of steps backwards: positions stayed on a straight line but the **heading ran away**
  (measured 3.017 rad — the car facing backwards), so the car and the whole road loaded skewed. This
  was a long-standing bug, not a new one; `resetWorld()` now calls `road.reset()` first. If you ever
  teleport `player.z` (a debug hook, a level skip), you must warm the centerline out past the target
  first or you will hit the same thing as NaN-filled geometry and a black screen.
- **The "slanted car after crash" bug is fixed — don't re-diagnose it from scratch.** The dominant
  cause was crashing *while holding the steer pad* (you crash *because* you were swerving), so the car
  re-banked the instant control resumed. Fixed with `player.steerLock` (0.45s neutral-steer recovery
  set in `takeHit`), plus per-`pointerId` window pointer-release in `input.js` and `chase.snap()` on a
  fresh run. With no input held the car was always straight — it was never a stuck sim state.

---

## 7. Leaderboard (how it works + how to bring it back)

- **`api/leaderboard.js`** — zero-dep Vercel serverless function at `/api/leaderboard`. Reads
  `UPSTASH_REDIS_REST_URL`/`_TOKEN` (or the `KV_REST_API_*` aliases). Keys: `jr3d:lb:v1` (sorted set,
  best-per-name via `ZADD GT`) + `jr3d:lb:meta:v1` (hash). Light per-IP rate limit. `GET` → top 20,
  `POST` → submit + refreshed board.
- **`src/leaderboard.js`** — client: 6s timeout, localStorage cache, one-shot pending-submit retry.
  `submitScore` is fire-and-forget from `endRun()`.
- **Status codes tell you the fault:** `503` = env vars missing → "LEADERBOARD UNAVAILABLE".
  `502` = the function ran but Redis failed → check the Vercel **runtime logs**, which now log the
  cause (`redis 401` = bad token; **`fetch failed` = host unreachable / DB gone**).
- **Locally there is no `/api`**, so GET 404s and the client falls back to cached/offline. Expected.

**To restore it:** create a free DB at upstash.com (Regional, e.g. Mumbai) → copy the **REST**
`UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (leave "Read-Only Token" unticked — the game
writes) → Vercel → `joshua-racer-3d` → Settings → Environment Variables (Production) → **Redeploy**.
Verify: `GET https://joshua-racer-3d.vercel.app/api/leaderboard` returns `{"entries":[...]}`.

---

## 8. Deploy

Both CLIs are installed and authenticated (`gh` as `shadow07-code`, `vercel` as `antonysajan-9019`).

```bash
git add -A && git commit -m "..." && git push origin main
vercel deploy --prod --yes
```

**Pushing does NOT deploy.** The Vercel project is not git-connected — every deployment in its
history was made manually by the CLI. A `git push` updates GitHub and leaves the live site on the
previous build, so the `vercel deploy` line above is always required.

Vercel serves this as a **static site + `api/` function, with no build command**. Always bump the
`sw.js` `VERSION` first, then confirm the live worker after deploying:

```bash
curl -s https://joshua-racer-3d.vercel.app/sw.js | grep VERSION
```

**Definition of done (from the brief):** a deployed PWA on a Vercel URL that plays like Joshua 1
Racer, installable + offline-capable, with the online leaderboard live. ← all met except the
leaderboard, which is blocked on §1 item 1.
