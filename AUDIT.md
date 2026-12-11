# Joshua Racer 3D — Racing audit (2026-11-03)

> **Since 2026-12-07 the game is a RACE against five AI rivals** (HANDOFF §0) —
> no opposing lane, no helicopter, lighter traffic, no flameout death. Findings
> below about the opposing lane, the helicopter or survival describe the endless
> game the race grew out of; everything else still applies.

A senior-racing-developer pass over design, gameplay, traffic and sound, aimed at
one question: **what makes this feel generated rather than crafted, and what does
it take to fix it?** Everything below was measured, not eyeballed — with the
existing harnesses (`tools/heattest.mjs`, `tools/densitytest.mjs`,
`tools/simtest.mjs`), a new one (`tools/trafficaudit.mjs`), the debug build's
filmstrips, and a new **silent audio lab** (`tools/debug/hook.js`
`__audioSuite()`: every sound rendered into an OfflineAudioContext — which never
reaches the speakers — then measured and saved as a WAV in
`tools/debug/shots/`). The game's sound stayed OFF throughout.

Rules held: steer is still the only control, there is still no music, and no
change to scoring or the HEAT economy. Every fix is its own commit and its own
entry in `TUNING_LOG.md`, so any of them can be reverted alone.

---

## Verdict

The *systems* are good — HEAT, the chain, the tow-and-shave loop, the sector
ladder and the density work are thoughtful, measured design. What read as
"vibe-coded" was the **surface**: things on screen and in the speakers behaving
procedurally instead of physically. Cars slid sideways like cursors, popped into
existence, and passed through each other; the camera shook for UI events; the
mix put chiptune beeps 20 dB over the near miss. None of those are visible in a
balance spreadsheet, and all of them are the first thing a player's gut notices.

| # | Finding | Severity | Evidence (before) | Status |
|---|---|---|---|---|
| 1 | The mix is upside down: UI beeps far louder than the racing | High | tight shave 18 dB **under** the engine; OVERDRIVE/game-over/alert square waves 15-25 dB over the shave; crash as loud as a coin | **Fixed** `1b8d352` |
| 2 | Nothing sounds physical: mono, identical, no traffic, smashes silent | High | every voice LR 0 dB, no pitch variation, 0 traffic sounds, `registerSmash` had no voice | **Fixed** `1b8d352` |
| 3 | Civilians crab sideways, nose straight, to the barrier | High | 36-38% of their on-screen time | **Fixed** `9854e51` |
| 4 | Traffic pops into existence mid-road | High | born at 56% visibility (dusk), 38% (night) | **Fixed** `b4a66f7` |
| 5 | Your car passes through theirs | High | 29.5 touches/min, 3.1 s/min of overlap (expert play), up to ~9 units deep | **Fixed** `61ba1f2` |
| 6 | Camera shake on non-events drowns real impacts | Medium | ~57 non-impact shakes/min (shaves, upshifts, tiers…) | **Fixed** `2feb92c` |
| 7 | Gearbox hunts at band edges | Low | 1.8 A→B→A shifts/min (crash recoveries excluded) | **Fixed** `2feb92c` |
| 8 | 70-75 car models built + disposed per minute | Medium (phones) | GC + buffer uploads mid-race | **Fixed** `b4a66f7` (pool) |
| 9 | Escalation is invisible: late sectors look EMPTIER | Medium | cars in view 9.3 cold-opening → 6.0 hot-late; 2.0 cars/row in GRIDLOCK vs 2.4 in COAST RUN | **Partly fixed** (AUDIT 8): later sectors are heavier (trucks + buses 36% → 50%) and press in longer sets; still ~6 cars in view |
| 10 | Row cadence is a metronome | ~~Medium~~ **Overstated** | spawn spacing is ±3 units, but measured at the PLAYER, rows already arrive with a 59-80% spread (crashes, heat-driven speed, mixed civilian speeds) | **Corrected** — rhythm added anyway for the fairness gain below (AUDIT 8) |
| 15 | Two-lane gap jumps could land on any row | Medium | worst two-lane thread ratio 1.67 — the hardest rows were close to unavoidable | **Fixed** (AUDIT 8): only after a breather, worst 2.31 |
| 11 | Traffic is slow enough to read as a jam | Low | civilians 31-65 km/h-equivalent against your 120-200 | Recommended (§3) |
| 12 | There is nobody to race | Design | no rival exists; "racing" is solo survival | **Done 2026-12-07** — the game is a race against five AI rivals (TUNING_LOG "THE RACE") |
| 13 | Vehicles cost ~18 draw calls each | Medium (phones) | 17-20 meshes, 8-9 materials per car | **Fixed** (AUDIT 6 in TUNING_LOG) — ~7 per car |
| 14 | Online leaderboard down | High (product) | `/api/leaderboard` → 502 | Owner action (§7) |

---

## 1. Sound

**Measured (before).** Short-term loudness of each voice, rendered offline:
engine bed −26.5 dBFS, tight near-miss whoosh −44.5, loose −50.9, tyres −45.7,
wind −40.7 — against OVERDRIVE −25.7, game over −22.7, alert −23.3, combo −27,
all raw square waves. A crash (−32.7) was as loud as a coin (−33.3). Every voice
was mono (L/R balance 0.0 dB) and identical on every play. Overtaking a car made
no sound unless it was a near miss; smashing one in OVERDRIVE made none at all.
No bus processing, so big moments simply summed.

**Done (`1b8d352`).** A world bus and a quieter dry UI bus into a bus compressor
and a −3 dB limiter. The engine is a V8 built from what an engine emits (firing
harmonics, half-order burble, lope, soft clip, intake noise) with an ignition
cut and exhaust bark on upshifts and crackle on lift-off. Wind gained a
road-roar layer; tyres squeal tonally instead of hissing. Every car you overtake
within earshot passes with a Doppler drop **on its side**; shaves, honks, horns
and impacts are panned to where they happen. Crashes are layered (thump +
crunch + metal clank + debris) and duck the world for a beat; smashes and
scrapes have voices; tunnels get a short concrete reverb (wired in only near a
tunnel). ±5% variation on every play. No square waves remain.

**After.** Against the engine bed: tight shave −0.5 dB (was −18), crash
+1.7 dB (was −6); coin and crash 15.6 dB apart (was 0.6); loose-shave energy
above 5 kHz 16% (was 50%); stress test peak −4.6 dBFS, no clipping. Every voice
starts from silence (no onset clicks). **Listen:** `tools/debug/shots/before_*.wav`
and `after_*.wav` (regenerate with `__audioSuite("name")` in the debug build).

**Caveat.** This was tuned by measurement, not by ear — the rule is that tests
run silent. The levels and spectra are right on paper; the character (how "V8"
the engine is, how sharp the scrape) needs a human listen. Every level is one
number in `audio.js`.

## 2. Traffic behaviour

`node tools/trafficaudit.mjs` — median of 7 seeded worlds, NOVICE and EXPERT bots.

- **Lane changes (`9854e51`).** A signalling civilian used to slide sideways at a
  constant rate, nose dead ahead, until it hit a car or the barrier: crabbing
  **36-38%** of its time on screen, off a lane centre 38%. Now one checked,
  S-curved lane change with the nose turned into it, settling on the new lane
  centre: crabbing **0%**, off-centre 16% (only mid-change).
- **Pop-in (`b4a66f7`).** Rows are born ~250 units from the lens, where the fog
  still shows **56%** of a car. Each vehicle now fades up from the fog colour over
  70 units (`TRAFFIC_FADE`): **0%** visible at birth.
  *Rejected:* spawning further out. Density answers HEAT at spawn time
  (`heatDensity`, the busier road that pulls a cold player back); rows born at 440
  reached a cold player ~3 s late and the bots died **twice as often** over 21
  worlds (RACER 2 → 5, EXPERT 4 → 7). Recorded as a trap in HANDOFF §6.
- **Ranks abreast.** A quarter of rows still arrive with cars within ~15 units of
  each other side by side (p25 z-spread 14-21 u). Spreading them changes the
  threading geometry, so it belongs with §3.

## 3. Traffic intensity & difficulty

`node tools/densitytest.mjs`: thread ratio (time between rows ÷ time to change a
lane) was **2.79 at worst** (RED LINE, full heat) — "demanding but fair". The
density work holds up; this is not a "too much traffic" game any more.

**Update 2026-12-01 (AUDIT 7-8 in TUNING_LOG).** First, the balance harness was
found to drive an easier road than the game (no row-spacing scaling, no opposing
lane, no helicopter) and now mirrors `main.js`. Then, measured on that road over
189 seeded worlds:

- **Sets and breathers.** Rows come in sets slightly tighter than the base
  spacing, then a breather, mean spacing unchanged; sets lengthen in later
  sectors (3 → 6 rows). The swing scales with HEAT — the first version swung for
  everyone and doubled the competent bots' heat deaths, because a breather is a
  stretch with nothing to shave and a player near empty flames out in it. Worst
  thread ratio 2.79 → 2.43 (in-set, full heat; the floor is 2.2).
- **Two-lane jumps only after a breather (#15).** The gap lane's ±2 jump, ~5% of
  rows, could land anywhere: worst two-lane ratio 1.67. Now 2.31.
- **Heavier later sectors (#9).** Trucks and buses 36% of traffic in the opening
  → 50% at RED LINE. The first version also LIGHTENED the opening (25%) and
  starved the first-run bot of fuel; the mix now only ever gets heavier.
- **Result:** RACER deaths 22 → 24 /189 (same), EXPERT 52 → 41 /189 and +10%
  score, NOVICE unchanged (37 s, 189/189 reach RUSH HOUR).

Still open — **not done, because each one moves the balance and needs the
owner's hands on it first:**

- **Make escalation visible (#9, rest).** Late sectors are harder because rows come
  faster (a row every 1.11 s at RED LINE vs 1.43 s at COAST RUN), but they look
  *emptier*: 6.0 cars in view hot-and-late vs 9.3 cold-opening, and 2.0 cars per
  row in GRIDLOCK vs 2.4 in COAST RUN (with the opposing lane live, "always leave
  a spare" caps a row at two). A sector called GRIDLOCK should look gridlocked. Both cheap routes were
  examined on 2026-12-02 and neither is polish:
  - *Busier opposing lane* (tried, not shipped — TUNING_LOG AUDIT 9). Balance
    held (late-game start, 189 worlds: RACER deaths 56 → 56, EXPERT 32 → 39 —
    noise — both +1-2% score), but ×1.6 added 0.1 cars to the view (5.9 → 6.0):
    the stream is thin to begin with. To SHOW, it needs ~6× — a car every ~70
    units — and then the lane is a wall: the nitro canisters placed there (70% of
    them) become far riskier and head-on shaves (2.2× heat) far more frequent for
    anyone hugging lane 1. That changes what the lane is for, and the bots never
    use it, so the harness cannot price it. An owner call.
  - *Platoons* (a second car 25-35 units behind one in the same lane) lengthen
    that lane's blocked stretch from ~14-22 to ~50 units. When the next row's gap
    is that lane, the window to get into it shrinks by up to 35 of a 79-unit
    in-set gap at RED LINE — far under the 2.2 thread-ratio floor — unless the
    spawner keeps platoons out of every lane the next row could open. A spawner
    rewrite, not a tweak.
- **Faster civilians (#11).** At 31-65 km/h-equivalent the traffic reads as a
  jam. Raising it shortens every tow and lengthens every read — it touches the
  slipstream bound (heattest B) and the thread ratio, so it is a balance pass.

## 4. Collision & contact

The hitboxes are deliberately forgiving (a clipped corner is a dodge), but the
gap between box and model was ~9 units nose-to-boot, so the models overlapped
**29.5 times a minute** for expert play — in exactly the game's core move (tuck
into a tow, swerve out late) — and nothing reacted.

**Done (`61ba1f2`, render-only).** While the bodies overlap without a crash, the
other car is drawn nudged out along the shortest way (≤4 u sideways, ≤10 u
nose-to-boot), and each touch throws sparks off the contact point with a scrape
on that side and a knock through the car. Overlap left on screen: **3.08 →
0.02 s/min**. The sim, the boxes and therefore the difficulty are untouched.

## 5. Camera, time and juice

- **Shake (`2feb92c`).** Shake means "something hit you". It fired ~57 times a
  minute for things that hit nothing (shaves, upshifts, heat tiers, milestones,
  nitro, clutch, klaxons). Now: crashes, smashes, barrier, landings, take-offs, a
  head-on's air buffet, and a smaller OVERDRIVE kick.
- **Gearbox (`2feb92c`).** Hysteresis: hunts 1.8/min → 0, upshift barks 32 →
  25.5/min (most shifting is honest crash recovery).
- Already fixed in the October racing pass: slow-mo judder (`9005977`), the
  near-miss freeze (`9005977`), the bloom haze at high heat (`e76753e`), the
  invisible slipstream (`0720163`), the camera framing (`f6a4ed3`).

## 6. Performance (phones)

- **Done:** vehicle bodies are pooled per type instead of rebuilt and disposed
  70-75 times a minute (`b4a66f7`); the tunnel reverb is only connected near a
  tunnel.
- **Recommended:** a traffic car is 17-20 meshes with 8-9 of its own materials
  (two of them MeshPhysical with clearcoat) — ~18 draw calls each, ~150-200 for a
  busy road. Merging each body into one geometry per material (wheels, body,
  lights) and sharing materials per colour would cut that ~4×. No feel change;
  the single biggest frame-time lever left on a phone. Also worth measuring on a
  real device: the bloom pass at DPR 2.

## 7. Design questions for the owner

- **There is nobody to race (#12).** The game is excellent solo survival, but
  "racing" usually means *someone to beat*. The lightest version that fits the
  steer-only rule: one or two rival cars that weave the same traffic (the EXPERT
  bot is most of their brain already) and must be beaten to the end of each
  sector. It is a new system — the owner has twice pulled back over-built
  features — so it is a decision, not a fix.
- **HUD hierarchy.** Every shave prints a "+N" popup (~20 a minute for a strong
  player) on top of chain, tier and sector callouts. Consider making the small
  ones a counter tick and keeping popups for the rare moments.
- **Leaderboard down (#14).** `/api/leaderboard` returns 502. Needs a new free
  Upstash Redis database and the two `UPSTASH_REDIS_REST_*` variables updated in
  Vercel (HANDOFF §7). Only the owner can do this.

## How to re-run the audit

```
node tools/trafficaudit.mjs       # pop-in, ranks, lane behaviour, touches, churn
node tools/densitytest.mjs        # thread ratio — must stay >= 2.2
node tools/heattest.mjs           # the economy; section Q = first run + OVERDRIVE
node tools/simtest.mjs            # the car
python tools/debug/mkdebug.py     # debug build; then in it: await __audioSuite("x")
```
