// Движение считает код по длине ног и весу, готовых анимаций нет.
import * as THREE from 'three';
import type { Doc } from './types';
import type { Rest } from './skeleton';

const v = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const Q = () => new THREE.Quaternion();
interface Leg { th: number; sh: number; ft: number; toe: number; phase: number }
export type Mode = 'pose' | 'idle' | 'walk';

export class Gait {
  legs: Leg[] = []; time = 0; phase = 0; speed = 0; amount = 0; legLen = 0.8;
  private off: THREE.Vector3[];
  constructor(private bones: THREE.Bone[], private rest: Rest[], private doc: Doc) {
    const kid = (i: number, t: string) => rest.findIndex((r) => r.parent === i && r.tag === t);
    let k = 0; const rows: number[] = [];
    rest.forEach((r, i) => {
      if (r.tag !== 'thigh') return;
      const sh = kid(i, 'shin'), ft = sh >= 0 ? kid(sh, 'foot') : -1, toe = ft >= 0 ? kid(ft, 'toe') : -1;
      let row = rows.findIndex((z) => Math.abs(z - r.a[2]) < 0.05); if (row < 0) row = rows.push(r.a[2]) - 1;
      this.legs.push({ th: i, sh, ft, toe, phase: (r.side < 0 ? 0.5 : 0) + row * 0.3 }); k++;
    });
    if (k) this.legLen = this.legs.reduce((a, l) => a + rest[l.th].len + (l.sh >= 0 ? rest[l.sh].len : 0), 0) / k;
    this.off = bones.map((b) => b.position.clone());
  }

  reset() { this.bones.forEach((b, i) => { b.position.copy(this.off[i]); b.quaternion.identity(); b.scale.setScalar(1); }); }

  update(dt: number, mode: Mode, look: { x: number; y: number }) {
    this.reset();
    if (mode === 'pose') { this.amount = 0; return; }
    const { rest, bones, doc } = this, B = doc.body, heavy = Math.max(0, B.weight - 0.35) / 0.65, L = this.legLen;
    this.time += dt; this.amount += ((mode === 'walk' ? 1 : 0) - this.amount) * Math.min(1, dt * 4);
    const w = this.amount, T = this.time;
    const hop = this.legs.length === 1;
    const cadence = 0.92 * Math.sqrt(0.83 / Math.max(0.2, L)) * (1 - heavy * 0.22), stride = L * (0.62 - heavy * 0.12) * (hop ? 0.6 : 1) * (this.legs.length ? 1 : 0);
    this.phase = (this.phase + dt * cadence * w) % 1; this.speed = stride / 0.6 * cadence * w;
    const ph = this.phase * Math.PI * 2, br = Math.sin(T * 1.7);
    const pel = bones[0], half = stride * 0.5 * w;
    // таз: опускается, чтобы хватало длины ног, покачивается с шагом
    const drop = L - Math.sqrt(Math.max(0.05, L * L - half * half)) + 0.006 * L * (1 + w);
    pel.position.y += -drop + Math.cos(ph * 2) * -0.012 * L * w + (hop ? Math.max(0, Math.sin(ph)) * 0.09 * L * w : 0);
    pel.position.x += Math.sin(ph) * (0.018 + 0.03 * heavy) * L * w + Math.sin(T * 0.55) * 0.004;
    pel.rotation.set(0.03 * w, Math.sin(ph + Math.PI / 2) * -0.09 * w, Math.sin(ph) * -(0.035 + heavy * 0.05) * w);
    pel.updateMatrixWorld(true);
    const pq = pel.quaternion, pm = new THREE.Matrix4().compose(pel.position, pq, new THREE.Vector3(1, 1, 1));

    for (const l of this.legs) {
      const R = rest[l.th], P = rest[R.parent], hip = v(R.a).sub(v(rest[0].a)).applyMatrix4(pm);
      if (R.parent !== 0 && P.tag !== 'pelvis') { bones[l.th].rotation.x = Math.sin(ph + l.phase * 6.283) * 0.4 * w; continue; }
      const p = (this.phase + l.phase) % 1, stance = 0.6;
      let fz: number, lift = 0, pitch = 0;
      if (p < stance) { const t = p / stance; fz = half * (1 - 2 * t); pitch = t < 0.15 ? -0.3 * (1 - t / 0.15) : t > 0.7 ? (t - 0.7) / 0.3 * 0.55 : 0; }
      else { const t = (p - stance) / (1 - stance), e = t * t * (3 - 2 * t); fz = half * (-1 + 2 * e); lift = Math.sin(t * Math.PI) * 0.13 * L; pitch = 0.55 * (1 - t) ** 1.5 - 0.3 * t ** 3; }
      lift *= w; pitch *= w;
      if (l.sh < 0) { bones[l.th].quaternion.copy(pq).invert().multiply(Q().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.asin(Math.max(-0.9, Math.min(0.9, fz / Math.max(0.1, R.len * 1.6)))))); continue; }
      const S = rest[l.sh], heel = pitch > 0 && l.ft >= 0 ? Math.sin(pitch) * rest[l.ft].len * 0.9 : 0;
      const target = v(S.b).add(new THREE.Vector3(0, lift + heel, fz + (pitch > 0 ? heel * 0.35 : 0)));
      const L1 = R.len, L2 = S.len, to = target.clone().sub(hip), D = Math.min(to.length(), (L1 + L2) * 0.9995); to.normalize();
      const a = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D))));
      const fwd = new THREE.Vector3(0, 0, 1).addScaledVector(to, -to.z).normalize();
      const d1 = to.clone().multiplyScalar(Math.cos(a)).addScaledVector(fwd, Math.sin(a)), knee = hip.clone().addScaledVector(d1, L1);
      const d2 = hip.clone().addScaledVector(to, D).sub(knee).normalize();
      const q1 = Q().setFromUnitVectors(v(R.Y), d1), q2 = Q().setFromUnitVectors(v(S.Y), d2);
      bones[l.th].quaternion.copy(pq).invert().multiply(q1);
      bones[l.sh].quaternion.copy(q1).invert().multiply(q2);
      if (l.ft >= 0) bones[l.ft].quaternion.copy(q2).invert().multiply(Q().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch));
      if (l.toe >= 0 && pitch > 0 && p < stance) bones[l.toe].rotation.x = -pitch * 0.8;
    }
    let arm = 0, tail = 0;
    rest.forEach((r, i) => {
      const b = bones[i], sd = r.side || 1;
      if (r.tag === 'spine') b.rotation.set(0.02 * w + br * 0.004, Math.sin(ph + Math.PI / 2) * 0.07 * w, Math.sin(ph) * 0.03 * w);
      if (r.tag === 'chest') b.rotation.set(-br * 0.012, Math.sin(ph + Math.PI / 2) * 0.1 * w, Math.sin(ph) * 0.015 * w);
      if (r.tag === 'clav') b.rotation.z = sd * (0.02 + br * 0.018);
      if (r.tag === 'neck') b.rotation.set(-look.y * 0.18, look.x * 0.3 - Math.sin(ph + Math.PI / 2) * 0.05 * w, 0);
      if (r.tag === 'head') b.rotation.set(-look.y * 0.2 + Math.cos(ph * 2) * 0.012 * w, look.x * 0.34, Math.sin(T * 0.6) * 0.015);
      if (r.tag === 'uarm') {
        const row = Math.floor(arm++ / 2), s = Math.sin(ph + (r.side > 0 ? 0 : Math.PI) + Math.PI / 2 + row * 0.7) * w;
        const inward = Math.max(0, 0.24 - heavy * 0.3 - Math.max(0, B.muscle - 0.5) * 0.22);
        b.rotation.set(0.06 + s * (0.42 - heavy * 0.1), 0, -sd * inward + Math.sin(T * 0.8) * 0.008);
        const e = rest.findIndex((x) => x.parent === i && x.tag === 'farm'); if (e >= 0) bones[e].rotation.x = -0.14 - Math.max(0, -s) * 0.5 - 0.12 * w;
      }
      if (r.tag === 'finger') b.rotation.z = -sd * (0.12 + 0.06 * Math.sin(T * 0.9 + i));
      if (r.tag === 'tail') { tail = r.parent >= 0 && rest[r.parent].tag === 'tail' ? tail + 1 : 0; b.rotation.set(Math.sin(T * 1.1 - tail * 0.5) * 0.04, Math.sin(T * (1.3 + w * 2) - tail * 0.6) * (0.1 + 0.06 * w), 0); }
    });
  }
}
