// Нечеловеческие головы и покровы: звериная морда, клюв, железное лицо, вторая пара глаз, шкура с рисунком.
import { add, clamp, hex, smooth, type V3 } from './math';
import { C, E, type Prim } from './sdf';
import type { Doc } from './doc';
import type { Skin } from './skin';
import { toLocal } from './skeleton';

type F = Record<string, number>;
/** Насколько вперёд вытянута морда: 0 человек, 1 зверь. */
export const snout = (f: F) => smooth(0.34, 1, f.beast ?? 0);
export const human = (f: F) => snout(f) < 0.01 && !(f.beak > 0) && !(f.golem > 0);
/** Вторая пара глаз меньше и сидит над первой, ближе к вискам. */
export const SECOND = { ex: 0.0435, ey: 0.1365, ez: 0.0465, k: 0.7 };

/** Кошачья морда: широкая переносица, две подушечки с усами, подбородок. Растёт вместе с ползунком. */
export function muzzle(f: F): Prim[] {
  const b = snout(f), g = (k: string) => ((f[k] ?? 0.5) - 0.5) * 2, L = 0.55 + 0.45 * b + 0.16 * g('nose'), w = 1 + 0.2 * g('noseW') + 0.12 * g('wide'), z = 0.083, p: Prim[] = [], both = (q: (s: number) => void) => { q(1); q(-1); };
  p.push(C([0, 0.126, 0.062], [0, 0.0885, z + 0.03 * L], 0.0145 * w, 0.0112 * w, 0.022, { w: 1.35 }), E([0, 0.0645, z + 0.007], [0.0345 * w, 0.0235, 0.0245 + 0.01 * L], 0.02));
  both((s) => p.push(E([0.0142 * s * w, 0.0595, z + 0.0235 * L], [0.0172 * w, 0.0138, 0.0158], 0.0045), E([0.0375 * s * w, 0.071, z - 0.024], [0.0215, 0.023, 0.022], 0.022), E([0.0062 * s, 0.0822, z + 0.04 * L], [0.0074, 0.0052, 0.0054], 0.0028), E([0.0078 * s, 0.0796, z + 0.0455 * L], [0.0027, 0.0018, 0.0042], 0.0012, { cut: true })));
  p.push(E([0, 0.0385, z + 0.0075 * L], [0.0165 * w, 0.0105, 0.0165], 0.008), E([0, 0.0838, z + 0.0385 * L], [0.0112 * w, 0.0048, 0.007], 0.003), C([0, 0.0765, z + 0.0425 * L], [0, 0.0605, z + 0.041 * L], 0.0011, 0.0013, 0.003, { cut: true }));
  both((s) => { let q: V3 = [0, 0.0565, z + 0.0395 * L]; for (let i = 1; i <= 7; i++) { const t = i / 7, e: V3 = [0.036 * s * w * Math.sin(t * 1.5), 0.0565 - 0.0125 * Math.sin(t * 2.5) + 0.004 * t, z + 0.0395 * L - 0.042 * t * t * (0.6 + 0.4 * L)]; p.push(C(q, e, 0.0015, 0.0015, 0.0034, { cut: true })); q = e; } });
  return p;
}
/** Клюв ворона: тяжёлый, чуть загнутый, с линией рта. */
export function beak(f: F): Prim[] {
  const L = 0.8 + 0.4 * (f.nose ?? 0.5), W = 0.8 + 0.4 * (f.noseW ?? 0.5), p: Prim[] = [], top = (t: number): V3 => [0, 0.0915 - 0.006 * t - 0.046 * t * t * t, 0.058 + 0.172 * t * L], n = 7;
  for (let i = 0; i < n; i++) { const a = i / n, b = (i + 1) / n, r = (t: number) => 0.0285 * Math.pow(1 - t, 0.66) + 0.0017; p.push(C(top(a), top(b), r(a), r(b), i ? 0.004 : 0.016, { w: 0.74 * W })); }
  p.push(C([0, 0.0645, 0.056], [0, 0.0545, 0.058 + 0.138 * L], 0.0155, 0.0026, 0.007, { w: 1.05 * W })); let q: V3 = [0.0, 0.0705, 0.062 + 0.11 * L];
  for (const s of [1, -1]) { q = [0.0, 0.0635, 0.058 + 0.158 * L]; for (let i = 1; i <= 6; i++) { const t = i / 6, e: V3 = [0.029 * s * Math.pow(t, 0.8) * W, 0.0635 + 0.0085 * Math.sin(t * 1.7), 0.058 + 0.158 * L * (1 - t) - 0.002]; p.push(C(q, e, 0.0016, 0.0016, 0.0018, { cut: true })); q = e; } p.push(E([0.0125 * s * W, 0.1005, 0.094], [0.0026, 0.0022, 0.007], 0.0015, { cut: true })); }
  return p;
}
/** Железная голова голема: шлем, тяжёлый надбровный козырёк, глазницы и челюсть на заклёпках. */
export function helm(f: F): Prim[] {
  const g = (k: string) => ((f[k] ?? 0.5) - 0.5) * 2, W = 1 + 0.1 * g('wide'), jw = 0.046 + 0.008 * g('jaw'), ch = 0.006 * g('chin'), p: Prim[] = [], both = (q: (s: number) => void) => { q(1); q(-1); };
  p.push(E([0, 0.142, -0.012], [0.073 * W, 0.072, 0.089], 0.01), C([0, 0.08, -0.034], [0, 0.0, -0.03], 0.043, 0.037, 0.02), E([0, 0.095, 0.014], [0.055 * W, 0.046, 0.048], 0.014), C([0, 0.172, -0.08], [0, 0.206, 0.045], 0.0055, 0.005, 0.004, { w: 0.8, d: 1.7 }));
  // козырёк домиком, переносье и скулы
  both((s) => { p.push(C([0.003 * s, 0.1225, 0.078], [0.052 * s * W, 0.138, 0.046], 0.0092 + 0.002 * g('brow'), 0.0085, 0.005), E([0.0318 * s, 0.1105, 0.071], [0.0172, 0.0088, 0.0165], 0.003, { cut: true, rot: [0, 0, 0.16 * s] }), E([0.0655 * s * W, 0.1, -0.002], [0.0105, 0.022, 0.022], 0.004), E([0.0745 * s * W, 0.1, -0.002], [0.0045, 0.012, 0.012], 0.002, { cut: true }), C([0.053 * s * W, 0.096, 0.03], [0.0225 * s, 0.083, 0.071], 0.0082, 0.0066, 0.006), C([0.052 * s, 0.085, 0.012], [jw * 0.86 * s, 0.05, 0.022], 0.0112, 0.0118, 0.008, { d: 1.35 }), C([jw * 0.86 * s, 0.05, 0.022], [0.0155 * s, 0.033 - ch, 0.068], 0.0122, 0.0122, 0.006), E([0.046 * s, 0.056, 0.035], [0.0052, 0.0052, 0.0052], 0.001)); });
  p.push(C([0, 0.1245, 0.078], [0, 0.091, 0.085], 0.0062, 0.0052, 0.004), E([0, 0.057, 0.058], [0.027, 0.0235, 0.0235], 0.006), E([0, 0.0285 - ch, 0.069], [0.0165, 0.0095, 0.0125], 0.005));
  for (let i = -2; i <= 2; i++) p.push(C([i * 0.0085, 0.0685, 0.0875 - Math.abs(i) * 0.0026], [i * 0.0085, 0.0485, 0.0875 - Math.abs(i) * 0.0026], 0.0017, 0.0017, 0.0014, { cut: true, d: 3 }));
  p.push(C([0.03, 0.0765, 0.078], [-0.03, 0.0765, 0.078], 0.0014, undefined, 0.002, { cut: true, d: 8 })); return p;
}

/** Рисунки шкуры. */
export const PATTERNS = ['Ровная', 'Розетки', 'Полосы', 'Пятнышки', 'Тёмная маска'];
/** Светлые грудь и морда, тёмный нос, клюв, лапы: красится прямо по точкам кожи. */
export function pelt(d: Doc, sk: Skin) {
  const f = d.face, b = f.beast ?? 0, fur = d.skin.fur ?? 0, two = hex(d.colors.fur || '#e8d9bd'), nose = hex('#5a2f30'), dark = hex(d.colors.pat || '#2a1c16'), col = sk.color, H = sk.rs.find((r) => r.tag === 'head'); if (!H || (!b && !(f.beak > 0) && !fur)) return;
  const hf = H.len / 0.21 * H.k, mix = (i: number, c: V3, k: number) => { k = clamp(k); for (let e = 0; e < 3; e++) col[i * 3 + e] += (c[e] - col[i * 3 + e]) * k; }, mask = (d.skin.pat ?? 0) === 4 ? 1 : 0;
  for (let i = 0; i < sk.n; i++) {
    const p = sk.at(i), n = sk.nrm(i), R = sk.rs[sk.bone[i] ?? 0], g = R.tag, q = toLocal(H, p), x = Math.abs(q[0] / hf), y = q[1] * 0.21, z = q[2] / hf;
    if (f.beak > 0) { const k = smooth(0.066, 0.078, z) * smooth(0.122, 0.113, y) * smooth(0.036, 0.03, x) * smooth(0.04, 0.05, y); if (g === 'head') mix(i, hex('#4a4d58'), k); if (g === 'hand' || g === 'finger' || g === 'tip' || g === 'foot' || g === 'toe') mix(i, two, 0.85); continue; }
    if (g === 'head' && y > -0.01) {
      const m = snout(f); if (m > 0.02) { mix(i, two, m * 0.95 * smooth(0.076, 0.094, z) * smooth(0.082, 0.071, y)); mix(i, two, m * 0.8 * smooth(0.05, 0.02, y) * smooth(-0.01, 0.03, z)); mix(i, two, m * 0.55 * smooth(0.014, 0.006, Math.hypot(x - 0.03, (y - 0.127) * 1.4)) * smooth(0.02, 0.05, z)); mix(i, nose, m * smooth(0.0165 - 0.5 * Math.max(0, 0.084 - y), 0.0125 - 0.5 * Math.max(0, 0.084 - y), x) * smooth(0.0745, 0.0775, y) * smooth(0.0925, 0.0885, y) * smooth(0.108, 0.113, z)); mix(i, dark, m * 0.75 * smooth(0.005, 0.002, Math.abs(Math.hypot(x - 0.0318, (y - 0.1125) * 1.5) - 0.0175)) * smooth(0.03, 0.05, z)); }
      if (mask) mix(i, dark, 0.85 * smooth(0.05, 0.02, Math.hypot(x, y - 0.088)) * smooth(0.02, 0.06, z));
    } else if (fur > 0.3) { if (g === 'chest' || g === 'spine' || g === 'neck' || g === 'pelvis') mix(i, two, 0.85 * smooth(0.25, 0.75, n[2]) * smooth(0.1, 0.06, Math.abs(p[0]))); }
    if (mask) { const t = clamp(q[1] * 0 + toLocal(R, p)[1]); mix(i, dark, g === 'hand' || g === 'finger' || g === 'tip' || g === 'foot' || g === 'toe' ? 0.9 : g === 'farm' || g === 'shin' ? 0.9 * smooth(0.3, 1, t) : g === 'tail' ? 0.7 : 0); }
  }
}
/** Лишние пары рук: копии с понятными именами, чтобы стойки и мышцы знали, где чьё. */
export function extraArms(d: Doc, copy: (d: Doc, id: string, m: boolean) => string, tree: (d: Doc, id: string) => { id: string }[]) {
  const src = ['clavL', 'clavR'].flatMap((x) => tree(d, x).map((b) => b.id)); for (const n of [2, 3]) { const was = d.bones.length; copy(d, 'clavL', true); const made = d.bones.slice(was), name = new Map(made.map((b, i) => [b.id, src[i] + n])); for (const b of made) { b.id = name.get(b.id)!; if (b.parent && name.has(b.parent)) b.parent = name.get(b.parent)!; if (b.mirror) b.mirror = name.get(b.mirror) ?? b.mirror; if (b.tag === 'clav') { b.at = n === 2 ? 0.56 : 0.16; b.len *= n === 2 ? 0.96 : 0.88; } b.thick *= n === 2 ? 0.94 : 0.9; if (b.tag === 'uarm' || b.tag === 'farm') b.len *= n === 2 ? 0.96 : 0.92; } }
}
void add;
