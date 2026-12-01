// DEBUG BUILD hook — injected into _debug.html by mkdebug.py (never deployed).
// Sound OFF, rAF stubbed (frames step only when asked), no auto-pause, and
// helpers to steer, film and measure. Frames are POSTed to shotserver.py
// (localhost:8098) because the browser pane is often hidden and screenshots go stale.
try { localStorage.setItem("jr3d.sfx", "0"); localStorage.setItem("jr3d.tutorialSeen", "1"); } catch (e) {}
(function () {
  var cb = null, T = 0;
  window.requestAnimationFrame = function (f) { cb = f; return 1; };
  window.__step = function (n) { for (var i = 0; i < n; i++) { T += 1000 / 60; var f = cb; cb = null; if (f) f(T); } };
  window.addEventListener("blur", function (e) { e.stopImmediatePropagation(); }, true);
  window.addEventListener("pagehide", function (e) { e.stopImmediatePropagation(); }, true);
  document.addEventListener("visibilitychange", function (e) { e.stopImmediatePropagation(); }, true);
  var key = function (type, k) { window.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true })); };
  var cur = 0;
  window.__steer = function (s) {
    if (s === cur) return;
    if (cur < 0) key("keyup", "ArrowLeft"); if (cur > 0) key("keyup", "ArrowRight");
    if (s < 0) key("keydown", "ArrowLeft"); if (s > 0) key("keydown", "ArrowRight");
    cur = s;
  };
})();
window.__post = function (name, dataUrl) {
  return fetch("http://127.0.0.1:8098/?name=" + encodeURIComponent(name), { method: "POST", body: dataUrl }).then(function (r) { return r.text(); });
};
// One frame (WebGL + speed-streak canvas) to shots/<name>.jpg.
window.__shot = function (name) {
  var gl = document.getElementById("game3d"), ln = document.getElementById("speed-lines");
  var c = document.createElement("canvas"); c.width = gl.width; c.height = gl.height; var g = c.getContext("2d");
  g.drawImage(gl, 0, 0); g.drawImage(ln, 0, 0, c.width, c.height);
  return window.__post(name, c.toDataURL("image/jpeg", 0.88));
};
// Start a race and settle it at `heat` on an empty road.
window.__boot = async function (heat) {
  for (var w = 0; w < 40 && !window.__jr3d; w++) await new Promise(function (r) { setTimeout(r, 100); });
  var sp = document.getElementById("splash-browser"); if (sp) sp.click(); __step(3);
  document.getElementById("title-play").click(); __step(2);
  document.getElementById("name-input").value = "TEST";
  document.getElementById("name-start").click(); __step(5);
  var J = window.__jr3d;
  window.__settle = function (h, frames) { frames = frames || 240; for (var i = 0; i < frames; i++) { J.setHeat(h); J.clearTraffic(); __step(1); } J.player.x = 0; J.player.vx = 0; __step(30); };
  __settle(heat == null ? 0.9 : heat, 420);
  return JSON.stringify({ state: J.state, sfx: document.getElementById("btn-sfx").textContent, speed: J.player.speed.toFixed(0) });
};
window.__lab = function () { var J = window.__jr3d, p = J.player, q = J.pose; return "x" + p.x.toFixed(0) + " vx" + p.vx.toFixed(0) + " yaw" + (q.yaw * 57.3).toFixed(0) + " fov" + J.camera.fov.toFixed(0); };
// Filmstrip: step `total` frames, grab the frames listed in `want`, tile at 450x210,
// label, save as shots/<o.save || title>.jpg.
// o: heat, clear (default true), steer(i), pre(i), label(i), cols (default 2).
window.__film = function (want, total, title, o) {
  o = o || {}; var J = window.__jr3d, gl = document.getElementById("game3d"), ln = document.getElementById("speed-lines");
  var W = 450, H = 210, cols = o.cols || 2, rows = Math.ceil(want.length / cols);
  var sh = document.createElement("canvas"); sh.width = W * cols; sh.height = H * rows; var g = sh.getContext("2d"), k = 0;
  for (var i = 0; i <= total; i++) {
    if (o.heat != null) J.setHeat(o.heat); if (o.clear !== false) J.clearTraffic(); if (o.pre) o.pre(i);
    __steer(o.steer ? o.steer(i) : 0); __step(1);
    if (want.indexOf(i) >= 0) {
      var x = (k % cols) * W, y = Math.floor(k / cols) * H;
      g.drawImage(gl, 0, 0, gl.width, gl.height, x, y, W, H); g.drawImage(ln, 0, 0, ln.width, ln.height, x, y, W, H);
      var t = title + " +" + Math.round(i / 60 * 1000) + "ms " + (o.label ? o.label(i) : __lab());
      g.fillStyle = "rgba(0,0,0,.7)"; g.fillRect(x, y, t.length * 7.6 + 10, 18); g.fillStyle = "#ff0"; g.font = "bold 13px monospace"; g.fillText(t, x + 4, y + 13);
      g.strokeStyle = "#000"; g.lineWidth = 2; g.strokeRect(x, y, W, H); k++;
    }
  }
  __steer(0);
  return window.__post(o.save || title, sh.toDataURL("image/jpeg", 0.9));
};
// Camera framing from the car's real size (~10 wide, 3.6 tall, 18 long) and traffic
// one lane over 60/125/250 ahead: [screen y %, car height px].
window.__frame = function () {
  var J = window.__jr3d, T = J.THREE, cam = J.camera, p = J.player, w = new T.Vector3();
  cam.updateMatrixWorld();
  var P = function (dz, x, y) { J.road.worldPos(p.z + dz, p.x + x, w); w.y += y; w.project(cam); return [(w.x + 1) / 2, (1 - w.y) / 2]; };
  var H = window.innerHeight, rl = P(-9, -5, 0), rr = P(-9, 5, 0), roof = P(0, 0, 3.6), mid = P(0, 0, 0);
  var row = function (d) { J.road.worldPos(p.z + d, 22.4, w); w.project(cam); var y0 = (1 - w.y) / 2; J.road.worldPos(p.z + d, 22.4, w); w.y += 5; w.project(cam); return [+(y0 * 100).toFixed(1), Math.round((y0 - (1 - w.y) / 2) * H)]; };
  return { fov: +cam.fov.toFixed(1), carW: +((rr[0] - rl[0]) * 100).toFixed(1), carX: +(mid[0] * 100).toFixed(1), carBot: +(rl[1] * 100).toFixed(1), carRoof: +(roof[1] * 100).toFixed(1), r60: row(60), r125: row(125), r250: row(250) };
};
// Veil: % of the band between 30% and 75% of screen height that is washed near-white
// (min channel >= 215) — bloom haze over the road and horizon.
window.__veil = function () {
  var gl = document.getElementById("game3d"), c = window.__veilC || (window.__veilC = document.createElement("canvas"));
  c.width = gl.width; c.height = gl.height; var g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(gl, 0, 0);
  var d = g.getImageData(0, 0, c.width, c.height).data, n = 0, tot = 0, y0 = Math.floor(c.height * 0.30), y1 = Math.floor(c.height * 0.75);
  for (var y = y0; y < y1; y++) for (var x = 0; x < c.width; x += 2) { var i = (y * c.width + x) * 4; tot++; if (Math.min(d[i], d[i + 1], d[i + 2]) >= 215) n++; }
  return n / tot * 100;
};
// Drive centred on an empty road at `heat`, sampling the veil every `every` frames.
window.__veilDrive = function (heat, n, every) {
  var J = window.__jr3d, v = [];
  for (var s = 0; s < n; s++) { for (var i = 0; i < every; i++) { J.setHeat(heat); J.clearTraffic(); J.player.x = 0; J.player.vx = 0; __step(1); } v.push(+window.__veil().toFixed(1)); }
  return v;
};
// A tow: one civilian car dead ahead in our lane; sit in its slipstream, pull out at
// dz < 14. Films 6 frames to shots/<name>.jpg; returns per-frame [dz, vignette, streak px].
window.__towFilm = async function (name, heat) {
  var J = window.__jr3d;
  J.traffic.nextRowZ = J.player.z + 60;
  for (var i = 0; i < 400 && !J.traffic.list.some(function (c) { return !c.oncoming; }); i++) { J.setHeat(heat); __step(1); }
  var c = J.traffic.list.find(function (c) { return !c.oncoming; });
  window.__settle(heat, 120);
  J.clearTraffic();
  Object.assign(c, { z: J.player.z + 80, x: J.player.x, passed: false, nearMissed: false, smashed: false, flinchT: 0, evadeTo: null, driftVx: 0 });
  J.traffic.list.push(c);
  var out = [], ln = document.getElementById("speed-lines"), vig = document.getElementById("speed-vignette");
  var lit = function () { var g = ln.getContext("2d"), d = g.getImageData(0, 0, ln.width, ln.height).data, n = 0; for (var k = 3; k < d.length; k += 16) if (d[k] > 20) n++; return n; };
  var pulled = false;
  await window.__film([0, 50, 62, 70, 75, 95], 95, name, { heat: heat, clear: false,
    pre: function (i) { J.traffic.nextRowZ = J.player.z + 1e6; if (c.z - J.player.z < 24) pulled = true; },
    steer: function () { return pulled && Math.abs(J.player.x - c.x) < 16 ? 1 : 0; },
    label: function (i) { var dz = c.z - J.player.z; var r = [Math.round(dz), +(+vig.style.opacity).toFixed(2), lit()]; out.push(r); return "dz" + r[0] + " vig" + r[1] + " streakpx" + r[2]; },
    save: name });
  return out;
};

// ── AUDIO LAB ── Renders voices into an OfflineAudioContext (SILENT — an offline
// context never reaches the speakers), measures them and saves WAVs to
// tools/debug/shots/<name>.wav for a human to audition later. Use on a freshly
// loaded page that has NOT started a race (no live AudioContext).
// script: [[t, fn], ...] — fn runs at render time t (seconds), so it sees
// ctx.currentTime = t exactly as the game would.
window.__wav = function (buf) {
  var n = buf.length, ch = buf.numberOfChannels, sr = buf.sampleRate, bytes = 44 + n * ch * 2, ab = new ArrayBuffer(bytes), v = new DataView(ab);
  var w = function (o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, bytes - 8, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true);
  v.setUint16(22, ch, true); v.setUint32(24, sr, true); v.setUint32(28, sr * ch * 2, true); v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, n * ch * 2, true);
  var data = []; for (var c = 0; c < ch; c++) data.push(buf.getChannelData(c));
  var o = 44; for (var i = 0; i < n; i++) for (var c2 = 0; c2 < ch; c2++) { var s = Math.max(-1, Math.min(1, data[c2][i])); v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true); o += 2; }
  var b = new Uint8Array(ab), str = ""; for (var k = 0; k < b.length; k += 0x8000) str += String.fromCharCode.apply(null, b.subarray(k, k + 0x8000));
  return "data:audio/wav;base64," + btoa(str);
};
window.__fft = function (re) {   // in-place radix-2 magnitude spectrum of a power-of-two window
  var n = re.length, im = new Float64Array(n), j = 0;
  for (var i = 1; i < n; i++) { var bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { var t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (var len = 2; len <= n; len <<= 1) {
    var ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (var s = 0; s < n; s += len) { var cr = 1, ci = 0;
      for (var k = 0; k < len / 2; k++) { var a = s + k, b2 = a + len / 2, xr = re[b2] * cr - im[b2] * ci, xi = re[b2] * ci + im[b2] * cr;
        re[b2] = re[a] - xr; im[b2] = im[a] - xi; re[a] += xr; im[a] += xi; var nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
  var mag = new Float64Array(n / 2); for (var q = 0; q < n / 2; q++) mag[q] = Math.hypot(re[q], im[q]); return mag;
};
window.__measure = function (buf) {
  var L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, n = L.length, sr = buf.sampleRate;
  var peak = 0, clip = 0, first = -1, sumL = 0, sumR = 0;
  for (var i = 0; i < n; i++) { var a = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (a > peak) peak = a; if (a >= 0.999) clip++; if (first < 0 && a > 1e-4) first = i; sumL += L[i] * L[i]; sumR += R[i] * R[i]; }
  var win = Math.round(sr * 0.05), best = 0, bestAt = 0;
  for (var s = 0; s + win <= n; s += win >> 1) { var e = 0; for (var k = s; k < s + win; k++) e += (L[k] * L[k] + R[k] * R[k]) / 2; e = Math.sqrt(e / win); if (e > best) { best = e; bestAt = s; } }
  // Onset: ms from the first sound to half the peak level — ~0 means it starts with a click.
  var onset = -1; if (first >= 0) for (var j2 = first; j2 < n; j2++) if (Math.max(Math.abs(L[j2]), Math.abs(R[j2])) >= peak * 0.5) { onset = (j2 - first) / sr * 1000; break; }
  // Tail: last moment above -50 dB of the peak.
  var tail = 0; for (var t2 = n - 1; t2 >= 0; t2--) if (Math.max(Math.abs(L[t2]), Math.abs(R[t2])) > peak * 0.00316) { tail = t2 / sr; break; }
  // Spectrum of the loudest 4096 samples: centroid, and how much energy sits above 5 kHz.
  var N = 4096, st = Math.max(0, Math.min(n - N, bestAt + (win >> 1) - N / 2)), x = new Float64Array(N);
  for (var m = 0; m < N; m++) x[m] = ((L[st + m] || 0) + (R[st + m] || 0)) / 2 * (0.5 - 0.5 * Math.cos(2 * Math.PI * m / (N - 1)));
  var mag = window.__fft(x), cw = 0, ws = 0, hi = 0, tot = 0;
  for (var q = 1; q < mag.length; q++) { var f = q * sr / N, p2 = mag[q] * mag[q]; cw += f * p2; ws += p2; tot += p2; if (f > 5000) hi += p2; }
  var db = function (v2) { return v2 > 0 ? +(20 * Math.log10(v2)).toFixed(1) : -120; };
  return { peakDb: db(peak), loud50msDb: db(best), clip: clip, onsetMs: +onset.toFixed(1), tailS: +tail.toFixed(2),
    centroidHz: Math.round(cw / (ws || 1)), above5k: +(hi / (tot || 1) * 100).toFixed(1), balLR: +(db(Math.sqrt(sumL / n)) - db(Math.sqrt(sumR / n))).toFixed(1) };
};
window.__audioLab = async function (name, seconds, script, save) {
  var A = window.__jr3d.audio, off = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
  var restore = A.__renderInto(off);
  script.forEach(function (st) {
    if (st[0] <= 0) st[1](A, off); else off.suspend(st[0]).then(function () { st[1](A, off); off.resume(); });
  });
  var buf = await off.startRendering(); restore();
  var m = window.__measure(buf);
  if (save !== false) await fetch("http://127.0.0.1:8098/?name=" + encodeURIComponent(name) + "&ext=wav", { method: "POST", body: window.__wav(buf) });
  return m;
};
// The whole palette, rendered and measured. Voices the build does not have are skipped.
window.__audioSuite = async function (prefix) {
  var J = window.__jr3d, out = {};
  var shots = [
    ["shift", function (A) { A.sfxShift(); }], ["coin", function (A) { A.sfxCoin(0); }], ["combo", function (A) { A.sfxCombo(6); }],
    ["link", function (A) { A.sfxLink(3); }], ["clutch", function (A) { A.sfxClutch(); }], ["honk_bus", function (A) { A.sfxHonk("bus"); }],
    ["honk_sedan", function (A) { A.sfxHonk("sedan"); }], ["bump", function (A) { A.sfxBump(); }], ["crash", function (A) { A.sfxCrash(); }],
    ["overdrive", function (A) { A.sfxRampage(); }], ["shockwave", function (A) { A.sfxShockwave(); }], ["barrel", function (A) { A.sfxBarrelDrop(); }],
    ["nitro", function (A) { A.sfxNitro(); }], ["horn", function (A) { A.sfxHorn(); }], ["launch", function (A) { A.sfxLaunch(); }],
    ["land", function (A) { A.sfxLand(); }], ["alert", function (A) { A.sfxAlert(); }], ["gameover", function (A) { A.sfxGameOver(); }],
    ["whoosh_loose", function (A) { A.sfxWhoosh(0.2); }], ["whoosh_tight", function (A) { A.sfxWhoosh(0.9); }],
    ["nearmiss_slow", function (A) { A.sfxNearMiss(); }],
    ["smash", function (A) { if (A.sfxSmash) A.sfxSmash(); }], ["scrape", function (A) { if (A.sfxScrape) A.sfxScrape(0.8, 1); }],
    ["passby_sedan_L", function (A) { if (A.sfxPassBy) A.sfxPassBy(-14, "sedan", 70); }], ["passby_bus_R", function (A) { if (A.sfxPassBy) A.sfxPassBy(16, "bus", 70); }],
  ];
  for (var i = 0; i < shots.length; i++) {
    var s = shots[i];
    out[s[0]] = await window.__audioLab(prefix + "_" + s[0], 1.6, [[0.05, s[1]]]);
  }
  // Engine through the gears: 0.15 → 1.0 of top speed over 7 s, shifting as the game does.
  var eng = [[0, function (A) { A.startEngine(); A.setEngine(0.15); }]], lastG = 1;
  for (var t = 0.05; t < 7; t += 0.05) (function (tt) {
    eng.push([tt, function (A) { var sp = 0.15 + 0.85 * Math.min(1, tt / 6.5); A.setEngine(sp); var g = J.gearAt(sp).gear; if (g > lastG) { A.sfxShift(); } lastG = g; }]);
  })(+t.toFixed(2));
  out.engine_sweep = await window.__audioLab(prefix + "_engine_sweep", 7.2, eng);
  out.engine_cruise = await window.__audioLab(prefix + "_engine_cruise", 2.5, [[0, function (A) { A.startEngine(); A.setEngine(0.9); }]]);
  // Wind/road bed 0 → top speed, and the tyres through a slide.
  var wind = [[0, function (A) { A.startWind(); A.setWind(0.1); }]];
  for (var t2 = 0.1; t2 < 4; t2 += 0.1) (function (tt) { wind.push([tt, function (A) { A.setWind(Math.min(1, tt / 3.5)); }]); })(+t2.toFixed(2));
  out.wind_sweep = await window.__audioLab(prefix + "_wind_sweep", 4.2, wind);
  var skid = [[0, function (A) { A.startSkid(); A.setSkidLevel(0); }]];
  for (var t3 = 0.05; t3 < 2; t3 += 0.05) (function (tt) { skid.push([tt, function (A) { A.setSkidLevel(Math.sin(Math.PI * tt / 2)); }]); })(+t3.toFixed(2));
  out.skid = await window.__audioLab(prefix + "_skid", 2.2, skid);
  // STRESS: everything a big moment stacks at once, over the running beds.
  out.stress = await window.__audioLab(prefix + "_stress", 2.5, [
    [0, function (A) { A.startEngine(); A.setEngine(0.92); A.startWind(); A.setWind(0.92); A.startSkid(); A.setSkidLevel(0.7); }],
    [0.5, function (A) { A.sfxCrash(); A.sfxWhoosh(1); A.sfxLink(9); A.sfxCombo(10); A.sfxRampage(); A.sfxShockwave(); if (A.sfxSmash) A.sfxSmash(); A.sfxHorn(); }],
  ]);
  await fetch("http://127.0.0.1:8098/?name=" + prefix + "_metrics&ext=json", { method: "POST", body: "data:application/json;base64," + btoa(JSON.stringify(out, null, 1)) });
  return out;
};
// Scene cost of ONE frame: draw calls and triangles across every pass (bloom
// included), plus what the traffic contributes (meshes drawn for vehicles).
window.__cost = function () {
  var J = window.__jr3d, info = J.renderer.info, was = info.autoReset;
  info.autoReset = false; info.reset(); __step(1);
  var r = { calls: info.render.calls, tris: info.render.triangles, programs: info.programs.length };
  info.autoReset = was;
  var cars = 0, carMeshes = 0;
  J.scene.traverse(function (o) { if (o.userData && o.userData.tailMat && o.visible) { cars++; o.traverse(function (m) { if (m.isMesh && m.visible) carMeshes++; }); } });
  r.cars = cars; r.carMeshes = carMeshes; r.perCar = cars ? +(carMeshes / cars).toFixed(1) : 0;
  return r;
};
// What the TRAFFIC costs in this exact frame: render once with the vehicles, once
// without, and diff the draw calls / triangles (all passes, bloom included).
window.__trafficCost = function () {
  var J = window.__jr3d, info = J.renderer.info, was = info.autoReset, groups = [];
  J.scene.traverse(function (o) { if (o.userData && o.userData.tailMat && o.visible) groups.push(o); });
  info.autoReset = false;
  info.reset(); J.fx.render(); var a = { calls: info.render.calls, tris: info.render.triangles };
  groups.forEach(function (g) { g.visible = false; });
  info.reset(); J.fx.render(); var b = { calls: info.render.calls, tris: info.render.triangles };
  groups.forEach(function (g) { g.visible = true; });
  info.autoReset = was;
  return { cars: groups.length, frameCalls: a.calls, trafficCalls: a.calls - b.calls, trafficTris: a.tris - b.tris };
};
// A line-up: one of every vehicle type placed at fixed spots ahead (same every
// time, so two builds can be compared frame for frame), then one frame saved.
window.__lineup = async function (name) {
  var J = window.__jr3d, T = J.traffic;
  J.traffic.nextRowZ = J.player.z + 60;
  for (var i = 0; i < 400 && T.list.length < 1; i++) { J.setHeat(0.5); __step(1); }
  var tpl = T.list[0];
  window.__settle(0.5, 60);
  J.clearTraffic();
  var picks = [[0, -30, 40], [5, 0, 36], [6, 30, 48], [9, -22, 70], [12, 12, 85], [2, 34, 95]];
  var skins = window.__jr3d.trafficTypes;
  picks.forEach(function (p) {
    var c = Object.assign({}, tpl, { skin: skins[p[0]], x: p[1], z: J.player.z + p[2], passed: false, nearMissed: false, smashed: false, flinchT: 0, evadeTo: null, driftVx: 0, lcDur: 0, signalT: 0, pendingDriftVx: 0 });
    c.speed = J.player.speed; c.cruise = c.speed; T.list.push(c);
  });
  for (var k = 0; k < 2; k++) { J.setHeat(0.5); J.player.x = 0; J.player.vx = 0; T.nextRowZ = J.player.z + 1e6; T.list.forEach(function (c) { c.speed = J.player.speed; }); __step(1); }
  return window.__shot(name);
};
