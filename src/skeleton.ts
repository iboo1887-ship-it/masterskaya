// Человеческий скелет, форма каждой кости и действия над костями.
import { add, clamp, cross, dot, norm, rotate, sub, uid, type V3 } from './math';
import type { Anchor, Bone, Doc, Tag } from './doc';
import { C, E, type Prim } from './sdf';

export function human(): Bone[] {
  const out: Bone[] = [];
  const mk = (id: string, name: string, parent: string | null, tag: Tag, len: number, dir: V3, o: Partial<Bone> = {}) => out.push({ id, name, parent, tag, side: 0, at: 1, off: [0, 0, 0], dir: norm(dir), ref: [0, 0, 1], len, thick: 1, ...o });
  mk('pelvis', 'Таз', null, 'pelvis', 0.1, [0, 1, 0]);
  mk('spine', 'Поясница', 'pelvis', 'spine', 0.15, [0, 1, 0.02]);
  mk('chest', 'Грудная клетка', 'spine', 'chest', 0.25, [0, 1, -0.05]);
  mk('neck', 'Шея', 'chest', 'neck', 0.1, [0, 1, 0.16], { off: [0, -0.004, -0.03] });
  mk('head', 'Череп', 'neck', 'head', 0.21, [0, 1, 0], { off: [0, 0, 0.012] });
  for (const side of [1, -1]) {
    const S = side > 0 ? 'L' : 'R', f = side > 0 ? 'левая' : 'правая', n = side > 0 ? 'левое' : 'правое', m = (id: string) => ({ side, mirror: id + (side > 0 ? 'R' : 'L') });
    const arm: V3 = [0.36 * side, -0.93, 0], fa: V3 = [0.33 * side, -0.93, 0.16];
    mk('thigh' + S, 'Бедро, ' + n, 'pelvis', 'thigh', 0.43, [0.02 * side, -1, 0], { ...m('thigh'), at: 0, off: [0.088 * side, -0.004, 0] });
    mk('shin' + S, 'Голень, ' + f, 'thigh' + S, 'shin', 0.4, [0, -1, -0.03], m('shin'));
    mk('foot' + S, 'Стопа, ' + f, 'shin' + S, 'foot', 0.135, [0.1 * side, -0.38, 1], { ...m('foot'), ref: [0, 1, 0] });
    mk('toe' + S, 'Пальцы стопы', 'foot' + S, 'toe', 0.05, [0.06 * side, -0.05, 1], { ...m('toe'), ref: [0, 1, 0] });
    mk('clav' + S, 'Ключица и лопатка', 'chest', 'clav', 0.145, [side, 0.02, -0.18], { ...m('clav'), at: 0.93, off: [0.02 * side, 0, 0.028] });
    mk('uarm' + S, 'Плечо, ' + n, 'clav' + S, 'uarm', 0.29, arm, { ...m('uarm'), off: [0.006 * side, -0.026, 0] });
    mk('farm' + S, 'Предплечье, ' + n, 'uarm' + S, 'farm', 0.25, fa, m('farm'));
    mk('hand' + S, 'Кисть, ' + f, 'farm' + S, 'hand', 0.088, fa, m('hand'));
    ['Указательный', 'Средний', 'Безымянный', 'Мизинец'].forEach((t, i) => {
      const z = [0.029, 0.0095, -0.0095, -0.027][i], L = [0.042, 0.046, 0.043, 0.033][i];
      mk(`f${i}a` + S, t + ' палец', 'hand' + S, 'finger', L, [0.27 * side, -0.95, 0.14 + (1.5 - i) * 0.05], { ...m(`f${i}a`), at: i === 3 ? 0.9 : 1, off: [0, 0, z] });
      mk(`f${i}b` + S, t + ' палец, конец', `f${i}a` + S, 'tip', L * 1.05, [0.05 * side, -0.97, 0.18 + (1.5 - i) * 0.03], m(`f${i}b`));
    });
    mk('tha' + S, 'Большой палец', 'hand' + S, 'finger', 0.046, [0.02 * side, -0.72, 0.7], { ...m('tha'), at: 0.16, off: [0, 0, 0.02] });
    mk('thb' + S, 'Большой палец, конец', 'tha' + S, 'tip', 0.05, [0, -0.9, 0.42], m('thb'));
  }
  return out;
}

export interface Rest { id: string; tag: Tag; side: number; parent: number; a: V3; b: V3; X: V3; Y: V3; Z: V3; len: number; k: number; r: number; w: number; d: number; oz: number }
/** Грубый объём кости: им пользуются мышцы, чтобы огибать кость. */
const BULK: Record<Tag, [number, number, number, number]> = { // радиус, ширина, глубина, сдвиг назад
  pelvis: [0.06, 1.75, 0.95, -0.01], spine: [0.024, 1.1, 1, -0.045], chest: [0.098, 1.12, 0.8, 0.004], neck: [0.019, 1, 1, -0.004], head: [0.055, 1, 1, 0], clav: [0.009, 1, 1, 0], uarm: [0.0125, 1, 1, 0], farm: [0.0125, 1.5, 0.8, 0],
  hand: [0.011, 0.8, 2.6, 0], finger: [0.0055, 1, 1, 0], tip: [0.0045, 1, 1, 0], thigh: [0.0165, 1, 1, 0], shin: [0.0155, 1, 1, 0], foot: [0.018, 1.5, 1, 0], toe: [0.008, 3.2, 0.9, 0], tail: [0.012, 1, 1, 0],
};
export function rest(doc: Doc): Rest[] {
  const out: Rest[] = [], ix = new Map<string, number>();
  for (const b of order(doc.bones)) {
    const pi = b.parent ? ix.get(b.parent)! : -1, P = out[pi], a: V3 = P ? add(add(P.a, P.Y, P.len * b.at), b.off) : [0, 0.94, 0];
    const Y = norm(b.dir), Z = norm(add(b.ref, Y, -dot(b.ref, Y))), X = cross(Y, Z), [r, w, d, oz] = BULK[b.tag];
    ix.set(b.id, out.length); out.push({ id: b.id, tag: b.tag, side: b.side, parent: pi, a, b: add(a, Y, b.len), X, Y, Z, len: b.len, k: b.thick, r: r * b.thick, w, d, oz });
  }
  let low = 1e9; for (const R of out) low = Math.min(low, R.a[1], R.b[1] - (R.tag === 'toe' ? 0.012 : R.tag === 'foot' ? 0.01 : 0));
  const up = 0.012 - low; for (const R of out) { R.a[1] += up; R.b[1] += up; }
  return out;
}
export function order(bs: Bone[]): Bone[] { const by = new Map(bs.map((b) => [b.id, b])), seen = new Set<string>(), out: Bone[] = []; const go = (b: Bone) => { if (seen.has(b.id)) return; seen.add(b.id); if (b.parent && by.has(b.parent)) go(by.get(b.parent)!); out.push(b); }; bs.forEach(go); return out; }
export const toLocal = (R: Rest, p: V3): V3 => { const q = sub(p, R.a); return [dot(q, R.X), dot(q, R.Y) / R.len, dot(q, R.Z)]; };
export const toWorld = (R: Rest, l: V3): V3 => add(add(add(R.a, R.X, l[0]), R.Y, l[1] * R.len), R.Z, l[2]);
export const dirL = (R: Rest, v: V3): V3 => [dot(v, R.X), dot(v, R.Y), dot(v, R.Z)];
export const dirW = (R: Rest, v: V3): V3 => add(add([R.X[0] * v[0], R.X[1] * v[0], R.X[2] * v[0]], R.Y, v[1]), R.Z, v[2]);
/** Расстояние до кости и направление от неё. */
export function away(R: Rest, p: V3): { d: number; n: V3; t: number } {
  const q = sub(p, R.a), y = dot(q, R.Y), t = clamp(y / R.len), lx = dot(q, R.X) / R.w, lz = (dot(q, R.Z) - R.oz) / R.d, oy = y - t * R.len, l = Math.hypot(lx, oy, lz);
  return { d: (l - R.r) * Math.min(1, R.w, R.d), n: norm(add(add([R.X[0] * lx / R.w, R.X[1] * lx / R.w, R.X[2] * lx / R.w], R.Y, oy), R.Z, lz / R.d)), t };
}
export function nearest(rs: Rest[], p: V3): number { let b = 0, m = 1e9; rs.forEach((R, i) => { const d = away(R, p).d; if (d < m) { m = d; b = i; } }); return b; }
export const anchor = (R: Rest, p: V3): Anchor => ({ b: R.id, p: toLocal(R, p) });

// ---------- форма костей ----------
/** Объёмы в осях кости: x поперёк, y вдоль, z вперёд. s зеркалит правую и левую стороны. */
export function shape(tag: Tag, L: number, side: number): Prim[] {
  const s = side || 1, p: Prim[] = [], both = (f: (q: number) => void) => { f(1); f(-1); };
  const long = (r0: number, rm: number, r1: number, x0 = 0, x1 = 0) => { const a: V3 = [x0, 0, 0], b: V3 = [x1, L, 0], m: V3 = [(x0 + x1) / 2, L / 2, 0.003]; p.push(C(a, m, r0, rm, 0.004), C(m, b, rm, r1, 0.0008)); };
  switch (tag) {
    case 'uarm': long(0.0125, 0.0095, 0.0105); p.push(E([0.011 * s, 0.002, -0.002], [0.0225, 0.0225, 0.0225], 0.012), E([-0.012 * s, 0.012, 0.006], [0.011, 0.018, 0.012], 0.01), C([-0.02 * s, L - 0.012, 0], [0.022 * s, L - 0.008, 0], 0.0095, 0.0125, 0.012), E([0.027 * s, L - 0.02, -0.003], [0.007, 0.01, 0.007], 0.008), E([0, L - 0.01, -0.01], [0.009, 0.009, 0.006], 0.003, { cut: true })); break;
    case 'farm': {
      const u = 0.012 * s; p.push(C([u, -0.004, -0.006], [u, L * 0.5, -0.004], 0.0095, 0.006, 0.006), C([u, L * 0.5, -0.004], [u * 1.15, L * 0.97, 0], 0.006, 0.0052, 0.0005), E([u, -0.012, -0.012], [0.009, 0.014, 0.008], 0.007), E([u, 0.012, 0.004], [0.009, 0.007, 0.008], 0.007), E([u * 1.15, L * 0.975, 0], [0.0068, 0.009, 0.0068], 0.004));
      p.push(C([-u, 0.018, 0.003], [-u * 1.35, L * 0.5, 0.006], 0.0066, 0.0066, 0.004), C([-u * 1.35, L * 0.5, 0.006], [-u * 0.7, L * 0.96, 0.002], 0.0066, 0.0095, 0.0005), E([-u, 0.014, 0.003], [0.0105, 0.0062, 0.0105], 0.002), E([-u * 0.6, L * 0.965, 0.001], [0.0135, 0.012, 0.0105], 0.006)); break; }
    case 'thigh': p.push(E([0, 0, 0], [0.0235, 0.0235, 0.0235], 0.004), C([0, 0.002, 0], [-0.046 * s, 0.032, 0], 0.0135, 0.0155, 0.012), E([-0.056 * s, 0.018, -0.004], [0.0145, 0.026, 0.0165], 0.012), C([-0.048 * s, 0.04, 0], [-0.026 * s, L * 0.5, 0.008], 0.0165, 0.0125, 0.012), C([-0.026 * s, L * 0.5, 0.008], [0, L - 0.035, 0], 0.0125, 0.0165, 0.0008));
      both((q) => p.push(E([0.0215 * q, L - 0.014, -0.006], [0.0185, 0.021, 0.0265], 0.012))); p.push(E([0, L - 0.004, -0.02], [0.007, 0.018, 0.016], 0.005, { cut: true }), E([0, L - 0.022, 0.037], [0.0195, 0.021, 0.0095], 0.001)); break;
    case 'shin': p.push(E([0, 0.016, -0.002], [0.036, 0.0125, 0.024], 0.012), C([0.002 * s, 0.02, 0], [0.004 * s, L * 0.45, 0.004], 0.0205, 0.0118, 0.012), C([0.004 * s, L * 0.45, 0.004], [0.004 * s, L * 0.95, 0], 0.0118, 0.0135, 0.0008), E([0, 0.05, 0.016], [0.009, 0.018, 0.008], 0.01), E([0.006 * s, L * 0.965, 0], [0.0195, 0.015, 0.0185], 0.008), E([0.023 * s, L * 0.985, 0], [0.006, 0.014, 0.009], 0.006));
      p.push(C([-0.031 * s, 0.03, -0.012], [-0.027 * s, L * 0.5, -0.008], 0.0055, 0.0044, 0.003), C([-0.027 * s, L * 0.5, -0.008], [-0.024 * s, L * 0.98, -0.004], 0.0044, 0.0055, 0.0005), E([-0.031 * s, 0.028, -0.012], [0.0085, 0.0115, 0.0085], 0.004), E([-0.025 * s, L, -0.004], [0.0065, 0.017, 0.009], 0.004)); break;
    case 'hand': {
      ([[-0.016, 0.008, 0.0085], [-0.003, 0.007, 0.009], [0.01, 0.009, 0.0085], [0.021, 0.014, 0.007], [-0.019, 0.021, 0.0075], [-0.006, 0.021, 0.0085], [0.007, 0.022, 0.0075], [0.018, 0.024, 0.0068]] as V3[]).forEach(([z, y, r]) => p.push(E([0, y, z], [r * 0.92, r, r], 0.0012)));
      [0.029, 0.0095, -0.0095, -0.027].forEach((z, i) => { const e = L * (i === 3 ? 0.9 : 1) - 0.006, z0 = z * 0.62; p.push(C([0, 0.031, z0], [-0.003 * s, (0.031 + e) / 2, (z0 + z) / 2], 0.0062, 0.0042, 0.0015), C([-0.003 * s, (0.031 + e) / 2, (z0 + z) / 2], [0, e, z], 0.0042, 0.0058, 0.0015), E([0, e, z], [0.0072, 0.0078, 0.0068], 0.003)); }); break; }
    case 'finger': p.push(C([0, 0.006, 0], [0, L / 2, 0], 0.0062, 0.0042, 0.003), C([0, L / 2, 0], [0, L - 0.005, 0], 0.0042, 0.0052, 0.003), E([0, 0.005, 0], [0.0072, 0.0058, 0.0072], 0.003)); both((q) => p.push(E([0, L - 0.004, 0.0032 * q], [0.0052, 0.0055, 0.0038], 0.003))); break;
    case 'tip': { const m = L * 0.56; p.push(C([0, 0.005, 0], [0, m - 0.004, 0], 0.0052, 0.0042, 0.002), E([0, 0.004, 0], [0.006, 0.005, 0.006], 0.002), E([0, m - 0.003, 0], [0.005, 0.0045, 0.0056], 0.002), C([0, m + 0.005, 0], [0, L - 0.005, 0], 0.0044, 0.0026, 0.0008), E([0, L - 0.003, 0], [0.0026, 0.0045, 0.005], 0.002)); break; }
    case 'foot': { // y вперёд, z вверх
      p.push(E([0, -0.012, -0.004], [0.0185, 0.021, 0.017], 0.004), C([0, -0.03, -0.03], [0, 0.012, -0.024], 0.0195, 0.0145, 0.006), E([0, -0.044, -0.034], [0.0165, 0.016, 0.0205], 0.01), E([0.008 * -s, 0.022, -0.008], [0.0165, 0.0095, 0.0145], 0.002), E([0.018 * s, 0.018, -0.018], [0.011, 0.0135, 0.0105], 0.002));
      for (let i = 0; i < 3; i++) p.push(E([(0.0165 - i * 0.0125) * -s, 0.042, -0.01 - i * 0.002], [0.0072, 0.0095, 0.0105], 0.0015));
      for (let i = 0; i < 5; i++) { const x0 = (0.0185 - i * 0.0102) * -s, x1 = (0.027 - i * 0.0145) * -s, e = L - (i ? 0.004 + i * 0.005 : 0.004), r = i ? 0.0046 : 0.0078; p.push(C([x0, 0.052, -0.012 - i * 0.002], [x1, e, -0.002], r * 1.15, r, 0.002), E([x1, e, -0.002], [r * 1.3, r * 1.35, r * 1.25], 0.003)); } break; }
    case 'toe': for (let i = 0; i < 5; i++) { const x = (0.027 - i * 0.0145) * -s, y0 = i ? 0.002 - i * 0.005 : 0.004, l = i ? 0.042 - i * 0.004 : 0.044, r = i ? 0.0042 : 0.0074; p.push(C([x, y0, 0], [x, y0 + l * 0.48, -0.001], r * 1.2, r, 0.001), C([x, y0 + l * 0.6, -0.002], [x * 0.98, y0 + l, -0.005], r * 1.1, r * 0.85, 0.001)); } break;
    case 'clav': { // y наружу, x*s вниз, z вперёд
      const m: V3[] = [[0, 0, 0.012], [0, L * 0.3, 0.022], [0, L * 0.65, 0.004], [-0.004 * s, L * 0.98, -0.006]]; p.push(C(m[0], m[1], 0.0095, 0.0062, 0.004), C(m[1], m[2], 0.0062, 0.0062, 0.004), C(m[2], m[3], 0.0062, 0.0085, 0.004, { w: 0.75, d: 1.2 }));
      const z = -0.058, T: V3 = [0.02 * s, L * 0.42, z - 0.004], B: V3 = [0.142 * s, L * 0.5, z - 0.018], G: V3 = [0.028 * s, L * 0.98, -0.022];
      const n = norm(cross(sub(B, T), sub(G, T))); for (let i = 0; i <= 15; i++) { const t = i / 15, a = add(T, sub(B, T), t), b = add(G, sub(B, G), Math.min(1, t * 1.02)); p.push(C(a, b, 0.0046, 0.0046, 0.007, { ref: n, w: 2.0, d: 0.66 })); }
      p.push(C(T, B, 0.0042, 0.005, 0.004), C(G, B, 0.0062, 0.0045, 0.004), E(G, [0.0165, 0.0085, 0.013], 0.006), E([0.03 * s, L * 1.06, -0.021], [0.014, 0.008, 0.011], 0.002, { cut: true }), C([0.045 * s, L * 0.44, z - 0.012], [0.008 * s, L * 0.98, -0.04], 0.0052, 0.0075, 0.007), C([0.008 * s, L * 0.98, -0.04], [-0.004 * s, L * 1.1, -0.014], 0.0078, 0.0088, 0.006, { w: 0.7, d: 1.3 }), C([0.02 * s, L * 0.88, -0.022], [0.016 * s, L * 0.9, 0.012], 0.0062, 0.0055, 0.005)); break; }
    case 'neck': case 'spine': case 'tail': {
      const n = tag === 'neck' ? 7 : tag === 'spine' ? 5 : Math.max(2, Math.round(L / 0.032)), h = L / n, z = tag === 'spine' ? -0.045 : tag === 'neck' ? -0.004 : 0, q = tag === 'neck' ? 0.62 : tag === 'spine' ? 1 : 0.55;
      for (let i = 0; i < n; i++) { const y = (i + 0.5) * h, c = h * 0.3; p.push(C([0, y - c * 0.55, z], [0, y + c * 0.55, z], 0.019 * q, 0.019 * q, 0.0015, { w: 1.18 }), E([0, y + c, z], [0.0245 * q, h * 0.09, 0.0205 * q], 0.002), E([0, y - c, z], [0.0245 * q, h * 0.09, 0.0205 * q], 0.002), C([0, y, z - 0.02 * q], [0, y - h * 0.32, z - 0.056 * q], 0.0052 * q + 0.001, 0.0042 * q + 0.001, 0.004, { w: 0.75, d: 1.5 })); both((e) => p.push(C([0.008 * q * e, y, z - 0.016 * q], [0.039 * q * e, y + h * 0.05, z - 0.026 * q], 0.0052 * q, 0.004 * q, 0.004))); } break; }
    case 'chest': {
      const zb = -0.056;
      for (let i = 0; i < 12; i++) { const y = L * (0.965 - i * 0.084); p.push(C([0, y - 0.006, zb], [0, y + 0.006, zb], 0.0155, 0.0155, 0.002, { w: 1.1 }), C([0, y, zb - 0.014], [0, y - 0.02, zb - 0.036], 0.0045, 0.0036, 0.004)); both((e) => p.push(C([0.008 * e, y, zb - 0.01], [0.028 * e, y + 0.004, zb - 0.02], 0.0045, 0.0038, 0.004))); }
      const W = [0.058, 0.086, 0.103, 0.114, 0.121, 0.1245, 0.1255, 0.1235, 0.118, 0.109, 0.097, 0.078], F = [0.036, 0.055, 0.069, 0.079, 0.086, 0.09, 0.0905, 0.087, 0.08, 0.068], end = [1, 1, 1, 1, 1, 1, 1, 0.93, 0.86, 0.78, 0.5, 0.36];
      for (let i = 0; i < 12; i++) both((e) => {
        const y = L * (0.965 - i * 0.084), f = F[Math.min(9, i)], mid = (f + zb) / 2, half = (f - zb) / 2, drop = 0.022 + i * 0.0045, N = 13; let prev: V3 | null = null;
        for (let j = 0; j <= N; j++) { const t = (j / N) * end[i], a = t * Math.PI, w = W[i] * Math.pow(Math.sin(Math.min(a, Math.PI * 0.985)), 0.72), rise = t > 0.72 ? (t - 0.72) / 0.28 * Math.max(0, i - 2) * 0.0125 : 0, q: V3 = [e * Math.max(w, t > 0.5 ? 0.011 : 0.013), y - drop * Math.sin(Math.min(1, t * 1.25) * Math.PI / 2) * 1.9 + rise, mid - Math.cos(a) * half - (t < 0.25 ? 0.012 * Math.sin(t * 4 * Math.PI) : 0)]; if (prev) p.push(C(prev, q, 0.0052, 0.0052, 0.0015, { ref: [q[0], 0, q[2] - mid], d: 0.66 })); prev = q; }
      });
      p.push(C([0, L * 0.86, 0.036], [0, L * 0.7, 0.05], 0.0085, 0.0075, 0.004, { w: 2.5 }), C([0, L * 0.68, 0.052], [0, L * 0.26, 0.084], 0.0066, 0.0066, 0.004, { w: 2.1 }), C([0, L * 0.24, 0.085], [0, L * 0.12, 0.084], 0.0045, 0.003, 0.004, { w: 1.6 })); break; }
    case 'pelvis': {
      p.push(C([0, L * 0.98, -0.046], [0, L * 0.35, -0.07], 0.021, 0.0145, 0.006, { w: 2.1 }), C([0, L * 0.35, -0.07], [0, -0.028, -0.07], 0.0145, 0.006, 0.008, { w: 1.5 }), C([0, -0.028, -0.07], [0, -0.05, -0.055], 0.0055, 0.0035, 0.003)); for (let i = 0; i < 4; i++) both((e) => p.push(E([0.0165 * e, L * (0.72 - i * 0.2), -0.046 - i * 0.006], [0.004, 0.0045, 0.012], 0.003, { cut: true })));
      both((e) => {
        const A: V3 = [0.088 * e, -0.004, 0], top: V3[] = []; for (let i = 0; i <= 18; i++) { const t = i / 18; top.push([e * (0.042 + 0.092 * Math.sin(t * 2.2 + 0.05)), L * (0.86 + 0.34 * Math.sin(t * Math.PI * 0.9) - 0.36 * t * t), -0.072 + t * 0.128]); }
        top.forEach((q, i) => { const c: V3 = [0.07 * e, 0.012, -0.03 + i * 0.00225]; p.push(C(c, q, 0.0062, 0.0046, 0.007, { ref: [e, -0.2, 0.25], w: 2.0, d: 0.62 })); if (i) p.push(C(top[i - 1], q, 0.0058, 0.0058, 0.005)); });
        p.push(E(A, [0.0305, 0.0305, 0.0305], 0.012), E([0.103 * e, -0.008, 0.003], [0.0245, 0.0245, 0.0245], 0.003, { cut: true }));
        const pub: V3 = [0.0125 * e, -0.036, 0.052], isc: V3 = [0.062 * e, -0.082, -0.022]; p.push(C([0.072 * e, 0.0, 0.016], pub, 0.0105, 0.0105, 0.008), E(pub, [0.0095, 0.018, 0.0105], 0.006), C([0.078 * e, -0.022, -0.012], isc, 0.0145, 0.0145, 0.01), C(isc, [0.016 * e, -0.054, 0.042], 0.0115, 0.0072, 0.008));
      }); break; }
    case 'head': return skull(true);
  }
  return p;
}
export function skull(detail: boolean): Prim[] {
  const p: Prim[] = [], both = (f: (q: number) => void) => { f(1); f(-1); };
  p.push(E([0, 0.142, -0.014], [0.0705, 0.0735, 0.089], 0.02), E([0, 0.153, 0.028], [0.0565, 0.0475, 0.0425], 0.03), E([0, 0.085, -0.035], [0.05, 0.032, 0.048], 0.03));
  if (detail) both((q) => p.push(E([0.0815 * q, 0.122, 0.034], [0.0155, 0.032, 0.032], 0.02, { cut: true })));
  p.push(E([0, 0.082, 0.05], [0.0335, 0.0245, 0.03], 0.012), C([0, 0.1245, 0.0655], [0, 0.103, 0.0805], 0.0072, 0.0052, 0.01));
  both((q) => {
    p.push(E([0.027 * q, 0.1335, 0.0625], [0.026, 0.0066, 0.0115], 0.011), E([0.0465 * q, 0.092, 0.0495], [0.0165, 0.0105, 0.0175], 0.012), C([0.054 * q, 0.0935, 0.043], [0.0665 * q, 0.099, 0.0], 0.0058, 0.0046, 0.006), C([0.052 * q, 0.13, 0.05], [0.0535 * q, 0.1, 0.05], 0.0056, 0.0062, 0.007));
    if (detail) p.push(E([0.0315 * q, 0.1125, 0.074], [0.0192, 0.0172, 0.029], 0.004, { cut: true, rot: [0, 0.1 * q, -0.12 * q] })); p.push(E([0.063 * q, 0.082, -0.022], [0.0095, 0.0175, 0.0115], 0.008));
    // нижняя челюсть
    p.push(C([0.0535 * q, 0.088, 0.002], [0.0475 * q, 0.034, 0.012], 0.0068, 0.0088, 0.006, { w: 0.7, d: 1.6 }), C([0.0475 * q, 0.034, 0.012], [0.0225 * q, 0.0165, 0.061], 0.0092, 0.0098, 0.007, { w: 0.85, d: 1.25 }), C([0.0225 * q, 0.0165, 0.061], [0, 0.0145, 0.0705], 0.0098, 0.0105, 0.008));
    if (!detail) p.push(E([0.034 * q, 0.062, 0.03], [0.0215, 0.036, 0.034], 0.026));
  });
  if (detail) {
    p.push(E([0, 0.0905, 0.092], [0.0085, 0.0155, 0.0225], 0.004, { cut: true })); both((q) => p.push(E([0.0052 * q, 0.0825, 0.09], [0.0078, 0.0082, 0.02], 0.004, { cut: true })));
    const row = (y: number, w: number, z: number, h: number) => { for (let i = 0; i < 14; i++) { const a = (i - 6.5) * 0.2, e = Math.abs(i - 6.5); p.push(E([Math.sin(a) * w, y, 0.0455 + Math.cos(a) * z], [e < 1 ? 0.0038 : 0.0033, h, 0.0036], 0.0009, { rot: [0, a, 0] })); } };
    for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.32; p.push(E([Math.sin(a) * 0.0255, 0.0655, 0.0435 + Math.cos(a) * 0.0335], [0.0068, 0.0078, 0.0058], 0.006), E([Math.sin(a) * 0.024, 0.0265, 0.042 + Math.cos(a) * 0.031], [0.0065, 0.009, 0.0055], 0.006)); }
    row(0.0545, 0.0272, 0.0362, 0.0066); row(0.0412, 0.0255, 0.0345, 0.0062);
  } else p.push(E([0, 0.05, 0.047], [0.031, 0.031, 0.0335], 0.02), E([0, 0.09, 0.055], [0.026, 0.024, 0.024], 0.015));
  return p;
}

// ---------- действия ----------
export const get = (d: Doc, id?: string | null) => d.bones.find((b) => b.id === id);
export const tree = (d: Doc, id: string) => { const s = new Set([id]); return order(d.bones).filter((b) => b.id === id || (b.parent !== null && s.has(b.parent) && !!s.add(b.id))); };
export const pair = (d: Doc, id: string, m: boolean) => { const b = get(d, id); return !b ? [] : m && b.mirror && get(d, b.mirror) ? [id, b.mirror] : [id]; };
export function turn(d: Doc, id: string, from: V3, to: V3) {
  const a = norm(from), b = norm(to), ax = cross(a, b), s = Math.hypot(...ax); if (s < 1e-5) return; const k = norm(ax), ang = Math.atan2(s, dot(a, b));
  for (const x of tree(d, id)) { x.dir = rotate(x.dir, k, ang); x.ref = rotate(x.ref, k, ang); if (x.id !== id) x.off = rotate(x.off, k, ang); }
}
export function remove(d: Doc, id: string, m: boolean) {
  const dead = new Set(pair(d, id, m).filter((i) => get(d, i)!.parent).flatMap((i) => tree(d, i).map((b) => b.id)));
  d.bones = d.bones.filter((b) => !dead.has(b.id)); d.muscles = d.muscles.filter((x) => !dead.has(x.a.b) && !dead.has(x.b.b)); d.hairs = d.hairs.filter((h) => !dead.has(h.b));
}
export function copy(d: Doc, id: string, m: boolean): string {
  const ids = pair(d, id, m), src = ids.flatMap((i) => tree(d, i)), map = new Map(src.map((b) => [b.id, 'c' + uid()])), tag = get(d, id)!.tag;
  for (const b of src) {
    const c: Bone = structuredClone(b); c.id = map.get(b.id)!; if (b.mirror && map.has(b.mirror)) c.mirror = map.get(b.mirror)!; else delete c.mirror;
    if (b.parent && map.has(b.parent)) c.parent = map.get(b.parent)!; else if (tag === 'clav') c.at -= 0.42; else if (tag === 'thigh') c.off[2] -= 0.16; else if (tag === 'finger') c.off[2] -= 0.019; else if (tag === 'neck') { c.off[0] -= 0.075; c.dir = norm([c.dir[0] - 0.4, c.dir[1], c.dir[2]]); } else c.at -= 0.35;
    if (b.id.startsWith('uarm') || b.tag === 'uarm') { c.off = [c.off[0], c.off[1], c.off[2] + 0.004]; }
    d.bones.push(c);
  }
  for (const x of d.muscles.slice()) if (map.has(x.a.b) && map.has(x.b.b)) { const c = structuredClone(x); c.id = uid(); delete c.mirror; c.a.b = map.get(x.a.b)!; c.b.b = map.get(x.b.b)!; d.muscles.push(c); }
  if (tag === 'clav') for (const i of ids) { const u = d.bones.find((b) => b.parent === map.get(i) && b.tag === 'uarm'); if (u) turn(d, u.id, u.dir, [u.dir[0] * 1.6, u.dir[1], u.dir[2] + 0.45]); }
  return map.get(id)!;
}
export function grow(d: Doc, id: string, m: boolean): string {
  const made = pair(d, id, m).map((i) => { const b = get(d, i)!, n: Bone = { id: 'n' + uid(), name: 'Новая кость', parent: i, tag: 'tail', side: b.side, at: b.tag === 'pelvis' ? 0.1 : 1, off: b.tag === 'pelvis' ? [0, 0, -0.065] : [0, 0, 0], dir: b.tag === 'pelvis' ? norm([0, -0.5, -1]) : [...b.dir], ref: b.tag === 'pelvis' ? [0, 1, 0] : [...b.ref], len: b.tag === 'tail' ? b.len * 0.92 : 0.12, thick: b.tag === 'tail' ? b.thick * 0.88 : 1 }; d.bones.push(n); return n; });
  if (made.length === 2) { made[0].mirror = made[1].id; made[1].mirror = made[0].id; } return made[0].id;
}
