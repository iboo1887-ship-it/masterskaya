// Кожа. Форма облегает кости и мышцы, но видна только там, где её нарастили.
import { add, clamp, cross, dot, hex, len, lerp, norm, smooth, sub, type V3 } from './math';
import type { Doc, Hair, Stamp, Stroke } from './doc';
import { C, E, mesh, normals, type Fine, type Prim } from './sdf';
import { dirL, dirW, get, nearest, shape, skull, toLocal, toWorld, type Rest } from './skeleton';
import type { Path } from './muscle';

const CELL = 0.02, key = (x: number, y: number, z: number) => ((Math.floor(x / CELL) + 512) * 1024 + Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
const scaleOf = (R: Rest) => (R.tag === 'head' ? R.len / 0.21 : 1) * R.k;
/** Объём из осей кости в мир: с её размером и толщиной кожи сверху. */
const wrap = (R: Rest, p: Prim, th: number, k = p.k): Prim => { const f = scaleOf(R), q: Prim = { ...p, k: k * f, o: add(add(add(R.a, R.X, p.o[0] * f), R.Y, p.o[1] * f), R.Z, p.o[2] * f), X: dirW(R, p.X), Y: dirW(R, p.Y), Z: dirW(R, p.Z) }; if (p.e) q.e = p.e.map((x) => Math.max(0.0004, x * f + th)) as V3; else { q.L = p.L! * f; q.r0 = p.r0! * f + th; q.r1 = p.r1! * f + th; } return q; };

/** Мягкие части лица, которых нет у черепа: нос, губы, уши. */
function faceParts(f: Record<string, number>): Prim[] {
  const n = 0.45 + f.nose * 1.1, w = 0.65 + f.noseW * 0.7, l = 0.5 + f.lips, z = 0.0815 + 0.0125 * n, p: Prim[] = [C([0, 0.121, 0.0675], [0, 0.0865, z - 0.003], 0.0052, 0.0078, 0.011, { w: 0.72 + 0.28 * w }), E([0, 0.083, z], [0.0084 * w, 0.0078, 0.0084], 0.007)];
  for (const q of [1, -1]) p.push(E([0.0098 * q * w, 0.0815, z - 0.0085], [0.0056 * w, 0.0056, 0.0075], 0.006), E([0.0052 * q * w, 0.0738, z - 0.006], [0.0027 * w, 0.0036, 0.0042], 0.0018, { cut: true }));
  p.push(E([0, 0.0525 + 0.001 * l, 0.0835], [0.0235, 0.0036 * l, 0.0058 + 0.0016 * l], 0.005), E([0, 0.0432 - 0.0008 * l, 0.0822], [0.0205, 0.0044 * l, 0.0058 + 0.002 * l], 0.005), E([0, 0.0482, 0.0925], [0.0255, 0.0012, 0.0082], 0.0025, { cut: true }));
  const s = 0.6 + f.ears * 0.9; for (const q of [1, -1]) { const x = 0.0765 * q; p.push(E([x, 0.1, -0.008], [0.0052, 0.0285 * s, 0.0165 * s], 0.006, { rot: [-0.2, 0, 0] }), E([x + 0.0085 * q, 0.1, -0.003], [0.0052, 0.017 * s, 0.0085 * s], 0.004, { cut: true, rot: [-0.2, 0, 0] })); if (f.point > 0.02) p.push(C([x, 0.112, -0.012], [x + (0.014 + 0.03 * f.point) * q, 0.118 + 0.075 * f.point * s, -0.02 - 0.05 * f.point * s], 0.0125 * s, 0.0008, 0.006, { w: 0.42, ref: [0, 0, 1] })); }
  return p;
}

function envelope(doc: Doc, rs: Rest[], paths: Path[]): { ps: Prim[]; fine: Fine[] } {
  const ps: Prim[] = [], fine: Fine[] = [], full = doc.skin.thick;
  for (const R of rs) {
    const th = R.tag === 'head' ? Math.min(full, 0.005 * scaleOf(R)) : full;
    const L = R.tag === 'head' ? 0.21 : R.len / R.k, f = scaleOf(R), put = (...a: Prim[]) => a.forEach((p) => ps.push(wrap(R, p, p.cut ? 0 : th)));
    if (R.tag === 'chest') put(C([0, L * 0.06, 0.012], [0, L * 0.45, 0.012], 0.083, 0.09, 0.05, { w: 1.36, d: 0.98 }), C([0, L * 0.45, 0.012], [0, L * 0.9, -0.006], 0.09, 0.052, 0.05, { w: 1.3, d: 0.98 }), C([0, L * 0.98, -0.045], [0, L * 0.98, 0.02], 0.02, 0.012, 0.05), ...[1, -1].map((q) => C([0.1 * q, L * 0.72, -0.045], [0.094 * q, -L * 0.1, -0.03], 0.034, 0.03, 0.05)), ...[1, -1].map((q) => C([0.012 * q, L * 1.2, -0.03], [0.115 * q, L * 0.97, -0.038], 0.03, 0.02, 0.04)));
    else if (R.tag === 'spine') put(C([0, -0.02, 0], [0, L + 0.03, 0.005], 0.076, 0.08, 0.06, { w: 1.4 }));
    else if (R.tag === 'pelvis') put(C([0, -0.012, -0.004], [0, L, -0.004], 0.07, 0.078, 0.05, { w: 1.62, d: 1.02 }), E([0, -0.045, 0], [0.05, 0.035, 0.045], 0.04), E([0, -0.018, 0.012], [0.095, 0.05, 0.056], 0.05), ...[1, -1].map((q) => E([0.098 * q, L * 0.82, -0.004], [0.034, 0.045, 0.058], 0.04)));
    else if (R.tag === 'head') {
      for (const p of skull(false)) ps.push(wrap(R, p, th, Math.max(p.k, 0.024))); if (doc.face.on) faceParts(doc.face).forEach((p) => ps.push(wrap(R, p, p.cut ? 0 : th * 0.35)));
      if (doc.eyes.on) for (const q of [1, -1]) { const r = 0.0138 * doc.eyes.size, c: V3 = [0.0315 * q, 0.1125, 0.0615]; ps.push(wrap(R, E(c, [r * 1.22, r * 1.16, r * 1.1], 0.008), 0), wrap(R, E([c[0], c[1] + 0.0005, c[2] + r * 1.05], [r * 1.16, r * 0.56, r * 0.85], 0.004, { cut: true, rot: [0, 0, 0.12 * q * doc.eyes.tilt] }), 0)); }
      const c = toWorld(R, [0, 0.085 / 0.21, 0.06 * f]), s = 0.06 * f; fine.push({ a: [c[0] - s, c[1] - 0.085 * f, c[2] - 0.03 * f], b: [c[0] + s, c[1] + 0.055 * f, c[2] + 0.055 * f], h: (doc.face.on ? 0.0027 : 0.0036) * f });
    } else if (R.tag === 'neck') put(C([0, -0.03, 0.006], [0, L + 0.03, 0.012], 0.043, 0.041, 0.03));
    else {
      const tiny = ['finger', 'tip', 'toe', 'hand'].includes(R.tag), horn = R.kind === 'claw' || R.kind === 'hoof';
      if (horn) { put(E([0, 0.003, 0], [0.0052, 0.0052, 0.0052].map((x) => x * (R.kind === 'hoof' ? 1.5 : 1)) as V3, 0.003)); continue; } // рог остаётся без кожи
      shape(R.tag, L, R.side, R.kind, R.rays).filter((p) => !p.cut).slice(0, R.tag === 'clav' ? 3 : 99).forEach((p) => ps.push(wrap(R, p, tiny ? Math.min(th, 0.006 * f) : th, tiny ? 0.0045 : 0.016)));
      const spread = R.rays?.length ? (R.rays[0] - R.rays[R.rays.length - 1]) / 2 : 0.028;
      if (R.tag === 'hand') put(C([0, 0.012, 0], [0, L * 0.82, 0.001], 0.0062, 0.0062, 0.008, { d: Math.max(1.2, spread / 0.0088) })); if (R.tag === 'foot' && !R.kind) put(C([0, -0.02, -0.018], [0, L * 0.9, -0.008], 0.011, 0.0065, 0.01, { w: 2.2 }));
      // мягкие ткани между мышцами, чтобы сухожилия не торчали верёвками
      const pad = ({ shin: [0.034, 0.021, -0.012, 1], farm: [0.029, 0.019, 0, 1.18], thigh: [0.052, 0.04, 0, 1], uarm: [0.032, 0.029, 0, 1] } as Record<string, number[]>)[R.tag]; if (pad) put(C([0, L * 0.12, pad[2]], [0, L * 0.96, pad[2]], pad[0], pad[1], 0.022, { w: pad[3] })); if (R.kind === 'cannon') put(C([0, L * 0.05, -0.008], [0, L * 0.95, 0], 0.02, 0.0145, 0.014, { w: 1 + spread * 40 }));
      if (tiny) fine.push({ a: [0, 1, 2].map((c) => Math.min(R.a[c], R.b[c]) - 0.009 * f) as V3, b: [0, 1, 2].map((c) => Math.max(R.a[c], R.b[c]) + 0.009 * f) as V3, h: 0.0044 * Math.max(0.7, f) });
    }
  }
  for (const P of paths) for (let i = 0; i < P.p.length - 2; i += 2) { const thin = Math.max(P.h[i], P.h[i + 2]) < 0.0045, th = thin ? Math.min(full, 0.0042) : full, h0 = P.h[i] + th, h1 = P.h[i + 2] + th; ps.push(C(P.p[i], P.p[i + 2], h0, h1, thin ? 0.0045 : 0.011, { ref: P.n[i + 1], w: Math.max(1, (P.w[i + 1] * 1.16 + th) / ((h0 + h1) / 2)) })); }
  return { ps, fine };
}

const EXTRA = 150000; // запас точек под мелкие детали
export class Skin {
  pos: Float32Array<ArrayBuffer>; normal: Float32Array<ArrayBuffer>; ao: Float32Array<ArrayBuffer>; color: Float32Array<ArrayBuffer>; mask: Float32Array<ArrayBuffer>; suit: Float32Array<ArrayBuffer>; lum: Float32Array<ArrayBuffer>; root: Float32Array<ArrayBuffer>; index: Uint32Array<ArrayBuffer>;
  bald: Uint8Array; n: number; ni: number; grown = false; private tri: number[][] = []; private grid = new Map<number, number[]>();
  constructor(public doc: Doc, public rs: Rest[], public by: Map<string, number>, paths: Path[], q = 1) {
    const { ps, fine } = envelope(doc, rs, paths), m = mesh(ps, 0.0088 * q, fine.map((f) => ({ ...f, h: f.h * q })), 3.4e6), n = (this.n = m.ao.length), cap = n + EXTRA, big = (a: Float32Array, c: number) => { const o = new Float32Array(cap * c); o.set(a); return o; };
    this.pos = big(m.pos, 3); this.normal = big(m.normal, 3); this.ao = big(m.ao, 1); this.color = new Float32Array(cap * 3); this.mask = new Float32Array(cap); this.suit = new Float32Array(cap).fill(-1); this.lum = new Float32Array(cap); this.root = new Float32Array(cap * 4); this.bald = new Uint8Array(cap); this.ni = m.index.length; this.index = new Uint32Array(this.ni + EXTRA * 6); this.index.set(m.index);
    const c = hex(doc.colors.skin); for (let i = 0; i < n; i++) { this.color.set(c, i * 3); this.tri.push([]); } for (let t = 0; t < this.ni; t++) this.tri[this.index[t]].push((t / 3) | 0); for (let i = 0; i < n; i++) this.put(i);
    if (doc.cloth.on) this.dress(); if (doc.face.on) this.lips();
    for (const s of doc.strokes) this.apply(s, 0, s.stamps.length, true); if (doc.strokes.some((s) => s.tool !== 'all')) normals(this.pos, this.index.subarray(0, this.ni) as any, this.normal);
  }
  /** Базовый костюм повторяет тело. */
  private dress() {
    const { sleeve, leg } = this.doc.cloth, up = (R: Rest, t: number, to: number) => clamp((to - t) * R.len / 0.012, -8, 8);
    const necks = this.rs.filter((r) => r.tag === 'neck'), collar = (p: V3) => { let m = 8; for (const N of necks) { const q = sub(p, N.a), y = dot(q, N.Y), w = len(sub(q, [N.Y[0] * y, N.Y[1] * y, N.Y[2] * y])); m = Math.min(m, (w - 0.074 * N.k - Math.max(0, y) * 0.9 + Math.max(0, -y) * 1.1) / 0.012); } return m; };
    for (let i = 0; i < this.n; i++) {
      const p = this.at(i), R = this.rs[nearest(this.rs, p)], q = toLocal(R, p), t = q[1], g = R.tag;
      this.suit[i] = g === 'pelvis' || g === 'spine' ? 8 : g === 'chest' || g === 'neck' ? collar(p) : g === 'clav' ? Math.min(collar(p), up(R, t, 0.55 + sleeve * 6)) : g === 'uarm' ? (Math.abs(p[0] - R.a[0]) > 0 && (p[0] - R.a[0]) * R.side < -0.03 * R.k ? 8 : up(R, t, sleeve * 2.05 - 0.1)) : g === 'farm' ? up(R, t, sleeve * 2.05 - 1.1) : g === 'thigh' ? up(R, t, leg * 2) : g === 'shin' ? up(R, t, leg * 2 - 1.02) : -8;
    }
  }
  private lips() { for (const R of this.rs) if (R.tag === 'head') { const f = scaleOf(R), l = 0.5 + this.doc.face.lips; for (const i of this.query(toWorld(R, [0, 0.048 / 0.21, 0.085 * f]), 0.032 * f)) { const q = toLocal(R, this.at(i)), x = q[0] / f, y = q[1] * 0.21, e = (x / 0.0245) ** 2 + ((y - 0.048) / (0.0085 * l * Math.sqrt(Math.max(0.05, 1 - (x / 0.026) ** 2)))) ** 2, k = smooth(1.15, 0.7, e), c = i * 3; this.color[c] *= 1 - 0.16 * k; this.color[c + 1] *= 1 - 0.5 * k; this.color[c + 2] *= 1 - 0.42 * k; } } }
  private put(i: number) { const k = key(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]), a = this.grid.get(k); a ? a.push(i) : this.grid.set(k, [i]); }
  private move(i: number, x: number, y: number, z: number) {
    const p = this.pos, j = i * 3, k = key(p[j], p[j + 1], p[j + 2]); if (k !== key(x, y, z)) { const a = this.grid.get(k)!, q = a.indexOf(i); a[q] = a[a.length - 1]; a.pop(); p[j] = x; p[j + 1] = y; p[j + 2] = z; this.put(i); } else { p[j] = x; p[j + 1] = y; p[j + 2] = z; }
  }
  /** Дробит длинные рёбра под кистью, поэтому мелкие детали получаются чёткими, а остальное тело остаётся лёгким. */
  private refine(c: V3, r: number, t: number, inside?: (p: V3) => boolean) {
    const p = this.pos, ix = this.index, K = 2097152;
    for (let pass = 0; pass < 5; pass++) {
      let vs = this.query(c, r); if (inside) vs = vs.filter((i) => inside(this.at(i))); const set = new Set(vs), tris = new Set<number>(), mid = new Map<number, number>(); for (const v of vs) for (const q of this.tri[v]) tris.add(q);
      const L2 = (a: number, b: number) => (p[a * 3] - p[b * 3]) ** 2 + (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 + (p[a * 3 + 2] - p[b * 3 + 2]) ** 2, id = (a: number, b: number) => (a < b ? a * K + b : b * K + a);
      for (const q of tris) for (let e = 0; e < 3; e++) { const a = ix[q * 3 + e], b = ix[q * 3 + (e + 1) % 3]; if (!set.has(a) && !set.has(b)) continue; const k = id(a, b); if (mid.has(k) || L2(a, b) < t * t) continue; if (this.n + 1 >= this.mask.length || this.ni + 12 > ix.length) return; mid.set(k, this.split(a, b)); }
      if (!mid.size) return; this.grown = true;
      const put3 = (q: number, a: number, b: number, c2: number) => { ix[q * 3] = a; ix[q * 3 + 1] = b; ix[q * 3 + 2] = c2; this.tri[a].push(q); this.tri[b].push(q); this.tri[c2].push(q); }, fresh = () => { const q = this.ni / 3; this.ni += 3; return q; };
      for (const q of tris) {
        const v = [ix[q * 3], ix[q * 3 + 1], ix[q * 3 + 2]], m = [0, 1, 2].map((e) => mid.get(id(v[e], v[(e + 1) % 3]))), cnt = m.filter((x) => x !== undefined).length; if (!cnt) continue; if (this.ni + 12 > ix.length) break;
        for (const x of v) { const a = this.tri[x], i = a.indexOf(q); a[i] = a[a.length - 1]; a.pop(); }
        if (cnt === 3) { put3(q, v[0], m[0]!, m[2]!); put3(fresh(), m[0]!, v[1], m[1]!); put3(fresh(), m[2]!, m[1]!, v[2]); put3(fresh(), m[0]!, m[1]!, m[2]!); }
        else { let s = cnt === 1 ? m.findIndex((x) => x !== undefined) : (m.findIndex((x) => x === undefined) + 1) % 3; const a = v[s], b = v[(s + 1) % 3], d = v[(s + 2) % 3], ab = m[s]!; if (cnt === 1) { put3(q, a, ab, d); put3(fresh(), ab, b, d); } else { const bd = m[(s + 1) % 3]!; put3(q, ab, b, bd); if (L2(a, bd) < L2(ab, d)) { put3(fresh(), a, ab, bd); put3(fresh(), a, bd, d); } else { put3(fresh(), a, ab, d); put3(fresh(), ab, bd, d); } } }
      }
    }
  }
  private split(a: number, b: number): number {
    const i = this.n++, A = this.at(a), B = this.at(b), na = this.nrm(a), nb = this.nrm(b), m = lerp(A, B, 0.5), pa = add(m, na, -dot(sub(m, A), na)), pb = add(m, nb, -dot(sub(m, B), nb)), q = lerp(m, lerp(pa, pb, 0.5), 0.7), n = norm(add(na, nb));
    this.pos.set(q, i * 3); this.normal.set(n, i * 3); for (let e = 0; e < 3; e++) this.color[i * 3 + e] = (this.color[a * 3 + e] + this.color[b * 3 + e]) / 2; for (let e = 0; e < 4; e++) this.root[i * 4 + e] = (this.root[a * 4 + e] + this.root[b * 4 + e]) / 2; for (const x of [this.ao, this.mask, this.suit, this.lum]) x[i] = (x[a] + x[b]) / 2; this.tri.push([]); this.put(i); return i;
  }
  query(c: V3, r: number): number[] {
    const out: number[] = [], p = this.pos, f = (v: number) => Math.floor(v / CELL);
    for (let x = f(c[0] - r); x <= f(c[0] + r); x++) for (let y = f(c[1] - r); y <= f(c[1] + r); y++) for (let z = f(c[2] - r); z <= f(c[2] + r); z++) for (const i of this.grid.get(((x + 512) * 1024 + y + 512) * 1024 + z + 512) ?? []) if ((p[i * 3] - c[0]) ** 2 + (p[i * 3 + 1] - c[1]) ** 2 + (p[i * 3 + 2] - c[2]) ** 2 < r * r) out.push(i);
    return out;
  }
  at(i: number): V3 { return [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]]; }
  nrm(i: number): V3 { return [this.normal[i * 3], this.normal[i * 3 + 1], this.normal[i * 3 + 2]]; }
  /** Ближайшая точка поверхности. Держит мазки и волосы на коже, когда под ней что-то поменялось. */
  snap(c: V3, n?: V3): number { for (const r of [0.012, 0.03, 0.07]) { let b = -1, m = 1e9; for (const i of this.query(c, r)) { const d = len(sub(this.at(i), c)) * (n ? 1.6 - 0.6 * dot(this.nrm(i), n) : 1); if (d < m) { m = d; b = i; } } if (b >= 0) return b; } return -1; }

  stamp(p: V3, n: V3, r: number, s: number, v?: V3): Stamp { const R = this.rs[nearest(this.rs, p)]; return { b: R.id, p: toLocal(R, p), n: dirL(R, n), r, s, ...(v ? { v: dirL(R, v) } : {}) }; }
  flip(a: Stamp): Stamp | null {
    const b = get(this.doc, a.b); if (!b) return null; const R = this.rs[this.by.get(a.b)!], M = this.rs[this.by.get(b.mirror && this.by.has(b.mirror) ? b.mirror : a.b)!], f = (v: V3): V3 => [-v[0], v[1], v[2]];
    return { ...a, b: M.id, p: toLocal(M, f(toWorld(R, a.p))), n: dirL(M, f(dirW(R, a.n))), ...(a.v ? { v: dirL(M, f(dirW(R, a.v))) } : {}) };
  }
  /** Шип вытягивается из кожи: радиус r, высота s радиусов. Точки ходят вдоль оси, поэтому форма ровная. */
  private spike(c: V3, n: V3, r: number, h: number, t: number, col: V3 | null) {
    const H = h * r, rad = (p: V3) => { const q = sub(p, c), y = dot(q, n); return { d: len(sub(q, [n[0] * y, n[1] * y, n[2] * y])) / r, y }; }, inside = (p: V3) => { const q = rad(p); return q.d < 1.05 && q.y > -r * 0.9 && q.y < H * 1.1 + r; }, f = (d: number) => Math.pow(Math.max(0, 1 - d), 1.55), steps = 5; let all: number[] = [];
    for (let s = 0; s < steps; s++) { this.refine(add(c, n, H * 0.5), Math.hypot(r * 1.1, H * 0.55 + r * 0.6), t, inside); all = this.query(add(c, n, H * 0.5), Math.hypot(r * 1.1, H * 0.55 + r * 0.6)).filter((i) => inside(this.at(i)) && (s > 0 || dot(this.nrm(i), n) > 0)); for (const i of all) { const p = this.at(i), k = f(rad(p).d) * H / steps; this.move(i, p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k); } this.fixNormals(all); }
    for (const i of all) if (f(rad(this.at(i)).d) > 0.05) this.bald[i] = 1; // на роге волосы не растут
    if (col) for (const i of all) { const k = smooth(0.06, 0.5, f(rad(this.at(i)).d)); for (let e = 0; e < 3; e++) this.color[i * 3 + e] += (col[e] - this.color[i * 3 + e]) * k; }
  }
  private fixNormals(vs: number[]) {
    const p = this.pos, N = this.normal; for (const i of vs) { let x = 0, y = 0, z = 0; for (const t of this.tri[i]) { const u = t * 3, A = this.index[u] * 3, B = this.index[u + 1] * 3, D = this.index[u + 2] * 3, ax = p[B] - p[A], ay = p[B + 1] - p[A + 1], az = p[B + 2] - p[A + 2], bx = p[D] - p[A], by = p[D + 1] - p[A + 1], bz = p[D + 2] - p[A + 2]; x += ay * bz - az * by; y += az * bx - ax * bz; z += ax * by - ay * bx; } const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l; }
  }
  apply(st: Stroke, from: number, to: number, replay = false) {
    const { pos: p, normal: N } = this, T = st.tool, col = st.color ? hex(st.color) : null, det = st.det ?? 0; if (T === 'all') { this.mask.fill(1); return; }
    for (let q = from; q < to; q++) {
      const a = st.stamps[q], bi = this.by.get(a.b); if (bi === undefined) continue; const R = this.rs[bi], n = norm(dirW(R, a.n)), r = a.r; let c = toWorld(R, a.p);
      if (replay) { const i = this.snap(c, n); if (i < 0) continue; if (T !== 'grab') c = this.at(i); }
      const edge = Math.max(0.0009, r * (0.42 - 0.3 * det)); if (T === 'spike') { this.spike(c, n, r, a.s, edge * 0.8, col); continue; }
      if (st.det !== undefined && !T.startsWith('skin') && T !== 'smooth') this.refine(c, r, edge);
      const vs = this.query(c, r), mv = a.v ? dirW(R, a.v) : null, dl = T === 'smooth' ? new Float32Array(vs.length * 3) : null, amp = r * 0.12;
      vs.forEach((i, w) => {
        const j = i * 3, dx = p[j] - c[0], dy = p[j + 1] - c[1], dz = p[j + 2] - c[2], d2 = (dx * dx + dy * dy + dz * dz) / (r * r), f0 = 1 - d2, f = f0 * f0, side = N[j] * n[0] + N[j + 1] * n[1] + N[j + 2] * n[2];
        if (T === 'skin') { if (side > -0.35) this.mask[i] = Math.min(1, Math.max(this.mask[i], f0 * 1.9)); return; }
        if (T === 'skinDel') { if (side > -0.35) this.mask[i] = Math.max(0, Math.min(this.mask[i], 1 - f0 * 1.9)); return; }
        if (side < -0.2 && T !== 'grab') return; const k = f * a.s, go = (h: number) => this.move(i, p[j] + n[0] * h, p[j + 1] + n[1] * h, p[j + 2] + n[2] * h);
        if (T === 'draw') go(k * amp); else if (T === 'carve') go(-k * amp);
        else if (T === 'scar') { const d = Math.sqrt(d2); go((-Math.exp(-((d / 0.26) ** 2)) + 0.62 * Math.exp(-(((d - 0.58) / 0.2) ** 2))) * a.s * amp * 0.62); const g = smooth(0.95, 0.35, d) * 0.28 * a.s; for (let e = 0; e < 3; e++) this.color[j + e] += ((col ?? [0.62, 0.3, 0.26])[e] - this.color[j + e]) * g; }
        else if (T === 'pinch') { const dn = dx * n[0] + dy * n[1] + dz * n[2], h = k * 0.16, u = k * r * 0.035; this.move(i, p[j] - (dx - n[0] * dn) * h + n[0] * u, p[j + 1] - (dy - n[1] * dn) * h + n[1] * u, p[j + 2] - (dz - n[2] * dn) * h + n[2] * u); }
        else if (T === 'grab' && mv) this.move(i, p[j] + mv[0] * f, p[j + 1] + mv[1] * f, p[j + 2] + mv[2] * f);
        else if (T === 'smooth') { let x = 0, y = 0, z = 0, m = 0; const g = Math.min(1, k * 0.9); for (const t of this.tri[i]) for (let e = 0; e < 3; e++) { const v = this.index[t * 3 + e]; if (v !== i) { x += p[v * 3]; y += p[v * 3 + 1]; z += p[v * 3 + 2]; m++; } } if (m) { dl![w * 3] = (x / m - p[j]) * g; dl![w * 3 + 1] = (y / m - p[j + 1]) * g; dl![w * 3 + 2] = (z / m - p[j + 2]) * g; } }
        else if (T === 'paint' && col) { const g = Math.min(1, k * 0.7); this.lum[i] *= 1 - g; for (let e = 0; e < 3; e++) this.color[j + e] += (col[e] - this.color[j + e]) * g; }
        else if (T === 'glow') this.lum[i] = clamp(this.lum[i] + f * a.s * 1.4);
      });
      if (dl) vs.forEach((i, w) => this.move(i, p[i * 3] + dl[w * 3], p[i * 3 + 1] + dl[w * 3 + 1], p[i * 3 + 2] + dl[w * 3 + 2]));
      if (!T.startsWith('skin') && T !== 'paint' && T !== 'glow') this.fixNormals(vs);
    }
  }
  pick(o: V3, d: V3, any = true): { p: V3; n: V3; i: number; dist: number } | null {
    const { pos: p, index: ix } = this; let bt = 1e9, bi = -1;
    for (let t = 0; t < this.ni; t += 3) {
      if (!any && this.mask[ix[t]] < 0.5) continue;
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], ez = p[b + 2] - p[a + 2], fx = p[c] - p[a], fy = p[c + 1] - p[a + 1], fz = p[c + 2] - p[a + 2];
      const px = d[1] * fz - d[2] * fy, py = d[2] * fx - d[0] * fz, pz = d[0] * fy - d[1] * fx, det = ex * px + ey * py + ez * pz; if (det < 1e-14) continue;
      const tx = o[0] - p[a], ty = o[1] - p[a + 1], tz = o[2] - p[a + 2], u = tx * px + ty * py + tz * pz; if (u < 0 || u > det) continue;
      const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, v = d[0] * qx + d[1] * qy + d[2] * qz; if (v < 0 || u + v > det) continue;
      const w = (fx * qx + fy * qy + fz * qz) / det; if (w > 1e-4 && w < bt) { bt = w; bi = t; }
    }
    return bi < 0 ? null : { p: add(o, d, bt), n: this.nrm(ix[bi]), i: ix[bi], dist: bt };
  }
  /** Случайный сосед точки. */
  nb1(i: number, t: number) { const a = this.tri[i]; if (!a.length) return i; const q = a[(t * a.length) | 0] * 3, v = this.index[q + ((t * 97) | 0) % 3]; return v; }
  covered() { let s = 0; for (let i = 0; i < this.n; i++) if (this.mask[i] > 0.5) s++; return s / this.n; }
}

// ---------- волосы ----------
/** Сажает корни вокруг точки. Шаг между корнями задаёт густоту. */
export function plant(sk: Skin, c: V3, n: V3, r: number, o: { dens: number; len: number; w: number; curl: number; color: string; lift: number }, have: Hair[], rnd: () => number): Hair[] {
  const vs = sk.query(c, r).filter((i) => sk.mask[i] > 0.55 && dot(sk.nrm(i), n) > 0); if (!vs.length) return [];
  const area = Math.PI * r * r * 1e4, want = area * (6 + 90 * o.dens * o.dens); let near = 0; for (const h of have) { const R = sk.rs[sk.by.get(h.b) ?? -1]; if (R && len(sub(toWorld(R, h.p), c)) < r) near++; }
  const count = Math.min(260, Math.ceil(clamp((want - near) / want) * want * 0.3)), out: Hair[] = [];
  for (let k = 0; k < count; k++) {
    const i = vs[(rnd() * vs.length) | 0], nb = sk.nb1(i, rnd()), t = rnd(), p = add(sk.at(i), sub(sk.at(nb), sk.at(i)), t), N = sk.nrm(i), R = sk.rs[nearest(sk.rs, p)];
    out.push({ b: R.id, p: toLocal(R, p), d: dirL(R, [N[0] * o.lift, N[1] * o.lift - (1 - o.lift) * 0.5, N[2] * o.lift]), l: o.len * (0.75 + 0.4 * rnd()), w: o.w, c: o.curl, k: o.color, s: rnd() });
  }
  return out;
}

export type Coat = 'scalp' | 'brows' | 'beard' | 'fur' | 'legs' | 'arms' | 'mane';
/** Автоматика: сажает волосы сразу на целую часть тела. */
export function coat(sk: Skin, what: Coat, o: { dens: number; len: number; w: number; curl: number; color: string; lift: number }, rnd: () => number): Hair[] {
  const out: Hair[] = [], tr: number[] = [], sum: number[] = []; let area = 0, near = 0;
  const free = (i: number) => sk.mask[i] > 0.6 && sk.suit[i] < 0 && !sk.bald[i];
  const region = (p: V3, N: V3): number => {
    const b = nearest(sk.rs, p); near = b; const R = sk.rs[b], g = R.tag;
    let H: Rest | undefined; for (const r of sk.rs) if (r.tag === 'head' && (r === R || len(sub(p, add(r.a, r.Y, r.len / 2))) < r.len * 0.75)) H = r;
    if (H) {
      const f = scaleOf(H), q = toLocal(H, p), x = Math.abs(q[0] / f), y = q[1] * 0.21, z = q[2] / f, front = smooth(-0.03, 0.065, z), line = 0.05 + front * 0.125 - 0.016 * smooth(0.045, 0.065, x) * front, ear = Math.hypot(y - 0.1, (z + 0.008) * 1.2) < 0.03 && x > 0.062;
      const eye = Math.hypot((x - 0.0315) / 1.3, y - 0.1125) < 0.0155 && z > 0.03, mouth = z > 0.06 && (x / 0.027) ** 2 + ((y - 0.048) / 0.0095) ** 2 < 1, nose = z > 0.082 && x < 0.017 && y > 0.066 && y < 0.112; near = sk.rs.indexOf(H);
      if (what === 'scalp') return y > line && !ear ? 1 : 0; if (what === 'brows') return z > 0.045 && x > 0.012 && x < 0.052 && Math.abs(y - 0.1345 + (x - 0.036) ** 2 * 8) < 0.0046 * (1 - 0.55 * smooth(0.03, 0.052, x)) ? 1 : 0;
      if (what === 'beard') return !mouth && !ear && z > -0.004 && y > -0.03 && (y < 0.034 + 0.05 * smooth(0.03, 0.062, x) || (x < 0.028 && y > 0.054 && y < 0.068 && z > 0.05)) ? 1 : 0;
      if (what === 'mane') return y > line && !ear ? 1 : 0; if (what === 'fur') return eye || mouth || nose ? 0 : y > line ? 1 : 0.8; return 0;
    }
    if (what === 'fur') return g === 'toe' || g === 'tip' ? 0 : g === 'hand' || g === 'finger' ? 0.5 : 1; if (what === 'legs') return g === 'thigh' || g === 'shin' || (g === 'foot' && N[1] > -0.3) ? 1 : 0; if (what === 'arms') return g === 'uarm' ? 0.4 : g === 'farm' ? 1 : 0; if (what === 'mane') return (g === 'neck' || g === 'chest') && N[2] < -0.35 && Math.abs(p[0]) < 0.07 ? 1 : 0; return 0;
  };
  const w = new Float32Array(sk.n); for (let i = 0; i < sk.n; i++) w[i] = free(i) ? region(sk.at(i), sk.nrm(i)) : -1;
  for (let t = 0; t < sk.ni; t += 3) { const a = sk.index[t], b = sk.index[t + 1], c = sk.index[t + 2], m = Math.min(w[a], w[b], w[c]) < 0 ? 0 : Math.max(w[a], w[b], w[c]); if (!m) continue; area += len(cross(sub(sk.at(b), sk.at(a)), sub(sk.at(c), sk.at(a)))) / 2 * m; tr.push(t); sum.push(area); }
  if (!tr.length) return out; const per: Record<Coat, number> = { scalp: 70, mane: 60, brows: 420, beard: 80, fur: 24, legs: 34, arms: 7 }, count = Math.min({ fur: 34000, legs: 16000 }[what as string] ?? 14000, Math.round(area * 1e4 * per[what] * (0.25 + 1.3 * o.dens)));
  for (let k = 0; k < count; k++) {
    const x = rnd() * area; let l = 0, h = sum.length - 1; while (l < h) { const m = (l + h) >> 1; sum[m] < x ? (l = m + 1) : (h = m); } const t = tr[l], a = sk.index[t], b = sk.index[t + 1], c = sk.index[t + 2]; let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const A = sk.at(a), p = add(add(A, sub(sk.at(b), A), u), sub(sk.at(c), A), v), n = sk.nrm(a); if (region(p, n) < rnd() * 0.999) continue; const R = sk.rs[near], headish = R.tag === 'head'; let flow: V3 = headish ? (what === 'beard' ? [0, -1, 0.15] : what === 'brows' ? [Math.sign(p[0]), 0.1, 0] : [Math.sign(p[0] - R.a[0]) * 0.55, 0.05, -0.75]) : ['uarm', 'farm', 'hand', 'finger', 'thigh', 'shin', 'foot', 'tail'].includes(R.tag) ? R.Y : [0, -1, 0];
    flow = norm(add(flow, n, -dot(flow, n))); const L = what === 'brows' ? 0.006 : what === 'fur' && headish && p[2] > R.a[2] + 0.03 ? Math.min(o.len, 0.009) : what === 'arms' ? Math.min(o.len, 0.012) : o.len;
    out.push({ b: R.id, p: toLocal(R, p), d: dirL(R, add([flow[0] * (1.05 - o.lift), flow[1] * (1.05 - o.lift), flow[2] * (1.05 - o.lift)], n, 0.12 + o.lift)), l: L * (0.75 + 0.4 * rnd()), w: o.w, c: o.curl, k: o.color, s: rnd() });
  }
  return out;
}
