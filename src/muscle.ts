// Мышца: пучок волокон между двумя точками на костях. Огибает кости и сужается в сухожилия.
import { add, cross, dot, flip, len, lerp, norm, smooth, sub, uid, type V3 } from './math';
import type { Bone, Doc, Muscle, Zone } from './doc';
import { away, dirL, dirW, get, human, rest, toLocal, toWorld, type Rest } from './skeleton';

export const SEG = 24, SIDES = 22;
export interface Path { p: V3[]; n: V3[]; w: number[]; h: number[]; L: number }

/** Сухожилие длиннее с той стороны, где мышца тоньше. */
const ends2 = (m: Muscle): [number, number] => [Math.min(0.6, m.tendon * 0.84 * m.peak), Math.min(0.75, m.tendon * 0.84 * (1 - m.peak))];

export function path(m: Muscle, rs: Rest[], by: Map<string, number>): Path | null {
  const ia = by.get(m.a.b), ib = by.get(m.b.b); if (ia === undefined || ib === undefined) return null;
  const A = toWorld(rs[ia], m.a.p), B = toWorld(rs[ib], m.b.p), L0 = Math.max(0.01, len(sub(B, A))), bow = dirW(rs[ia], m.bow);
  let p: V3[] = []; for (let i = 0; i <= SEG; i++) { const t = i / SEG; p.push(add(lerp(A, B, t), bow, Math.sin(Math.PI * Math.pow(t, Math.log(0.5) / Math.log(Math.min(0.8, Math.max(0.2, m.peak))))))); }
  const near = rs.filter((R) => { if (R.tag === 'head') return false; const c = lerp(R.a, R.b, 0.5); return len(sub(c, lerp(A, B, 0.5))) < L0 * 0.6 + R.len / 2 + R.r * Math.max(R.w, 1) + 0.05; });
  const out: V3[] = p.map(() => [0, 0, 0]);
  // несколько проходов: оттолкнуться от костей, потом сгладить линию
  for (let it = 0; it < 7; it++) {
    for (let i = 1; i < SEG; i++) {
      const t = i / SEG, env = Math.sin(Math.PI * t), gap = m.r * 0.75 * Math.pow(env, 0.6) * (1 - m.flat * 0.55);
      for (const R of near) { const q = away(R, p[i]); if (q.d < gap) { p[i] = add(p[i], q.n, (gap - q.d) * 0.85); out[i] = add(out[i], q.n, gap - q.d); } }
    }
    if (it < 6) p = p.map((q, i) => (i === 0 || i === SEG ? q : lerp(q, lerp(p[i - 1], p[i + 1], 0.5), 0.5)));
  }
  // «наружу» для каждой точки: от ближайшей кости
  let n: V3[] = p.map((q, i) => { let best = 1e9, v: V3 = [0, 0, 1]; for (const R of near.length ? near : rs) { const a = away(R, q); if (a.d < best) { best = a.d; v = a.n; } } return norm(add(v, out[i], 8)); });
  for (let k = 0; k < 3; k++) n = n.map((v, i) => norm(add(add(v, n[Math.max(0, i - 1)]), n[Math.min(SEG, i + 1)])));
  let L = 0; for (let i = 1; i <= SEG; i++) L += len(sub(p[i], p[i - 1]));
  const w: number[] = [], h: number[] = [], [ta, tb] = ends2(m), tr = Math.max(0.0016, m.r * 0.17 * Math.sqrt(m.tt ?? 1));
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, s = Math.min(1, Math.max(0, (t - ta) / Math.max(0.05, 1 - ta - tb))), pk = m.peak, e = s < pk ? s / pk : (1 - s) / (1 - pk), belly = Math.pow(Math.max(0, Math.sin(Math.min(1, e) * Math.PI / 2)), 1.15);
    const flatW = 1 + m.flat * 1.9, thin = 1 - m.flat * 0.62, ends = t < 0.5 ? m.wa * (1 - smooth(0, 0.5, t)) : m.wb * smooth(0.5, 1, t);
    w.push(Math.max(tr + m.r * belly * flatW, ends)); h.push(Math.max(0.0012, tr * (1 - 0.35 * m.flat) + m.r * belly * thin) * (t < 0.03 || t > 0.97 ? 0.72 : 1));
  }
  return { p, n, w, h, L };
}

export function geometry(m: Muscle, P: Path) {
  const N = SIDES + 1, pos = new Float32Array((SEG + 1) * N * 3), info = new Float32Array((SEG + 1) * N * 4), idx: number[] = [], [ta, tb] = ends2(m);
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG, T = norm(sub(P.p[Math.min(SEG, i + 1)], P.p[Math.max(0, i - 1)])), U = norm(add(P.n[i], T, -dot(P.n[i], T))), S = cross(T, U);
    for (let j = 0; j < N; j++) {
      const a = (j / SIDES) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), lump = 1 + 0.045 * Math.sin(a * 5 + t * 3 + m.twist * t * 6) * Math.sin(Math.PI * t), k = (i * N + j) * 3, sq = 1 / Math.pow(Math.pow(Math.abs(c), 2.4) + Math.pow(Math.abs(s), 2.4), 1 / 2.4);
      const q = add(add(P.p[i], S, c * sq * P.w[i] * lump), U, s * sq * P.h[i] * lump); pos.set(q, k);
      const fl = smooth(ta * 0.7 - 0.001, ta + 0.1, t) * smooth(tb * 0.7 - 0.001, tb + 0.1, 1 - t);
      info.set([j / SIDES, t, m.tendon > 0.01 ? fl : smooth(0, 0.03, Math.min(t, 1 - t)), m.dens], (i * N + j) * 4);
      if (i < SEG && j < SIDES) { const x = i * N + j, y = x + N; idx.push(x, y, x + 1, y, y + 1, x + 1); }
    }
  }
  return { pos, info, idx };
}

/** Оценка по физиологии: около 25 Н на квадратный сантиметр сечения, сухожилие держит порядка 10 кН/см². */
export function facts(m: Muscle, P: Path) {
  const i = P.h.reduce((b, v, k) => (v * P.w[k] > P.h[b] * P.w[b] ? k : b), 0), area = Math.PI * P.w[i] * P.h[i] * 1e4, force = area * 25 * m.dens, tr = Math.max(0.0016, m.r * 0.17) * 100, tend = Math.PI * tr * tr * (m.tt ?? 1) * (1 - 0.35 * m.flat);
  return { length: P.L, area, force, fibers: area * 40000 * m.dens, safe: tend * 10000 / Math.max(1, force) };
}

export const base = (): Omit<Muscle, 'id' | 'a' | 'b'> => ({ name: 'Мышца', bow: [0, 0, 0], r: 0.018, flat: 0.15, wa: 0.004, wb: 0.004, tendon: 0.3, peak: 0.5, dens: 1, twist: 0, color: '#8e2024' });
export function mirrored(m: Muscle, d: Doc, rs: Rest[], by: Map<string, number>): Muscle | null {
  const to = (id: string) => { const b = get(d, id); return b?.mirror && by.has(b.mirror) ? b.mirror : id; }, a2 = to(m.a.b), b2 = to(m.b.b);
  const mv = (x: { b: string; p: V3 }, t: string) => ({ b: t, p: toLocal(rs[by.get(t)!], flip(toWorld(rs[by.get(x.b)!], x.p))) }), a = mv(m.a, a2), b = mv(m.b, b2);
  if (len(sub(toWorld(rs[by.get(a.b)!], a.p), toWorld(rs[by.get(m.a.b)!], m.a.p))) < 0.006 && len(sub(toWorld(rs[by.get(b.b)!], b.p), toWorld(rs[by.get(m.b.b)!], m.b.p))) < 0.006) return null;
  return { ...m, id: uid(), mirror: m.id, a, b, twist: -m.twist, bow: dirL(rs[by.get(a2)!], flip(dirW(rs[by.get(m.a.b)!], m.bow))) };
}

/** Общая настройка части тела накладывается поверх самой мышцы и не портит ручную работу. */
export function tuned(m: Muscle, d: Doc): Muscle { const z = m.zone && d.zones[m.zone]; return z ? { ...m, r: m.r * z.size, wa: m.wa * (0.6 + 0.4 * z.size), wb: m.wb * (0.6 + 0.4 * z.size), dens: m.dens * z.dens, tt: (m.tt ?? 1) * z.ten } : m; }
export const ZONES: [Zone, string][] = [['neck', 'Шея и челюсть'], ['shoulder', 'Плечи'], ['chest', 'Грудь'], ['back', 'Спина'], ['belly', 'Живот'], ['arm', 'Плечо и трицепс'], ['fore', 'Предплечья'], ['hip', 'Таз'], ['thigh', 'Бёдра'], ['calf', 'Голени']];
export const BUILDS: [string, number, number, number][] = [['Худой', 0.72, 0.85, 1], ['Обычный', 1, 1, 1], ['Атлет', 1.24, 1.3, 1.1], ['Сверхчеловек', 1.42, 3, 1.6]];

// ---------- базовый мышечный скелет ----------
type P4 = [number, number, number, number?]; // от оси кости: наружу, доля длины, вперёд, вверх
type T = [Zone, string, [string, P4], [string, P4], Partial<Muscle>];
const U = 'uarmL', F = 'farmL', K = 'clavL', H = 'handL', C = 'chest', S = 'spine', P = 'pelvis', TH = 'thighL', SH = 'shinL', FT = 'footL', HD = 'head';
const LIST: T[] = [
  ['shoulder', 'Дельта, перед', [K, [0, 0.72, 0.008]], [U, [0.01, 0.46, 0.004]], { r: 0.0165, flat: 0.32, wa: 0.018, tendon: 0.1, peak: 0.4, bow: [0.012, 0, 0.024] }],
  ['shoulder', 'Дельта, середина', [K, [0.004, 1.03, -0.012]], [U, [0.012, 0.47, 0]], { r: 0.0185, flat: 0.34, wa: 0.018, tendon: 0.1, peak: 0.4, bow: [0.03, 0, 0] }],
  ['shoulder', 'Дельта, зад', [K, [0, 0.8, -0.05]], [U, [0.01, 0.46, -0.004]], { r: 0.0165, flat: 0.32, wa: 0.018, tendon: 0.1, peak: 0.4, bow: [0.014, 0, -0.022] }],
  ['arm', 'Бицепс, длинная головка', [K, [0.006, 0.99, 0.004]], [F, [0, 0.13, 0.008]], { r: 0.0165, flat: 0.05, tendon: 0.4, peak: 0.56, bow: [0.008, 0, 0.02] }],
  ['arm', 'Бицепс, короткая головка', [K, [0, 0.9, 0.012]], [F, [-0.004, 0.14, 0.008]], { r: 0.0155, flat: 0.05, tendon: 0.38, peak: 0.55, bow: [-0.012, 0, 0.02] }],
  ['arm', 'Плечевая', [U, [0.004, 0.5, 0.008]], [F, [-0.006, 0.12, 0.004]], { r: 0.0145, flat: 0.3, tendon: 0.14, wa: 0.01, bow: [0.006, 0, 0.006] }],
  ['arm', 'Трицепс, длинная головка', [K, [-0.004, 0.96, -0.03]], [F, [-0.004, 0, -0.016]], { r: 0.0185, flat: 0.12, tendon: 0.36, peak: 0.42, bow: [-0.016, 0, -0.018] }],
  ['arm', 'Трицепс, боковая головка', [U, [0.008, 0.14, -0.008]], [F, [-0.002, 0, -0.016]], { r: 0.0165, flat: 0.15, tendon: 0.38, peak: 0.38, bow: [0.016, 0, -0.016] }],
  ['fore', 'Плечелучевая', [U, [0.014, 0.76, 0.004]], [F, [0.012, 0.95, 0.008]], { r: 0.0125, flat: 0.12, tendon: 0.5, peak: 0.34, bow: [0.01, 0, 0.014] }],
  ['fore', 'Разгибатель пальцев', [U, [0.02, 0.95, 0]], [H, [0.006, 0.45, 0.004]], { r: 0.0125, flat: 0.2, tendon: 0.55, peak: 0.3, bow: [0.014, 0, -0.002] }],
  ['fore', 'Разгибатель запястья', [U, [0.016, 0.96, -0.006]], [H, [0.004, 0.25, -0.02]], { r: 0.0115, flat: 0.15, tendon: 0.55, peak: 0.32, bow: [0.006, 0, -0.014] }],
  ['fore', 'Сгибатель запястья', [U, [-0.024, 0.95, 0]], [H, [-0.006, 0.3, 0.014]], { r: 0.0125, flat: 0.15, tendon: 0.55, peak: 0.3, bow: [-0.008, 0, 0.012] }],
  ['fore', 'Сгибатель пальцев', [U, [-0.024, 0.96, -0.004]], [H, [-0.007, 0.4, -0.004]], { r: 0.0135, flat: 0.2, tendon: 0.5, peak: 0.32, bow: [-0.014, 0, -0.002] }],
  ['fore', 'Локтевой сгибатель', [U, [-0.022, 0.97, -0.008]], [H, [-0.004, 0.2, -0.022]], { r: 0.0115, flat: 0.15, tendon: 0.5, peak: 0.34, bow: [-0.006, 0, -0.014] }],
  ['fore', 'Возвышение большого пальца', [H, [-0.004, 0.12, 0.008]], ['thaL', [-0.002, 0.55, 0]], { r: 0.0085, flat: 0.15, tendon: 0.1, peak: 0.45, bow: [-0.004, 0, 0.002] }],
  ['fore', 'Возвышение мизинца', [H, [-0.003, 0.1, -0.014]], [H, [-0.003, 0.88, -0.026]], { r: 0.0072, flat: 0.15, tendon: 0.1, bow: [-0.004, 0, -0.003] }],
  ...([[0.88, 0.052, 0], [0.66, 0.066, 0.012], [0.44, 0.08, 0.02], [0.27, 0.09, 0.018]].map(([y, z, b], i) => ['chest', 'Большая грудная, ' + (i + 1), [C, [0.018, y, z]], [U, [0.004, 0.2 + i * 0.03, 0.012]], { r: 0.0175, flat: 0.62, wa: 0.02, wb: 0.006, tendon: 0.16, peak: 0.42, bow: [0, 0, 0.012 + b] }]) as T[]),
  ['back', 'Трапеция, верх', ['neck', [0.006, 0.55, -0.02]], [K, [0, 0.8, -0.02]], { r: 0.0125, flat: 0.75, wa: 0.018, wb: 0.012, tendon: 0.12, bow: [0, 0, -0.009] }],
  ...([0.8, 0.55, 0.3].map((y, i) => ['back', 'Трапеция, ' + (i + 2), [C, [0.006, y, -0.09]], [K, [0, 0.57 - i * 0.05, -0.066]], { r: 0.0125, flat: 0.75, wa: 0.018, wb: 0.012, tendon: 0.12, bow: [0, 0, -0.01] }]) as T[]),
  ['back', 'Широчайшая, верх', [C, [0.012, 0.3, -0.092]], [U, [-0.008, 0.13, 0.002]], { r: 0.0165, flat: 0.75, wa: 0.026, wb: 0.006, tendon: 0.12, peak: 0.6, bow: [0.045, 0, -0.022] }],
  ['back', 'Широчайшая, середина', [S, [0.012, 0.75, -0.075]], [U, [-0.008, 0.15, 0.002]], { r: 0.0175, flat: 0.75, wa: 0.03, wb: 0.006, tendon: 0.14, peak: 0.62, bow: [0.052, 0, -0.022] }],
  ['back', 'Широчайшая, низ', [P, [0.045, 0.95, -0.075]], [U, [-0.008, 0.17, 0.002]], { r: 0.0175, flat: 0.7, wa: 0.03, wb: 0.006, tendon: 0.2, peak: 0.64, bow: [0.055, 0, -0.012] }],
  ['back', 'Выпрямитель спины, низ', [P, [0.026, 0.55, -0.09]], [C, [0.026, 0.35, -0.095]], { r: 0.0175, flat: 0.25, wa: 0.01, tendon: 0.15, bow: [0.004, 0, -0.006] }],
  ['back', 'Выпрямитель спины, верх', [C, [0.024, 0.15, -0.092]], ['neck', [0.012, 0.3, -0.018]], { r: 0.0135, flat: 0.3, tendon: 0.15, peak: 0.4, bow: [0.004, 0, -0.012] }],
  ['belly', 'Прямая мышца живота', [C, [0.024, 0.16, 0.088]], [P, [0.013, -0.3, 0.055]], { r: 0.0185, flat: 0.72, wa: 0.024, wb: 0.012, tendon: 0.08, peak: 0.4, bow: [0.006, 0, 0.018] }],
  ['belly', 'Косая, бок', [C, [0.112, 0.16, 0.012]], [P, [0.118, 0.92, 0.018]], { r: 0.0165, flat: 0.8, wa: 0.034, wb: 0.034, tendon: 0.06, bow: [0.006, 0, 0.006] }],
  ['belly', 'Косая, перед', [C, [0.086, 0.18, 0.06]], [P, [0.066, 0.42, 0.055]], { r: 0.0165, flat: 0.8, wa: 0.034, wb: 0.026, tendon: 0.06, bow: [0.01, 0, 0.018] }],
  ['neck', 'Грудино-ключично-сосцевидная', [HD, [0.056, 0.36, -0.02]], [C, [0.012, 0.93, 0.036]], { r: 0.0088, flat: 0.2, wa: 0.007, tendon: 0.18, bow: [0.002, 0, 0.004] }],
  ['neck', 'Задняя шейная', [HD, [0.028, 0.4, -0.075]], [C, [0.02, 0.95, -0.075]], { r: 0.0135, flat: 0.25, wa: 0.012, tendon: 0.14, bow: [0.008, 0, 0.004] }],
  ['neck', 'Боковая шейная', [HD, [0.05, 0.38, -0.04]], [K, [0, 0.35, -0.004]], { r: 0.0105, flat: 0.3, tendon: 0.16, bow: [0.004, 0, 0] }],
  ['neck', 'Жевательная', [HD, [0.056, 0.44, 0.034]], [HD, [0.05, 0.17, 0.014]], { r: 0.0088, flat: 0.45, wa: 0.013, wb: 0.012, tendon: 0.1, bow: [0.004, 0, 0] }],
  ['neck', 'Височная', [HD, [0.066, 0.68, 0.006]], [HD, [0.054, 0.44, 0.026]], { r: 0.0078, flat: 0.75, wa: 0.03, tendon: 0.2, peak: 0.35, bow: [0.004, 0, 0] }],
  ['hip', 'Большая ягодичная, верх', [P, [0.035, 0.62, -0.075]], [TH, [0.026, 0.2, -0.008]], { r: 0.0285, flat: 0.4, wa: 0.026, wb: 0.012, tendon: 0.1, peak: 0.48, bow: [0.008, 0, -0.035] }],
  ['hip', 'Большая ягодичная, низ', [P, [0.026, -0.05, -0.07]], [TH, [0.022, 0.3, -0.008]], { r: 0.0275, flat: 0.35, wa: 0.018, wb: 0.012, tendon: 0.1, peak: 0.48, bow: [0.002, 0, -0.038] }],
  ['hip', 'Средняя ягодичная', [P, [0.112, 0.86, -0.012]], [TH, [0.055, 0.05, 0]], { r: 0.0195, flat: 0.55, wa: 0.034, tendon: 0.16, peak: 0.42, bow: [0.012, 0, -0.002] }],
  ['thigh', 'Прямая мышца бедра', [P, [0.09, 0.2, 0.045]], [SH, [0, 0.12, 0.022]], { r: 0.0215, flat: 0.15, tendon: 0.42, peak: 0.45, bow: [0.004, 0, 0.03] }],
  ['thigh', 'Боковая широкая', [TH, [0.045, 0.08, 0.006]], [SH, [0.012, 0.08, 0.018]], { r: 0.0245, flat: 0.2, tendon: 0.36, peak: 0.55, bow: [0.024, 0, 0.014] }],
  ['thigh', 'Медиальная широкая', [TH, [0.004, 0.2, 0.01]], [SH, [-0.012, 0.08, 0.018]], { r: 0.0225, flat: 0.15, tendon: 0.3, peak: 0.7, bow: [-0.022, 0, 0.016] }],
  ['thigh', 'Портняжная', [P, [0.122, 0.55, 0.045]], [SH, [-0.022, 0.13, 0.008]], { r: 0.0092, flat: 0.4, tendon: 0.14, bow: [-0.012, 0, 0.042] }],
  ['thigh', 'Приводящая, длинная', [P, [0.02, -0.42, 0.045]], [TH, [0.008, 0.52, -0.004]], { r: 0.0175, flat: 0.25, tendon: 0.14, wa: 0.01, peak: 0.55, bow: [-0.002, 0, 0.004] }],
  ['thigh', 'Приводящая, большая', [P, [0.034, -0.68, 0.002]], [TH, [-0.004, 0.86, -0.01]], { r: 0.0235, flat: 0.25, tendon: 0.22, wa: 0.012, peak: 0.36, bow: [-0.012, 0, -0.012] }],
  ['thigh', 'Двуглавая бедра', [P, [0.062, -0.82, -0.028]], [SH, [0.03, 0.07, -0.012]], { r: 0.0205, flat: 0.12, tendon: 0.32, peak: 0.48, bow: [0.014, 0, -0.03] }],
  ['thigh', 'Полусухожильная', [P, [0.058, -0.82, -0.03]], [SH, [-0.018, 0.11, 0]], { r: 0.0195, flat: 0.12, tendon: 0.34, peak: 0.45, bow: [-0.014, 0, -0.03] }],
  ['calf', 'Икроножная, наружная', [TH, [0.019, 0.955, -0.024]], [FT, [0.002, 0, -0.052, -0.03]], { r: 0.0205, flat: 0.12, tendon: 0.68, peak: 0.24, bow: [0.012, 0, -0.026] }],
  ['calf', 'Икроножная, внутренняя', [TH, [-0.019, 0.955, -0.024]], [FT, [-0.002, 0, -0.052, -0.03]], { r: 0.0215, flat: 0.12, tendon: 0.64, peak: 0.27, bow: [-0.012, 0, -0.026] }],
  ['calf', 'Камбаловидная', [SH, [0, 0.14, -0.014]], [FT, [0, 0, -0.05, -0.028]], { r: 0.0175, flat: 0.35, wa: 0.014, tendon: 0.5, peak: 0.36, bow: [0, 0, -0.014] }],
  ['calf', 'Передняя большеберцовая', [SH, [0.016, 0.08, 0.008]], [FT, [-0.014, 0.42, 0, 0.012]], { r: 0.0125, flat: 0.1, tendon: 0.6, peak: 0.34, bow: [0.01, 0, 0.014] }],
  ['calf', 'Малоберцовая', [SH, [0.032, 0.08, -0.01]], [FT, [0.018, 0.35, 0, 0.002]], { r: 0.0098, flat: 0.1, tendon: 0.6, peak: 0.35, bow: [0.008, 0, 0] }],
];

/** Ставит полный набор мышц. Работает и с лишними руками и ногами, и с любыми размерами костей. */
export function baseMuscles(d: Doc, only?: Zone) {
  const hum = { ...d, bones: human(), muscles: [] } as Doc, rs = rest(hum), by = new Map(rs.map((r, i) => [r.id, i])), pat: Muscle[] = [];
  for (const [zone, name, a, b, o] of LIST) {
    const at = ([id, v]: [string, P4]) => { const R = rs[by.get(id)!]; return { b: id, p: toLocal(R, add(lerp(R.a, R.b, v[1]), [v[0], v[3] ?? 0, v[2]])) }; };
    const m: Muscle = { ...base(), id: uid(), name, zone, auto: true, a: at(a), b: at(b), ...o, bow: dirL(rs[by.get(a[0])!], o.bow ?? [0, 0, 0]) }, q = mirrored(m, hum, rs, by); pat.push(m); if (q) { m.mirror = q.id; pat.push(q); }
  }
  const gone = new Set(d.off ?? []); if (only) gone.delete(only); d.off = [...gone]; d.muscles = d.muscles.filter((m) => !m.auto || (only !== undefined && m.zone !== only)); const list = pat.filter((m) => !gone.has(m.zone!) && (!only || m.zone === only)); const one = (t: Bone['tag']) => d.bones.find((b) => b.tag === t), kid = (p: Bone | undefined, t: Bone['tag']) => p && d.bones.find((b) => b.parent === p.id && b.tag === t), made = new Map<string, Muscle>();
  const put = (m: Muscle, map: Map<string, Bone | undefined>, tag: string) => {
    const A = map.get(m.a.b), B = map.get(m.b.b); if (!A || !B) return; const scale = (b: Bone, id: string) => (b.len / hum.bones.find((x) => x.id === id)!.len + b.thick) / 2, k = (scale(A, m.a.b) + scale(B, m.b.b)) / 2, w = (x: Muscle['a'], b: Bone) => ({ b: b.id, p: [x.p[0] * b.thick, x.p[1], x.p[2] * b.thick] as V3 });
    const c: Muscle = { ...structuredClone(m), id: uid(), a: w(m.a, A), b: w(m.b, B), bow: m.bow.map((x) => x * k) as V3, r: m.r * k, wa: m.wa * k, wb: m.wb * k }; delete c.mirror; d.muscles.push(c); made.set(m.id + tag, c); if (m.mirror) { const o = made.get(pat.find((x) => x.mirror === m.id)?.id + tag); if (o) { o.mirror = c.id; c.mirror = o.id; } }
  };
  const head = one('head'), neck = one('neck'), spine = one('spine'), pelvis = one('pelvis'), isArm = (id: string) => /^(clav|uarm|farm|hand|tha)/.test(id), isLeg = (id: string) => /^(thigh|shin|foot)/.test(id), core = new Map<string, Bone | undefined>([['head', head], ['neck', neck], ['chest', one('chest')], ['spine', spine], ['pelvis', pelvis]]);
  for (const m of list) if (![m.a.b, m.b.b].some((x) => isArm(x) || isLeg(x))) put(m, core, '');
  const limbs = (t: 'clav' | 'thigh') => { const n: Record<string, number> = {}; return d.bones.filter((b) => b.tag === t).map((b) => { const s = b.side < 0 ? 'R' : 'L'; n[s] = (n[s] ?? 0) + 1; return { b, s, i: n[s] }; }); };
  for (const { b, s, i } of limbs('clav')) { const u = kid(b, 'uarm'), f = kid(u, 'farm'), h = kid(f, 'hand'), th = h && d.bones.find((x) => x.parent === h.id && x.tag === 'finger' && x.at < 0.5), map = new Map([...core, ['clav' + s, b], ['uarm' + s, u], ['farm' + s, f], ['hand' + s, h], ['tha' + s, th]] as [string, Bone | undefined][]); if (b.parent) map.set('chest', d.bones.find((x) => x.id === b.parent)); if (i > 1) { map.delete('neck'); map.delete('head'); } for (const m of list) { const e = [m.a.b, m.b.b].filter(isArm); if (e.length && e.every((x) => x.endsWith(s))) put(m, map, 'a' + i); } }
  for (const { b, s, i } of limbs('thigh')) { const q = kid(b, 'shin'), f = kid(q, 'foot'), map = new Map([...core, ['thigh' + s, b], ['shin' + s, q], ['foot' + s, f]] as [string, Bone | undefined][]); for (const m of list) { const e = [m.a.b, m.b.b].filter(isLeg); if (e.length && e.every((x) => x.endsWith(s))) put(m, map, 'l' + i); } }
}
