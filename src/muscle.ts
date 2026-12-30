// Мышца: пучок волокон между двумя точками на костях. Огибает кости и сужается в сухожилия.
import { add, cross, dot, flip, len, lerp, norm, smooth, sub, uid, type V3 } from './math';
import type { Doc, Muscle } from './doc';
import { away, dirL, dirW, get, toLocal, toWorld, type Rest } from './skeleton';

export const SEG = 24, SIDES = 22;
export interface Path { p: V3[]; n: V3[]; w: number[]; h: number[]; L: number }

export function path(m: Muscle, rs: Rest[], by: Map<string, number>): Path | null {
  const ia = by.get(m.a.b), ib = by.get(m.b.b); if (ia === undefined || ib === undefined) return null;
  const A = toWorld(rs[ia], m.a.p), B = toWorld(rs[ib], m.b.p), L0 = Math.max(0.01, len(sub(B, A))), bow = dirW(rs[ia], m.bow);
  let p: V3[] = []; for (let i = 0; i <= SEG; i++) { const t = i / SEG; p.push(add(lerp(A, B, t), bow, Math.sin(Math.PI * t))); }
  const near = rs.filter((R) => { const c = lerp(R.a, R.b, 0.5); return len(sub(c, lerp(A, B, 0.5))) < L0 * 0.6 + R.len / 2 + R.r * Math.max(R.w, 1) + 0.05; });
  const out: V3[] = p.map(() => [0, 0, 0]);
  // несколько проходов: оттолкнуться от костей, потом сгладить линию
  for (let it = 0; it < 7; it++) {
    for (let i = 1; i < SEG; i++) {
      const t = i / SEG, env = Math.sin(Math.PI * t), gap = Math.min(m.r * 0.75, 0.05) * Math.pow(env, 0.6) * (1 - m.flat * 0.55);
      for (const R of near) { const q = away(R, p[i]); if (q.d < gap) { p[i] = add(p[i], q.n, (gap - q.d) * 0.85); out[i] = add(out[i], q.n, gap - q.d); } }
    }
    if (it < 6) p = p.map((q, i) => (i === 0 || i === SEG ? q : lerp(q, lerp(p[i - 1], p[i + 1], 0.5), 0.5)));
  }
  // «наружу» для каждой точки: от ближайшей кости
  let n: V3[] = p.map((q, i) => { let best = 1e9, v: V3 = [0, 0, 1]; for (const R of near.length ? near : rs) { const a = away(R, q); if (a.d < best) { best = a.d; v = a.n; } } return norm(add(v, out[i], 8)); });
  for (let k = 0; k < 3; k++) n = n.map((v, i) => norm(add(add(v, n[Math.max(0, i - 1)]), n[Math.min(SEG, i + 1)])));
  let L = 0; for (let i = 1; i <= SEG; i++) L += len(sub(p[i], p[i - 1]));
  const w: number[] = [], h: number[] = [], ten = m.tendon * 0.42, tr = Math.max(0.0016, m.r * 0.17);
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, s = Math.min(1, Math.max(0, (t - ten) / Math.max(0.05, 1 - 2 * ten))), pk = m.peak, e = s < pk ? s / pk : (1 - s) / (1 - pk), belly = Math.pow(Math.max(0, Math.sin(Math.min(1, e) * Math.PI / 2)), 1.15);
    const flatW = 1 + m.flat * 1.9, thin = 1 - m.flat * 0.62, ends = t < 0.5 ? m.wa * (1 - smooth(0, 0.5, t)) : m.wb * smooth(0.5, 1, t);
    w.push(Math.max(tr + m.r * belly * flatW, ends)); h.push(Math.max(0.0012, tr * (1 - 0.35 * m.flat) + m.r * belly * thin) * (t < 0.03 || t > 0.97 ? 0.72 : 1));
  }
  return { p, n, w, h, L };
}

export function geometry(m: Muscle, P: Path) {
  const N = SIDES + 1, pos = new Float32Array((SEG + 1) * N * 3), info = new Float32Array((SEG + 1) * N * 4), idx: number[] = [], ten = m.tendon * 0.42;
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, T = norm(sub(P.p[Math.min(SEG, i + 1)], P.p[Math.max(0, i - 1)])), U = norm(add(P.n[i], T, -dot(P.n[i], T))), S = cross(T, U);
    for (let j = 0; j < N; j++) {
      const a = (j / SIDES) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), lump = 1 + 0.045 * Math.sin(a * 5 + t * 3 + m.twist * t * 6) * Math.sin(Math.PI * t), k = (i * N + j) * 3, sq = 1 / Math.pow(Math.pow(Math.abs(c), 2.4) + Math.pow(Math.abs(s), 2.4), 1 / 2.4);
      const q = add(add(P.p[i], S, c * sq * P.w[i] * lump), U, s * sq * P.h[i] * lump); pos.set(q, k);
      const fl = smooth(ten * 0.7 - 0.001, ten + 0.1, t) * smooth(ten * 0.7 - 0.001, ten + 0.1, 1 - t);
      info.set([j / SIDES, t, m.tendon > 0.01 ? fl : smooth(0, 0.03, Math.min(t, 1 - t)), m.dens], (i * N + j) * 4);
      if (i < SEG && j < SIDES) { const x = i * N + j, y = x + N; idx.push(x, y, x + 1, y, y + 1, x + 1); }
    }
  }
  return { pos, info, idx };
}

/** Оценка по физиологии: около 25 Н на квадратный сантиметр сечения, сухожилие держит порядка 10 кН/см². */
export function facts(m: Muscle, P: Path) {
  const i = P.h.reduce((b, v, k) => (v * P.w[k] > P.h[b] * P.w[b] ? k : b), 0), area = Math.PI * P.w[i] * P.h[i] * 1e4, force = area * 25 * m.dens, tr = Math.max(0.0016, m.r * 0.17) * 100, tend = Math.PI * tr * tr * (1 - 0.35 * m.flat);
  return { length: P.L, area, force, fibers: area * 40000 * m.dens, safe: tend * 10000 / Math.max(1, force) };
}

export const base = (): Omit<Muscle, 'id' | 'a' | 'b'> => ({ name: 'Мышца', bow: [0, 0, 0], r: 0.018, flat: 0.15, wa: 0.004, wb: 0.004, tendon: 0.3, peak: 0.5, dens: 1, twist: 0, color: '#8e2024' });
export function mirrored(m: Muscle, d: Doc, rs: Rest[], by: Map<string, number>): Muscle | null {
  const to = (id: string) => { const b = get(d, id); return b?.mirror && by.has(b.mirror) ? b.mirror : id; }, a2 = to(m.a.b), b2 = to(m.b.b);
  const mv = (x: { b: string; p: V3 }, t: string) => ({ b: t, p: toLocal(rs[by.get(t)!], flip(toWorld(rs[by.get(x.b)!], x.p))) }), a = mv(m.a, a2), b = mv(m.b, b2);
  if (len(sub(toWorld(rs[by.get(a.b)!], a.p), toWorld(rs[by.get(m.a.b)!], m.a.p))) < 0.006 && len(sub(toWorld(rs[by.get(b.b)!], b.p), toWorld(rs[by.get(m.b.b)!], m.b.p))) < 0.006) return null;
  return { ...m, id: uid(), mirror: m.id, a, b, twist: -m.twist, bow: dirL(rs[by.get(a2)!], flip(dirW(rs[by.get(m.a.b)!], m.bow))) };
}

/** Пример: мышцы рук и плечевого пояса. Сделан теми же средствами, что доступны в мастерской. */
export function exampleArm(d: Doc, rs: Rest[], by: Map<string, number>) {
  const add2 = (name: string, a: [string, V3], b: [string, V3], o: Partial<Muscle>) => {
    // точки заданы в мировых осях от кости: наружу, вдоль, вперёд
    const at = ([id, v]: [string, V3]) => { const R = rs[by.get(id)!]; return { b: id, p: toLocal(R, add(lerp(R.a, R.b, v[1]), [v[0], 0, v[2]])) }; };
    const m: Muscle = { ...base(), id: uid(), name, a: at(a), b: at(b), ...o }; if (o.bow) m.bow = dirL(rs[by.get(a[0])!], o.bow); const q = mirrored(m, d, rs, by); if (q) { m.mirror = q.id; d.muscles.push(m, q); } else d.muscles.push(m);
  };
  const U = 'uarmL', F = 'farmL', K = 'clavL', H = 'handL', T = 'chest';
  add2('Дельта, перед', [K, [0, 0.72, 0.008]], [U, [0.01, 0.46, 0.004]], { r: 0.0165, flat: 0.32, wa: 0.018, tendon: 0.1, peak: 0.4, bow: [0.012, 0, 0.024] });
  add2('Дельта, середина', [K, [0.004, 1.03, -0.012]], [U, [0.012, 0.47, 0]], { r: 0.0185, flat: 0.34, wa: 0.018, tendon: 0.1, peak: 0.4, bow: [0.03, 0, 0] });
  add2('Дельта, зад', [K, [0, 0.8, -0.05]], [U, [0.01, 0.46, -0.004]], { r: 0.0165, flat: 0.32, wa: 0.018, tendon: 0.1, peak: 0.4, bow: [0.014, 0, -0.022] });
  add2('Бицепс, длинная головка', [K, [0.006, 0.99, 0.004]], [F, [0.0, 0.13, 0.008]], { r: 0.0165, flat: 0.05, tendon: 0.4, peak: 0.56, bow: [0.008, 0, 0.02] });
  add2('Бицепс, короткая головка', [K, [0, 0.9, 0.012]], [F, [-0.004, 0.14, 0.008]], { r: 0.0155, flat: 0.05, tendon: 0.38, peak: 0.55, bow: [-0.012, 0, 0.02] });
  add2('Плечевая', [U, [0.004, 0.5, 0.008]], [F, [-0.006, 0.12, 0.004]], { r: 0.0145, flat: 0.3, tendon: 0.14, wa: 0.01, bow: [0.006, 0, 0.006] });
  add2('Трицепс, длинная головка', [K, [-0.004, 0.96, -0.03]], [F, [-0.004, 0.0, -0.016]], { r: 0.0185, flat: 0.12, tendon: 0.36, peak: 0.42, bow: [-0.016, 0, -0.018] });
  add2('Трицепс, боковая головка', [U, [0.008, 0.14, -0.008]], [F, [-0.002, 0.0, -0.016]], { r: 0.0165, flat: 0.15, tendon: 0.38, peak: 0.38, bow: [0.016, 0, -0.016] });
  add2('Плечелучевая', [U, [0.014, 0.76, 0.004]], [F, [0.012, 0.95, 0.008]], { r: 0.0125, flat: 0.12, tendon: 0.5, peak: 0.34, bow: [0.01, 0, 0.014] });
  add2('Разгибатель пальцев', [U, [0.02, 0.95, 0]], [H, [0.006, 0.45, 0.004]], { r: 0.0125, flat: 0.2, tendon: 0.55, peak: 0.3, bow: [0.014, 0, -0.002] });
  add2('Разгибатель запястья', [U, [0.016, 0.96, -0.006]], [H, [0.004, 0.25, -0.02]], { r: 0.0115, flat: 0.15, tendon: 0.55, peak: 0.32, bow: [0.006, 0, -0.014] });
  add2('Сгибатель запястья', [U, [-0.024, 0.95, 0]], [H, [-0.006, 0.3, 0.014]], { r: 0.0125, flat: 0.15, tendon: 0.55, peak: 0.3, bow: [-0.008, 0, 0.012] });
  add2('Сгибатель пальцев', [U, [-0.024, 0.96, -0.004]], [H, [-0.007, 0.4, -0.004]], { r: 0.0135, flat: 0.2, tendon: 0.5, peak: 0.32, bow: [-0.014, 0, -0.002] });
  add2('Локтевой сгибатель', [U, [-0.022, 0.97, -0.008]], [H, [-0.004, 0.2, -0.022]], { r: 0.0115, flat: 0.15, tendon: 0.5, peak: 0.34, bow: [-0.006, 0, -0.014] });
  [[0.88, 0.052, 0.0], [0.66, 0.066, 0.012], [0.44, 0.08, 0.02], [0.27, 0.09, 0.018]].forEach(([y, z, b], i) => add2('Большая грудная, ' + (i + 1), [T, [0.018, y, z]], [U, [0.004, 0.2 + i * 0.03, 0.012]], { r: 0.0175, flat: 0.62, wa: 0.02, wb: 0.006, tendon: 0.16, peak: 0.42, bow: [0, 0, 0.012 + b] }));
  [[0.98, 0.2], [0.8, 0.6], [0.55, 0.42], [0.3, 0.3]].forEach(([y, t], i) => add2('Трапеция, ' + (i + 1), i === 0 ? ['neck', [0.006, 0.55, -0.02]] : [T, [0.006, y, -0.09]], [K, [0, i === 0 ? 0.8 : 0.62 - i * 0.05, i === 0 ? -0.02 : -0.066]], { r: 0.0125, flat: 0.75, wa: 0.018, wb: 0.012, tendon: 0.12, bow: [0, 0, -0.008 - t * 0.004] }));
}
