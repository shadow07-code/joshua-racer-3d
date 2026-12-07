// The rivals on screen: each one a lite copy of your own car (render3d/models.js)
// in its own colour, its initial on the deck, and its name floating over it so
// you know WHO you are chasing. Mirrors entities/rivals.js each frame.
import * as THREE from "three";
import { makeCar } from "./models.js";

function nameTexture(name, color) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const g = cv.getContext("2d");
  g.font = "900 40px Arial, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 8; g.strokeStyle = "rgba(6,8,16,0.85)";
  g.strokeText(name, 128, 34);
  g.fillStyle = "#" + color.toString(16).padStart(6, "0");
  g.fillText(name, 128, 34);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeRivalsView(scene, road, rivals) {
  const cars = rivals.map((r) => {
    const car = makeCar({ color: r.color, letter: r.name[0], lite: true });
    scene.add(car.root);
    const tagMat = new THREE.SpriteMaterial({ map: nameTexture(r.name, r.color), transparent: true, depthWrite: false, fog: false });
    const tag = new THREE.Sprite(tagMat);
    tag.scale.set(16, 4, 1);
    tag.position.set(0, 9.5, 0);
    car.root.add(tag);
    return { car, tag, tagMat };
  });
  const v = new THREE.Vector3();
  let night = -1;

  function update(list, player, nightT, showTags = true) {
    if (nightT !== night) { night = nightT; for (const c of cars) c.car.setNight(nightT); }
    list.forEach((r, i) => {
      const c = cars[i];
      const dz = r.z - player.z;
      const vis = dz > -70 && dz < 420;
      c.car.root.visible = vis;
      if (!vis) return;
      road.worldPos(r.z, r.x, v);
      c.car.root.position.copy(v);
      // Nose along its real path, a lean out of its lateral motion, the grade.
      c.car.root.rotation.y = road.headingAt(r.z) + 0.55 * Math.atan2(r.vx, Math.max(20, r.speed));
      c.car.body.rotation.z = -0.06 * Math.max(-1, Math.min(1, r.vx / 60));
      c.car.body.rotation.x = -road.gradeAt(r.z) + (r.crashT > 0 ? 0.05 * Math.sin(r.crashT * 30) : 0);
      // The name: readable from mid-distance, gone up close (you can see who it
      // is) and out in the haze.
      const a = !showTags || dz < 10 ? 0 : Math.min(1, (dz - 10) / 30) * (dz > 300 ? Math.max(0, 1 - (dz - 300) / 110) : 1);
      c.tagMat.opacity = a;
      c.tag.visible = a > 0.02;
    });
  }

  return { update };
}
