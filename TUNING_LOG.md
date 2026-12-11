# Tuning log

One entry per polish-loop iteration: **what** changed, **why**, and the
**evidence** (harness numbers, node probes, filmstrips). Newest first. Anything
here can be reverted on its own — each entry is one commit.

## Backlog (noticed, not yet done — pick from here, re-rank as you go)

- PLAY THE RACE (a human, not a bot) and tune rival paces / race length from it.
- The leaderboard should rank race TIME once the database is back (HANDOFF §1).
- The chase camera follows by lerping world position, so it lags ~speed/posDampK behind and cuts corners on curves; a road-space follow would make the distance deliberate.
- Phone performance on a real device: the bloom pass at DPR 2.
- racetest's bots never bank drifts or take ramps/nitro — a bot that does would price those refills in the race.

## 2026-12-11 — drifting can't stand in for racing (jr3d-v45)

- **What:** `DRIFT.heatPerSec` 0.075 → 0.03.
- **Why:** the race cut the heat drain to 0.015 + 0.022h, and drift heat was never cut with it: weaving left-right down an EMPTY road (no traffic, no rivals) now out-earned the drain — free speed without engaging anything, the exact thing the drift design forbids.
- **Evidence:** weave probe (60 s, empty road, from 50% heat; scratch `weave.mjs`, pattern in the 2026-12-11 transcript): every 0.6 / 1.0 / 1.6 s → 41% / **76%** / **70%** before, 1% / 11% / 22% after. racetest unchanged (its bots do not bank drifts); harnesses clean.

## 2026-12-07 — THE RACE: five AI rivals, lighter traffic, no oncoming (jr3d-v44)

- **What:** the endless survival run became a race (owner: "an actual racing game with lighter traffic, no incoming traffic, AI racing rivals"). Five rivals (`entities/rivals.js`, `render3d/rivals3d.js`), a 3-2-1-GO grid start from the back, a 12 km finish line, live place / gap / field-on-a-bar HUD, a results screen with the finishing order. Rivals are tows, shaves and places (each pays heat); contact is racing contact. Traffic: one car a row, sometimes two, rows 150 apart; no opposing lane, no helicopter; stages LIGHTS OUT → FINAL SPRINT. No flameout death. Heat drain 0.040+0.058h → 0.015+0.022h, crash 0.45 → 0.30 heat. Rival cars are lite copies of yours merged to one mesh per material (`render3d/merge.js`, shared with traffic).
- **Why:** the owner's direction. The drain cut is measured: half the traffic is half the fuel — at the old drain a careful, skilled bot averaged 23% heat and could not catch the slowest rival.
- **Evidence:** `node tools/racetest.mjs 63`: NOVICE mean P5.5 (never wins), EXPERT P3.3 (3 wins in 63), PRO P3.3 (2 wins), RACER (crashes ~41 a race) P5.9; every rival finishes every race; winner ~2:08. densitytest worst 3.05 (lighter rows), heattest/simtest clean. In the browser (sound OFF): countdown 3-2-1-GO, P6 → overtakes, finish → results with the field; the real game verified running in real time.

## 2026-12-02 — AUDIT 9: a busier opposing lane — tried, NOT shipped

- **What was tried:** a per-sector multiplier on the opposing lane's car rate (WRONG WAY 1.0 → RED LINE 1.6).
- **Why it was dropped:** it did not show — hot, late cars in view 5.9 → 6.0 — because the stream is thin to start with. A version that shows (~6×, a car every ~70 units) turns the lane into a wall: the nitro canisters there and the head-on shaves become a different risk/reward, which the bots (they never use that lane) cannot measure. Recorded in AUDIT.md §3 as an owner call.
- **Evidence:** late-game start at AIR PATROL, 150 s, 189 worlds: RACER deaths 56 → 56, EXPERT 32 → 39 (within noise), scores +1-2%; densitytest B as above.

## 2026-12-01 — AUDIT 8: traffic in sets and breathers; fairer two-lane rows; heavier later sectors (jr3d-v43)

- **What:** rows now come in SETS (`stages.js` `set`: 3 rows in the opening → 6 at RED LINE) at `SET_TIGHT` 0.9× the base spacing, then a breather sized to keep the mean spacing unchanged — with the swing scaled by heat (`traffic.rhythm`), so a cold player still gets a steady stream; the gap lane's two-lane jump only comes on the first row after a breather; and the share of trucks + buses rises by sector (`heavy`, 0.36 → 0.50; the old uniform mix was 0.357).
- **Why:** the hardest rows (two-lane jumps) could land anywhere, worst thread ratio 1.67; and the later sectors looked no heavier than the opening. (The audit's other claim — that rows arrive like a metronome — turned out overstated: measured at the player they already arrive with a 59-80% spread.)
- **Evidence:** densitytest worst 2.79 → 2.43 (in-set, full heat; floor 2.2), two-lane rows 1.67 → 2.31. 189 seeded worlds, faithful harness: RACER deaths 22 → 24, EXPERT 52 → 41 (+10% score), NOVICE 37 s → 37 s, 189/189 reach RUSH HOUR. REJECTED on the way: the full swing for everyone (RACER deaths 4 → 9-12 of 63, EXPERT 10 → 16-18 — breathers starve a player near empty) and a lighter opening mix (starved the first-run bot).

## 2026-12-01 — AUDIT 7: the balance harness drives the road the game serves (tools only)

- **What:** `heattest.mjs` runBot (and `trafficaudit.mjs`) now mirror `main.js` stepRace: row spacing = `SPAWN_ROW_GAP / density × tension wave`, the opposing lane opens at WRONG WAY, the helicopter's barrels arrive at AIR PATROL, and head-on crashes are billed like `takeHit` bills them.
- **Why:** the harness set the density but never the row SPACING (so every bot drove rows 125 units apart, where the game closes them to ~76), and never opened the opposing lane or sent the helicopter — every balance number from sector 4 on was measured on an easier road than a player gets.
- **Evidence (same code, old harness → faithful harness, 7 worlds):** NOVICE lives 30 → 42 s and reaches sector 3 (denser rows = more fuel for a cold player — the game is kinder to beginners than claimed); EXPERT crashes 25 → 33 and tops out at sector 4, not 5; RACER/EXPERT deaths 2 → 1 of 7; Q still ✔ (NOVICE 7/7 to RUSH HOUR). 21-world baseline: NOVICE dies 21/21 at 40 s (all reach RUSH HOUR), RACER 2/21, EXPERT 2/21.

## 2026-12-01 — AUDIT 6: a traffic car is 7 draw calls, not 17 (jr3d-v42)

- **What:** each vehicle type's parts are merged into one geometry per material (paint, glass, trim, tyres, rims, tail lamps, head lamps, taxi sign) and that shape is built once and shared by every car of the type (`vehicles.js` `vehicleShape` / `mergeParts`). Turn signals stay separate (each side blinks on its own); the oncoming headlight beams are only drawn once night brings them up.
- **Why:** a car was 17–20 separate meshes; on a phone, draw calls are the frame-time cost that scales with traffic.
- **Evidence:** same seeded run, traffic-only cost per frame (render with vs without the cars, all passes): 64–107 → 28–45 draw calls for 4–7 cars (~15 → ~7 per car); meshes per car 17.2 → 7.2. A fixed line-up of every vehicle type renders the same (0.35% of pixels differ, all in the random speed streaks). Harnesses identical (render-only).

## 2026-11-03 — AUDIT 5: the camera shakes for impacts; the gearbox holds a gear (jr3d-v41)

- **What:** `juice.addShake` removed from every non-physical event — upshifts, near misses, chain and speed milestones, drift banks, heat tiers, nitro grabs, clutch saves, sector klaxons. Kept for crashes, smashes, the barrier, landings, ramp take-offs and a head-on's air buffet; OVERDRIVE in/out reduced (0.5 → 0.3, 0.35 → 0.2). Gearbox: `shiftAt()` with hysteresis (upshift at the line, drop a gear only 35% of the band below it) now drives the engine, the HUD and the shift bark.
- **Why:** shake is the camera saying "something hit you". It was firing ~57 times a minute for things that hit nothing (EXPERT bot: 20 shaves, 25–32 upshifts, 4 heat tiers a minute), so a real knock had nothing to stand out against. The gearbox mapped speed straight to a gear and hunted when speed hovered at a boundary.
- **Evidence:** non-impact shake triggers ~57/min → 0. Gear hunts (A→B→A within 1.5 s, crash recoveries excluded) 1.8/min → 0; upshift barks 32 → 25.5/min. Harnesses unchanged (presentation only).

## 2026-11-03 — AUDIT 4: cars touch instead of passing through each other (jr3d-v40)

- **What:** while the player's model overlaps a car's model without a crash, `vehicles.js` nudges that car's DRAWN position out along the shortest way (≤ 4 u sideways, ≤ 10 u nose-to-boot), easing back once clear; each new touch fires `onContact` → a scrape on that side, sparks off the contact point, a knock through the body, a 12 ms buzz. The sim and its forgiving hitboxes are untouched.
- **Why:** the hitboxes are deliberately forgiving (a clipped corner is a dodge, not a death), which left the two models overlapping by up to ~9 units — nose into boot — with no reaction at all: a good driver's car passed straight through another 30 times a minute, mostly in the game's core move (tuck into a tow, swerve out late).
- **Evidence:** trafficaudit TOUCHES (true model sizes, drawn at 0.85): EXPERT 29.5 touches/min, 3.08 s/min overlapping → 0.02 s/min left overlapping after the nudge; NOVICE 4.5/min → 0. Film: at dz 11 on a late swerve the truck is pushed clear, no interpenetration. Harnesses identical (render-only).

## 2026-11-03 — AUDIT 3: traffic comes out of the haze; bodies are reused (jr3d-v39)

- **What:** every vehicle fades up from the fog colour over its first 70 units (`TRAFFIC_FADE`, a one-line fog blend injected into its materials — no extra shader programs); vehicle bodies go back to a pool per type instead of being rebuilt and disposed (`vehicles.js`).
- **Why:** rows are born ~250 units from the lens, where dusk fog still shows 56% of a car (38% at night) — cars, and the rows of them, materialised in the middle of the road. And 70–75 complete car models (5–8 rounded-box geometries, 8–9 materials each) were built and thrown away every minute: a steady drip of GC and buffer uploads on a phone.
- **Evidence:** trafficaudit POP-IN 56% → 0% visible at birth (film: invisible at dz 213, ghost at 189, solid by 141). Pool: after warm-up most cars reuse a body (22 built / 11 reused in the first 14 s, flat after). Shader programs flat at 29. NOT done: spawning further out — tried at 440 and the bots died twice as often over 21 worlds (RACER 2 → 5, EXPERT 4 → 7), because density answers heat at spawn time and a cold player's refuelling rows arrived ~3 s late. Sim unchanged: same 21-world deaths as before (2 and 4).

## 2026-11-03 — AUDIT 2: civilians change lanes like drivers (jr3d-v38)

- **What:** a civilian that signals now makes ONE lane change — checked clear first, driven as an S-curve, settled on the new lane centre — and points its nose along its path while it does (`traffic.js` `startLaneChange`, `vehicles.js`). If the lane is taken or does not exist, the driver thinks better of it and stays put. Only the cars cleared out of a newly opened opposing lane still slide.
- **Why:** they used to slide sideways at a constant rate, nose dead ahead, until they hit a car or the barrier — the single most "procedural" thing on screen.
- **Evidence:** `node tools/trafficaudit.mjs` (new): civilians crabbing 36–38% → 0% of their on-screen time; off a lane centre 38% → 16–17% (only mid-change). heattest: NOVICE 3,432 → 4,255, RACER 12,103 → 11,912, EXPERT 15,533 → 19,911, Q unchanged (7/7 to RUSH HOUR); density worst 2.79.

## 2026-11-03 — AUDIT 1: the sound is a mix, not a pile of beeps (jr3d-v37)

- **What:** `audio.js` rewritten: world + UI buses into a bus compressor and limiter; a V8 engine built from firing harmonics, half-order burble, lope, soft clip, intake noise, ignition cut + exhaust bark on upshifts and overrun crackle on lift-off; wind + a road-roar layer; tonal tyre squeal; a pass-by (air + Doppler hum, panned) for every car you overtake; shaves, honks and impacts on the side they happen; crashes layered (thump + crunch + metal + debris) with the world ducked under them; OVERDRIVE smashes finally make a sound; a short concrete reverb in tunnels; ±5% variation on every play; no square waves left.
- **Why:** measured offline, the old mix was upside down — UI square-wave beeps 15–25 dB LOUDER than the near-miss, tyres and wind; a crash as loud as a coin; every sound mono and identical; traffic silent; smashes silent.
- **Evidence:** short-term loudness vs the engine bed, before → after: tight shave −18 → −0.5 dB, crash −6 → +1.7 dB, coin vs crash 0.6 → 15.6 dB apart; loose-shave energy above 5 kHz 50% → 16%; stress peak −8.2 → −4.6 dBFS with no clipping (limiter). All voices start from silence (onset ≥ 0.7 ms). WAVs: `tools/debug/shots/before_*.wav` / `after_*.wav`. Harnesses unchanged.

## 2026-10-27 — RACING pass 3: you can SEE the slipstream (jr3d-v36)

- **What:** while you sit in a tow the screen responds, scaled by how close to the bumper you are: the edges close in (vignette +0.32), the streaks thicken (+1.0 intensity) and rush (+0.5 speed). Visual only — the tow's heat and chain are untouched.
- **Why:** tailgating is half of the core loop ("tailgate, shave and slide for HEAT") and nothing on screen changed while you did it — `drafting` was passed to the HUD and never read; the only sign was a SLIPSTREAM popup after you pulled out, and only for tows over 1 s.
- **Evidence:** same scripted tow (one car dead ahead, pull out at dz 24): vignette at dz 10–14 0.26 → 0.42, lit streak pixels 337 → 812; before, both were flat through the whole tow. Harnesses unchanged, density worst 2.79.

## 2026-10-25 — RACING pass 2: no white haze when you're driving hot (jr3d-v35)

- **What:** sea `roughness` 0.45 → 0.6 (`render3d/environment.js`) — revises the 2026-09-29 entry below.
- **Why:** bloom rides the heat (0.46 cold → 0.79 at 90% → 1.19 in OVERDRIVE), and at high heat the sun's glint on the sea bloomed back into a white haze over the horizon beside the road — the screen washed out exactly when the player is driving best. 0.45 had been judged at one calm frame.
- **Evidence:** % of the horizon band (30–75% of screen height) washed near-white, peak over the same 10-sample drive: OVERDRIVE bloom 10.2% → 2.3%, 90% heat 5.0% → 1.4%. Side-by-side frames at the peak keep a small glint on the water. Harnesses unchanged.

## 2026-10-25 — RACING pass 1: slow-mo is smooth, a shave hits the lens not the clock (jr3d-v34)

- **What:** slow-mo now takes fractional sim steps every frame instead of whole steps through the fixed-step accumulator, and eases in/out; the 50 ms near-miss freeze + shake became an eased time dip (shaves ≥ 0.55) plus a LENS PUNCH (FOV opens 1.5–4.5° and the streaks flood); crash/smash punch the lens IN, OVERDRIVE blows it open.
- **Why:** measured frame by frame, OVERDRIVE's slow-mo moved the world on alternating frames — 10 frozen frames in its first half-second, a ~27 fps judder on the best moment in the game (CLUTCH too); and a perfect shave froze the world 4 frames mid-pass, 5–8 times a minute for a good driver, which reads as the frame rate hitching.
- **Evidence:** frozen frames (world didn't move) — perfect shave 4 → 0, OVERDRIVE entry 10 → 0; world speed now eases 1.49 → 0.82 → 1.49 u/frame through a shave and 1.56 → 0.71 → 1.6 into OVERDRIVE. Shave/crash filmstrips in `tools/debug/shots/`. Harnesses unchanged, density worst 2.79.

## 2026-09-29 — the camera frames a car, not a road (jr3d-v33)

- **What:** chase `back` 24 → 16, `backAtSpeed` 7 → 5, `lateralFollow` 0.5 → 0.62; FOV 66 + 13 kick → 62 + 10 (72° flat out instead of 79°). Height, look-ahead and damping untouched.
- **Why:** on an 812×375 phone at top speed the car was 7.5% of the screen width, parked on the horizon, with the bottom 40% of the screen showing empty road between lens and car — and a car one row ahead was 7–11 px tall. (The chase also lags ~14 units at speed, so the real distance was ~45.)
- **Evidence:** measured by projecting the car's real dimensions and road points through the live camera at top speed: car width 7.5% → 11.7%, car bottom at 59% → 64% of screen height, a car 60 ahead 11 → 13 px, 125 ahead 7 → 8 px, gap between rows 60→125 ahead 8 → 11 px. Lane-change and fence filmstrips keep the car well framed (at the fence it sits 62% across, was 59%). Harnesses unchanged, density worst 2.79. Easy revert: the five numbers above.

## 2026-09-29 — the sun's glint on the sea is a line, not a smudge (jr3d-v32)

- **What:** sea `roughness` 0.3 → 0.45 (`render3d/environment.js`).
- **Why:** the big white blob beside the road in every dusk frame was the low sun's specular on the sea (proved by A/B: gone with the sea hidden or rough, unchanged with the sun sprite hidden). At 0.3 it was round and blown out, right at road height — it read as a smudge on the lens.
- **Evidence:** same frame (z=500, 191 km/h): fully clipped pixels below the horizon 256 → 0, near-white 738 → 420; film shows a thin line of light on the horizon water instead. Bridge frames unchanged. Harnesses unchanged, density worst 2.79.

## 2026-09-29 — speed streaks that actually move (jr3d-v31)

- **What:** the 46 fixed radial spokes (brightness re-rolled every frame) are now 40 dashes that fly outward from the vanishing point, accelerating with perspective; length = motion blur; none in the wedge over the car.
- **Why:** the old lines never moved — at 60 fps they were a shimmer, not motion — and half of them ran straight across the car and road.
- **Evidence:** node probe — per-frame brightness jitter 0.098 → 0.010 at 200 km/h; streaks cross the frame in 0.47s at the edge at ~2,100 px/s (0 before). Before/after filmstrips (+0/50/100/150ms): old spokes identical in every frame; new dashes advance each frame. Harnesses unchanged, density worst 2.79.
