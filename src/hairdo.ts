// Причёски, бороды и рога: готовые варианты, которые потом можно править кистью.
import * as THREE from 'three';
import { add, clamp, cross, dot, len, norm, random, smooth, sub, type V3 } from './math';
import type { Doc, Hair } from './doc';
import type { Skin } from './skin';
import { dirL, dirW, toLocal, toWorld, type Rest } from './skeleton';

/** Точка на голове: x вбок, y вверх от основания черепа, z вперёд. */
type Q = { x: number; y: number; z: number; s: number };
interface Do { name: string; fall: number; dens?: number; make: (q: Q) => { l: number; d: V3; lift: number; curl: number } | null; ties?: { at: V3; d: V3; l: number; n: number; curl: number; w: number; r: number }[]; tuft?: number; bang?: boolean; part?: number }
const line = (q: Q) => { const f = smooth(-0.03, 0.065, q.z), x = Math.abs(q.x); return 0.05 + f * 0.1235 - 0.018 * smooth(0.042, 0.064, x) * f + 0.004 * smooth(0.02, 0, x) * f; };
const back: V3 = [0, 0.05, -1], part = (px: number) => (q: Q): V3 => { const k = q.x - px; return [Math.sign(k) * 1, 0, q.z > 0.02 ? 0.1 : -0.55]; };
const P1 = part(0.022), P2 = part(0), P3 = part(0.034);
const to = (q: Q, t: V3): V3 => norm([t[0] - q.x, t[1] - q.y, t[2] - q.z]);
const whorl = (q: Q, k = 1): V3 => { const c: V3 = [0.012, 0.2, -0.05], v: V3 = [q.x - c[0], (q.y - c[1]) * 0.6, q.z - c[2]], l = Math.hypot(...v) || 1; return [v[0] / l * k + 0.16, v[1] / l, v[2] / l]; };
export const HAIRDOS: Do[] = [
  { name: 'Без волос', fall: 0.5, make: () => null },
  { name: 'Ёжик', fall: 0.2, make: () => ({ l: 0.011, d: [0, 0.1, -0.7], lift: 0.5, curl: 0 }) },
  { name: 'Короткая', fall: 0.35, bang: true, make: (q) => ({ l: q.y > 0.15 ? 0.062 + 0.022 * smooth(-0.02, 0.06, q.z) : 0.034, d: whorl(q), lift: 0.16, curl: 0.06 }) },
  { name: 'Набок', fall: 0.5, make: (q) => ({ l: q.y > 0.155 ? 0.13 : 0.03, d: q.y > 0.155 ? [q.x > 0.03 ? 0.9 : -1, 0.1, 0.05] : [0, -0.6, -0.6], lift: q.y > 0.155 ? 0.16 : 0.06, curl: 0.12 }) },
  { name: 'Назад', fall: 0.35, make: (q) => ({ l: q.y > 0.14 ? 0.15 : 0.07, d: back, lift: q.y > 0.17 ? 0.1 : 0.02, curl: 0.08 }) },
  { name: 'Каре', fall: 0.95, part: 0, make: (q) => ({ l: 0.19, d: P2(q), lift: 0.04, curl: 0.08 }) },
  { name: 'Длинная', fall: 0.95, part: 0.022, make: (q) => ({ l: q.z > 0.03 ? 0.34 : 0.4, d: P1(q), lift: 0.03, curl: 0.3 }) },
  { name: 'Волны', fall: 0.9, part: 0.022, make: (q) => ({ l: 0.33, d: P1(q), lift: 0.12, curl: 0.95 }) },
  { name: 'За плечи', fall: 0.8, make: (q) => ({ l: q.y > 0.12 ? 0.42 : 0.33, d: [q.s * 0.25, 0, -1], lift: q.y > 0.17 ? 0.12 : 0.02, curl: 0.35 }) },
  { name: 'Ирокез', fall: 0.12, make: (q) => (Math.abs(q.x) < 0.017 ? { l: 0.1 + 0.03 * smooth(-0.06, 0.03, q.z), d: [0, 0.6, -0.5], lift: 1, curl: 0.05 } : { l: 0.006, d: back, lift: 0.2, curl: 0 }) },
  { name: 'Выбритые виски', fall: 0.6, make: (q) => (q.y > 0.168 || (q.y > 0.15 && Math.abs(q.x) < 0.045) ? { l: 0.16, d: [1, 0.1, -0.25], lift: 0.14, curl: 0.2 } : { l: 0.006, d: [0, -0.6, -0.6], lift: 0.1, curl: 0 }) },
  { name: 'Высокий хвост', fall: 0.75, make: (q) => { const t: V3 = [0, 0.197, -0.088], k = len(sub(t, [q.x, q.y, q.z])); return { l: clamp(k * 0.95, 0.03, 0.17), d: to(q, t), lift: 0.01, curl: 0.03 }; }, ties: [{ at: [0, 0.197, -0.088], d: [0, 0.75, -0.8], l: 0.42, n: 30, curl: 0.35, w: 0.03, r: 0.013 }] },
  { name: 'Два хвоста', fall: 0.85, make: (q) => { const t: V3 = [q.s * 0.066, 0.09, -0.05], k = len(sub(t, [q.x, q.y, q.z])); return { l: clamp(k * 0.95, 0.03, 0.16), d: to(q, t), lift: 0.01, curl: 0.03 }; }, ties: [1, -1].map((s) => ({ at: [s * 0.07, 0.088, -0.045] as V3, d: [s * 0.8, 0.1, -0.2] as V3, l: 0.34, n: 16, curl: 0.4, w: 0.026, r: 0.01 })) },
  { name: 'Рваная чёлка', fall: 0.62, bang: true, make: (q) => { const fr = smooth(0.03, 0.07, q.z), x = Math.abs(q.x); return { l: q.y > 0.13 ? 0.15 - 0.066 * fr * smooth(0.045, 0.015, x) : 0.1, d: whorl(q, 1.2), lift: 0.2, curl: 0.12 }; } },
  { name: 'Серебряный зачёс', fall: 0.16, make: (q) => ({ l: 0.08 + 0.035 * smooth(0.16, 0.2, q.y), d: q.y > 0.15 ? [q.s * 0.2, 0.2, -1] : [q.s * 0.1, 0.05, -1], lift: q.y > 0.165 ? 0.26 : 0.05, curl: 0.05 }) },
  { name: 'На одну сторону', fall: 0.85, part: 0.034, make: (q) => ({ l: q.x > 0.034 ? 0.13 : 0.27, d: P3(q), lift: 0.08, curl: 0.3 }) },
  { name: 'До лопаток', fall: 0.95, part: 0, make: (q) => ({ l: q.z > 0.03 ? 0.3 : 0.5, d: P2(q), lift: 0.05, curl: 0.12 }) },
  { name: 'Дреды', fall: 0.9, tuft: 0.0125, make: (q) => ({ l: 0.3, d: [q.s * 0.5, 0, -0.8], lift: 0.1, curl: 0.12 }) },
  { name: 'Кудри', fall: 0.25, make: (q) => ({ l: 0.075 + 0.03 * smooth(0.14, 0.2, q.y), d: [q.s * 0.5, 0.2, -0.3], lift: 0.75, curl: 1 }) },
  { name: 'Грива', fall: 0.35, make: (q) => ({ l: q.y > 0.15 ? 0.13 : 0.15, d: [q.s * 0.75, 0.25 - 1.2 * smooth(0.14, 0.05, q.y), -0.5], lift: 0.5, curl: 0.2 }) },
  ...([['До бёдер', 0.82, 0.04], ['До бёдер, волны', 0.84, 0.85], ['Ниже бёдер', 1.06, 0.04], ['Ниже бёдер, волны', 1.08, 0.85]] as [string, number, number][]).map(([name, L, c]): Do => ({ name, fall: 0.95, part: 0, make: (q) => ({ l: (q.z > 0.035 ? 0.5 : 1) * L * (0.8 + 0.2 * smooth(0.1, 0.19, q.y)), d: q.z > 0.015 ? [q.s, 0, 0.1] : [q.x * 7, -0.1, -1], lift: c > 0.5 ? 0.09 : 0.04, curl: c }) })),
];
const lips = (q: Q) => (q.x / 0.0265) ** 2 + ((q.y - 0.048) / 0.0095) ** 2 < 1;
const jaw = (q: Q) => { const x = Math.abs(q.x); return q.z > -0.006 && q.y > -0.02 && q.y < 0.034 + 0.05 * smooth(0.036, 0.062, x); }, mo = (q: Q) => q.z > 0.05 && Math.abs(q.x) < 0.029 && q.y > 0.0555 && q.y < 0.0685;
export const BEARDS: Do[] = [
  { name: 'Нет', fall: 0.5, make: () => null },
  { name: 'Усы', fall: 0.5, make: (q) => (mo(q) ? { l: 0.012 + 0.25 * Math.abs(q.x), d: [q.s * 1.4, -0.35, 0.1], lift: 0.4, curl: 0 } : null) },
  { name: 'Бородка', fall: 0.5, make: (q) => (!lips(q) && (mo(q) || (Math.abs(q.x) < 0.02 && q.y < 0.037 && q.z > 0.045)) ? { l: q.y > 0.05 ? 0.009 : 0.03, d: [q.x * (q.y > 0.05 ? 60 : 6), -1, 0.1], lift: q.y > 0.05 ? 0.4 : 0.14, curl: 0.1 } : null) },
  { name: 'Бакенбарды', fall: 0.5, make: (q) => (Math.abs(q.x) > 0.047 && q.z < 0.05 && q.y > 0.03 && jaw(q) ? { l: 0.016, d: [0, -0.8, 0.5], lift: 0.16, curl: 0.15 } : null) },
  { name: 'Короткая', fall: 0.5, make: (q) => (!lips(q) && (jaw(q) || mo(q)) ? { l: q.y > 0.05 && q.z > 0.05 ? 0.011 : 0.018, d: [q.x * 4, -1, 0.1], lift: mo(q) ? 0.4 : 0.14, curl: 0.15 } : null) },
  { name: 'Полная', fall: 0.5, make: (q) => (!lips(q) && (jaw(q) || mo(q)) ? { l: mo(q) ? 0.015 : 0.055, d: [q.x * (mo(q) ? 30 : 4), -1, 0.2], lift: mo(q) ? 0.42 : 0.22, curl: 0.3 } : null) },
  { name: 'Длинная', fall: 0.5, make: (q) => (!lips(q) && (jaw(q) || mo(q)) ? { l: mo(q) ? 0.019 : 0.1 + 0.1 * smooth(0.04, 0, Math.abs(q.x)), d: [q.x * (mo(q) ? 30 : 2), -1, 0.15], lift: mo(q) ? 0.42 : 0.16, curl: 0.3 } : null) },
  { name: 'Грива', fall: 0.5, make: (q) => (q.z < 0.062 && q.y < 0.075 && q.z > -0.02 && (Math.abs(q.x) > 0.034 || q.y < 0.026) ? { l: 0.1 + 0.05 * smooth(0.05, 0.01, q.y), d: [q.x * 14, -0.9, -0.25], lift: 0.5, curl: 0.25 } : null) },
];

/** Высаживает причёску на кожу головы. tag помечает, чьи это волосы, чтобы менять бороду, не трогая причёску. */
export function dress(sk: Skin, D: Do, o: { len: number; color: string; curl: number }, seed: number, beard = false): Hair[] {
  const H = sk.rs.find((r) => r.tag === 'head'), out: Hair[] = []; if (!H) return out; const rnd = random(seed), f = H.len / 0.21 * H.k, hip = sk.rs.find((r) => r.tag === 'pelvis'), tall = hip ? clamp((H.a[1] - hip.a[1]) / 0.6 / f, 0.5, 1.5) : 1, q = (p: V3): Q => { const a = toLocal(H, p), x = a[0] / f; return { x, y: a[1] * 0.21, z: a[2] / f, s: x < 0 ? -1 : 1 }; };
  const tr: number[] = [], sum: number[] = []; let area = 0, c = toWorld(H, [0, 0.5, 0]); const inside = new Uint8Array(sk.n); for (const i of sk.query(c, 0.16 * f)) if (sk.mask[i] > 0.6 && sk.suit[i] < 0 && !sk.bald[i]) inside[i] = 1;
  for (let t = 0; t < sk.ni; t += 3) { const a = sk.index[t], b = sk.index[t + 1], e = sk.index[t + 2]; if (!inside[a] || !inside[b] || !inside[e]) continue; const A = sk.at(a), k = q(A); if (!beard && k.y < line(k) - 0.004) continue; if (beard && k.y > 0.11) continue; area += len(cross(sub(sk.at(b), A), sub(sk.at(e), A))) / 2; tr.push(t); sum.push(area); }
  const n = D.tuft ? 900 : beard ? 3600 : 7600, put = (p: V3, dir: V3, N: V3, l: number, lift: number, curl: number, t?: number) => out.push({ b: H.id, p: toLocal(H, p), d: dirL(H, add([dir[0] * (1.05 - lift), dir[1] * (1.05 - lift), dir[2] * (1.05 - lift)], N, 0.12 + lift)), l: l * o.len * f * (l > 0.55 ? tall : 1) * (l > 0.55 ? 0.76 + 0.3 * rnd() : 0.86 + 0.24 * rnd()), w: 0.00014, c: clamp(curl + o.curl) * (D.ties && !t ? -1 : 1), k: o.color, s: rnd(), t: t ? t * f : beard ? 0 : -1 });
  const taken: V3[] = []; for (let k = 0; k < n && tr.length; k++) {
    const x = rnd() * area; let l = 0, h = sum.length - 1; while (l < h) { const m = (l + h) >> 1; sum[m] < x ? (l = m + 1) : (h = m); } const t = tr[l], a = sk.index[t]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const A = sk.at(a), p = add(add(A, sub(sk.at(sk.index[t + 1]), A), u), sub(sk.at(sk.index[t + 2]), A), v), Nn = sk.nrm(a), z = q(p); if (Math.abs(z.x) > 0.06 && Math.hypot(z.y - 0.1, (z.z + 0.006) * 1.3) < 0.029) continue; if (!beard && z.y < line(z)) continue;
    const r = D.make(z); if (!r) continue; if (D.tuft) { if (taken.some((w) => len(sub(w, p)) < D.tuft! * 1.25 * f)) continue; taken.push(p); }
    let d = dirW(H, r.d); d = norm(add(d, Nn, -dot(d, Nn))); put(p, d, Nn, r.l, r.lift, r.curl, D.tuft);
  }
  for (const T of D.ties ?? []) for (let i = 0; i < T.n; i++) { const a = rnd() * 6.283, r = Math.sqrt(rnd()) * T.r, w: V3 = [T.at[0] + Math.cos(a) * r, T.at[1] + Math.sin(a) * r, T.at[2]], p = toWorld(H, [w[0] * f, w[1] / 0.21, w[2] * f]), j = norm(add(T.d, [Math.cos(a), Math.sin(a), 0], 0.28 * r / T.r)); put(p, dirW(H, j), [0, 0, 0], T.l, 0.02, T.curl, T.w * (0.7 + 0.5 * rnd())); }
  return out;
}

// ---------- рога и клыки ----------
interface HornKind { name: string; r: number; ridge: number; turns?: number; f: (t: number) => V3 }
export const HORNS: (HornKind | { name: string })[] = [
  { name: 'Нет' },
  { name: 'Рожки', r: 0.011, ridge: 0.05, f: (t) => [0.036 + 0.012 * t, 0.192 + 0.05 * t, 0.042 + 0.012 * Math.sin(t * 2)] },
  { name: 'Козлиные', r: 0.0155, ridge: 0.16, f: (t) => [0.034 + 0.05 * t * t, 0.19 + 0.15 * t - 0.03 * t * t, 0.028 - 0.03 * t - 0.11 * t * t] },
  { name: 'Бараньи', r: 0.021, ridge: 0.18, f: (t) => { const a = 1.75 + t * 6.3, R = 0.058 * (1 - 0.62 * t); return [0.046 + 0.052 * Math.sin(Math.min(1, t * 1.7) * 1.57) + 0.03 * t * t, 0.147 + R * Math.sin(a) + 0.0 * t, -0.002 + R * Math.cos(a)]; } },
  { name: 'Демона', r: 0.0165, ridge: 0.1, f: (t) => [0.04 + 0.075 * Math.sin(t * 2.4), 0.186 + 0.035 * t + 0.13 * t * t, 0.03 - 0.055 * Math.sin(t * 3.1)] },
  { name: 'Винторогие', r: 0.0165, ridge: 0.22, turns: 3.2, f: (t) => { const a = t * 9, w = 0.02 * Math.min(1, t * 3) * (1 - 0.45 * t); return [0.036 + 0.07 * t + w * Math.cos(a) - w, 0.19 + 0.235 * t, 0.018 - 0.04 * t + w * Math.sin(a)]; } },
  { name: 'Назад', r: 0.015, ridge: 0.14, f: (t) => [0.044 + 0.028 * Math.sin(t * 2.6), 0.186 + 0.085 * Math.sin(t * 2.3), 0.022 - 0.2 * t] },
  { name: 'Сломанный', r: 0.0155, ridge: 0.16, f: (t) => [0.034 + 0.05 * t * t, 0.19 + 0.15 * t - 0.03 * t * t, 0.028 - 0.03 * t - 0.11 * t * t] },
  { name: 'Корона', r: 0.008, ridge: 0.06, f: (t) => [0, 0.19 + 0.075 * t, 0] },
];
export const TUSKS = ['Нет', 'Маленькие', 'Большие'];
const V = (p: V3) => new THREE.Vector3(...p);
function tube(f: (t: number) => V3, r: number, ridge: number, twist: number, seg: number, col: [THREE.Color, THREE.Color], rings: number, cut = 1) {
  const S = 14, pos: number[] = [], idx: number[] = [], c: number[] = [], g: number[] = []; let up = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg * cut, p = V(f(t)), T = V(f(Math.min(1, t + 0.01))).sub(V(f(Math.max(0, t - 0.01)))).normalize(), N = up.clone().sub(T.clone().multiplyScalar(up.dot(T))).normalize(), B = T.clone().cross(N); up = N; const ph = (t * rings) % 1, rr = r * Math.pow(1 - t, 0.72) * (1 + ridge * (Math.pow(ph, 2.2) - 0.35)) + 0.0004, tip = smooth(0.35, 1, t), k = col[0].clone().lerp(col[1], tip).multiplyScalar(0.62 + 0.5 * ph);
    for (let j = 0; j <= S; j++) { const a = j / S * 6.2832 + t * twist * 6.2832, e = twist ? 1 + 0.28 * Math.cos(a * 1 - t * twist * 6.2832) : 1, x = Math.cos(a) * rr * e, y = Math.sin(a) * rr * (twist ? 0.72 : 0.92); pos.push(p.x + N.x * x + B.x * y, p.y + N.y * x + B.y * y, p.z + N.z * x + B.z * y); c.push(k.r, k.g, k.b); g.push(smooth(0.5, 1, t)); if (i && j) { const q = pos.length / 3 - 1, w = S + 1; idx.push(q - w - 1, q - w, q - 1, q - 1, q - w, q); } }
  } return { pos, idx, c, g };
}
/** Рога и клыки отдельной сеткой в осях головы. */
export function horns(d: Doc): THREE.BufferGeometry | null {
  const h = d.hero, K = HORNS[h.horns] as HornKind, o = d.horn, out = { pos: [] as number[], idx: [] as number[], c: [] as number[], g: [] as number[] }, base = new THREE.Color(d.colors.horn), tip = d.colors.hornTip ? new THREE.Color(d.colors.hornTip) : base.clone().multiplyScalar(0.55);
  const put = (m: ReturnType<typeof tube>, s: number) => { const n = out.pos.length / 3; for (let i = 0; i < m.pos.length; i += 3) out.pos.push(m.pos[i] * s, m.pos[i + 1], m.pos[i + 2]); for (let i = 0; i < m.idx.length; i += 3) out.idx.push(...(s > 0 ? [m.idx[i], m.idx[i + 1], m.idx[i + 2]] : [m.idx[i], m.idx[i + 2], m.idx[i + 1]]).map((x) => x + n)); out.c.push(...m.c); out.g.push(...m.g); };
  if (K?.f) {
    if (K.name === 'Корона') for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.42, L = (i % 2 ? 0.7 : 1) * o.len; put(tube((t) => [Math.sin(a) * (0.066 + 0.02 * t), 0.172 + 0.075 * t * L, -0.002 + Math.cos(a) * (0.066 + 0.014 * t) - 0.01], K.r * o.thick, K.ridge, 0, 16, [base, tip], 5), 1); }
    else for (const s of [1, -1]) { const b = K.f(0), g = (t: number): V3 => { const p = K.f(t); return [b[0] + (p[0] - b[0]) * o.len, b[1] + (p[1] - b[1]) * o.len, b[2] + (p[2] - b[2]) * o.len]; }; put(tube(g, K.r * o.thick, K.ridge, K.turns ?? 0, 64, [base, tip], K.name === 'Рожки' ? 5 : 15, K.name === 'Сломанный' && s < 0 ? 0.36 : 1), s); }
  }
  if (h.tusks) for (const s of [1, -1]) { const L = h.tusks > 1 ? 0.034 : 0.019; put(tube((t) => [0.0175 + 0.005 * t, 0.0435 + L * t, 0.079 + 0.0105 * Math.sin(t * 2.2)], h.tusks > 1 ? 0.0048 : 0.0038, 0.02, 0, 14, [new THREE.Color('#e9dcc0'), new THREE.Color('#f6efdc')], 1), s); for (let i = out.g.length - 15 * 15; i < out.g.length; i++) out.g[i] = 0; }
  if (!out.pos.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(out.c, 3)); g.setAttribute('glow', new THREE.Float32BufferAttribute(out.g, 1)); g.setIndex(out.idx); g.computeVertexNormals(); return g;
}
/** Матрица головы: из её осей в мир. */
export const headMatrix = (R: Rest) => { const f = R.len / 0.21 * R.k; return new THREE.Matrix4().set(R.X[0] * f, R.Y[0] * f, R.Z[0] * f, R.a[0], R.X[1] * f, R.Y[1] * f, R.Z[1] * f, R.a[1], R.X[2] * f, R.Y[2] * f, R.Z[2] * f, R.a[2], 0, 0, 0, 1); };
