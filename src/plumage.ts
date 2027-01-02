// Уши зверя, перья кенку и латы голема: всё, что растёт на теле отдельными деталями.
import * as THREE from 'three';
import { add, cross, dot, hex, lerp, norm, random, smooth, sub, type V3 } from './math';
import type { Doc } from './doc';
import type { Skin } from './skin';
import { headMatrix } from './hairdo';
import { toLocal, toWorld } from './skeleton';
import { worn } from './wear';

export interface Mesh3 { pos: number[]; idx: number[]; uv: number[]; col: number[] }
export const blank = (): Mesh3 => ({ pos: [], idx: [], uv: [], col: [] });
export const solid = (m: Mesh3) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(m.col, 3)); g.setIndex(m.idx); g.computeVertexNormals(); return g; };
const mixc = (a: V3, b: V3, t: number) => lerp(a, b, Math.min(1, Math.max(0, t)));

/** Уши зверя: раковина с мягкой серединой и кисточкой. */
export function ears(d: Doc, sk: Skin): THREE.BufferGeometry | null {
  const b = d.face.beast ?? 0, H = sk.rs.find((r) => r.tag === 'head'); if (b < 0.02 || !H) return null; const m = blank(), man = b < 0.34, size = (0.8 + 0.4 * (d.face.ears ?? 0.5)) * (1 + 0.1 * (1 - b)), sharp = 0.35 + 0.65 * (d.face.point ?? 0), out = hex(man ? d.colors.hair : d.colors.skin), inn = hex('#c98f86'), dark = hex(d.colors.pat || '#2a1c16'), U = 14, V = 9;
  for (const s of [1, -1]) for (const face of [0, 1]) { const n0 = m.pos.length / 3; for (let j = 0; j <= V; j++) { const t = j / V; for (let i = 0; i <= U; i++) { const a = (i / U - 0.5) * 2, w = 0.0275 * Math.pow(Math.max(0, 1 - Math.pow(t, 1.5 + 1.2 * (1 - sharp))), 0.62 + 0.25 * sharp), L = (0.05 + 0.03 * sharp) * size, x = a * w * size, dish = (1 - a * a) * 0.0115 * (1 - t * 0.75) * size, z = (face ? -dish - 0.0016 : -dish + 0.0006);
      const lean = 0.34, bx = 0.0445 * s + (x * 0.86 + t * L * lean) * s, by = 0.1755 + t * L * 0.94 - x * 0.42, bz = 0.006 + z + Math.abs(a) * 0.003 - x * 0.28 + t * 0.006; m.pos.push(bx, by, bz); m.uv.push(i / U, t); const rim = smooth(0.62, 0.95, Math.abs(a)); m.col.push(...(face ? mixc(out, dark, smooth(0.55, 1, t) * (man ? 0.2 : 0.75)) : mixc(mixc(inn, out, rim), dark, smooth(0.8, 1, t) * 0.4))); if (i && j) { const q = m.pos.length / 3 - 1, k = U + 1; (face === 0) === (s > 0) ? m.idx.push(q - k - 1, q - k, q - 1, q - 1, q - k, q) : m.idx.push(q - k - 1, q - 1, q - k, q - k, q - 1, q); } } } void n0; }
  const g = solid(m); g.applyMatrix4(headMatrix(H)); return g;
}

/** Одно перо: стержень, опахало, лёгкий изгиб. */
function feather(m: Mesh3, p: V3, dir: V3, n: V3, L: number, w: number, c0: V3, c1: V3, curve = 0.12) {
  const S = norm(cross(dir, n)), N = cross(S, dir), R = 6, n0 = m.pos.length / 3; for (let j = 0; j <= R; j++) { const t = j / R, q = add(add(p, dir, L * t), N, -curve * L * t * t), k = w * Math.pow(Math.sin(Math.min(1, t * 1.02 + 0.06) * Math.PI), 0.55) * (1 - 0.25 * t) + 0.0004, c = mixc(c0, c1, smooth(0.35, 1, t)); for (const u of [-1, 0, 1]) { m.pos.push(...add(add(q, S, u * k), N, u ? -0.22 * k : 0)); m.uv.push(u * 0.5 + 0.5, t); m.col.push(...c); } if (j) for (let u = 0; u < 2; u++) { const a = n0 + (j - 1) * 3 + u; m.idx.push(a, a + 1, a + 3, a + 3, a + 1, a + 4); } }
}
/** Оперение кенку: руки это крылья, поэтому длинные перья идут от плеча до запястья, а три пальца свободны. */
export function plumage(d: Doc, sk: Skin): THREE.BufferGeometry | null {
  if (!(d.face.beak > 0) || !sk.bone.length) return null; const m = blank(), rnd = random(21), base = hex(d.colors.skin), tip = hex(d.colors.pat || '#2f6f9a'), deep = base.map((x) => x * 0.8) as V3, rs = sk.rs, back: V3 = [0, 0, -1], down: V3 = [0, -1, 0];
  for (const u of rs) { if (u.tag !== 'uarm') continue; const f = rs.find((r) => r.tag === 'farm' && rs[r.parent] === u), h = f && rs.find((r) => r.tag === 'hand' && rs[r.parent] === f); if (!f || !h) continue; const s = u.side || 1, out: V3 = [s, 0, 0], k = u.k, at = (t: number): V3 => (t < 1 ? toWorld(u, [0, t, 0]) : toWorld(f, [0, t - 1, 0])), ax = (t: number) => (t < 1 ? u.Y : f.Y), span = u.len + f.len;
    for (const [row, N] of [[0, 30], [1, 26], [2, 22]]) for (let i = 0; i <= N; i++) { const t = 0.12 + 1.82 * i / N, e = smooth(0.1, 1.9, t), A = ax(t), side = norm(sub(back, [A[0] * dot(back, A), A[1] * dot(back, A), A[2] * dot(back, A)])), L = span * ([0.5 + 0.55 * e, 0.3 + 0.26 * e, 0.16 + 0.1 * e][row]), dir = norm(add(add(add([0, 0, 0], side, 0.72 - 0.34 * e), down, 0.75 + 0.15 * row), out, 0.34 + 0.45 * e)), p = add(add(at(Math.min(1.999, t)), side, 0.02 * k - 0.004 * row), out, 0.006 + 0.008 * row); feather(m, p, norm(add(dir, [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5], 0.08)), norm(add(out, side, -0.3)), L * (0.94 + 0.12 * rnd()), [0.03, 0.025, 0.02][row] * (0.9 + 0.2 * rnd()), row ? base : deep, row === 2 ? tip : mixc(base, tip, 0.45 + 0.4 * rnd()), 0.1); } }
  const cape = d.gear?.cape ?? 0, hood = [3, 4, 6].includes(cape), P = rs.find((r) => r.tag === 'pelvis'); if (P && !(cape && cape < 5)) for (let i = 0; i < 13; i++) { const a = (i / 12 - 0.5) * 1.15, j = i % 2; feather(m, toWorld(P, [Math.sin(a) * 0.045, 0.35, -0.085]), norm([Math.sin(a) * 0.55, -0.82, -0.62 + 0.1 * j]), norm([0, 0.6, -0.8]), 0.36 + 0.06 * Math.cos(a * 2) - 0.05 * j, 0.027, deep, tip, 0.08); }
  // мелкое перо на голове, шее, плечах и бёдрах
  const W = worn(d) > 0, H = rs.find((r) => r.tag === 'head')!, hf = H.len / 0.21 * H.k, taken = new Set<string>(); for (let i = 0; i < sk.n; i++) { const g = rs[sk.bone[i]].tag, p = sk.at(i), n = sk.nrm(i), w = i * 4; if (!['head', 'neck', 'clav', 'uarm', 'thigh', 'chest', 'farm', 'shin'].includes(g)) continue; if (Math.max(sk.wear[w], sk.wear[w + 1], sk.wear[w + 2], sk.wear[w + 3]) > 0 || (!W && sk.suit[i] > 0)) continue;
    const q = toLocal(H, p), y = q[1] * 0.21, z = q[2] / hf, x = Math.abs(q[0] / hf), head = g === 'head'; if (head && ((z > 0.068 && y < 0.122) || (z > 0.05 && y < 0.07 && x < 0.03) || Math.hypot(x - 0.0318, y - 0.1125) < (z > 0.02 ? 0.0165 : 0))) continue; if (g === 'shin' && toLocal(rs[sk.bone[i]], p)[1] > 0.4) continue;
    const c = head ? 0.0105 : 0.017, key = p.map((v) => Math.round(v / c)).join(); if (taken.has(key)) continue; taken.add(key); const crest = head && !hood && !((d.gear?.hat ?? 0) > 0) ? smooth(0.15, 0.2, y) * smooth(0.035, 0.0, x) : 0, ruff = g === 'neck' ? 1 : 0, flow: V3 = head ? norm(add(add(H.Z, H.Y, -0.15 - 0.5 * smooth(0.12, 0.06, y)), H.X, 0)).map((v, e) => (e === 1 ? v * -1 - 0.35 : -v)) as V3 : down, dir = norm(add(add(flow, n, -dot(flow, n)), n, 0.16 + 0.5 * crest + 0.22 * ruff)); feather(m, add(p, n, -0.001), dir, n, (head ? 0.026 + 0.05 * crest : 0.04 + 0.028 * ruff) * (0.85 + 0.35 * rnd()), (head ? 0.0068 : 0.0115) * (0.9 + 0.3 * rnd()), mixc(deep, base, rnd()), mixc(base, tip, 0.15 + 0.5 * rnd() + 0.4 * crest), 0.16); }
  return m.idx.length ? solid(m) : null;
}
