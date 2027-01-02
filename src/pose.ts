// Поза: кожа строится в ровной стойке, а потом мягко сгибается вслед за костями.
import { add, cross, dot, norm, rotate, sub, type V3 } from './math';
import type { Doc } from './doc';
import type { Skin } from './skin';
import { away, dirW, rest, tree, type Rest } from './skeleton';

type Step = [string, V3, number]; // кость, ось, градусы
const X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
const fist = (s: 'L' | 'R', k: number): Step[] => [0, 1, 2, 3].flatMap((i) => [[`f${i}a${s}`, 'P' as any, k * (0.75 + 0.12 * i)], [`f${i}b${s}`, 'P' as any, k * 1.1]] as Step[]);
/** Ось P значит «сгиб к ладони»: её считаем от самой кости. */
export const POSES: { name: string; steps: Step[] }[] = [
  { name: 'Ровно', steps: [] },
  { name: 'Спокойно', steps: [['pelvis', Z, -3], ['spine', Z, 4.5], ['chest', Z, 1.5], ['spine', X, -2], ['neck', Z, -2], ['head', Y, -8], ['clavL', Z, 2], ['clavR', Z, 4], ['uarmL', Z, -9], ['uarmR', Z, 8], ['farmL', X, -16], ['farmR', X, -11], ['uarmL', X, 5], ['thighL', Z, 7], ['thighL', X, -9], ['shinL', X, 13], ['footL', X, -4], ['thighL', Y, 10], ['thighR', Z, 1], ['footR', Z, 2], ...fist('L', 16), ...fist('R', 20)] },
  { name: 'Дерзко', steps: [['pelvis', Z, 5], ['pelvis', Y, -8], ['spine', Z, -6], ['spine', X, -4], ['chest', Z, -3], ['chest', Y, 9], ['neck', Z, 3], ['head', Z, 5], ['head', Y, 10], ['head', X, 4], ['clavL', Z, 5], ['uarmL', Z, 24], ['uarmL', X, 12], ['farmL', Z, -86], ['farmL', X, -20], ['handL', Z, 26], ['uarmR', Z, 11], ['uarmR', X, 6], ['farmR', X, -14], ['thighR', Z, -9], ['thighR', X, -11], ['shinR', X, 16], ['footR', X, -5], ['thighR', Y, -16], ['thighL', Z, -3], ...fist('L', 26), ...fist('R', 24)] },
  { name: 'Шаг', steps: [['pelvis', Y, 9], ['spine', Y, -7], ['chest', Y, -9], ['spine', X, 2], ['head', Y, 6], ['uarmL', Z, -10], ['uarmR', Z, 10], ['uarmL', X, 16], ['farmL', X, -16], ['uarmR', X, -17], ['farmR', X, -26], ['thighL', X, -20], ['shinL', X, 9], ['thighR', X, 13], ['shinR', X, 13], ['footR', X, 8], ...fist('L', 22), ...fist('R', 22)] },
  { name: 'Готов к бою', steps: [['pelvis', Y, -22], ['spine', X, 7], ['chest', Y, 8], ['head', Y, 14], ['head', X, -3], ['uarmL', Z, -2], ['uarmR', Z, 3], ['uarmL', X, -14], ['uarmR', X, 20], ['farmL', X, -52], ['farmR', X, -34], ['thighL', Z, 13], ['thighR', Z, -13], ['thighL', X, -20], ['shinL', X, 26], ['footL', X, -6], ['thighR', X, 6], ['shinR', X, 12], ['footR', X, -10], ['footL', Z, -9], ['footR', Z, 9], ...fist('L', 52), ...fist('R', 58)] },
];
/** Кости в выбранной позе. Существа с другим числом конечностей просто пропускают чужие шаги. */
const SPREAD: Step[] = [['uarmL', Z, 20], ['uarmR', Z, -20]];
/** Поза -1: руки отведены, чтобы кожа кистей не слипалась с бёдрами, пока строится. */
export function posed(d: Doc, i: number): Rest[] {
  const c: Doc = { ...d, bones: structuredClone(d.bones) };
  for (const [id, ax, deg] of i < 0 ? SPREAD : POSES[i]?.steps ?? []) { const b = c.bones.find((x) => x.id === id); if (!b) continue; const k: V3 = (ax as any) === 'P' ? norm(cross(b.dir, [-(b.side || 1), 0, 0])) : ax, a = deg * Math.PI / 180; for (const x of tree(c, id)) { x.dir = rotate(x.dir, k, a); x.ref = rotate(x.ref, k, a); if (x.id !== id) x.off = rotate(x.off, k, a); } }
  return rest(c);
}
/** Точка под мышкой ближе к плечу, но принадлежит боку. Больше нуля: это бок. */
export const inner = (R: Rest, p: V3) => -0.034 * R.k + 0.72 * Math.abs(R.Y[0] / (R.Y[1] || 1)) * (R.a[1] - p[1]) - (p[0] - R.a[0]) * R.side;
/** Переносит кожу в позу. Точки у суставов тянутся сразу за несколькими костями, поэтому сгиб мягкий. */
export function bend(sk: Skin, to: Rest[]) {
  const from = sk.rs, n = sk.n, by = new Map(to.map((r) => [r.id, r])), T = from.map((r) => by.get(r.id)!), P = sk.pos, N = sk.normal, kin = from.map((r, i) => { const o = new Set([i]); let p = r.parent; for (let k = 0; k < 2 && p >= 0; k++) { o.add(p); p = from[p].parent; } from.forEach((c, j) => { if (c.parent === i || (c.parent >= 0 && from[c.parent].parent === i)) o.add(j); }); return [...o]; });
  const mv = (i: number, p: V3): V3 => { const R = from[i], Q = T[i], q = sub(p, R.a); return add(Q.a, dirW(Q, [dot(q, R.X), dot(q, R.Y), dot(q, R.Z)])); }, rv = (i: number, v: V3): V3 => { const R = from[i]; return dirW(T[i], [dot(v, R.X), dot(v, R.Y), dot(v, R.Z)]); };
  const D = new Float32Array(n * 3), soft = new Uint8Array(n), known = sk.bone.length > 0; if (!known) sk.bone = new Uint16Array(sk.mask.length);
  for (let v = 0; v < n; v++) {
    const p = sk.at(v); let b = sk.bone[v], m = known ? away(from[b], p).d : 1e9; if (!known) for (let i = 0; i < from.length; i++) { const d = away(from[i], p).d; if (d < m) { m = d; b = i; } } { const R = from[b]; if (R.tag === 'uarm' && inner(R, p) > 0) { const c = from.findIndex((x) => x.tag === 'chest'); if (c >= 0) { b = c; m = away(from[c], p).d; } } } sk.bone[v] = b; const g = from[b].tag, fine = g === 'finger' || g === 'tip' || g === 'toe', s = fine ? 0.0028 : g === 'hand' || g === 'foot' ? 0.008 : g === 'head' ? 0.006 : 0.02; soft[v] = fine || g === 'hand' || g === 'head' ? 0 : 1;
    let W = 0, o: V3 = [0, 0, 0], nn: V3 = [0, 0, 0]; for (const i of kin[b]) { if (fine && from[i].tag === 'hand' && i !== from[b].parent && from[b].parent !== i && from[from[b].parent]?.parent !== i) continue; const w = Math.exp(-(away(from[i], p).d - m) / s); if (w < 0.01) continue; W += w; o = add(o, mv(i, p), w); nn = add(nn, rv(i, sk.nrm(v)), w); }
    for (let e = 0; e < 3; e++) D[v * 3 + e] = o[e] / W - P[v * 3 + e]; N.set(norm(nn), v * 3);
  }
  // сглаживаем само смещение: складки у подмышек и паха не ломаются
  const A = new Float32Array(n * 3), C = new Uint16Array(n); for (let q = 0; q < 10; q++) { A.fill(0); C.fill(0); for (let t = 0; t < sk.ni; t += 3) for (let e = 0; e < 3; e++) { const a = sk.index[t + e], b = sk.index[t + (e + 1) % 3]; for (let c = 0; c < 3; c++) A[a * 3 + c] += D[b * 3 + c]; C[a]++; } for (let i = 0; i < n; i++) if (soft[i] && C[i]) for (let c = 0; c < 3; c++) D[i * 3 + c] += (A[i * 3 + c] / C[i] - D[i * 3 + c]) * 0.6; }
  for (let i = 0; i < n * 3; i++) P[i] += D[i]; from.forEach((r, i) => Object.assign(r, T[i])); sk.regrid();
}
