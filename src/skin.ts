// Кожа. Форма облегает кости и мышцы, но видна только там, где игрок её нарастил.
import { add, clamp, dot, hex, len, norm, sub, type V3 } from './math';
import type { Doc, Hair, Stamp, Stroke } from './doc';
import { C, E, mesh, normals, type Fine, type Prim } from './sdf';
import { dirL, dirW, get, nearest, shape, skull, toLocal, toWorld, type Rest } from './skeleton';
import type { Path } from './muscle';

const CELL = 0.02, key = (x: number, y: number, z: number) => ((Math.floor(x / CELL) + 512) * 1024 + Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
const put = (R: Rest, p: Prim): Prim => ({ ...p, o: toWorld(R, [p.o[0], p.o[1] / R.len, p.o[2]]), X: dirW(R, p.X), Y: dirW(R, p.Y), Z: dirW(R, p.Z) });

function envelope(doc: Doc, rs: Rest[], paths: Path[]): { ps: Prim[]; fine: Fine[] } {
  const ps: Prim[] = [], fine: Fine[] = [], th = doc.skin.thick;
  const fat = (R: Rest, p: Prim, k: number): Prim => { const q = put(R, p); return { ...q, ...(p.e ? { e: [p.e[0] * R.k + th, p.e[1] + th, p.e[2] * R.k + th] as V3 } : { r0: p.r0! * R.k + th, r1: p.r1! * R.k + th }), k }; };
  for (const R of rs) {
    const L = R.len;
    if (R.tag === 'chest') { // внутренний объём грудной клетки и живота
      ps.push(put(R, C([0, L * 0.06, 0.012], [0, L * 0.45, 0.012], 0.083 + th, 0.09 + th, 0.05, { w: 1.36, d: 0.98 })), put(R, C([0, L * 0.45, 0.012], [0, L * 0.9, -0.006], 0.09 + th, 0.052 + th, 0.05, { w: 1.3, d: 0.98 })), put(R, C([0, L * 0.98, -0.045], [0, L * 0.98, 0.02], 0.02 + th, 0.012 + th, 0.05)));
    } else if (R.tag === 'spine') ps.push(put(R, C([0, -0.02, 0.0], [0, L + 0.03, 0.005], 0.076 + th, 0.08 + th, 0.06, { w: 1.4, d: 1.0 })));
    else if (R.tag === 'pelvis') ps.push(put(R, C([0, -0.012, -0.004], [0, L, -0.004], 0.07 + th, 0.078 + th, 0.05, { w: 1.62, d: 1.02 })), put(R, E([0, -0.045, 0.0], [0.05 + th, 0.035 + th, 0.045 + th], 0.04)));
    else if (R.tag === 'head') {
      const f = R.k * L / 0.21; for (const p of skull(false)) ps.push(fat(R, p, Math.max(p.k, 0.024)));
      if (doc.eyes.on) for (const q of [1, -1]) { const r = 0.0138 * doc.eyes.size, c: V3 = [0.0315 * q, 0.1125, 0.0615]; ps.push(put(R, E(c, [r * 1.22, r * 1.16, r * 1.1], 0.008)), put(R, E([c[0], c[1] + 0.0005, c[2] + r * 1.05], [r * 1.16, r * 0.54, r * 0.85], 0.004, { cut: true, rot: [0, 0, 0.12 * q * doc.eyes.tilt] }))); }
      const c = toWorld(R, [0, 0.085 / L, 0.06]), s = 0.06 * f; fine.push({ a: [c[0] - s, c[1] - 0.085 * f, c[2] - 0.03 * f], b: [c[0] + s, c[1] + 0.055 * f, c[2] + 0.04 * f], h: 0.0036 });
    } else if (R.tag === 'neck') ps.push(put(R, C([0, -0.03, 0.006], [0, L + 0.03, 0.012], 0.036 + th, 0.034 + th, 0.03)));
    else {
      const tiny = ['finger', 'tip', 'toe', 'hand'].includes(R.tag), lim = R.tag === 'clav' ? 3 : 99; shape(R.tag, L, R.side).filter((p) => !p.cut).slice(0, lim).forEach((p) => ps.push(fat(R, p, tiny ? 0.0045 : 0.016)));
      if (R.tag === 'hand') ps.push(put(R, C([0, 0.012, 0], [0, L * 0.82, 0.001], 0.0085 + th * 0.6, 0.0085 + th * 0.6, 0.008, { w: 1, d: 3 })));
      if (R.tag === 'foot') ps.push(put(R, C([0, -0.02, -0.018], [0, L * 0.9, -0.008], 0.013 + th * 0.6, 0.0085 + th * 0.6, 0.01, { w: 2.2 })));
      if (tiny) fine.push({ a: [0, 1, 2].map((c) => Math.min(R.a[c], R.b[c]) - 0.009) as V3, b: [0, 1, 2].map((c) => Math.max(R.a[c], R.b[c]) + 0.009) as V3, h: 0.0044 });
    }
  }
  for (const P of paths) for (let i = 0; i < P.p.length - 2; i += 2) { const h0 = P.h[i] + th, h1 = P.h[i + 2] + th; ps.push(C(P.p[i], P.p[i + 2], h0, h1, 0.0085, { ref: P.n[i + 1], w: Math.max(1, (P.w[i + 1] + th) / ((h0 + h1) / 2)) })); }
  return { ps, fine };
}

export class Skin {
  pos: Float32Array; index: Uint32Array; normal: Float32Array<ArrayBuffer>; ao: Float32Array; color: Float32Array; mask: Float32Array; n: number;
  private nb!: { s: Uint32Array; l: Uint32Array }; private tr!: { s: Uint32Array; l: Uint32Array }; private grid = new Map<number, number[]>();
  constructor(public doc: Doc, public rs: Rest[], public by: Map<string, number>, paths: Path[], q = 1) {
    const { ps, fine } = envelope(doc, rs, paths), m = mesh(ps, 0.0088 * q, fine.map((f) => ({ ...f, h: f.h * q })), 3.4e6);
    this.pos = m.pos; this.index = m.index; this.normal = m.normal; this.ao = m.ao; this.n = m.ao.length; this.color = new Float32Array(this.n * 3); this.mask = new Float32Array(this.n);
    const c = hex(doc.colors.skin); for (let i = 0; i < this.n; i++) this.color.set(c, i * 3);
    this.link(); for (const s of doc.strokes) this.apply(s, 0, s.stamps.length, false, true); if (doc.strokes.length) normals(this.pos, this.index, this.normal);
  }
  private link() {
    const { index: ix, n } = this, tc = new Uint32Array(n + 1); for (const v of ix) tc[v + 1]++; for (let i = 0; i < n; i++) tc[i + 1] += tc[i];
    const f = tc.slice(), tl = new Uint32Array(ix.length); for (let t = 0; t < ix.length; t++) tl[f[ix[t]]++] = (t / 3) | 0;
    const ns = new Uint32Array(n + 1), nl: number[] = [];
    for (let i = 0; i < n; i++) { const st = nl.length; for (let q = tc[i]; q < tc[i + 1]; q++) for (let e = 0; e < 3; e++) { const v = ix[tl[q] * 3 + e]; if (v !== i && nl.indexOf(v, st) < 0) nl.push(v); } ns[i + 1] = nl.length; }
    this.tr = { s: tc, l: tl }; this.nb = { s: ns, l: Uint32Array.from(nl) }; for (let i = 0; i < n; i++) this.put(i);
  }
  private put(i: number) { const k = key(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]), a = this.grid.get(k); a ? a.push(i) : this.grid.set(k, [i]); }
  private move(i: number, x: number, y: number, z: number) {
    const p = this.pos, j = i * 3, k = key(p[j], p[j + 1], p[j + 2]); if (k !== key(x, y, z)) { const a = this.grid.get(k)!, q = a.indexOf(i); a[q] = a[a.length - 1]; a.pop(); p[j] = x; p[j + 1] = y; p[j + 2] = z; this.put(i); } else { p[j] = x; p[j + 1] = y; p[j + 2] = z; }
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
  apply(st: Stroke, from: number, to: number, live = true, replay = false) {
    const { pos: p, normal: N } = this, T = st.tool, col = st.color ? hex(st.color) : null;
    for (let q = from; q < to; q++) {
      const a = st.stamps[q], bi = this.by.get(a.b); if (bi === undefined) continue; const R = this.rs[bi], n = norm(dirW(R, a.n)), r = a.r; let c = toWorld(R, a.p);
      if (replay) { const i = this.snap(c, n); if (i < 0) continue; if (T !== 'grab') c = this.at(i); }
      const vs = this.query(c, r), mv = a.v ? dirW(R, a.v) : null, dl = T === 'smooth' ? new Float32Array(vs.length * 3) : null;
      vs.forEach((i, w) => {
        const j = i * 3, dx = p[j] - c[0], dy = p[j + 1] - c[1], dz = p[j + 2] - c[2], f0 = 1 - (dx * dx + dy * dy + dz * dz) / (r * r), f = f0 * f0, side = N[j] * n[0] + N[j + 1] * n[1] + N[j + 2] * n[2];
        if (T === 'skin') { if (side > -0.35) this.mask[i] = Math.min(1, Math.max(this.mask[i], f0 * 1.9)); return; }
        if (T === 'skinDel') { if (side > -0.35) this.mask[i] = Math.max(0, Math.min(this.mask[i], 1 - f0 * 1.9)); return; }
        if (side < -0.2 && T !== 'grab') return; const k = f * a.s;
        if (T === 'draw' || T === 'carve') { const h = (T === 'draw' ? 1 : -1) * k * r * 0.12; this.move(i, p[j] + n[0] * h, p[j + 1] + n[1] * h, p[j + 2] + n[2] * h); }
        else if (T === 'pinch') { const dn = dx * n[0] + dy * n[1] + dz * n[2], h = k * 0.16, u = k * r * 0.035; this.move(i, p[j] - (dx - n[0] * dn) * h + n[0] * u, p[j + 1] - (dy - n[1] * dn) * h + n[1] * u, p[j + 2] - (dz - n[2] * dn) * h + n[2] * u); }
        else if (T === 'grab' && mv) this.move(i, p[j] + mv[0] * f, p[j + 1] + mv[1] * f, p[j + 2] + mv[2] * f);
        else if (T === 'smooth') { let x = 0, y = 0, z = 0; const s0 = this.nb.s[i], s1 = this.nb.s[i + 1], m = s1 - s0 || 1, g = Math.min(1, k * 0.9); for (let e = s0; e < s1; e++) { const v = this.nb.l[e] * 3; x += p[v]; y += p[v + 1]; z += p[v + 2]; } dl![w * 3] = (x / m - p[j]) * g; dl![w * 3 + 1] = (y / m - p[j + 1]) * g; dl![w * 3 + 2] = (z / m - p[j + 2]) * g; }
        else if (T === 'paint' && col) for (let e = 0; e < 3; e++) this.color[j + e] += (col[e] - this.color[j + e]) * Math.min(1, k * 0.7);
      });
      if (dl) vs.forEach((i, w) => this.move(i, p[i * 3] + dl[w * 3], p[i * 3 + 1] + dl[w * 3 + 1], p[i * 3 + 2] + dl[w * 3 + 2]));
      if (T !== 'skin' && T !== 'skinDel' && T !== 'paint' && (live || T === 'pinch')) for (const i of vs) {
        let x = 0, y = 0, z = 0; for (let t = this.tr.s[i]; t < this.tr.s[i + 1]; t++) { const u = this.tr.l[t] * 3, A = this.index[u] * 3, B = this.index[u + 1] * 3, D = this.index[u + 2] * 3, ax = p[B] - p[A], ay = p[B + 1] - p[A + 1], az = p[B + 2] - p[A + 2], bx = p[D] - p[A], by = p[D + 1] - p[A + 1], bz = p[D + 2] - p[A + 2]; x += ay * bz - az * by; y += az * bx - ax * bz; z += ax * by - ay * bx; }
        const l = Math.hypot(x, y, z) || 1; N[i * 3] = x / l; N[i * 3 + 1] = y / l; N[i * 3 + 2] = z / l;
      }
    }
  }
  pick(o: V3, d: V3, any = true): { p: V3; n: V3; i: number; dist: number } | null {
    const { pos: p, index: ix } = this; let bt = 1e9, bi = -1;
    for (let t = 0; t < ix.length; t += 3) {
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
  nb1(i: number, t: number) { const a = this.nb.s[i], b = this.nb.s[i + 1]; return b > a ? this.nb.l[a + ((t * (b - a)) | 0)] : i; }
  covered() { let s = 0; for (const m of this.mask) if (m > 0.5) s++; return s / this.n; }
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
