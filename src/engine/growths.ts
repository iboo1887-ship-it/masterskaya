import * as THREE from 'three';
import type { Growth, V3 } from '../creature/types';
import { dirWorld, norm, toWorld, type Rest } from '../creature/skeleton';
import type { Body } from '../creature/body';
import { hex } from '../creature/body';

const SEG = 26;
/** Трубка вдоль нарисованной линии: у основания расширяется и уходит в кожу. */
export class GrowthMesh {
  mesh: THREE.Mesh; private path: THREE.Vector3[]; private origin: THREE.Vector3; private n: THREE.Vector3; private sides: number; private H: number;
  constructor(public g: Growth, body: Body, R: Rest, skin: V3) {
    this.H = body.doc.body.height / 1.75;
    const s = body.snap(toWorld(R, g.p), norm(dirWorld(R, g.n)));
    this.n = new THREE.Vector3(...s.n);
    this.origin = new THREE.Vector3(...s.p).sub(new THREE.Vector3(...R.a));
    const pts = [new THREE.Vector3(), ...g.path.map((p) => new THREE.Vector3(...dirWorld(R, p)))];
    this.path = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getSpacedPoints(SEG);
    this.sides = g.kind === 'crystal' ? 6 : 14;
    const geo = new THREE.BufferGeometry(), N = this.sides, idx: number[] = [], col = new Float32Array((SEG + 1) * (N + 1) * 3), c = hex(g.color);
    for (let i = 0; i < SEG; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    for (let i = 0; i <= SEG; i++) { const t = i / SEG, m = g.kind === 'crystal' ? 1 : g.kind === 'tentacle' ? t * 0.5 : Math.min(1, t * 6), ring = 1 - 0.35 * g.rings * (0.5 + 0.5 * Math.sin(t * 70)) * (g.kind === 'crystal' ? 0 : 1), tip = g.kind === 'horn' ? 1 - 0.45 * t : 1;
      for (let j = 0; j <= N; j++) for (let e = 0; e < 3; e++) col[(i * (N + 1) + j) * 3 + e] = (skin[e] * (1 - m) + c[e] * m) * ring * tip; }
    geo.setIndex(idx); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(col.length), 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = g.kind === 'crystal'
      ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, flatShading: true, emissive: new THREE.Color(g.color), emissiveIntensity: 0.55, clearcoat: 1 })
      : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: g.kind === 'tentacle' ? 0.45 : 0.55 });
    this.mesh = new THREE.Mesh(geo, mat); this.mesh.castShadow = true; this.mesh.userData.growth = g.id;
    this.shape(0);
  }
  shape(time: number) {
    const { g, path, H } = this, N = this.sides, P = this.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, arr = P.array as Float32Array;
    const base = path[1].clone().sub(path[0]).normalize();
    const side = new THREE.Vector3().crossVectors(base, Math.abs(base.y) > 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0)).normalize();
    const cur = this.origin.clone().addScaledVector(this.n, -g.r * H * 0.75), q = new THREE.Quaternion(), d = new THREE.Vector3(), u = side.clone(), w = new THREE.Vector3(), sway = g.kind === 'tentacle' ? 1 : 0;
    let prev = base.clone();
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      if (i > 0) d.copy(path[i]).sub(path[i - 1]); else d.copy(path[1]).sub(path[0]);
      const l = d.length() * g.len * H + (i === 1 ? g.r * H * 0.75 : 0);
      d.applyQuaternion(q.setFromAxisAngle(side, g.bend * 3.4 * t + sway * Math.sin(time * 1.6 - t * 4 + this.origin.x * 20) * 0.45 * t));
      d.applyQuaternion(q.setFromAxisAngle(base, g.twist * 9 * t + sway * Math.sin(time * 1.1 - t * 3) * 0.35 * t)).normalize();
      if (i > 0) cur.addScaledVector(d, l);
      u.applyQuaternion(q.setFromUnitVectors(prev, d)); u.addScaledVector(d, -u.dot(d)).normalize(); w.crossVectors(d, u); prev = d.clone();
      const cone = Math.pow(1 - t, 0.85), blunt = Math.pow(Math.max(0, 1 - t ** 5), 0.5);
      let r = g.kind === 'crystal' ? (t < 0.72 ? 1 : (1 - t) / 0.28) : cone * g.sharp + blunt * (1 - g.sharp);
      if (g.kind !== 'crystal') r = r * (1 + g.rings * 0.13 * Math.sin(t * 70) * (1 - t)) + 0.55 * Math.exp(-t * 26);
      r = Math.max(r, 0.004) * g.r * H; if (i === SEG) r = 0;
      for (let j = 0; j <= N; j++) { const a = (j / N) * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r, o = (i * (N + 1) + j) * 3; arr[o] = cur.x + u.x * c + w.x * s; arr[o + 1] = cur.y + u.y * c + w.y * s; arr[o + 2] = cur.z + u.z * c + w.z * s; }
    }
    P.needsUpdate = true; this.mesh.geometry.computeVertexNormals(); this.mesh.geometry.computeBoundingSphere();
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
