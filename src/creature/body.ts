// Готовая поверхность существа: форма, привязка к костям, цвет, волосы, одежда и мазки.
import type { Doc, Stamp, Stroke, Tool, V3 } from './types';
import { buildClay, headLayout } from './field';
import { boneDist, buildRest, dirLocal, dirWorld, dot, nearestBone, norm, sub, toLocal, toWorld, type Rest } from './skeleton';

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const step = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hex = (h: string): V3 => { // sRGB -> линейный цвет
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const c = v / 255; return c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as V3;
};
const CELL = 0.022;
const key = (x: number, y: number, z: number) => ((Math.floor(x / CELL) + 512) * 1024 + Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;

export class Body {
  rest: Rest[]; bone = new Map<string, number>();
  pos: Float32Array; index: Uint32Array; normal: Float32Array; clay: Float32Array;
  color: Float32Array; skinIndex: Uint16Array; skinWeight: Float32Array;
  aux: Float32Array;   // одежда, металл, губы, шрам
  fur: Float32Array;   // густота, длина, вид (0 тело, 1 голова, 2 брови и борода)
  minY = 0; n: number;
  private nbr?: { start: Uint32Array; list: Uint32Array };
  private tris?: { start: Uint32Array; list: Uint32Array };
  private grid?: Map<number, number[]>;

  constructor(public doc: Doc, quality = 1) {
    this.rest = buildRest(doc);
    this.rest.forEach((r, i) => this.bone.set(r.id, i));
    const m = buildClay(doc, this.rest, quality);
    this.pos = m.pos; this.index = m.index; this.n = m.pos.length / 3; const n = this.n;
    this.clay = m.pos.slice();
    this.normal = new Float32Array(n * 3); this.color = new Float32Array(n * 3); this.aux = new Float32Array(n * 4); this.fur = new Float32Array(n * 3);
    this.skinIndex = new Uint16Array(n * 4); this.skinWeight = new Float32Array(n * 4);
    this.computeNormals();
    this.bind();
    const legs = this.rest.some((r) => r.tag === 'shin' || r.tag === 'thigh');
    let lo = 1e9;
    for (let i = 0; i < n; i++) if (!legs || ['foot', 'toe', 'shin', 'thigh'].includes(this.rest[this.skinIndex[i * 4]].tag)) lo = Math.min(lo, this.pos[i * 3 + 1]);
    this.minY = lo;
    for (const s of doc.strokes) this.apply(s, 0, s.stamps.length, false);
    if (doc.strokes.length) this.computeNormals();
  }

  computeNormals() {
    const { pos: p, index: ix, normal: N } = this; N.fill(0);
    for (let t = 0; t < ix.length; t += 3) this.faceNormal(p, ix, t, N);
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  }
  private faceNormal(p: Float32Array, ix: Uint32Array, t: number, N: Float32Array, only = -1) {
    const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (only >= 0) { N[only] += x; N[only + 1] += y; N[only + 2] += z; return; }
    N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
  }

  /** Привязка к костям и всё, что зависит от места на теле. */
  private bind() {
    const { rest, doc, pos, n, normal } = this, o = { t: 0 }, nb = rest.length;
    const near: number[][] = rest.map((r, i) => { const l = [i]; if (r.parent >= 0) l.push(r.parent); rest.forEach((c, j) => { if (c.parent === i || (c.parent >= 0 && rest[c.parent].tag === 'clav' && rest[c.parent].parent === i)) l.push(j); }); if (r.parent >= 0 && rest[r.parent].tag === 'clav') l.push(rest[r.parent].parent); return l; });
    const cen = rest.map((r) => [(r.a[0] + r.b[0]) / 2, (r.a[1] + r.b[1]) / 2, (r.a[2] + r.b[2]) / 2, r.len / 2 + Math.max(...r.r) * Math.max(1, r.w, r.d)]);
    const heads = rest.map((r) => (r.tag === 'head' ? headLayout(doc, r) : null));
    const skin = hex(doc.colors.skin), h = doc.hair, B = doc.body, C = doc.cloth, F = doc.face, Hh = B.height / 1.75;
    const all = h.body, full = step(0.55, 1, all);
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
      let best = 0, bd = 1e9, bt = 0;
      for (let j = 0; j < nb; j++) {
        const c = cen[j]; if (Math.hypot(x - c[0], y - c[1], z - c[2]) - c[3] > bd) continue;
        let d = boneDist(rest[j], x, y, z, o);
        const L = heads[j]; if (L) { const r = rest[j], q: V3 = [x - r.a[0], y - r.a[1], z - r.a[2]], hy = dot(q, r.Y) / L.s; if (hy > -0.01) d -= 0.05 * L.s * step(-0.01, 0.03, hy); }
        if (d < bd) { bd = d; best = j; bt = o.t; }
      }
      const R = rest[best];
      // вес кости падает с расстоянием, соседями считаются только родитель и дети
      const W: [number, number, number][] = [];
      for (const j of near[best]) {
        const d = j === best ? bd : boneDist(rest[j], x, y, z, o), Rj = rest[j];
        if (j === best) o.t = bt;
        if (Rj.tag === 'head' && j !== best) { if (R.tag === 'neck' && bt > 0.8) W.push([j, (bt - 0.8) * 2, 0]); continue; }
        W.push([j, Math.exp(-(d - bd) / (0.28 * Math.min(R.r[1], Rj.r[1]) + 0.002)), o.t]);
      }
      if (R.tag === 'head') W.length = 1;
      W.sort((a, b) => b[1] - a[1]); W.length = Math.min(4, W.length);
      const sum = W.reduce((a, b) => a + b[1], 0);
      let suit = 0, metal = 0;
      W.forEach(([j, w, t], q) => {
        w /= sum; this.skinIndex[i * 4 + q] = j; this.skinWeight[i * 4 + q] = w;
        const g = rest[j].tag;
        const sl = C.sleeve * 2.05 - 0.1, lg = C.leg * 2.02;
        suit += w * (g === 'pelvis' || g === 'spine' ? 1 : g === 'chest' ? 1 : g === 'clav' ? (sl > 0.12 ? 1 : (0.62 + sl * 2 - t) * 4) : g === 'uarm' ? (sl - t) * 3 : g === 'farm' ? (sl - 1 - t) * 3 : g === 'thigh' ? (lg - t) * 3 : g === 'shin' ? (lg - 1 - t) * 3 : g === 'neck' ? (C.collar * 1.6 - 0.75 - t) * 3 : g === 'tail' ? (0.15 - t) * 4 : -1);
        if (rest[j].metal) metal += w;
      });
      const front = normal[i * 3 + 2];
      if (R.tag === 'chest' || R.tag === 'clav' || R.tag === 'neck') { // вырез
        const ch = rest.find((r) => r.tag === 'chest'); if (ch) { const v: V3 = [x - ch.b[0], y - ch.b[1], z - ch.b[2]]; const cut = (dot(v, ch.Y) / Hh + 0.055 - C.collar * 0.11) - Math.abs(dot(v, ch.X)) / Hh * 0.45; if (R.tag !== 'neck') suit = Math.min(suit, -cut * 30); }
      }
      suit = clamp(suit, -8, 8);
      let c: V3 = [...skin], lip = 0, dens = 0, len = h.bodyLen, kind = 0;
      const nx = Math.abs(x) / Hh;
      // узор волос на теле
      let reg = 0;
      if (R.tag === 'chest') reg = front > 0 ? h.chestH * 0.6 * step(0.11, 0.02, nx) : h.backH;
      else if (R.tag === 'spine') reg = front > 0 ? h.chestH * (0.35 + 0.65 * step(0.06, 0.01, nx)) : h.backH * 0.7;
      else if (R.tag === 'pelvis') reg = front > 0 ? h.chestH * 0.6 : h.backH * 0.6;
      else if (R.tag === 'clav') reg = front > 0 ? 0 : h.backH * 0.6;
      else if (R.tag === 'uarm') reg = h.armsH * 0.45; else if (R.tag === 'farm') reg = h.armsH;
      else if (R.tag === 'hand') reg = normal[i * 3] * R.side > 0 ? h.armsH * 0.35 : 0;
      else if (R.tag === 'thigh') reg = h.legsH * 0.75; else if (R.tag === 'shin') reg = h.legsH;
      else if (R.tag === 'foot') reg = h.legsH * 0.2;
      else if (R.tag === 'tail') reg = 0.6;
      const bare = (R.tag === 'hand' && normal[i * 3] * R.side < -0.2) || (R.tag === 'foot' && normal[i * 3 + 1] < -0.4) || R.tag === 'toe';
      dens = clamp(all * 1.7 * reg) * (1 - full) + (bare ? 0 : full);
      if (R.tag === 'finger') { dens = full * 0.8; len *= 0.35; }
      if (R.tag === 'hand' || R.tag === 'foot') len *= 0.6;
      const L = heads[best];
      if (L) {
        const q: V3 = [x - R.a[0], y - R.a[1], z - R.a[2]], hx = dot(q, R.X) / L.s, hy = dot(q, R.Y) / L.s, hz = dot(q, R.Z) / L.s, ax = Math.abs(hx);
        const lipU = ((hx / (L.mouthW * 1.02)) ** 2) + ((hy - L.mouthY) / (L.lip * 1.95 * Math.sqrt(Math.max(0.05, 1 - (hx / (L.mouthW * 1.05)) ** 2)))) ** 2;
        lip = hz > 0.055 ? step(1.1, 0.75, lipU)*0.85 : 0;
        const bl = doc.skin.blush, bk = Math.exp(-(((ax - 0.042) / 0.017) ** 2 + ((hy - L.fy(0.078)) / 0.016) ** 2)) * (hz > 0.02 ? 1 : 0) + 0.7 * Math.exp(-((hx / 0.012) ** 2 + ((hy - L.noseY) / 0.012) ** 2)) * (hz > 0.075 ? 1 : 0) + (ax > 0.073 * F.skullW ? 0.5 : 0);
        c = [c[0] * (1 + 0.1 * bl * bk), c[1] * (1 - 0.32 * bl * bk), c[2] * (1 - 0.3 * bl * bk)];
        const tired = Math.max(0, (B.age - 25) / 65) * 0.35 + 0.12;
        for (const sd of [1, -1]) { const e = L.eye(sd), g = Math.exp(-(((hx - e.x) / 0.018) ** 2 + ((hy - e.y + 0.006) / 0.011) ** 2)) * (hz > 0.03 ? tired : 0); c = [c[0] * (1 - g * 0.55), c[1] * (1 - g * 0.75), c[2] * (1 - g * 0.6)]; }
        c = [c[0] * (1 - lip * 0.18), c[1] * (1 - lip * 0.5), c[2] * (1 - lip * 0.42)];
        // граница волос: лоб, виски, затылок
        const f = step(-0.03, 0.062, hz), lineY = 0.052 + f * (0.121 + h.line * 0.055 * (0.35 + 0.65 * step(0.0, 0.03, ax))) - 0.018 * step(0.045, 0.062, ax) * f + (F.skullH - 1) * 0.05 * f;
        const ear = step(0.028, 0.02, Math.hypot(hy - 0.1, (hz + 0.008) * 1.2)) * (ax > 0.06 * F.skullW ? 1 : 0);
        const earOut = ax > 0.0785 * F.skullW ? 1 : 0;
        const sc = step(-0.004, 0.006, hy - lineY) * (1 - ear) * (1 - earOut) * h.head;
        const face = hz > 0.005 && hy < 0.11 ? 1 : 0;
        const bLine = hy - (L.fy(0.03) + 0.05 * step(0.03, 0.058, ax));
        const mus = step(0.03, 0.02, ax) * step(0.003, 0.006, hy - L.mouthY) * step(L.noseY - 0.004, L.noseY - 0.012, hy) * (hz > 0.05 ? 1 : 0);
        const bd2 = Math.max(step(0.004, -0.008, bLine) * (hz > -0.008 ? 1 : 0) * step(-0.03, -0.015, hy), mus) * (1 - lip) * h.beard * (1 - earOut);
        let br = 0; for (const sd of [1, -1]) { const e = L.eye(sd), u = (hx * sd - Math.abs(e.x) * 0.98) / (0.0195 * F.eyeS ** 0.5), v = hy - (0.1355 + F.eyeY * 0.004) - 0.0035 * (1 - (u - 0.35) ** 2) + (sd > 0 ? -F.asym * 0.002 : 0); if (hz > 0.05) br = Math.max(br, step(1.05, 0.75, Math.abs(u)) * step(0.0052, 0.0028, Math.abs(v))); }
        const eyeZone = Math.min(...[1, -1].map((sd) => { const e = L.eye(sd); return Math.hypot((hx - e.x) / 1.35, hy - e.y) / e.r; }));
        const nose = hz > 0.083 && ax < 0.018 && hy > L.noseY - 0.012 && hy < L.noseY + 0.012;
        const ff = h.faceFur * step(1.05, 1.5, hz > 0.03 ? eyeZone : 9) * (nose ? 0 : 1) * (1 - lip);
        dens = Math.max(full * (hy < 0.03 && hz < 0.02 ? 1 : 0), 0); len = h.bodyLen * 0.5;
        if (ff > dens) { dens = ff; len = h.bodyLen * (hz > 0.055 ? 0.25 : 0.6); }
        if (sc > 0.03 && sc >= dens * 0.5) { dens = sc; len = (h.headLen >= 0.06 ? 0.022 : h.headLen) * (0.75 + 0.25 * step(0, 0.05, hy - lineY)); kind = 1; }
        if (bd2 > 0.05 && bd2 > dens * 0.8 && face) { dens = bd2; len = h.beardLen * (mus > 0.5 ? 0.5 : 1); kind = 2; }
        if (br * h.brows > 0.05) { dens = br * (0.35 + 0.65 * h.brows); len = 0.0032 + 0.003 * h.brows; kind = 2; }
        if (hz > 0.03 && eyeZone < 1.02) dens = 0;
        suit = -1;
      }
      if (metal > 0.5) dens = 0;
      this.color.set(c, i * 3);
      this.aux.set([suit, metal, lip, 0], i * 4);
      this.fur.set([dens, len * Hh, kind], i * 3);
    }
  }

  // ---------- поиск и соседи ----------
  private links() {
    if (this.nbr) return;
    const { index: ix, n } = this, tc = new Uint32Array(n + 1);
    for (const v of ix) tc[v + 1]++;
    for (let i = 0; i < n; i++) tc[i + 1] += tc[i];
    const fill = tc.slice(), tl = new Uint32Array(ix.length);
    for (let t = 0; t < ix.length; t++) tl[fill[ix[t]]++] = (t / 3) | 0;
    const ns = new Uint32Array(n + 1), nl: number[] = [];
    for (let i = 0; i < n; i++) {
      const st = nl.length;
      for (let q = tc[i]; q < tc[i + 1]; q++) for (let e = 0; e < 3; e++) { const v = ix[tl[q] * 3 + e]; if (v !== i && nl.indexOf(v, st) < 0) nl.push(v); }
      ns[i + 1] = nl.length;
    }
    this.tris = { start: tc, list: tl }; this.nbr = { start: ns, list: Uint32Array.from(nl) };
    this.grid = new Map();
    for (let i = 0; i < n; i++) this.put(i);
  }
  private put(i: number) { const k = key(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]), a = this.grid!.get(k); if (a) a.push(i); else this.grid!.set(k, [i]); }
  private take(i: number) { const a = this.grid!.get(key(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2])); if (a) { const q = a.indexOf(i); a[q] = a[a.length - 1]; a.pop(); } }
  private move(i: number, x: number, y: number, z: number) {
    const p = this.pos, j = i * 3;
    if (key(p[j], p[j + 1], p[j + 2]) === key(x, y, z)) { p[j] = x; p[j + 1] = y; p[j + 2] = z; return; }
    this.take(i); p[j] = x; p[j + 1] = y; p[j + 2] = z; this.put(i);
  }
  query(c: V3, r: number): number[] {
    this.links(); const out: number[] = [], p = this.pos, r2 = r * r;
    for (let x = c[0] - r; x < c[0] + r + CELL; x += CELL) for (let y = c[1] - r; y < c[1] + r + CELL; y += CELL) for (let z = c[2] - r; z < c[2] + r + CELL; z += CELL) {
      const a = this.grid!.get(key(x, y, z)); if (!a) continue;
      for (const i of a) if ((p[i * 3] - c[0]) ** 2 + (p[i * 3 + 1] - c[1]) ** 2 + (p[i * 3 + 2] - c[2]) ** 2 < r2) out.push(i);
    }
    return out;
  }

  // ---------- мазки ----------
  makeStamp(p: V3, nrm: V3, r: number, s: number, v?: V3): Stamp {
    const b = nearestBone(this.rest, p), R = this.rest[b];
    return { b: R.id, p: toLocal(R, p), n: dirLocal(R, nrm), r, s, ...(v ? { v: dirLocal(R, v) } : {}) };
  }
  mirrorStamp(a: Stamp): Stamp | null {
    const bone = this.doc.bones.find((b) => b.id === a.b); if (!bone) return null;
    const m = bone.mirror ? this.bone.get(bone.mirror) : this.bone.get(a.b); if (m === undefined) return null;
    const R = this.rest[this.bone.get(a.b)!], M = this.rest[m];
    const fx = (v: V3): V3 => [-v[0], v[1], v[2]];
    return { ...a, b: M.id, p: toLocal(M, fx(toWorld(R, a.p))), n: dirLocal(M, fx(dirWorld(R, a.n))), ...(a.v ? { v: dirLocal(M, fx(dirWorld(R, a.v))) } : {}) };
  }

  /** Применяет мазки. Возвращает затронутые точки. */
  apply(st: Stroke, from: number, to: number, normals = true): Set<number> {
    const hit = new Set<number>(), { pos: p, normal: N } = this, Hh = this.doc.body.height / 1.75;
    this.links();
    for (let q = from; q < to; q++) {
      const a = st.stamps[q], bi = this.bone.get(a.b); if (bi === undefined) continue;
      const R = this.rest[bi], c = toWorld(R, a.p), nrm = norm(dirWorld(R, a.n)), r = a.r * Hh, vs = this.query(c, r);
      const mv = a.v ? dirWorld(R, a.v) : null, T: Tool = st.tool, col = st.color ? hex(st.color) : null;
      const np = T === 'smooth' ? new Float32Array(vs.length * 3) : null;
      vs.forEach((i, w) => {
        const j = i * 3, dx = p[j] - c[0], dy = p[j + 1] - c[1], dz = p[j + 2] - c[2], f0 = 1 - (dx * dx + dy * dy + dz * dz) / (r * r), f = f0 * f0;
        if (N[j] * nrm[0] + N[j + 1] * nrm[1] + N[j + 2] * nrm[2] < -0.25 && T !== 'grab') return; // не задеваем обратную сторону
        const k = f * a.s; hit.add(i);
        if (T === 'draw' || T === 'carve') { const h = (T === 'draw' ? 1 : -1) * k * r * 0.12; this.move(i, p[j] + nrm[0] * h, p[j + 1] + nrm[1] * h, p[j + 2] + nrm[2] * h); }
        else if (T === 'inflate') { const h = k * r * 0.1; this.move(i, p[j] + N[j] * h, p[j + 1] + N[j + 1] * h, p[j + 2] + N[j + 2] * h); }
        else if (T === 'flatten') { const h = -(dx * nrm[0] + dy * nrm[1] + dz * nrm[2]) * k * 0.5; this.move(i, p[j] + nrm[0] * h, p[j + 1] + nrm[1] * h, p[j + 2] + nrm[2] * h); }
        else if (T === 'pinch') { const dn = dx * nrm[0] + dy * nrm[1] + dz * nrm[2], h = k * 0.16, u = k * r * 0.035; this.move(i, p[j] - (dx - nrm[0] * dn) * h + nrm[0] * u, p[j + 1] - (dy - nrm[1] * dn) * h + nrm[1] * u, p[j + 2] - (dz - nrm[2] * dn) * h + nrm[2] * u); }
        else if (T === 'grab' && mv) { this.move(i, p[j] + mv[0] * f, p[j + 1] + mv[1] * f, p[j + 2] + mv[2] * f); }
        else if (T === 'smooth') {
          const s0 = this.nbr!.start[i], s1 = this.nbr!.start[i + 1]; let x = 0, y = 0, z = 0;
          for (let e = s0; e < s1; e++) { const v = this.nbr!.list[e] * 3; x += p[v]; y += p[v + 1]; z += p[v + 2]; }
          const m = s1 - s0 || 1, g = Math.min(1, k * 0.8); np![w * 3] = (x / m - p[j]) * g; np![w * 3 + 1] = (y / m - p[j + 1]) * g; np![w * 3 + 2] = (z / m - p[j + 2]) * g;
        } else if (T === 'paint' && col) { const g = Math.min(1, k * 0.7); for (let e = 0; e < 3; e++) this.color[j + e] += (col[e] - this.color[j + e]) * g; }
        else if (T === 'scar') { const h = -k * r * 0.05; this.move(i, p[j] + nrm[0] * h, p[j + 1] + nrm[1] * h, p[j + 2] + nrm[2] * h); this.aux[i * 4 + 3] = Math.max(this.aux[i * 4 + 3], Math.min(1, f * 1.6 * a.s)); this.fur[j] *= 1 - Math.min(1, k); }
        else if (T === 'hairAdd') { this.fur[j] = Math.min(1, this.fur[j] + k * 0.35); if (this.fur[j + 2] === 0) this.fur[j + 1] = Math.max(this.fur[j + 1], this.doc.hair.bodyLen * Hh); }
        else if (T === 'hairDel') this.fur[j] = Math.max(0, this.fur[j] - k * 0.5);
      });
      if (np) vs.forEach((i, w) => { const j = i * 3; if (hit.has(i)) this.move(i, p[j] + np[w * 3], p[j + 1] + np[w * 3 + 1], p[j + 2] + np[w * 3 + 2]); });
      if (normals || T === 'inflate' || T === 'pinch') this.localNormals(vs);
    }
    return hit;
  }
  private localNormals(vs: number[]) {
    const { start, list } = this.tris!, N = this.normal;
    for (const i of vs) {
      const j = i * 3; N[j] = N[j + 1] = N[j + 2] = 0;
      for (let q = start[i]; q < start[i + 1]; q++) this.faceNormal(this.pos, this.index, list[q] * 3, N, j);
      const l = Math.hypot(N[j], N[j + 1], N[j + 2]) || 1; N[j] /= l; N[j + 1] /= l; N[j + 2] /= l;
    }
  }

  /** Луч в поверхность в позе покоя. */
  pick(o: V3, d: V3): { p: V3; n: V3; bone: number; dist: number } | null {
    const { pos: p, index: ix } = this; let bt = 1e9, bi = -1;
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const e1x = p[b] - p[a], e1y = p[b + 1] - p[a + 1], e1z = p[b + 2] - p[a + 2], e2x = p[c] - p[a], e2y = p[c + 1] - p[a + 1], e2z = p[c + 2] - p[a + 2];
      const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
      if (det < 1e-14) continue;
      const tx = o[0] - p[a], ty = o[1] - p[a + 1], tz = o[2] - p[a + 2], u = tx * px + ty * py + tz * pz; if (u < 0 || u > det) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = d[0] * qx + d[1] * qy + d[2] * qz; if (v < 0 || u + v > det) continue;
      const w = (e2x * qx + e2y * qy + e2z * qz) / det; if (w > 1e-4 && w < bt) { bt = w; bi = t; }
    }
    if (bi < 0) return null;
    const i = ix[bi], N = this.normal;
    return { p: [o[0] + d[0] * bt, o[1] + d[1] * bt, o[2] + d[2] * bt], n: [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], bone: this.skinIndex[i * 4], dist: bt };
  }

  /** Ближайшая точка кожи: нужна, чтобы рога не отрывались при смене габаритов. */
  snap(c: V3, n: V3): { p: V3; n: V3 } {
    let bi = 0, bd = 1e9; const p = this.pos, N = this.normal;
    for (let i = 0; i < this.n; i++) { const j = i * 3, d = Math.hypot(p[j] - c[0], p[j + 1] - c[1], p[j + 2] - c[2]) * (1.5 - 0.5 * (N[j] * n[0] + N[j + 1] * n[1] + N[j + 2] * n[2])); if (d < bd) { bd = d; bi = i; } }
    const w: V3 = [p[bi * 3], p[bi * 3 + 1], p[bi * 3 + 2]], q = sub(c, w), h = Math.hypot(...q);
    return h < 0.012 ? { p: c, n } : { p: w, n: [N[bi * 3], N[bi * 3 + 1], N[bi * 3 + 2]] };
  }
}
