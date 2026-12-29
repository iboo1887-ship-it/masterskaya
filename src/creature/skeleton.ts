// Переводит описание костей и ползунки габаритов в готовый скелет в позе покоя.
import type { Bone, Doc, Tag, V3 } from './types';

export interface Rest {
  id: string; parent: number; tag: Tag; side: number; metal: boolean;
  a: V3; b: V3; X: V3; Y: V3; Z: V3; len: number; r: V3; w: number; d: number;
}
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (v: V3): V3 => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
export const rotX = (v: V3, t: number): V3 => { const c = Math.cos(t), s = Math.sin(t); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
export const rotZ = (v: V3, t: number): V3 => { const c = Math.cos(t), s = Math.sin(t); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };

export const fatOf = (w: number) => (w > 0.35 ? (w - 0.35) / 0.65 : (w - 0.35) / 0.35 * 0.45);

// Жир и мышцы ложатся неравномерно: у каждой части тела свой отклик.
const FAT: Partial<Record<Tag, number>> = { pelvis: 0.5, spine: 0.95, chest: 0.42, neck: 0.22, clav: 0.2, uarm: 0.5, farm: 0.28, hand: 0.1, finger: 0.12, thigh: 0.55, shin: 0.3, foot: 0.08, tail: 0.2 };
const MUS: Partial<Record<Tag, number>> = { spine: 0.08, chest: 0.2, neck: 0.16, clav: 0.45, uarm: 0.5, farm: 0.35, thigh: 0.28, shin: 0.25, hand: 0.08, tail: 0.1 };
const ARM = new Set<Tag>(['uarm', 'farm', 'hand', 'finger']);

/** Кости уже идут в порядке «родитель раньше ребёнка». */
export function buildRest(doc: Doc): Rest[] {
  const B = doc.body, H = B.height / 1.75, fat = fatOf(B.weight), mus = (B.muscle - 0.4) / 0.6;
  const old = Math.max(0, (B.age - 50) / 40), stoop = B.stoop * 0.5 + old * 0.25;
  const idx = new Map<string, number>(), out: Rest[] = [];
  for (const b of sorted(doc.bones)) {
    const t = b.tag, pi = b.parent ? idx.get(b.parent)! : -1, P = pi >= 0 ? out[pi] : null;
    let len = b.len, rk = 1 + fat * (FAT[t] ?? 0) + mus * (MUS[t] ?? 0), w = b.w, d = b.d, dir = b.dir, ref = b.ref;
    let off: V3 = [...b.off];
    if (t === 'pelvis') { w *= B.hips; d *= B.depth; }
    if (t === 'spine') { len *= B.torsoLen; w *= B.waist; d *= B.depth * (0.5 + 0.5 * B.waist); }
    if (t === 'chest') { len *= B.torsoLen; rk *= B.ribs; d *= B.depth; }
    if (t === 'neck') { len *= B.neckLen; rk *= B.neckR; }
    if (t === 'head') { len *= B.headSize; rk *= B.headSize; }
    if (t === 'clav') { len *= B.shoulders * (1 + mus * 0.1); off[0] *= B.ribs; }
    if (t === 'uarm' || t === 'farm') { len *= B.armLen; rk *= B.armR; }
    if (t === 'hand' || t === 'finger') { len *= B.handSize; rk *= B.handSize; off = [off[0] * B.handSize, off[1] * B.handSize, off[2] * B.handSize * (t === 'finger' ? 1 : 1)]; }
    if (t === 'thigh' || t === 'shin') { len *= B.legLen; rk *= B.legR; }
    if (t === 'thigh') off[0] *= B.hips * (1 + Math.max(0, fat) * 0.22) * (0.7 + 0.3 * B.legR);
    if (t === 'foot' || t === 'toe') { len *= B.footSize; rk *= B.footSize; }
    if (t === 'spine') { dir = rotX(dir, stoop * 0.25); ref = rotX(ref, stoop * 0.25); }
    if (t === 'chest') { dir = rotX(dir, stoop * 0.85); ref = rotX(ref, stoop * 0.85); }
    if (t === 'neck') { dir = rotX(dir, stoop * 1.1); ref = rotX(ref, stoop * 1.1); }
    // Чем шире тело, тем сильнее руки отходят в стороны.
    if (ARM.has(t)) { const a = b.side * (Math.max(0, fat) * 0.3 + Math.max(0, mus) * 0.12); dir = rotZ(dir, a); ref = rotZ(ref, a); off = rotZ(off, a); }
    const a: V3 = P ? add(add(P.a, P.Y, P.len * b.at), off, H) : [0, 0.96 * H, 0];
    const Y = norm(dir), Z = norm(add(ref, Y, -dot(ref, Y))), X = cross(Y, Z);
    len *= H; rk *= H;
    idx.set(b.id, out.length);
    out.push({ id: b.id, parent: pi, tag: t, side: b.side, metal: !!b.metal, a, b: add(a, Y, len), X, Y, Z, len, r: [b.r[0] * rk, b.r[1] * rk, b.r[2] * rk], w, d });
  }
  return out;
}

export function sorted(bones: Bone[]): Bone[] {
  const out: Bone[] = [], seen = new Set<string>(), by = new Map(bones.map((b) => [b.id, b]));
  const visit = (b: Bone) => {
    if (seen.has(b.id)) return;
    seen.add(b.id);
    if (b.parent && by.has(b.parent)) visit(by.get(b.parent)!);
    out.push(b);
  };
  bones.forEach(visit);
  return out;
}

export const radiusAt = (r: V3, t: number) => { const u = 1 - t; return u * u * r[0] + 2 * u * t * (2 * r[1] - 0.5 * (r[0] + r[2])) + t * t * r[2]; };

/** Расстояние от точки до поверхности кости (со знаком) и доля вдоль кости. */
export function boneDist(R: Rest, x: number, y: number, z: number, out: { t: number }) {
  const px = x - R.a[0], py = y - R.a[1], pz = z - R.a[2];
  const ly = px * R.Y[0] + py * R.Y[1] + pz * R.Y[2], t = Math.min(1, Math.max(0, ly / R.len));
  const lx = (px * R.X[0] + py * R.X[1] + pz * R.X[2]) / R.w, lz = (px * R.Z[0] + py * R.Z[1] + pz * R.Z[2]) / R.d, oy = ly - t * R.len;
  out.t = t;
  return (Math.sqrt(lx * lx + oy * oy + lz * lz) - radiusAt(R.r, t)) * Math.min(1, R.w, R.d);
}

// Привязка точки к кости и обратно.
export function toLocal(R: Rest, p: V3): V3 {
  const q = sub(p, R.a), y = dot(q, R.Y), rr = radiusAt(R.r, Math.min(1, Math.max(0, y / R.len)));
  return [dot(q, R.X) / (rr * R.w), y / R.len, dot(q, R.Z) / (rr * R.d)];
}
export function toWorld(R: Rest, l: V3): V3 {
  const rr = radiusAt(R.r, Math.min(1, Math.max(0, l[1])));
  return add(add(add(R.a, R.X, l[0] * rr * R.w), R.Y, l[1] * R.len), R.Z, l[2] * rr * R.d);
}
export const dirLocal = (R: Rest, v: V3): V3 => [dot(v, R.X), dot(v, R.Y), dot(v, R.Z)];
export const dirWorld = (R: Rest, v: V3): V3 => add(add([R.X[0] * v[0], R.X[1] * v[0], R.X[2] * v[0]], R.Y, v[1]), R.Z, v[2]);
export function nearestBone(rest: Rest[], p: V3): number {
  let best = 0, bd = 1e9; const o = { t: 0 };
  rest.forEach((R, i) => { const d = boneDist(R, p[0], p[1], p[2], o); if (d < bd) { bd = d; best = i; } });
  return best;
}
