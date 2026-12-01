// 3D civilian vehicles + the view that mirrors the traffic sim (sys.list) into
// glossy meshes each frame. Models are procedural low-poly with clearcoat paint,
// raked glass, rim'd wheels and neat emissive lights — sized from the sim's
// vehicle types (big = slow). The view positions/orients them on the curved
// road, lights brake lamps when they slow, and blinks amber turn signals.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { ONCOMING, TRAFFIC_FADE } from "../config.js";
import { FLINCH_T, SPAWN_AHEAD } from "../entities/traffic.js";

// FADE IN FROM THE FOG. Every material on a vehicle gets one extra line after
// three.js's own fog: blend toward the fog colour by `uFade` (1 = all fog). The
// vehicle's single uniform object is shared by all its materials, and the
// injected source is identical for every car, so no extra shader programs.
function addFade(mat, fade) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uFade = fade;
    sh.fragmentShader = "uniform float uFade;\n" + sh.fragmentShader.replace(
      "#include <fog_fragment>",
      "#include <fog_fragment>\n#ifdef USE_FOG\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, uFade);\n#endif");
  };
  return mat;
}

function rbox(w, h, d, r) {
  r = r ?? Math.max(0.25, Math.min(w, h, d) * 0.3);
  return new RoundedBoxGeometry(w, h, d, 3, r);
}

// One BufferGeometry from several (position/normal/uv; indexed or not —
// RoundedBoxGeometry is not), each baked with its own transform. The job of
// BufferGeometryUtils.mergeGeometries, which is not vendored.
function mergeParts(parts) {
  let nv = 0, ni = 0;
  const baked = parts.map(({ geo, o }) => {
    o.updateMatrix();
    const b = geo.clone().applyMatrix4(o.matrix);
    nv += b.attributes.position.count; ni += b.index ? b.index.count : b.attributes.position.count;
    return b;
  });
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, i = 0;
  for (const b of baked) {
    pos.set(b.attributes.position.array, v * 3);
    nor.set(b.attributes.normal.array, v * 3);
    uv.set(b.attributes.uv.array, v * 2);
    const n = b.attributes.position.count;
    if (b.index) { const ix = b.index.array; for (let k = 0; k < ix.length; k++) idx[i + k] = ix[k] + v; i += ix.length; }
    else { for (let k = 0; k < n; k++) idx[i + k] = k + v; i += n; }
    v += n;
    b.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

// THE SHAPE of a vehicle type, built once and shared by every car of that type:
// one merged geometry per MATERIAL (paint, glass, trim, tyres, rims, tail and
// head lamps, the taxi sign). A car used to be 17-20 separate meshes — about
// a hundred and forty draw calls for a busy road — and is now 7 or 8.
const SHAPES = new Map();
function vehicleShape(skin, oncoming) {
  const key = skin.shape + "|" + skin.w + "|" + skin.h + "|" + skin.height + (oncoming ? "|o" : "");
  if (SHAPES.has(key)) return SHAPES.get(key);
  const { w, h, height, shape } = skin;
  const parts = {};
  const add = (geo, m, x, y, z) => {
    const o = new THREE.Object3D(); o.position.set(x, y, z);
    (parts[m] || (parts[m] = [])).push({ geo, o });
    return o;
  };

  // Wheels with rims.
  const wheelR = 1.3;
  const tyreGeo = new THREE.CylinderGeometry(wheelR, wheelR, 1.2, 16);
  const rimGeo = new THREE.CylinderGeometry(0.7, 0.7, 1.25, 12);
  const wheel = (x, z) => {
    add(tyreGeo, "tyre", x, wheelR, z).rotation.z = Math.PI / 2;
    add(rimGeo, "rim", x, wheelR, z).rotation.z = Math.PI / 2;
  };
  const wx = w / 2 - 0.7, wz = h / 2 - 2.6;
  wheel(wx, wz); wheel(-wx, wz); wheel(wx, -wz); wheel(-wx, -wz);

  const baseY = wheelR + 0.3;
  const midY = baseY + height * 0.45;

  if (shape === "truck") {
    add(rbox(w, height * 0.6, h * 0.32, 0.5), "paint", 0, baseY + height * 0.3, h * 0.3);          // cab
    add(rbox(w - 1.4, height * 0.32, h * 0.26, 0.3), "glass", 0, baseY + height * 0.56, h * 0.36);  // windscreen
    add(rbox(w, height * 1.02, h * 0.62, 0.5), "paint", 0, baseY + height * 0.52, -h * 0.16);       // cargo box
    add(rbox(w + 0.4, 0.6, 1.2, 0.2), "trim", 0, baseY - 0.1, h / 2 - 0.4);                          // bumper
  } else if (shape === "bus") {
    add(rbox(w, height, h, 0.7), "paint", 0, baseY + height * 0.5, 0);
    add(rbox(w + 0.06, height * 0.34, h * 0.9, 0.4), "glass", 0, baseY + height * 0.66, 0);          // window band
    add(rbox(w + 0.2, height * 0.22, h, 0.3), "trim", 0, baseY + height * 0.12, 0);                  // lower skirt
  } else {
    // sedan / taxi / suv — hood + raised cabin + trunk
    const lowH = height * (shape === "suv" ? 0.62 : 0.5);
    add(rbox(w, lowH, h, 0.7), "paint", 0, baseY + lowH / 2, 0);                                     // main body
    const cabH = height * (shape === "suv" ? 0.5 : 0.46);
    const cabLen = h * (shape === "suv" ? 0.6 : 0.5);
    add(rbox(w - 1.4, cabH, cabLen, 0.6), "paint", 0, baseY + lowH + cabH / 2 - 0.1, shape === "suv" ? -0.4 : -0.8);   // greenhouse
    add(rbox(w - 1.2, cabH * 0.7, cabLen * 0.96, 0.4), "glass", 0, baseY + lowH + cabH * 0.55, shape === "suv" ? -0.4 : -0.8);  // glass
    add(rbox(w + 0.2, 0.5, 1.0, 0.2), "trim", 0, baseY + 0.2, h / 2 - 0.3);                          // front bumper
    add(rbox(w + 0.2, 0.5, 1.0, 0.2), "trim", 0, baseY + 0.2, -h / 2 + 0.3);                         // rear bumper
    if (shape === "taxi") add(rbox(2.2, 0.9, 1.4, 0.2), "taxi", 0, baseY + lowH + cabH + 0.5, 0);
  }

  // Lights (compact strips).
  add(new THREE.BoxGeometry(1.3, 0.6, 0.3), "tail", w / 2 - 1.3, midY, -h / 2 + 0.12);
  add(new THREE.BoxGeometry(1.3, 0.6, 0.3), "tail", -(w / 2 - 1.3), midY, -h / 2 + 0.12);
  add(new THREE.BoxGeometry(1.1, 0.5, 0.3), "head", w / 2 - 1.3, midY, h / 2 - 0.12);
  add(new THREE.BoxGeometry(1.1, 0.5, 0.3), "head", -(w / 2 - 1.3), midY, h / 2 - 0.12);

  // Opposing traffic points its headlights straight down the camera, so it gets
  // real beams — at night that pair of oncoming lights IS the warning.
  if (oncoming) {
    const LEN = 42;
    for (const bx of [w / 2 - 1.3, -(w / 2 - 1.3)]) {
      add(new THREE.ConeGeometry(2.2, LEN, 10, 1, true), "beam", bx, midY, h / 2 + LEN / 2).rotation.x = -Math.PI / 2;
    }
  }

  const merged = {};
  for (const m in parts) merged[m] = mergeParts(parts[m]);
  tyreGeo.dispose(); rimGeo.dispose();
  const out = {
    merged,
    // Turn signals stay separate meshes: each side blinks on its own.
    sigGeo: new THREE.BoxGeometry(0.6, 0.6, 0.6),
    sigPos: [w / 2 - 0.1, midY, h / 2 - 1.6],
    sigNeg: [-(w / 2 - 0.1), midY, h / 2 - 1.6],
  };
  SHAPES.set(key, out);
  return out;
}

function makeVehicleMesh(skin, oncoming) {
  const g = new THREE.Group();
  const shapeDef = vehicleShape(skin, oncoming);

  const paint = new THREE.MeshPhysicalMaterial({ color: skin.color, metalness: 0.4, roughness: 0.42, clearcoat: 0.85, clearcoatRoughness: 0.25 });
  paint.envMapIntensity = 0.85;
  const mats = {
    paint,
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1218, metalness: 0.2, roughness: 0.08, clearcoat: 1 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x0f1216, metalness: 0.3, roughness: 0.5 }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.85 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xc2c6cf, metalness: 0.9, roughness: 0.3 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2a12, emissiveIntensity: 1.1 }),
    head: new THREE.MeshStandardMaterial({ color: 0x222018, emissive: 0xfff2c8, emissiveIntensity: 0.6 }),
    taxi: new THREE.MeshStandardMaterial({ color: 0xffcf2e, emissive: 0x553f00, emissiveIntensity: 0.4, roughness: 0.5 }),
    beam: new THREE.MeshBasicMaterial({
      color: 0xfff2d4, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
    }),
  };
  let beam = null;
  for (const m in shapeDef.merged) {
    const mesh = new THREE.Mesh(shapeDef.merged[m], mats[m]);
    g.add(mesh);
    if (m === "beam") { beam = mesh; beam.visible = false; }   // drawn only once night brings it up
  }
  const mkSig = (p) => {
    const s = new THREE.Mesh(shapeDef.sigGeo, new THREE.MeshStandardMaterial({ color: 0x3a2400, emissive: 0xff9500, emissiveIntensity: 2.6 }));
    s.position.set(p[0], p[1], p[2]); s.visible = false; g.add(s); return s;
  };
  const sigPos = mkSig(shapeDef.sigPos), sigNeg = mkSig(shapeDef.sigNeg);

  g.scale.setScalar(0.85);
  const fade = { value: 1 };
  g.traverse((o) => { if (o.isMesh && o !== beam) addFade(o.material, fade); });
  // tailMat is shared by both lamps — adjust once to brake.
  g.userData = { tailMat: mats.tail, headMat: mats.head, beamMat: beam ? mats.beam : null, beam, sigPos, sigNeg, fade };
  return g;
}

export function makeTrafficView(scene, road) {
  const meshes = new Map();
  const v = new THREE.Vector3();
  const live = new Set();
  let night = 0;
  // A POOL of bodies per vehicle type. Every car used to get a brand-new model
  // (5-8 rounded-box geometries, 8-9 materials, ~18 meshes) when it came into
  // range and have it all disposed when it left — 70-75 times a minute, which on
  // a phone is a steady drip of garbage collection and buffer uploads in the
  // middle of the race. A body now goes back on the shelf and is reused.
  const pool = new Map();
  const keyOf = (car) => car.skin.shape + ":" + car.skin.color + (car.oncoming ? ":o" : "");
  const stats = { built: 0, reused: 0 };
  function acquire(car) {
    const shelf = pool.get(keyOf(car));
    if (shelf && shelf.length) { stats.reused++; const g = shelf.pop(); g.visible = true; g.userData.nx = g.userData.nz = 0; g.userData.touching = false; return g; }
    stats.built++;
    const g = makeVehicleMesh(car.skin, car.oncoming); scene.add(g); return g;
  }
  function release(car, g) {
    g.visible = false;
    g.rotation.set(0, 0, 0);
    g.userData.tumble = 0;
    const k = keyOf(car);
    if (!pool.has(k)) pool.set(k, []);
    pool.get(k).push(g);
  }

  // CONTACT. The collision boxes are forgiving on purpose (traffic.js: clipping
  // a corner is a great dodge, not a cheap death) — so forgiving that the two
  // MODELS overlapped by up to ~9 units, nose into boot, 30+ times a minute for
  // a good driver, and your car simply passed through theirs. Now, while the
  // bodies overlap, the other car is NUDGED out along the shortest way out (its
  // drawn position only — the sim, and so the rules, are untouched) and
  // `onContact` fires once per touch for the sparks and the scrape. The nudge
  // eases back once you are clear.
  // Sideways a touch is a few units of paint; nose-to-boot it is a car being
  // shoved ahead by the one ramming it, right up to the crash.
  const P_HX = 4.95, P_HZ = 9.1, MAX_NUDGE_X = 4, MAX_NUDGE_Z = 10;
  const view = { update: null, setNight: null, stats, onContact: null };
  function contact(car, ud, player, dt) {
    let px = 0, pz = 0;
    if (player && !car.smashed && player.invuln <= 0 && (player.y || 0) < 2) {
      const hx = 0.85 * car.skin.w / 2, hz = 0.85 * car.skin.h / 2;     // the model is drawn at 0.85
      const dx = car.x - player.x, dz = car.z - player.z;
      const ox = P_HX + hx - Math.abs(dx), oz = P_HZ + hz - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox / (P_HX + hx) < oz / (P_HZ + hz)) px = (Math.sign(dx) || 1) * Math.min(ox, MAX_NUDGE_X);
        else pz = (Math.sign(dz) || 1) * Math.min(oz, MAX_NUDGE_Z);
        if (!ud.touching && view.onContact) {
          view.onContact(car, Math.max(Math.abs(px), Math.abs(pz)),
            px ? Math.sign(dx) * P_HX : dx / 2, pz ? Math.sign(dz) * P_HZ : Math.max(-P_HZ, Math.min(P_HZ, dz)));
        }
        ud.touching = true;
      } else ud.touching = false;
    } else ud.touching = false;
    const k = Math.exp(-dt * 5);
    ud.nx = Math.abs(px) >= Math.abs(ud.nx || 0) ? px : ud.nx * k;
    ud.nz = Math.abs(pz) >= Math.abs(ud.nz || 0) ? pz : ud.nz * k;
  }

  // Opposing cars are born far beyond the fog so they arrive as a real approach;
  // building their meshes that early would be pure waste, so nothing gets a body
  // until it is close enough to be seen.
  function update(sys, dt, playerZ = 0, player = null) {
    const now = performance.now();
    live.clear();

    for (const car of sys.list) {
      if (car.z > playerZ + ONCOMING.cullAhead) continue;
      live.add(car);
      let g = meshes.get(car);
      if (!g) { g = acquire(car); meshes.set(car, g); }

      const ud = g.userData;
      contact(car, ud, player, dt);
      road.worldPos(car.z + ud.nz, car.x + ud.nx, v);
      g.position.set(v.x, v.y, v.z);          // the road has a grade now — ride it
      // Opposing traffic faces back down the road at the player. YXZ order so the
      // yaw is applied first and the pitch is then about the car's OWN long axis:
      // a bus is 22 units long, so on a 5% grade its nose would otherwise bury
      // itself in the tarmac or hang a foot in the air.
      g.rotation.order = "YXZ";
      const onc = car.oncoming ? -1 : 1;
      g.rotation.set(-road.gradeAt(car.z) * onc, road.headingAt(car.z) + (car.oncoming ? Math.PI : 0), 0);
      // A shaved car FLINCHES (traffic.js): its nose jinks the way it is being
      // pushed and settles again — one quick arc, so it reads as a startled
      // driver rather than a lane change.
      if (car.flinchT > 0) g.rotation.y += onc * car.flinchDir * 0.16 * Math.sin(Math.PI * (1 - car.flinchT / FLINCH_T));
      // A car changing lanes points where it is going (traffic.js lane changes):
      // a share of its real angle of travel, so it steers across rather than
      // sliding sideways like a shopping trolley.
      if (car.driftVx && !car.smashed) g.rotation.y += onc * 0.7 * Math.atan2(car.driftVx, Math.max(10, Math.abs(car.speed)));

      // Everyone's lamps come up after dark; oncoming cars run a touch hotter
      // still, because those two points of light are the whole telegraph.
      ud.headMat.emissiveIntensity = (car.oncoming ? 1.6 : 0.6) + (car.oncoming ? 4.4 : 2.6) * night;
      // Born (or given a body) out in the haze: fade up over TRAFFIC_FADE.span.
      const born = car.oncoming ? ONCOMING.cullAhead : SPAWN_AHEAD;
      const fk = Math.max(0, Math.min(1, (car.z - playerZ - (born - TRAFFIC_FADE.span)) / TRAFFIC_FADE.span));
      ud.fade.value = fk * fk * (3 - 2 * fk);
      if (ud.beamMat) { ud.beamMat.opacity = 0.07 * night * (1 - ud.fade.value); ud.beam.visible = ud.beamMat.opacity > 0.002; }

      if (car.smashed) {
        ud.tumble = (ud.tumble || 0) + dt * 7;
        g.rotation.z = ud.tumble;
        ud.sigPos.visible = ud.sigNeg.visible = false;
      } else {
        g.rotation.z = 0;
        const braking = car.cruise != null && car.speed < car.cruise - 1.2;
        ud.tailMat.emissiveIntensity = (braking ? 3.4 : 1.1) + 1.1 * night;
        const sig = car.signalT > 0 ? Math.sign(car.pendingDriftVx || 0) : Math.sign(car.driftVx || 0);
        const blink = (Math.floor((now + (car.sigPhase || 0)) / 280) % 2) === 0;
        ud.sigPos.visible = sig > 0 && blink;
        ud.sigNeg.visible = sig < 0 && blink;
      }
    }

    for (const [car, g] of meshes) {
      if (!live.has(car)) { release(car, g); meshes.delete(car); }
    }
  }

  function setNight(n) { night = n; }

  view.update = update; view.setNight = setNight;
  return view;
}
