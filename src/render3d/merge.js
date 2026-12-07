// Geometry merging — the draw-call diet for anything built out of many parts.
//
// mergeParts: one BufferGeometry from several (position/normal/uv; indexed or
// not — RoundedBoxGeometry is not), each baked with its own transform. The job
// of BufferGeometryUtils.mergeGeometries, which is not vendored.
//
// mergeStatic: collapse every DIRECT mesh child of a group into one mesh per
// material (sub-groups — steerable wheels, auras — are left alone, unless
// `flatten`, which bakes every mesh in the subtree). A car built from 30 boxes
// becomes ~10 draw calls and looks exactly the same.
import * as THREE from "three";

export function mergeParts(parts) {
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

export function mergeStatic(group, flatten = false) {
  const byMat = new Map();
  group.updateMatrixWorld(true);
  const toLocal = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const found = [];
  if (flatten) group.traverse((o) => { if (o !== group) found.push(o); });
  else found.push(...group.children);
  for (const o of found) {
    if (!o.isMesh || !o.visible || Array.isArray(o.material)) continue;
    // A stand-in carrying the mesh's transform RELATIVE TO THE GROUP.
    const t = new THREE.Object3D();
    new THREE.Matrix4().multiplyMatrices(toLocal, o.matrixWorld).decompose(t.position, t.quaternion, t.scale);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push({ geo: o.geometry, o: t });
    o.parent.remove(o);
  }
  for (const [mat, parts] of byMat) group.add(new THREE.Mesh(mergeParts(parts), mat));
}
