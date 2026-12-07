// Player car — a sleek road supercar (McLaren-F1-inspired, per the owner's NFS2
// reference): low wide body, curved glass canopy, twin racing stripes, round
// quad taillights, side intakes, rear diffuser + exhausts, and alloy wheels.
// Kept red with the white "J" (on the rear deck, facing the chase cam).
// Structure: root (position + road yaw) → body (steer bank) → meshes; front
// wheels live in pivot groups so they steer (setSteer).
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeStatic } from "./merge.js";

const RED = 0xE40058;

function rbox(w, h, d, r) {
  r = r ?? Math.max(0.12, Math.min(w, h, d) * 0.3);
  return new RoundedBoxGeometry(w, h, d, 3, r);
}

// opts: color (paint), letter (the deck badge), lite — a RIVAL's car: the same
// body and wheels baked into one mesh per material (no steering wheels, no
// headlight beams, pool, underglow or overdrive aura), ~10 draw calls not ~40.
export function makeCar({ color = RED, letter = "J", lite = false } = {}) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.4, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.4 });
  paint.envMapIntensity = 0.5;    // softer highlights — no blown specular on the curves
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x18242f, metalness: 0.1, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.4 });
  glass.envMapIntensity = 0.45;   // diffuse reflections — no mirror-bright sun hotspot
  const stripe = new THREE.MeshStandardMaterial({ color: 0x1a1c22, metalness: 0.2, roughness: 0.5 });   // dark racing stripes (McLaren-style)
  const carbon = new THREE.MeshStandardMaterial({ color: 0x14161a, metalness: 0.3, roughness: 0.5 });
  const tyreMat = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d4db, metalness: 0.95, roughness: 0.25 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x330000, emissive: 0xff2a12, emissiveIntensity: 2.2 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x222018, emissive: 0xfff2c8, emissiveIntensity: 1.0 });
  const exhaustMat = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.95, roughness: 0.3 });

  const add = (geo, m, x, y, z, parent = body) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); parent.add(mesh); return mesh; };

  // ── Bodywork ──
  add(rbox(8.6, 1.9, 17, 1.1), paint, 0, 1.65, 0);                 // main body
  const nose = add(rbox(7.6, 1.1, 6, 0.9), paint, 0, 1.5, 6.6); nose.rotation.x = -0.05;   // low nose/hood
  add(rbox(8.0, 0.3, 1.0, 0.1), carbon, 0, 0.95, 9.1);            // front splitter
  const deck = add(rbox(8.0, 1.4, 6, 1.0), paint, 0, 2.05, -5.6); deck.rotation.x = 0.06;  // rear haunches/deck

  // Greenhouse: a glass band (windshield + side/rear windows) + a low painted roof.
  add(rbox(5.6, 1.5, 7.0, 0.7), glass, 0, 2.35, 0.3);
  add(rbox(4.2, 1.0, 5.2, 0.8), paint, 0, 3.1, 0.0);

  // Twin racing stripes (hood → roof → deck).
  for (const sx of [-0.85, 0.85]) {
    add(rbox(0.7, 0.14, 6, 0.05), stripe, sx, 2.1, 6.6);
    add(rbox(0.7, 0.14, 5.2, 0.05), stripe, sx, 3.62, 0.0);
    add(rbox(0.7, 0.14, 5.4, 0.05), stripe, sx, 2.78, -5.6);
  }

  // Side intakes.
  add(rbox(1.1, 1.1, 3.2, 0.3), carbon, 4.4, 1.7, -1.6);
  add(rbox(1.1, 1.1, 3.2, 0.3), carbon, -4.4, 1.7, -1.6);

  // ── Rear ──
  add(rbox(7.6, 0.9, 1.4, 0.25), carbon, 0, 1.05, -8.4);          // diffuser
  const tail = (x) => { const m = add(new THREE.CylinderGeometry(0.45, 0.45, 0.4, 16), tailMat, x, 2.2, -8.5); m.rotation.x = Math.PI / 2; };
  tail(1.2); tail(2.5); tail(-1.2); tail(-2.5);
  const exhaust = (x) => { const m = add(new THREE.CylinderGeometry(0.32, 0.32, 0.6, 12), exhaustMat, x, 1.15, -8.7); m.rotation.x = Math.PI / 2; };
  exhaust(-0.8); exhaust(0.8);

  // Headlights.
  add(rbox(1.7, 0.5, 0.6, 0.2), headMat, 2.4, 1.7, 9.0);
  add(rbox(1.7, 0.5, 0.6, 0.2), headMat, -2.4, 1.7, 9.0);

  // White "J" on the rear deck, facing the chase cam (reads upright).
  const jTex = makeLetterTexture(letter);
  const jMat = new THREE.MeshStandardMaterial({ map: jTex, transparent: true, emissive: 0xffffff, emissiveMap: jTex, emissiveIntensity: 0.3, roughness: 0.5 });
  const jPlane = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.4), jMat);
  jPlane.rotation.y = Math.PI;
  jPlane.rotation.x = -0.12;
  jPlane.position.set(0, 2.95, -7.7);
  body.add(jPlane);

  // ── Alloy wheels (front pair steerable) ──
  const tyreGeo = new THREE.CylinderGeometry(1.7, 1.7, 1.5, 22);
  const rimGeo = new THREE.CylinderGeometry(1.05, 1.05, 1.55, 6);   // 6-spoke-ish facet
  const hubGeo = new THREE.CylinderGeometry(0.32, 0.32, 1.62, 8);
  const buildWheel = (parent) => {
    const t = new THREE.Mesh(tyreGeo, tyreMat); t.rotation.z = Math.PI / 2; parent.add(t);
    const r = new THREE.Mesh(rimGeo, rimMat); r.rotation.z = Math.PI / 2; parent.add(r);
    const hub = new THREE.Mesh(hubGeo, rimMat); hub.rotation.z = Math.PI / 2; parent.add(hub);
  };
  const wx = 4.15, fz = 5.5, rz = -5.5, wy = 1.7;
  const frontL = new THREE.Group(); frontL.position.set(wx, wy, fz); body.add(frontL); buildWheel(frontL);
  const frontR = new THREE.Group(); frontR.position.set(-wx, wy, fz); body.add(frontR); buildWheel(frontR);
  const rearL = new THREE.Group(); rearL.position.set(wx, wy, rz); body.add(rearL); buildWheel(rearL);
  const rearR = new THREE.Group(); rearR.position.set(-wx, wy, rz); body.add(rearR); buildWheel(rearR);
  // Dark wheel arches.
  for (const [ax, az] of [[wx, fz], [-wx, fz], [wx, rz], [-wx, rz]]) add(rbox(2.0, 1.4, 4.2, 0.6), carbon, ax, 1.9, az);

  // ── Headlight beams + ground pool ── Dead weight at dusk, the whole reason
  // you can still drive once night lands. Additive cones read as volumetric
  // shafts; the pool is the light they throw on the tarmac ahead.
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff0cc, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
  });
  const BEAM_LEN = 48;
  for (const bx of [2.4, -2.4]) {
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, BEAM_LEN, 12, 1, true), beamMat);
    beam.rotation.x = -Math.PI / 2;          // apex at the lamp, mouth thrown forward
    beam.position.set(bx, 1.6, 9.0 + BEAM_LEN / 2);
    body.add(beam);
  }

  // Ground-contact group: the shadow and the headlight pool both belong to the
  // ROAD, not the car, so a jump has to leave them behind (see setAir).
  const ground = new THREE.Group();
  root.add(ground);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 20),
    new THREE.MeshBasicMaterial({ map: makeShadowTexture(), transparent: true, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  ground.add(shadow);

  const poolMat = new THREE.MeshBasicMaterial({
    map: makePoolTexture(), color: 0xffeec8, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(30, 52), poolMat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.12, 30);
  ground.add(pool);

  // Cool underglow — the one piece of "neon" the car itself wears. Rides WITH
  // the car (it is bolted to the sills), so it goes up on a jump.
  const underMat = new THREE.MeshBasicMaterial({
    map: makePoolTexture(), color: 0x4be0d0, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide,
  });
  const under = new THREE.Mesh(new THREE.PlaneGeometry(16, 26), underMat);
  under.rotation.x = -Math.PI / 2;
  under.position.set(0, 0.3, 0);
  root.add(under);

  // ── RAMPAGE aura (hidden until nitrous fires): a glowing ground ring + twin
  // nitrous flames out the back. Additive so bloom makes it blaze.
  const aura = new THREE.Group();
  aura.visible = false;
  root.add(aura);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x33b5ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(9.5, 0.7, 8, 36), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.4;
  aura.add(ring);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xff7a1e, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const flames = [];
  for (const fxp of [-0.85, 0.85]) {
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.85, 7, 12), flameMat);
    fl.rotation.x = -Math.PI / 2;          // taper trailing backward (-Z)
    fl.position.set(fxp, 1.4, -10.5);
    aura.add(fl);
    flames.push(fl);
  }

  // Front wheels steer about Y and roll about their own axle, so the rotation
  // order is YXZ: roll first, then point the rolled wheel where it is steered.
  frontL.rotation.order = "YXZ"; frontR.rotation.order = "YXZ";
  function setSteer(angle) { frontL.rotation.y = angle; frontR.rotation.y = angle; }
  // The wheels roll. They were frozen, which at 200 km/h is the tell of a toy
  // being slid along a table — most visible the moment the car yaws in a slide.
  function setWheelSpin(a) { frontL.rotation.x = a; frontR.rotation.x = a; rearL.rotation.x = a; rearR.rotation.x = a; }

  function setRampage(on, t = 0) {
    aura.visible = on;
    if (on) {
      ring.scale.setScalar(0.85 + Math.sin(t * 22) * 0.15);
      for (let i = 0; i < flames.length; i++) flames[i].scale.z = 0.8 + Math.sin(t * 30 + i) * 0.3;
    }
  }

  // Nightfall: lamps come up, the beams and pool switch on, the underglow lights.
  let nightLevel = 0;
  function setNight(n) {
    nightLevel = n;
    headMat.emissiveIntensity = 1.0 + 3.4 * n;
    tailMat.emissiveIntensity = 2.2 + 1.6 * n;
    beamMat.opacity = 0.085 * n;
    poolMat.opacity = 0.40 * n;
    underMat.opacity = 0.34 * n;
  }

  // Airborne: the shadow and the headlight pool stay on the road and shrink away
  // beneath the car, which is most of what sells the height.
  function setAir(y) {
    ground.position.y = -y;
    const k = 1 / (1 + y * 0.05);
    ground.scale.set(k, 1, k);
    const fade = Math.max(0, 1 - y / 14);
    shadow.material.opacity = fade;
    poolMat.opacity = 0.40 * nightLevel * fade;
  }

  if (lite) {
    for (const o of [...body.children]) if (o.isMesh && o.material === beamMat) body.remove(o);
    ground.remove(pool); root.remove(under); root.remove(aura);
    mergeStatic(body, true);
  }

  return { root, body, setSteer, setWheelSpin, setRampage, setNight, setAir };
}

function makeLetterTexture(ch) {
  const s = 128;
  const cv = document.createElement("canvas");
  cv.width = s; cv.height = s;
  const g = cv.getContext("2d");
  g.clearRect(0, 0, s, s);
  g.fillStyle = "#ffffff";
  g.font = "900 112px Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(ch, s / 2, s / 2 + 8);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft elongated falloff, used for both the headlight pool on the road and the
// car's underglow — bright at the near edge, gone by the far one.
function makePoolTexture() {
  const s = 128;
  const cv = document.createElement("canvas");
  cv.width = s; cv.height = s;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(s / 2, s * 0.72, 2, s / 2, s * 0.72, s * 0.62);
  grad.addColorStop(0.0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.35)");
  grad.addColorStop(1.0, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShadowTexture() {
  const s = 128;
  const cv = document.createElement("canvas");
  cv.width = s; cv.height = s;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
  grad.addColorStop(0, "rgba(0,0,0,0.5)");
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(cv);
}
