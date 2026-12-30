// Объёмы плавно срастаются в поле расстояний, а поле превращается в сетку (метод surface nets).
import { add, cross, dot, norm, rotate, sub, len, type V3 } from './math';
export interface Prim { o: V3; X: V3; Y: V3; Z: V3; e?: V3; L?: number; r0?: number; r1?: number; w?: number; d?: number; k: number; cut?: boolean }
export interface Mesh { pos: Float32Array; index: Uint32Array; normal: Float32Array<ArrayBuffer>; ao: Float32Array }
type Opt = { cut?: boolean; rot?: V3; w?: number; d?: number; ref?: V3 };
export const E = (c: V3, e: V3, k = 0.004, o: Opt = {}): Prim => {
  let X: V3 = [1, 0, 0], Y: V3 = [0, 1, 0], Z: V3 = [0, 0, 1];
  if (o.rot) [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((ax, i) => { X = rotate(X, ax as V3, o.rot![i]); Y = rotate(Y, ax as V3, o.rot![i]); Z = rotate(Z, ax as V3, o.rot![i]); });
  return { o: c, X, Y, Z, e, k, cut: o.cut };
};
export const C = (a: V3, b: V3, r0: number, r1 = r0, k = 0.004, o: Opt = {}): Prim => {
  const v = sub(b, a), Y = norm(v), f: V3 = o.ref ?? (Math.abs(Y[2]) > 0.85 ? [0, 1, 0] : [0, 0, 1]), Z = norm(add(f, Y, -dot(f, Y))), X = cross(Y, Z);
  return { o: a, X, Y, Z, L: Math.max(1e-5, len(v)), r0, r1, w: o.w ?? 1, d: o.d ?? 1, k, cut: o.cut };
};
const lower = (a: Float32Array, x: number) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m] < x) l = m + 1; else h = m; } return l; };
export interface Fine { a: V3; b: V3; h: number }

export function mesh(ps: Prim[], h: number, fine: Fine[] = [], cap = 3e6): Mesh {
  const ext = ps.map((p) => {
    const lo: V3 = [0, 0, 0], hi: V3 = [0, 0, 0], pad = p.k + h * 1.6;
    for (let c = 0; c < 3; c++) {
      if (p.e) { const m = Math.hypot(p.X[c] * p.e[0], p.Y[c] * p.e[1], p.Z[c] * p.e[2]) + pad; lo[c] = p.o[c] - m; hi[c] = p.o[c] + m; }
      else { const q = Math.max(p.r0!, p.r1!) * Math.max(1, p.w!, p.d!) + pad, e = p.o[c] + p.Y[c] * p.L!; lo[c] = Math.min(p.o[c], e) - q; hi[c] = Math.max(p.o[c], e) + q; }
    }
    return { lo, hi };
  });
  const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  ext.forEach((e, i) => { if (!ps[i].cut) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], e.lo[c]); hi[c] = Math.max(hi[c], e.hi[c]); } });
  const axis = (c: number, q: number) => {
    const v = [lo[c]]; let x = lo[c];
    while (x < hi[c]) { let s = h * q; for (const f of fine) { const g = x < f.a[c] ? f.a[c] - x : x > f.b[c] ? x - f.b[c] : 0; s = Math.min(s, f.h * q + g * 0.35); } x += s; v.push(x); }
    return Float32Array.from(v);
  };
  let q = 1, ax = [0, 1, 2].map((c) => axis(c, q));
  for (let i = 0; i < 6 && ax[0].length * ax[1].length * ax[2].length > cap; i++) { q *= Math.cbrt(ax[0].length * ax[1].length * ax[2].length / cap) * 1.03; ax = [0, 1, 2].map((c) => axis(c, q)); }
  const [xs, ys, zs] = ax, nx = xs.length, ny = ys.length, nz = zs.length, sxy = nx * ny, g = new Float32Array(sxy * nz).fill(0.05);
  ps.forEach((p, pi) => {
    const { lo: a, hi: b } = ext[pi], i0 = lower(xs, a[0]), i1 = lower(xs, b[0]), j0 = lower(ys, a[1]), j1 = lower(ys, b[1]), k0 = lower(zs, a[2]), k1 = lower(zs, b[2]);
    const { X, Y, Z, o, e, cut } = p, kk = Math.max(1e-5, p.k), L = p.L ?? 0, w = p.w ?? 1, d = p.d ?? 1, mn = Math.min(1, w, d), em = e ? Math.min(...e) : 0, r0 = p.r0 ?? 0, dr = (p.r1 ?? 0) - r0;
    for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) {
      const py = ys[j] - o[1], pz = zs[k] - o[2], bx = py * X[1] + pz * X[2], by = py * Y[1] + pz * Y[2], bz = py * Z[1] + pz * Z[2];
      for (let i = i0, at = k * sxy + j * nx + i0; i < i1; i++, at++) {
        const px = xs[i] - o[0]; let lx = px * X[0] + bx, ly = px * Y[0] + by, lz = px * Z[0] + bz, dist: number;
        if (e) { lx /= e[0]; ly /= e[1]; lz /= e[2]; const n = Math.sqrt(lx * lx + ly * ly + lz * lz); if (n < 1e-4) dist = -em; else { const gx = lx / e[0], gy = ly / e[1], gz = lz / e[2]; dist = n * (n - 1) / Math.sqrt(gx * gx + gy * gy + gz * gz); } }
        else { const t = ly <= 0 ? 0 : ly >= L ? 1 : ly / L, oy = ly - t * L; lx /= w; lz /= d; dist = (Math.sqrt(lx * lx + oy * oy + lz * lz) - r0 - dr * t) * mn; }
        const f = g[at];
        if (cut) { const u = kk - Math.abs(f + dist); g[at] = Math.max(f, -dist) + (u > 0 ? u * u / (4 * kk) : 0); }
        else { const u = kk - Math.abs(f - dist); g[at] = Math.min(f, dist) - (u > 0 ? u * u / (4 * kk) : 0); }
      }
    }
  });
  // сетка
  const id = new Int32Array(g.length).fill(-1), pos: number[] = [], idx: number[] = [], cells: number[] = [], co = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1];
  const ed = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0, c = k * sxy + j * nx; i < nx - 1; i++, c++) {
    const s = g[c] < 0;
    if ((g[c + 1] < 0) === s && (g[c + nx] < 0) === s && (g[c + nx + 1] < 0) === s && (g[c + sxy] < 0) === s && (g[c + sxy + 1] < 0) === s && (g[c + sxy + nx] < 0) === s && (g[c + sxy + nx + 1] < 0) === s) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of ed) { const va = g[c + co[a]], vb = g[c + co[b]]; if ((va < 0) === (vb < 0)) continue; const t = va / (va - vb); x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    id[c] = cells.length; cells.push(c); pos.push(xs[i] + (xs[i + 1] - xs[i]) * x / n, ys[j] + (ys[j + 1] - ys[j]) * y / n, zs[k] + (zs[k + 1] - zs[k]) * z / n);
  }
  const D = (p: number, r: number) => (pos[p * 3] - pos[r * 3]) ** 2 + (pos[p * 3 + 1] - pos[r * 3 + 1]) ** 2 + (pos[p * 3 + 2] - pos[r * 3 + 2]) ** 2;
  const quad = (a: number, b: number, c: number, d: number, s: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (!s) { const t = b; b = d; d = t; } if (D(a, c) < D(b, d)) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d); };
  for (const c of cells) {
    const i = c % nx, j = ((c / nx) | 0) % ny, k = (c / sxy) | 0, s = g[c] < 0;
    if (j && k && (g[c + 1] < 0) !== s) quad(id[c], id[c - nx], id[c - nx - sxy], id[c - sxy], s);
    if (i && k && (g[c + nx] < 0) !== s) quad(id[c], id[c - sxy], id[c - 1 - sxy], id[c - 1], s);
    if (i && j && (g[c + sxy] < 0) !== s) quad(id[c], id[c - 1], id[c - 1 - nx], id[c - nx], s);
  }
  const P = Float32Array.from(pos), I = Uint32Array.from(idx), N = normals(P, I), ao = new Float32Array(P.length / 3);
  // мягкое затенение впадин: смотрим, насколько свободно пространство над точкой
  const at = (x: number, y: number, z: number) => { const i = Math.min(nx - 1, lower(xs, x)), j = Math.min(ny - 1, lower(ys, y)), k = Math.min(nz - 1, lower(zs, z)); return g[k * sxy + j * nx + i]; };
  for (let v = 0; v < ao.length; v++) { let s = 0; for (const m of [0.006, 0.014, 0.028]) s += Math.min(1, Math.max(0, at(P[v * 3] + N[v * 3] * m, P[v * 3 + 1] + N[v * 3 + 1] * m, P[v * 3 + 2] + N[v * 3 + 2] * m) / m)); ao[v] = 0.25 + 0.75 * s / 3; }
  return { pos: P, index: I, normal: N, ao };
}
export function normals(p: Float32Array, ix: Uint32Array, N: Float32Array<ArrayBuffer> = new Float32Array(p.length)) {
  N.fill(0);
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  return N;
}
