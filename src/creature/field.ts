// «Глина»: каждая кость и каждый объём добавляются в поле расстояний и плавно срастаются.
// Затем поле превращается в сетку методом surface nets.
import type { Doc, V3 } from './types';
import { add, cross, fatOf, norm, type Rest } from './skeleton';

interface Prim {
  bone: number; o: V3; X: V3; Y: V3; Z: V3; // центр и оси
  e?: V3;                                    // эллипсоид
  len?: number; r?: V3; w?: number; d?: number; // конус
  k: number; k2?: number; sub?: boolean;
}

/** Точки лица в координатах головы. Их используют и глина, и глаза, и волосы, и цвет. */
export function headLayout(doc: Doc, R: Rest) {
  const f = doc.face, s = R.len / 0.21, as = f.asym;
  const fy = (y: number) => (y < 0.11 ? 0.11 - (0.11 - y) * f.faceLen : y);
  const at = (x: number, y: number, z: number): V3 => add(add(add(R.a, R.X, x * s), R.Y, y * s), R.Z, z * s);
  const eye = (sd: number) => ({ x: 0.0315 * f.eyeX * f.skullW ** 0.5 * sd, y: 0.112 + f.eyeY * 0.008 + (sd > 0 ? as * 0.0025 : 0), z: 0.0645, r: 0.0146 * f.eyeS });
  return { s, fy, at, eye, mouthY: fy(0.046), mouthW: 0.024 * f.mouthW, lip: 0.006 * f.lips, noseY: fy(0.081 - (f.noseL - 1) * 0.02) };
}

function prims(doc: Doc, rest: Rest[]): Prim[] {
  const out: Prim[] = [], B = doc.body, F = doc.face, H = B.height / 1.75;
  const fat = Math.max(0, fatOf(B.weight)), thin = Math.min(0, fatOf(B.weight)), mus = B.muscle, old = Math.max(0, (B.age - 50) / 40);
  const ell = (i: number, R: Rest, l: V3, e: V3, k: number, o: Partial<Prim> & { rx?: number } = {}) => {
    let { X, Y, Z } = R;
    if (o.rx) { const c = Math.cos(o.rx), s = Math.sin(o.rx), y: V3 = [Y[0] * c + Z[0] * s, Y[1] * c + Z[1] * s, Y[2] * c + Z[2] * s]; Z = cross(X, y); Y = y; }
    out.push({ bone: i, o: add(add(add(R.a, R.X, l[0]), R.Y, l[1]), R.Z, l[2]), X, Y, Z, e, k, ...o });
  };
  rest.forEach((R, i) => {
    const t = R.tag, r = Math.max(R.r[0], R.r[2]);
    const k = t === 'finger' ? 0.007 * H : t === 'hand' ? 0.02 * H : t === 'thigh' || t === 'clav' ? 0.06 * H : t === 'neck' ? 0.05 * H : t === 'toe' ? 0.012 * H : Math.min(0.06 * H, r * 0.8);
    const free = !['pelvis', 'spine', 'chest', 'neck', 'head', 'clav'].includes(t);
    out.push({ bone: i, o: R.a, X: R.X, Y: R.Y, Z: R.Z, len: t === 'head' ? R.len * 0.5 : R.len, r: R.r, w: R.w, d: R.d, k, k2: free ? 0.003 * H : undefined });
  });
  // Объёмы тела
  rest.forEach((R, i) => {
    const h = H * B.ribs, L = R.len;
    if (R.tag === 'chest') {
      const wide = R.w / 1.24, deep = R.d / 0.86;
      for (const s of [1, -1]) {
        ell(i, R, [0.056 * s * h * wide, L * 0.62, 0.07 * h * deep], [0.068 * h, 0.05 * h, (0.022 + 0.024 * mus + 0.012 * fat) * h], 0.035 * H);
        if (B.bust > 0.02) { const b = 0.03 + 0.05 * B.bust; ell(i, R, [0.06 * s * h * wide, L * (0.5 - 0.1 * old), (0.075 + 0.028 * B.bust) * h * deep], [b * H * 1.02, b * H, b * H * 0.95], 0.04 * H); }
        ell(i, R, [0.055 * s * h, L * 0.97, -0.03 * h], [0.055 * h, (0.02 + 0.03 * mus) * h, 0.032 * h], 0.05 * H);
        ell(i, R, [0.072 * s * h * wide, L * 0.55, -0.062 * h * deep], [0.05 * h, 0.085 * h, (0.018 + 0.022 * mus) * h], 0.04 * H);
      }
    }
    if (R.tag === 'spine') {
      const b = B.belly + fat * 0.75 + old * 0.1;
      if (b + thin > 0.05) ell(i, R, [0, L * (0.42 - 0.12 * b), (0.03 + 0.055 * b) * H * B.depth], [(0.09 + 0.045 * b) * H, (0.095 + 0.03 * b) * H, (0.055 + 0.075 * b) * H], 0.06 * H);
    }
    if (R.tag === 'pelvis') for (const s of [1, -1]) {
      const g = 0.75 + 0.5 * B.glutes + fat * 0.3;
      ell(i, R, [0.056 * s * H * B.hips, -0.012 * H, -0.058 * H * B.depth], [0.066 * g * H, 0.072 * g * H, 0.058 * g * H], 0.04 * H);
    }
    if (R.tag === 'shin') ell(i, R, [0, L * 0.26, -R.r[1] * 0.42], [R.r[1] * 0.92, L * 0.23, R.r[1] * (0.78 + 0.3 * mus)], 0.03 * H);
    if (R.tag === 'thigh') { ell(i, R, [0, L * 0.4, R.r[1] * 0.25], [R.r[1] * 0.95, L * 0.32, R.r[1] * (0.8 + 0.2 * mus)], 0.04 * H); ell(i, R, [0, L * 0.985, R.r[2] * 0.42], [0.032 * H, 0.036 * H, 0.03 * H], 0.025 * H); }
    if (R.tag === 'uarm') { ell(i, R, [0, L * 0.5, R.r[1] * 0.35], [R.r[1] * 0.8, L * 0.27, R.r[1] * (0.5 + 0.55 * mus)], 0.025 * H); ell(i, R, [0, L * 0.12, 0], [R.r[0] * (0.95 + 0.2 * mus), L * 0.25, R.r[0] * (0.95 + 0.2 * mus)], 0.035 * H); }
    if (R.tag === 'farm') ell(i, R, [0, L * 0.24, 0], [R.r[1] * 1.05, L * 0.24, R.r[1] * 1.12], 0.02 * H);
    if (R.tag === 'foot') ell(i, R, [0, -0.012 * H, -0.028 * H * B.footSize], [0.03 * H * B.footSize, 0.042 * H * B.footSize, 0.034 * H * B.footSize], 0.03 * H);
    if (R.tag === 'toe') { // пальцы ног намечены
      for (let j = 0; j < 5; j++) { const q = (j - 2) * 0.0155 * R.side * -1; ell(i, R, [q * H * B.footSize, L * (1.05 - (j ? j * 0.1 : 0)), 0.0], [(j ? 0.0085 : 0.0125) * H * B.footSize, 0.021 * H * B.footSize, (j ? 0.0095 : 0.0125) * H * B.footSize], 0.005 * H); }
    }
    if (R.tag === 'neck' && F.adam > 0.02) ell(i, R, [0, L * 0.4, R.r[1] * 0.86], [0.009 * H, 0.015 * H, (0.006 + 0.012 * F.adam) * H], 0.012 * H);
    if (R.tag !== 'head') return;
    // Череп и лицо
    const lay = headLayout(doc, R), { s, fy } = lay, W = F.skullW;
    const hd = (x: number, y: number, z: number, ex: number, ey: number, ez: number, k: number, o: Partial<Prim> & { rx?: number } = {}) => ell(i, R, [x * s, y * s, z * s], [ex * s, ey * s, ez * s], k * s, o);
    hd(0, 0.14 + (F.skullH - 1) * 0.045, -0.01 - (F.skullL - 1) * 0.045, 0.073 * W, 0.086 * F.skullH, 0.092 * (0.5 + 0.5 * F.skullL), 0.02);
    hd(0, 0.152 + (F.skullH - 1) * 0.03, 0.04, 0.056 * W, 0.045 * F.skullH, 0.036 * F.forehead, 0.03);
    hd(0, fy(0.078), 0.03, 0.054 * W ** 0.6 * F.cheeks, 0.068 * F.faceLen, 0.052, 0.025);
    hd(0, fy(0.034), 0.022, 0.05 * F.jawW, 0.034, 0.052 * (0.8 + 0.2 * F.jawF), 0.03, { rx: 0.25 });
    hd(0, fy(0.012), 0.062 + (F.jawF - 1) * 0.02, 0.0215 * F.jawW ** 0.5, 0.0165 * F.chin, 0.0165 * (0.5 + 0.5 * F.chin), 0.02);
    hd(0, fy(0.05), 0.064 + (F.jawF - 1) * 0.012, 0.03, 0.022, 0.02, 0.018);
    for (const q of [1, -1]) {
      const a = 1 + F.asym * 0.12 * q, e = lay.eye(q);
      hd(0.044 * q * W ** 0.6, fy(0.087), 0.05, 0.0195 * a, 0.0135, 0.019 * (0.55 + 0.45 * F.cheekbones), 0.018);
      hd(0.035 * q * F.cheeks, fy(0.058), 0.045, 0.02 * F.cheeks, 0.024, 0.02 * F.cheeks * (1 + fat * 0.35 + thin * 0.5), 0.02);
      hd(0.026 * q, 0.1335 + (q > 0 ? F.asym * 0.002 : 0) + F.eyeY * 0.004, 0.0665, 0.025, 0.0075, 0.0135 * (0.6 + 0.4 * F.brow), 0.013);
      hd(e.x, e.y + e.r * 0.16, e.z + 0.0135, e.r * 1.4, e.r * 0.8, 0.0155, 0.009, { sub: true });
      hd(e.x, e.y, e.z - 0.002, e.r * 1.16, e.r * 1.08, e.r * 0.98, 0.006);
    }
    // Нос
    const nF = F.noseF, nx = F.asym * 0.0018, tipZ = 0.082 + 0.0165 * nF, tipY = lay.noseY + F.noseT * 0.006;
    const na: V3 = [0, 0.121, 0.0665 + 0.006 * F.noseB], nb: V3 = [nx, tipY + 0.004, tipZ - 0.004];
    const nd = norm([nb[0] - na[0], nb[1] - na[1], nb[2] - na[2]]), nl = Math.hypot(nb[0] - na[0], nb[1] - na[1], nb[2] - na[2]);
    const wv = (v: V3): V3 => add(add([R.X[0] * v[0], R.X[1] * v[0], R.X[2] * v[0]], R.Y, v[1]), R.Z, v[2]);
    const NY = wv(nd), NX = R.X, NZ = cross(NX, NY);
    out.push({ bone: i, o: lay.at(...na), X: NX, Y: NY, Z: NZ, len: nl * s, r: [0.0062 * s, 0.0075 * s, 0.0098 * s], w: 0.7 + 0.3 * F.noseW, d: 1, k: 0.011 * s });
    hd(nx, tipY, tipZ - 0.003, 0.0098 * (0.6 + 0.4 * F.noseW), 0.0088, 0.0095, 0.007);
    for (const q of [1, -1]) {
      hd(nx + 0.0105 * q * F.noseW, tipY - 0.001, tipZ - 0.0135, 0.0066 * F.noseW ** 0.5, 0.0066, 0.0085, 0.006);
      hd(nx + 0.0056 * q * F.noseW, tipY - 0.0095, tipZ - 0.0105, 0.0032 * F.noseW, 0.0042, 0.0048, 0.002, { sub: true });
    }
    // Губы
    const mz = 0.0795 + (F.jawF - 1) * 0.016, my = lay.mouthY, lw = lay.mouthW, lh = lay.lip;
    hd(0, my + lh * 0.75, mz - 0.0012, lw * 0.95, lh * 0.85, 0.0062 + lh * 0.35, 0.005);
    hd(0, my - lh * 0.95, mz - 0.0022, lw * 0.82, lh * 1.05, 0.0062 + lh * 0.4, 0.005);
    hd(0, my, mz + 0.008, lw * 1.04, 0.0014, 0.0085, 0.003, { sub: true });
    // Уши
    for (const q of [1, -1]) {
      const eS = F.earS, ex = 0.0735 * W * q;
      hd(ex, 0.1, -0.01, 0.0075, 0.031 * eS, 0.0185 * eS, 0.006, { rx: -0.22 });
      hd(ex + 0.0085 * q, 0.1, -0.005, 0.0055, 0.0185 * eS, 0.0095 * eS, 0.004, { rx: -0.22, sub: true });
      if (F.earP > 0.02) {
        const v = wv(norm([0.42 * q, 0.75, -0.6])), x = norm(cross(v, R.Z));
        out.push({ bone: i, o: lay.at(ex, 0.1 + 0.012 * eS, -0.014), X: x, Y: v, Z: cross(x, v), len: (0.02 + 0.085 * F.earP) * eS * s, r: [0.0145 * eS * s, 0.0105 * eS * s, 0.0022 * s], w: 0.45, d: 1, k: 0.006 * s });
      }
    }
  });
  return out;
}

/** Шаги сетки: мелкие там, где лицо и кисти, крупные на теле. */
function axis(min: number, max: number, coarse: number, fine: { a: number; b: number; h: number }[]): Float32Array {
  const v: number[] = [min]; let x = min;
  while (x < max) {
    let h = coarse;
    for (const f of fine) {
      if (x >= f.a && x < f.b) h = Math.min(h, f.h);
      else { const g = x < f.a ? f.a - x : x - f.b; h = Math.min(h, f.h + g * 0.35); }
    }
    x += h; v.push(x);
  }
  return Float32Array.from(v);
}
const lower = (a: Float32Array, x: number) => { let l = 0, h = a.length; while (l < h) { const m = (l + h) >> 1; if (a[m] < x) l = m + 1; else h = m; } return l; };

export interface RawMesh { pos: Float32Array; index: Uint32Array }

export function buildClay(doc: Doc, rest: Rest[], quality: number): RawMesh {
  const ps = prims(doc, rest), H = doc.body.height / 1.75;
  const ext = ps.map((p) => {
    const m: V3 = [0, 0, 0], lo: V3 = [0, 0, 0], hi: V3 = [0, 0, 0], pad = p.k + 0.012 * H;
    for (let c = 0; c < 3; c++) {
      if (p.e) { m[c] = Math.hypot(p.X[c] * p.e[0], p.Y[c] * p.e[1], p.Z[c] * p.e[2]) + pad; lo[c] = p.o[c] - m[c]; hi[c] = p.o[c] + m[c]; }
      else { const q = Math.max(p.r![0], p.r![1] * 1.1, p.r![2]) * Math.max(1, p.w!, p.d!) + pad, e = p.o[c] + p.Y[c] * p.len!; lo[c] = Math.min(p.o[c], e) - q; hi[c] = Math.max(p.o[c], e) + q; }
    }
    return { lo, hi };
  });
  const lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  ext.forEach((e, i) => { if (!ps[i].sub) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], e.lo[c]); hi[c] = Math.max(hi[c], e.hi[c]); } });
  const fine: { a: number; b: number; h: number }[][] = [[], [], []];
  rest.forEach((R) => {
    if (R.tag === 'head') {
      const s = R.len / 0.21, h = 0.0034 * s, c = add(R.a, R.Y, 0.095 * s), f = add(c, R.Z, 0.075 * s);
      fine[0].push({ a: c[0] - 0.052 * s, b: c[0] + 0.052 * s, h }); fine[1].push({ a: c[1] - 0.095 * s, b: c[1] + 0.05 * s, h }); fine[2].push({ a: f[2] - 0.035 * s, b: f[2] + 0.035 * s, h });
    } else if (R.tag === 'hand' || R.tag === 'finger' || R.tag === 'toe') {
      const h = Math.max(0.004, R.r[2] * 0.75), g = R.r[0] * 1.2;
      for (let c = 0; c < 3; c++) fine[c].push({ a: Math.min(R.a[c], R.b[c]) - g, b: Math.max(R.a[c], R.b[c]) + g, h });
    }
  });
  let q = quality, ax: Float32Array[] = [];
  for (let tries = 0; tries < 6; tries++) {
    ax = [0, 1, 2].map((c) => axis(lo[c], hi[c], 0.0125 * H * q, fine[c].map((f) => ({ ...f, h: f.h * q }))));
    const n = ax[0].length * ax[1].length * ax[2].length, cap = 3.2e6;
    if (n < cap) break;
    q *= Math.cbrt(n / cap) * 1.04;
  }
  const [xs, ys, zs] = ax, nx = xs.length, ny = ys.length, nz = zs.length, sxy = nx * ny;
  const g = new Float32Array(sxy * nz).fill(1);
  ps.forEach((p, pi) => {
    const { lo: a, hi: b } = ext[pi], i0 = lower(xs, a[0]), i1 = lower(xs, b[0]), j0 = lower(ys, a[1]), j1 = lower(ys, b[1]), k0 = lower(zs, a[2]), k1 = lower(zs, b[2]);
    const { X, Y, Z, o, e, r, sub } = p, len = p.len ?? 0, w = p.w ?? 1, d = p.d ?? 1, mn = Math.min(1, w, d);
    const c1 = r ? 2 * r[1] - 0.5 * (r[0] + r[2]) : 0, emin = e ? Math.min(...e) : 0;
    for (let k = k0; k < k1; k++) for (let j = j0; j < j1; j++) {
      const py = ys[j] - o[1], pz = zs[k] - o[2], bx = py * X[1] + pz * X[2], by = py * Y[1] + pz * Y[2], bz = py * Z[1] + pz * Z[2];
      let at = k * sxy + j * nx + i0;
      for (let i = i0; i < i1; i++, at++) {
        const px = xs[i] - o[0]; let lx = px * X[0] + bx, ly = px * Y[0] + by, lz = px * Z[0] + bz, dist: number, kk = p.k;
        if (e) {
          lx /= e[0]; ly /= e[1]; lz /= e[2];
          const n0 = Math.sqrt(lx * lx + ly * ly + lz * lz);
          if (n0 < 1e-4) dist = -emin; else { const gx = lx / e[0], gy = ly / e[1], gz = lz / e[2]; dist = n0 * (n0 - 1) / Math.sqrt(gx * gx + gy * gy + gz * gz); }
        } else {
          const t = ly <= 0 ? 0 : ly >= len ? 1 : ly / len, u = 1 - t, oy = ly - t * len;
          lx /= w; lz /= d;
          dist = (Math.sqrt(lx * lx + oy * oy + lz * lz) - (u * u * r![0] + 2 * u * t * c1 + t * t * r![2])) * mn;
          if (p.k2 !== undefined) { const m = t <= 0.08 ? 0 : t >= 0.5 ? 1 : (t - 0.08) / 0.42; kk = p.k + (p.k2 - p.k) * m * m * (3 - 2 * m); }
        }
        const f = g[at];
        if (sub) { const nd = -dist, h = kk - Math.abs(f - nd); g[at] = Math.max(f, nd) + (h > 0 ? h * h / (4 * kk) : 0); }
        else { const h = kk - Math.abs(f - dist); g[at] = Math.min(f, dist) - (h > 0 ? h * h / (4 * kk) : 0); }
      }
    }
  });
  return nets(g, xs, ys, zs);
}

function nets(g: Float32Array, xs: Float32Array, ys: Float32Array, zs: Float32Array): RawMesh {
  const nx = xs.length, ny = ys.length, nz = zs.length, sxy = nx * ny;
  const id = new Int32Array(g.length).fill(-1), pos: number[] = [], idx: number[] = [], cells: number[] = [];
  const co = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1];
  const ed = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0, c = k * sxy + j * nx; i < nx - 1; i++, c++) {
    const s = g[c] < 0;
    if ((g[c + 1] < 0) === s && (g[c + nx] < 0) === s && (g[c + nx + 1] < 0) === s && (g[c + sxy] < 0) === s && (g[c + sxy + 1] < 0) === s && (g[c + sxy + nx] < 0) === s && (g[c + sxy + nx + 1] < 0) === s) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of ed) {
      const va = g[c + co[a]], vb = g[c + co[b]];
      if ((va < 0) === (vb < 0)) continue;
      const t = va / (va - vb);
      x += (a & 1) + ((b & 1) - (a & 1)) * t; y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    id[c] = cells.length; cells.push(c);
    pos.push(xs[i] + (xs[i + 1] - xs[i]) * x / n, ys[j] + (ys[j + 1] - ys[j]) * y / n, zs[k] + (zs[k + 1] - zs[k]) * z / n);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const D = (p: number, q: number) => (pos[p * 3] - pos[q * 3]) ** 2 + (pos[p * 3 + 1] - pos[q * 3 + 1]) ** 2 + (pos[p * 3 + 2] - pos[q * 3 + 2]) ** 2;
    if (!flip) { const t = b; b = d; d = t; }
    if (D(a, c) < D(b, d)) idx.push(a, b, c, a, c, d); else idx.push(a, b, d, b, c, d);
  };
  for (const c of cells) {
    const i = c % nx, j = ((c / nx) | 0) % ny, k = (c / sxy) | 0, s = g[c] < 0;
    if (j && k && (g[c + 1] < 0) !== s) quad(id[c], id[c - nx], id[c - nx - sxy], id[c - sxy], s);
    if (i && k && (g[c + nx] < 0) !== s) quad(id[c], id[c - sxy], id[c - 1 - sxy], id[c - 1], s);
    if (i && j && (g[c + sxy] < 0) !== s) quad(id[c], id[c - 1], id[c - 1 - nx], id[c - nx], s);
  }
  return { pos: Float32Array.from(pos), index: Uint32Array.from(idx) };
}
