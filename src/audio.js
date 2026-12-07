// Procedural Web Audio — the engine, the road, the traffic, the impacts and the
// game's few UI cues. There is NO music (removed at the owner's request,
// 2026-09-27). Everything routes through one SFX switch, so the one SOUND toggle
// in the toolbar silences the whole game.
//
// THE MIX, top to bottom (2026-11-03 rewrite — see AUDIT.md §Sound):
//
//   world bus ── engine, wind + road roar, tyres, traffic pass-bys, impacts.
//                Ducked for a beat under a crash, and sent to a tunnel reverb.
//   ui bus    ── chain notes, coins, callouts. Dry, centred, deliberately
//                quieter than the world: they decorate the driving, they do
//                not sit on top of it.
//   → bus compressor (glue) → limiter (safety) → master
//
// The voices this replaced were ported from the 2D game: raw square-wave beeps
// 15-25 dB LOUDER than the near-miss, the tyres and the wind, a crash that was a
// single puff of noise as loud as a coin, every sound mono and identical every
// time. Each voice here is layered from what the real event is made of (a
// crash is a thump + a crunch + a metal clank + debris), varies a little every
// time it plays, and sits where it happens in the stereo field.
//
// Testing: `__renderInto(offlineCtx)` points every voice at an
// OfflineAudioContext, which renders to a buffer and never reaches the
// speakers — tools/debug's audio lab measures and exports them that way, so the
// sound is tuned with the game's sound OFF.
import { gearAt } from "./gearbox.js";

const A4 = 440;
const SEMI = { C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11 };
function noteHz(name, octave) {
  if (name === "-" || !name) return 0;
  const s = SEMI[name]; if (s == null) return 0;
  const midi = octave * 12 + s + 12;
  return A4 * Math.pow(2, (midi - 69) / 12);
}

let ctx = null, masterGain = null, sfxGain = null, inited = false;
let worldBus = null, uiBus = null, duck = null, verb = null, verbSend = null, verbOn = false, verbIdle = 0;
const SFX_KEY = "jr3d.sfx";
const sfxVol = 0.9;

function loadSfx() { try { const v = localStorage.getItem(SFX_KEY); return v === null ? true : v === "1"; } catch { return true; } }
function saveSfx(on) { try { localStorage.setItem(SFX_KEY, on ? "1" : "0"); } catch {} }
// Read the saved choice NOW, not on the first tap: the SOUND button is drawn at
// boot, and it used to say ON for a player who had switched sound off until
// they touched the screen.
let sfxEnabled = loadSfx();

// ── THE GRAPH ──
function buildGraph(c, enabled) {
  masterGain = c.createGain(); masterGain.gain.value = 0.62; masterGain.connect(c.destination);
  // A limiter that only ever catches peaks, behind a gentle bus compressor that
  // glues the layers together — without it a crash on top of the engine on top
  // of a chain note was simply a sum, and big moments had nowhere to go.
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20;
  limiter.attack.value = 0.002; limiter.release.value = 0.08;
  limiter.connect(masterGain);
  const comp = c.createDynamicsCompressor();
  comp.threshold.value = -20; comp.knee.value = 10; comp.ratio.value = 3;
  comp.attack.value = 0.005; comp.release.value = 0.2;
  comp.connect(limiter);
  sfxGain = c.createGain(); sfxGain.gain.value = enabled ? sfxVol : 0; sfxGain.connect(comp);
  duck = c.createGain(); duck.gain.value = 1; duck.connect(sfxGain);
  worldBus = c.createGain(); worldBus.connect(duck);
  uiBus = c.createGain(); uiBus.gain.value = 0.75; uiBus.connect(sfxGain);
  // TUNNEL REVERB. The convolver is only wired in while a tunnel is near (see
  // setTunnel) — on a phone it is the most expensive node here.
  verb = c.createConvolver(); verb.buffer = makeImpulse(c, 1.0);
  verbSend = c.createGain(); verbSend.gain.value = 0;
  verb.connect(sfxGain);
  verbOn = false; verbIdle = 0;
}

export function initAudio() {
  if (inited) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    buildGraph(ctx, sfxEnabled);
    inited = true;
  } catch {}
}
// TEST SEAM (tools/debug) — point every voice at an OfflineAudioContext so it
// can be rendered to a buffer, measured and exported as a WAV. An offline
// context never reaches the speakers: this is how the sound is tested with the
// game's sound OFF. Returns a function that puts everything back.
export function __renderInto(off) {
  const saved = { ctx, masterGain, sfxGain, noiseBuf, inited, worldBus, uiBus, duck, verb, verbSend, verbOn, verbIdle };
  ctx = off; noiseBuf = null; inited = true; lastPassBy = -1;
  buildGraph(off, true);
  return () => {
    stopEngine(); stopWind(); stopSkid(); stopHeliSound();
    ({ ctx, masterGain, sfxGain, noiseBuf, inited, worldBus, uiBus, duck, verb, verbSend, verbOn, verbIdle } = saved);
  };
}
export function resumeAudio() { if (ctx && ctx.state === "suspended") ctx.resume(); }
export function suspendAudio() { if (ctx && ctx.state === "running") { try { ctx.suspend(); } catch {} } }

export function isSfxEnabled() { return sfxEnabled; }
export function setSfxEnabled(on) { sfxEnabled = !!on; saveSfx(sfxEnabled); if (sfxGain) sfxGain.gain.value = sfxEnabled ? sfxVol : 0; }
export function toggleSfx() { setSfxEnabled(!sfxEnabled); return sfxEnabled; }

// ── BUILDING BLOCKS ──
let noiseBuf = null;
function getNoiseBuf() {
  if (!ctx) return null;
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
// No two plays identical: a few percent of pitch and level either way.
const vr = (x, k = 0.05) => x * (1 + (Math.random() * 2 - 1) * k);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Where a sound sits left-right. Mono phones simply ignore it.
function out(node, pan, bus) {
  if (pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1);
    node.connect(p); p.connect(bus);
  } else node.connect(bus);
}
// Every one-shot starts from silence and ends at silence — a gain that jumps
// straight to its level is a click, and several of the old voices did exactly that.
function env(g, t, attack, peak, decay) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}
// A pitched voice: f0 → f1 over the decay (f1 null = steady).
function tone(t, type, f0, f1, attack, decay, peak, pan = 0, bus = worldBus) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
  const g = ctx.createGain(); env(g, t, attack, peak, decay);
  o.connect(g); out(g, pan, bus);
  o.start(t); o.stop(t + attack + decay + 0.02);
}
// A band of noise: filter { type, f0, f1?, q }.
function noise(t, filt, attack, decay, peak, pan = 0, bus = worldBus) {
  const src = ctx.createBufferSource(); src.buffer = getNoiseBuf();
  const f = ctx.createBiquadFilter(); f.type = filt.type; f.Q.value = filt.q ?? 0.7;
  f.frequency.setValueAtTime(filt.f0, t);
  if (filt.f1) f.frequency.exponentialRampToValueAtTime(filt.f1, t + attack + decay);
  const g = ctx.createGain(); env(g, t, attack, peak, decay);
  src.connect(f); f.connect(g); out(g, pan, bus);
  src.start(t, Math.random() * 1.5); src.stop(t + attack + decay + 0.02);
}
// Pull the world down for a beat so an impact has room to land.
function duckWorld(t, depth, hold) {
  if (!duck) return;
  duck.gain.cancelScheduledValues(t);
  duck.gain.setValueAtTime(duck.gain.value, t);
  duck.gain.linearRampToValueAtTime(depth, t + 0.012);
  duck.gain.setTargetAtTime(1, t + hold, 0.12);
}
// A short, dark room: early reflections off the tunnel walls, then a tail.
function makeImpulse(c, seconds) {
  const n = Math.floor(c.sampleRate * seconds), b = c.createBuffer(2, n, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch); let lp = 0;
    for (let i = 0; i < n; i++) {
      const tt = i / c.sampleRate;
      lp += ((Math.random() * 2 - 1) - lp) * 0.35;                 // darker than white noise
      d[i] = lp * Math.exp(-tt / 0.22) * 0.9;
    }
    [0.011, 0.019, 0.027, 0.041].forEach((tt, k) => {            // the walls, then the roof
      const i = Math.floor((tt + ch * 0.0023) * c.sampleRate);
      if (i < n) d[i] += (k % 2 ? -0.55 : 0.7) * (1 - k * 0.15);
    });
  }
  return b;
}

// ── ENGINE ── A V8 built from what an engine actually emits: the firing note
// (4 per revolution) as a harmonic series with a little formant, a half-order
// burble from uneven firing, a lope that is lumpy low and smooth high, a soft
// clip for rasp under load, intake noise, and overrun pops when the speed
// falls. The old engine was two detuned sawtooths through one lowpass: a synth
// buzz that only ever changed pitch.
let eng = null, _engineRampage = false;
const IDLE_RPM = 3000, RED_RPM = 8600;
function engineWave(c, amps) {
  const re = new Float32Array(amps.length + 1), im = new Float32Array(amps.length + 1);
  amps.forEach((a, i) => { im[i + 1] = a; });
  return c.createPeriodicWave(re, im);
}
function softClip(k) {
  const n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(k * x) / Math.tanh(k); }
  return curve;
}
export function startEngine() {
  if (!ctx || eng) return;
  const c = ctx, e = {};
  e.tone = c.createOscillator(); e.tone.setPeriodicWave(engineWave(c, [1, 0.42, 0.8, 0.55, 0.46, 0.3, 0.24, 0.2, 0.12, 0.1, 0.08, 0.06, 0.05, 0.04]));
  e.half = c.createOscillator(); e.half.setPeriodicWave(engineWave(c, [1, 0.35, 0.22, 0.1]));
  e.toneG = c.createGain(); e.toneG.gain.value = 0.55;
  e.halfG = c.createGain(); e.halfG.gain.value = 0.35;
  // The lope: amplitude modulation at a fraction of the firing rate.
  e.lope = c.createOscillator(); e.lope.type = "sine";
  e.lopeDepth = c.createGain(); e.lopeDepth.gain.value = 0.15;
  e.lope.connect(e.lopeDepth); e.lopeDepth.connect(e.toneG.gain);
  e.drive = c.createGain(); e.drive.gain.value = 1;
  e.shaper = c.createWaveShaper(); e.shaper.curve = softClip(2.2); e.shaper.oversample = "2x";
  e.filt = c.createBiquadFilter(); e.filt.type = "lowpass"; e.filt.Q.value = 0.8; e.filt.frequency.value = 1200;
  e.body = c.createBiquadFilter(); e.body.type = "peaking"; e.body.frequency.value = 160; e.body.Q.value = 0.9; e.body.gain.value = 5;
  e.cut = c.createGain(); e.cut.gain.value = 1;             // the ignition cut on an upshift
  e.out = c.createGain(); e.out.gain.value = 0;
  e.tone.connect(e.toneG); e.half.connect(e.halfG);
  e.toneG.connect(e.drive); e.halfG.connect(e.drive);
  e.drive.connect(e.shaper); e.shaper.connect(e.filt); e.filt.connect(e.body); e.body.connect(e.cut); e.cut.connect(e.out);
  // Intake: a band of noise riding a few harmonics up, louder the harder it pulls.
  e.inSrc = c.createBufferSource(); e.inSrc.buffer = getNoiseBuf(); e.inSrc.loop = true;
  e.inFilt = c.createBiquadFilter(); e.inFilt.type = "bandpass"; e.inFilt.Q.value = 1.1;
  e.inG = c.createGain(); e.inG.gain.value = 0;
  e.inSrc.connect(e.inFilt); e.inFilt.connect(e.inG); e.inG.connect(e.cut);
  e.out.connect(worldBus);
  const t = c.currentTime;
  [e.tone, e.half, e.lope].forEach((o) => { o.frequency.value = 200; o.start(t); });
  e.inSrc.start(t);
  e.nextPop = 0; e.overrun = 0;
  eng = e;
  _engineRampage = false;
  setEngine(0.1, 0);
}
export function stopEngine() {
  if (!eng) return;
  const e = eng; eng = null;
  [e.tone, e.half, e.lope, e.inSrc].forEach((o) => { try { o.stop(); } catch {} });
  Object.values(e).forEach((n) => { if (n && n.disconnect) { try { n.disconnect(); } catch {} } });
}
// Revs come THROUGH A GEARBOX (gearbox.js): within a gear the note climbs to the
// redline, an upshift drops it back and it climbs again. `load` is the car's
// longitudinal acceleration (player.accel01, -1..1): pulling opens the intake
// and the rasp, lifting (or losing speed in a crash) brings the overrun pops.
export function setEngine(speed01, load = 0, gears = null) {
  if (!eng || !ctx) return;
  const e = eng, t = ctx.currentTime;
  const s = clamp(speed01, 0, 1.05);
  const { gear, rev } = gears || gearAt(Math.min(1, s));
  const rpm = IDLE_RPM + (RED_RPM - IDLE_RPM) * rev + (gear - 1) * 120;
  const fire = (rpm / 60) * 4;                       // V8: four firings per revolution
  const pull = clamp(load, 0, 1), lift = clamp(-load, 0, 1);
  e.tone.frequency.setTargetAtTime(fire, t, 0.04);
  e.half.frequency.setTargetAtTime(fire * 0.5, t, 0.04);
  e.lope.frequency.setTargetAtTime(fire * 0.25, t, 0.05);
  e.lopeDepth.gain.setTargetAtTime(0.22 * (1 - rev) + 0.05, t, 0.1);       // lumpy low, smooth high
  e.halfG.gain.setTargetAtTime(0.42 - 0.18 * rev, t, 0.1);
  e.drive.gain.setTargetAtTime(0.9 + 0.9 * pull + 0.5 * rev + (_engineRampage ? 0.8 : 0), t, 0.06);
  e.filt.frequency.setTargetAtTime((_engineRampage ? 1.6 : 1) * (700 + 3600 * Math.pow(rev, 1.3) + 1800 * pull + 600 * s), t, 0.06);
  e.inFilt.frequency.setTargetAtTime(fire * 2.6, t, 0.05);
  e.inG.gain.setTargetAtTime(0.02 + 0.09 * pull * rev, t, 0.08);
  e.out.gain.setTargetAtTime((0.065 + 0.025 * rev + 0.015 * s + 0.015 * pull - 0.02 * lift) * (_engineRampage ? 1.25 : 1), t, 0.06);
  // OVERRUN. The moment the car stops pulling (heat falling away) or is hit,
  // the exhaust crackles for half a second. Only at that transition: the heat
  // drains most of the time, and a car that popped all the time would be noise.
  const was = e.load ?? 0;
  if ((was > 0.15 && load < -0.15) || load < -0.7) e.overrunUntil = t + 0.55;
  e.load = load;
  if (t < (e.overrunUntil || 0) && t >= e.nextPop && s > 0.25) {
    exhaustPop(t + 0.005, 0.45 + 0.55 * Math.random());
    e.nextPop = t + 0.06 + Math.random() * 0.14;
  }
}
function exhaustPop(t, k) {
  noise(t, { type: "bandpass", f0: vr(1500, 0.3), q: 2.2 }, 0.001, vr(0.035, 0.3), 0.26 * k, vr(0, 0.15) - 0.05);
  tone(t, "sine", vr(150, 0.1), 70, 0.001, 0.04, 0.16 * k);
}
// Upshift: the ignition is cut for a few hundredths of a second and the
// exhaust barks — that, plus the rev drop, is what a gear change sounds like.
export function sfxShift() {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (eng) {
    const g = eng.cut.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(0.18, t + 0.012); g.setValueAtTime(0.18, t + 0.065);
    g.linearRampToValueAtTime(1, t + 0.11);
  }
  exhaustPop(t + 0.02, 0.9);
  exhaustPop(t + 0.07, 0.6);
}
export function setEngineRampage(on) { _engineRampage = !!on; }

// ── WIND + ROAD ROAR ── The engine alone is a tone, and a tone does not convey
// velocity: what tells your ear you are doing 200 is the broadband rush of air
// and the roar of tyres on tarmac underneath it.
let wind = null, tunnelAmt = 0;
export function startWind() {
  if (!ctx || wind) return;
  const w = {};
  w.src = ctx.createBufferSource(); w.src.buffer = getNoiseBuf(); w.src.loop = true;
  w.filt = ctx.createBiquadFilter(); w.filt.type = "lowpass"; w.filt.Q.value = 0.5; w.filt.frequency.value = 400;
  w.g = ctx.createGain(); w.g.gain.value = 0;
  w.src.connect(w.filt); w.filt.connect(w.g); out(w.g, 0, worldBus);
  w.road = ctx.createBufferSource(); w.road.buffer = getNoiseBuf(); w.road.loop = true;
  w.rf = ctx.createBiquadFilter(); w.rf.type = "bandpass"; w.rf.frequency.value = 120; w.rf.Q.value = 0.8;
  w.rg = ctx.createGain(); w.rg.gain.value = 0;
  w.road.connect(w.rf); w.rf.connect(w.rg); out(w.rg, 0, worldBus);
  const t = ctx.currentTime;
  w.src.start(t, 0.3); w.road.start(t, 1.1);
  wind = w;
}
// speed01 is 0..1+ of rated top speed.
export function setWind(speed01) {
  if (!wind || !ctx) return;
  const t = ctx.currentTime, v = clamp(speed01, 0, 1.3);
  wind.g.gain.setTargetAtTime(0.01 + 0.065 * v * v, t, 0.12);
  wind.filt.frequency.setTargetAtTime(300 + 2600 * v - 900 * tunnelAmt, t, 0.15);
  wind.rg.gain.setTargetAtTime((0.025 + 0.1 * v) * (1 + 0.9 * tunnelAmt), t, 0.12);
  wind.rf.frequency.setTargetAtTime(90 + 110 * v, t, 0.15);
}
export function stopWind() {
  if (!wind) return;
  const w = wind; wind = null;
  try { w.src.stop(); } catch {}
  try { w.road.stop(); } catch {}
  Object.values(w).forEach((n) => { if (n && n.disconnect) { try { n.disconnect(); } catch {} } });
}
// Inside a tunnel (0..1): the world gets a short concrete reverb and the road
// roar thickens. The reverb is only wired in while it is needed.
export function setTunnel(a) {
  if (!ctx || !verb) return;
  tunnelAmt = clamp(a, 0, 1);
  const t = ctx.currentTime;
  if (tunnelAmt > 0.01 && !verbOn) { worldBus.connect(verbSend); verbSend.connect(verb); verbOn = true; }
  verbSend.gain.setTargetAtTime(0.55 * tunnelAmt, t, 0.15);
  verbIdle = tunnelAmt > 0.01 ? 0 : verbIdle + 1;
  if (verbOn && verbIdle > 180) {                    // ~3 s clear of any tunnel: unhook it
    try { worldBus.disconnect(verbSend); verbSend.disconnect(); } catch {}
    verbOn = false;
  }
}

// ── TYRES ── A real squeal is not a hiss: it is a narrow, wavering band with an
// overtone, rising with how hard the rubber is being dragged.
let skid = null;
export function startSkid() {
  if (!ctx || skid) return;
  const k = {};
  k.src = ctx.createBufferSource(); k.src.buffer = getNoiseBuf(); k.src.loop = true;
  k.f1 = ctx.createBiquadFilter(); k.f1.type = "bandpass"; k.f1.Q.value = 11; k.f1.frequency.value = 1100;
  k.f2 = ctx.createBiquadFilter(); k.f2.type = "bandpass"; k.f2.Q.value = 9; k.f2.frequency.value = 2170;
  k.g2 = ctx.createGain(); k.g2.gain.value = 0.45;
  k.scrub = ctx.createBiquadFilter(); k.scrub.type = "lowpass"; k.scrub.frequency.value = 650;
  k.gs = ctx.createGain(); k.gs.gain.value = 0.35;
  k.g = ctx.createGain(); k.g.gain.value = 0;
  k.wob = ctx.createOscillator(); k.wob.type = "sine"; k.wob.frequency.value = vr(5.5, 0.15);
  k.wobD = ctx.createGain(); k.wobD.gain.value = 45;
  k.wob.connect(k.wobD); k.wobD.connect(k.f1.frequency); k.wobD.connect(k.f2.frequency);
  k.src.connect(k.f1); k.src.connect(k.f2); k.src.connect(k.scrub);
  k.f1.connect(k.g); k.f2.connect(k.g2); k.g2.connect(k.g); k.scrub.connect(k.gs); k.gs.connect(k.g);
  out(k.g, 0, worldBus);
  const t = ctx.currentTime;
  k.src.start(t, Math.random()); k.wob.start(t);
  skid = k;
}
export function setSkidLevel(l) {
  if (!skid || !ctx) return;
  const t = ctx.currentTime, v = clamp(l, 0, 1);
  skid.g.gain.setTargetAtTime(0.33 * v, t, 0.04);
  // Pitch rises with how hard the car is crossing the road, so a committed
  // slide squeals and a lazy one just scrubs.
  skid.f1.frequency.setTargetAtTime(850 + 650 * v, t, 0.06);
  skid.f2.frequency.setTargetAtTime((850 + 650 * v) * 1.97, t, 0.06);
  skid.gs.gain.setTargetAtTime(0.5 - 0.3 * v, t, 0.06);
}
export function stopSkid() {
  if (!skid) return;
  const k = skid; skid = null;
  try { k.src.stop(); } catch {}
  try { k.wob.stop(); } catch {}
  Object.values(k).forEach((n) => { if (n && n.disconnect) { try { n.disconnect(); } catch {} } });
}

// ── TRAFFIC ── Every car you overtake close enough to hear goes past: a rush
// of displaced air and its engine/tyre hum, falling in pitch as it goes by
// (Doppler), on the side it is actually on, louder the closer and bigger it
// is. Until now traffic made no sound at all unless you shaved it.
const HUM_HZ = { bus: 52, truck: 58, suv: 78, sedan: 92, taxi: 96, rival: 150 };   // a rival is a supercar: a higher, harder note
let lastPassBy = -1;
export function sfxPassBy(dx, shape = "sedan", closing = 70) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (t - lastPassBy < 0.07) return;                  // a row going by is one rush, not a machine-gun
  lastPassBy = t;
  const near = 1 / (1 + Math.pow(Math.abs(dx) / 16, 2));
  const big = shape === "bus" || shape === "truck" ? 1.35 : shape === "suv" ? 1.12 : 1;
  const pan = clamp(dx / 26, -1, 1) * 0.85;
  const fast = clamp(closing / 80, 0.6, 1.3);
  const lvl = near * big;
  noise(t, { type: "bandpass", f0: vr(1500, 0.1) * fast, f1: 300, q: 1.1 }, 0.03, 0.32, 0.22 * lvl, pan);
  const hum = vr(HUM_HZ[shape] || 90, 0.06);
  const o = ctx.createOscillator(); o.type = "sawtooth";
  o.frequency.setValueAtTime(hum * 1.07, t); o.frequency.linearRampToValueAtTime(hum * 0.93, t + 0.4);
  const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 520;
  const g = ctx.createGain(); env(g, t, 0.06, 0.12 * lvl, 0.36);
  o.connect(lp); lp.connect(g); out(g, pan, worldBus);
  o.start(t); o.stop(t + 0.45);
}
// THE SHAVE. The best and most frequent moment in the game: a hard rush of air
// on the side you passed, with a pressure thump on the really tight ones. It
// used to be 18-24 dB under the engine — the moment the whole game is built
// around was the quietest thing in it.
export function sfxWhoosh(tight = 0, side = 0) {
  if (!ctx) return;
  const t = ctx.currentTime, k = clamp(tight, 0, 1), pan = clamp(side, -1, 1) * 0.75;
  noise(t, { type: "bandpass", f0: vr(1700 + 1100 * k, 0.06), f1: 260, q: 1.2 + 1.8 * k }, 0.018, 0.24 + 0.12 * k, 0.32 + 0.4 * k, pan);
  noise(t, { type: "highpass", f0: 3500, q: 0.5 }, 0.01, 0.12, 0.03 + 0.15 * k, pan);
  if (k > 0.45) tone(t + 0.01, "sine", 135, 55, 0.004, 0.13, 0.3 * k, pan * 0.5);
}
// An indignant double-honk from the car you just shaved — on its side of you,
// filtered and dropping a touch as it falls away. Big vehicles sound big.
const HONK_HZ = { bus: 196, truck: 220, suv: 311, sedan: 370, taxi: 415 };
export function sfxHonk(shape, side = 0) {
  if (!ctx) return;
  const t = ctx.currentTime, base = vr(HONK_HZ[shape] || 370, 0.03);
  const filt = ctx.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = 1700;
  out(filt, clamp(side, -1, 1) * 0.6, worldBus);
  [[0, 0.09], [0.14, 0.2]].forEach(([off, len]) => {
    [1, 1.26].forEach((mul) => {                  // a major-third pair, like a real horn
      const o = ctx.createOscillator(); o.type = "sawtooth";
      o.frequency.setValueAtTime(base * mul, t + off);
      o.frequency.linearRampToValueAtTime(base * mul * 0.96, t + off + len);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + off);
      g.gain.linearRampToValueAtTime(0.05, t + off + 0.012);
      g.gain.setValueAtTime(0.05, t + off + len - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + off + len);
      o.connect(g); g.connect(filt); o.start(t + off); o.stop(t + off + len + 0.02);
    });
  });
}
// The opposing car's horn, Doppler-dropping as it blares past on the left.
export function sfxHorn(side = -1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const filt = ctx.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = 2200;
  out(filt, clamp(side, -1, 1) * 0.6, worldBus);
  [440, 554].forEach((f0) => {
    const f = vr(f0, 0.03), o = ctx.createOscillator(); o.type = "sawtooth";
    o.frequency.setValueAtTime(f * 1.09, t);
    o.frequency.linearRampToValueAtTime(f * 0.88, t + 0.34);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.09, t + 0.02); g.gain.setValueAtTime(0.09, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(g); g.connect(filt); o.start(t); o.stop(t + 0.4);
  });
  noise(t, { type: "bandpass", f0: 1300, f1: 300, q: 1 }, 0.03, 0.35, 0.3, clamp(side, -1, 1) * 0.6);
}

// ── IMPACTS ── Layered from what a collision is made of: the body thump, the
// crunch of panels, the clank of metal ringing at inharmonic partials, and
// debris skittering away — with the world ducked for a beat so it lands.
function metal(t, base, n, decay, peak, pan) {
  [1, 2.32, 3.67, 5.11].slice(0, n).forEach((r, i) => {
    tone(t + 0.003 * i, "triangle", base * r * vr(1, 0.025), null, 0.001, decay * (1 - 0.15 * i), peak / (1 + 0.7 * i), pan);
  });
}
function debris(t, count, spread, peak) {
  for (let i = 0; i < count; i++) {
    noise(t + 0.03 + Math.random() * spread, { type: "highpass", f0: vr(3200, 0.3), q: 1.5 }, 0.001, vr(0.02, 0.4), peak * vr(1, 0.4), Math.random() * 1.6 - 0.8);
  }
}
export function sfxCrash(side = 0) {
  if (!ctx) return;
  const t = ctx.currentTime, pan = clamp(side, -1, 1) * 0.35;
  duckWorld(t, 0.3, 0.28);
  tone(t, "sine", vr(95, 0.08), 32, 0.002, 0.45, 0.9, pan * 0.4);                       // body
  noise(t, { type: "bandpass", f0: vr(950, 0.15), q: 0.7 }, 0.001, 0.22, 1.0, pan);      // crunch
  noise(t, { type: "lowpass", f0: 520 }, 0.001, 0.5, 0.6, pan * 0.5);                    // weight
  metal(t + 0.005, vr(310, 0.12), 4, 0.5, 0.14, pan);                                    // clank
  debris(t, 8, 0.45, 0.12);                                                              // bits
}
// An OVERDRIVE smash — you are the truck now: a lighter, brighter crunch and
// clank with no duck. These used to be silent apart from the chain note.
export function sfxSmash(side = 0) {
  if (!ctx) return;
  const t = ctx.currentTime, pan = clamp(side, -1, 1) * 0.5;
  tone(t, "sine", vr(120, 0.1), 48, 0.002, 0.22, 0.37, pan * 0.4);
  noise(t, { type: "bandpass", f0: vr(1300, 0.15), q: 0.8 }, 0.001, 0.18, 0.47, pan);
  metal(t + 0.004, vr(420, 0.15), 3, 0.32, 0.07, pan);
  debris(t, 5, 0.3, 0.07);
}
// Metal dragged along metal: the barrier, or a side-swipe that did not crash.
export function sfxScrape(intensity = 1, side = 0) {
  if (!ctx) return;
  const t = ctx.currentTime, k = clamp(intensity, 0.2, 1), pan = clamp(side, -1, 1) * 0.7;
  noise(t, { type: "bandpass", f0: vr(2500, 0.15), f1: vr(1800, 0.1), q: 2.2 }, 0.004, 0.14 + 0.14 * k, 0.8 * k, pan);
  noise(t, { type: "lowpass", f0: 420 }, 0.002, 0.1, 0.6 * k, pan * 0.5);
  tone(t, "triangle", vr(1750, 0.1), null, 0.002, 0.12, 0.09 * k, pan);
}
export function sfxBump(side = 0) {
  if (!ctx) return;
  sfxScrape(0.85, side);
  tone(ctx.currentTime, "sine", vr(110, 0.1), 50, 0.002, 0.12, 0.12, side * 0.3);
}
// Landing: the suspension bottoming out, a clunk, and a chirp of tyre.
export function sfxLand(force = 1) {
  if (!ctx) return;
  const t = ctx.currentTime, k = clamp(force, 0.3, 1.2);
  tone(t, "sine", vr(120, 0.08), 38, 0.003, 0.3, 0.3 * k);
  noise(t, { type: "lowpass", f0: 900 }, 0.002, 0.09, 0.19 * k);
  noise(t + 0.01, { type: "bandpass", f0: vr(1300, 0.1), q: 6 }, 0.003, 0.07, 0.15 * k);
}
// Take-off: the suspension unloads and the air takes over.
export function sfxLaunch() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(t, "sine", vr(95, 0.08), 60, 0.003, 0.09, 0.22);
  noise(t, { type: "bandpass", f0: 400, f1: 2400, q: 1.4 }, 0.08, 0.3, 0.22);
}
// A barrel dropped from the helicopter: the whistle of it falling, then it lands.
export function sfxBarrelDrop() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(t, "sine", vr(1500, 0.05), 380, 0.02, 0.45, 0.03);
  tone(t + 0.48, "sine", 95, 40, 0.002, 0.2, 0.18);
  noise(t + 0.48, { type: "lowpass", f0: 700 }, 0.002, 0.12, 0.14);
}
// Nitro grab — a filtered rush sweeping up under a rising tone.
export function sfxNitro() {
  if (!ctx) return;
  const t = ctx.currentTime;
  noise(t, { type: "bandpass", f0: 500, f1: 4200, q: 4 }, 0.06, 0.45, 0.32);
  tone(t, "triangle", 200, 880, 0.05, 0.4, 0.063, 0, uiBus);
}
// OVERDRIVE — a turbo surge, not an arpeggio: a rush of air climbing to a
// scream, a sub drop under it, and a bright open chord on top.
export function sfxRampage() {
  if (!ctx) return;
  const t = ctx.currentTime;
  noise(t, { type: "bandpass", f0: 300, f1: 5200, q: 1.6 }, 0.25, 0.55, 0.25);
  tone(t, "sine", 70, 36, 0.01, 0.6, 0.3);
  [["E", 4], ["B", 4], ["E", 5], ["G#", 5]].forEach(([n, oc], i) => tone(t + 0.02 * i, "sine", noteHz(n, oc), null, 0.03, 0.9, 0.03, 0, uiBus));
}
// OVERDRIVE ends: the pressure lets go.
export function sfxShockwave() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(t, "sine", 80, 25, 0.02, 0.38, 0.21);
  noise(t, { type: "bandpass", f0: 600, f1: 200, q: 0.8 }, 0.005, 0.3, 0.17);
}

// ── HELICOPTER ── continuous while choppers are on-screen.
let heliSrc = null, heliGain = null, heliLfo = null, heliLfoGain = null, heliBp = null;
export function startHeliSound() {
  if (!ctx || heliSrc) return;
  heliSrc = ctx.createBufferSource(); heliSrc.buffer = getNoiseBuf(); heliSrc.loop = true;
  heliBp = ctx.createBiquadFilter(); heliBp.type = "bandpass"; heliBp.frequency.value = 420; heliBp.Q.value = 3;
  heliGain = ctx.createGain(); heliGain.gain.value = 0;
  heliLfo = ctx.createOscillator(); heliLfo.type = "square"; heliLfo.frequency.value = 18;
  heliLfoGain = ctx.createGain(); heliLfoGain.gain.value = 0.09;
  heliSrc.connect(heliBp); heliBp.connect(heliGain);
  heliLfo.connect(heliLfoGain); heliLfoGain.connect(heliGain.gain);
  heliGain.connect(worldBus);
  heliSrc.start(); heliLfo.start();
  heliGain.gain.setTargetAtTime(0.1, ctx.currentTime, 0.3);
}
export function stopHeliSound() {
  if (!heliSrc) return;
  try { heliSrc.stop(); } catch {}
  try { heliLfo.stop(); } catch {}
  [heliSrc, heliGain, heliLfo, heliLfoGain, heliBp].forEach((n) => { try { n.disconnect(); } catch {} });
  heliSrc = heliGain = heliLfo = heliLfoGain = heliBp = null;
}

// ── UI CUES ── Musical, soft, and under the world. ─────────────────────────────
// The slow-speed chirp (below combo speed only).
export function sfxNearMiss() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [880, 1320].forEach((f, i) => tone(t + i * 0.05, "sine", f, f * 1.04, 0.004, 0.12, 0.1, 0, uiBus));
}
// Coin pickup — a bright two-note ting. `step` is the coin's place in its trail:
// each rings a chord-tone higher, so a whole trail plays a little fanfare.
const COIN_STEPS = [0, 4, 7, 12];
export function sfxCoin(step = 0) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const up = Math.pow(2, COIN_STEPS[clamp(step, 0, COIN_STEPS.length - 1)] / 12);
  [988, 1319].forEach((f, i) => tone(t + i * 0.055, "triangle", f * up, null, 0.004, 0.13, 0.08, 0, uiBus));
}
// Chain milestone — a struck bell (a sine and its inharmonic partner), climbing
// a semitone per milestone. It was a pair of square waves.
export function sfxCombo(level) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const f = 523 * Math.pow(2, clamp(level - 1, 0, 12) / 12);
  tone(t, "sine", f, null, 0.003, 0.5, 0.085, 0, uiBus);
  tone(t, "sine", f * 2.76, null, 0.002, 0.16, 0.03, 0, uiBus);
  tone(t, "sine", f * 2, null, 0.003, 0.28, 0.024, 0, uiBus);
}
// THE CHAIN SINGS. Every link rings one step further up a G major pentatonic
// scale, so a streak you keep alive turns into a melody climbing under your
// driving, and a broken one drops straight back to the bottom note.
const LINK_SCALE = [0, 2, 4, 7, 9];
export function sfxLink(chain) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const step = clamp(chain - 1, 0, 11);
  const semis = 12 * Math.floor(step / LINK_SCALE.length) + LINK_SCALE[step % LINK_SCALE.length];
  const f = noteHz("G", 4) * Math.pow(2, semis / 12);
  tone(t, "sine", f, null, 0.006, 0.26, 0.067, 0, uiBus);
  tone(t, "sine", f * 2, null, 0.006, 0.14, 0.017, 0, uiBus);
}
// CLUTCH — clawed off the flameout clock. A quick rising arpeggio that lands on
// a held chord: relief, as a sound.
export function sfxClutch() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [["C", 5, 0], ["E", 5, 0.06], ["G", 5, 0.12], ["C", 6, 0.18]].forEach(([n, oc, off], i) => {
    const last = i === 3;
    tone(t + off, "triangle", noteHz(n, oc), null, 0.01, last ? 0.55 : 0.16, last ? 0.08 : 0.06, 0, uiBus);
  });
  [["E", 6], ["G", 6]].forEach(([n, oc]) => tone(t + 0.18, "sine", noteHz(n, oc), null, 0.01, 0.5, 0.027, 0, uiBus));
}
// Klaxon: the opposing carriageway opening, or the flameout clock starting.
// A two-tone horn through a throat-like band, not a square-wave beep.
export function sfxAlert() {
  if (!ctx) return;
  const t = ctx.currentTime;
  [0, 0.22, 0.44].forEach((off) => {
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1050; bp.Q.value = 1.4;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t + off);
    g.gain.linearRampToValueAtTime(0.125, t + off + 0.02); g.gain.setValueAtTime(0.125, t + off + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.19);
    bp.connect(g); out(g, 0, uiBus);
    [330, 392].forEach((f) => {
      const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f;
      o.connect(bp); o.start(t + off); o.stop(t + off + 0.21);
    });
  });
}
// ── THE RACE ──
// The lights: three short pips, then GO an octave up and held.
export function sfxCountdown(n) {
  if (!ctx) return;
  const t = ctx.currentTime, go = n <= 0;
  tone(t, "sine", go ? 1318 : 659, null, 0.006, go ? 0.5 : 0.16, go ? 0.16 : 0.12, 0, uiBus);
  tone(t, "triangle", go ? 2637 : 1318, null, 0.004, go ? 0.3 : 0.08, 0.03, 0, uiBus);
}
// A place gained: a bright rising pair. A place lost: one low, falling note.
export function sfxOvertake(dir) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (dir > 0) {
    tone(t, "sine", noteHz("E", 5), null, 0.005, 0.12, 0.09, 0, uiBus);
    tone(t + 0.07, "sine", noteHz("B", 5), null, 0.005, 0.22, 0.09, 0, uiBus);
  } else {
    tone(t, "triangle", noteHz("D", 4), noteHz("A", 3), 0.01, 0.3, 0.06, 0, uiBus);
  }
}
// Over the line. A win is a held major chord climbing in; anything else is a
// short, honest two-note sting.
export function sfxFinish(place) {
  if (!ctx) return;
  const t = ctx.currentTime;
  if (place === 1) {
    [["C", 5, 0], ["E", 5, 0.08], ["G", 5, 0.16], ["C", 6, 0.24]].forEach(([n, oc, off], i) =>
      tone(t + off, "triangle", noteHz(n, oc), null, 0.01, i === 3 ? 0.9 : 0.5, 0.08, 0, uiBus));
    [["E", 6], ["G", 6]].forEach(([n, oc]) => tone(t + 0.26, "sine", noteHz(n, oc), null, 0.02, 0.9, 0.03, 0, uiBus));
  } else {
    tone(t, "triangle", noteHz("G", 4), null, 0.01, 0.25, 0.07, 0, uiBus);
    tone(t + 0.14, "triangle", place <= 3 ? noteHz("D", 5) : noteHz("C", 5), null, 0.01, 0.45, 0.07, 0, uiBus);
  }
}

// Game over: the engine winds down under a soft falling triad.
export function sfxGameOver() {
  if (!ctx) return;
  const t = ctx.currentTime;
  tone(t, "sine", 140, 38, 0.02, 1.1, 0.08);
  [["G", 4, 0], ["E", 4, 0.16], ["C", 4, 0.32]].forEach(([n, oc, off]) => {
    tone(t + off, "triangle", noteHz(n, oc), null, 0.015, 0.5, 0.06, 0, uiBus);
  });
}
