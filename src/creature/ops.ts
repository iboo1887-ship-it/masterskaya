// Действия над скелетом. Меняют только описание, картинку пересобирает движок.
import type { Bone, Doc, Growth, V3 } from './types';
import { cross, dot, norm, sorted } from './skeleton';
import { FACE, BODY, humanBones, newDoc, uid } from './template';

export const byId = (d: Doc, id: string | null | undefined) => d.bones.find((b) => b.id === id);
export const subtree = (d: Doc, id: string): Bone[] => {
  const s = new Set([id]); return sorted(d.bones).filter((b) => (b.parent && s.has(b.parent) && s.add(b.id)) || b.id === id);
};
const fx = (v: V3): V3 => [-v[0], v[1], v[2]];

export function pair(d: Doc, id: string, mirror: boolean): string[] {
  const b = byId(d, id); if (!b) return [];
  return mirror && b.mirror && byId(d, b.mirror) ? [id, b.mirror] : [id];
}
export function removeBone(d: Doc, id: string, mirror: boolean) {
  for (const i of pair(d, id, mirror)) { const b = byId(d, i); if (!b || !b.parent) continue; const s = new Set(subtree(d, i).map((x) => x.id)); d.bones = d.bones.filter((x) => !s.has(x.id)); }
}
/** Поворот кости вместе со всем, что на ней держится. */
export function rotateBone(d: Doc, id: string, from: V3, to: V3) {
  const a = norm(from), b = norm(to), ax = cross(a, b), s = Math.hypot(...ax), c = dot(a, b);
  if (s < 1e-6) return;
  const k = norm(ax), rot = (v: V3): V3 => { const q = cross(k, v), m = dot(k, v) * (1 - c); return [v[0] * c + q[0] * s + k[0] * m, v[1] * c + q[1] * s + k[1] * m, v[2] * c + q[2] * s + k[2] * m]; };
  for (const x of subtree(d, id)) { x.dir = rot(x.dir); x.ref = rot(x.ref); if (x.id !== id) x.off = rot(x.off); }
}
/** Копия конечности. Парные кости копируются вместе. */
export function copyLimb(d: Doc, id: string, mirror: boolean, shift: (b: Bone) => void): string {
  const ids = pair(d, id, mirror), map = new Map<string, string>(), src = ids.flatMap((i) => subtree(d, i));
  src.forEach((b) => map.set(b.id, b.id.replace(/~.*/, '') + '~' + uid()));
  for (const b of src) {
    const c: Bone = structuredClone(b); c.id = map.get(b.id)!; c.name = b.name.replace(/ \(доп\.\)$/, '') + ' (доп.)';
    if (b.parent && map.has(b.parent)) c.parent = map.get(b.parent)!; else shift(c);
    if (b.mirror) { if (map.has(b.mirror)) c.mirror = map.get(b.mirror)!; else delete c.mirror; }
    d.bones.push(c);
  }
  // Дополнительные руки чуть выносим вперёд, чтобы они не прятались за первой парой.
  for (const i of ids) for (const u of d.bones.filter((x) => x.parent === map.get(i) && x.tag === 'uarm')) rotateBone(d, u.id, u.dir, [u.dir[0] * 1.5, u.dir[1], u.dir[2] + 0.45]);
  return map.get(id)!;
}
export function duplicate(d: Doc, id: string, mirror: boolean): string {
  const b = byId(d, id); if (!b || !b.parent || ['pelvis', 'spine', 'chest'].includes(b.tag)) return id;
  if (b.tag === 'neck' || b.tag === 'head') return addHead(d);
  return copyLimb(d, id, mirror, (c) => {
    if (c.tag === 'clav') c.at = Math.max(0.05, c.at - 0.42); else if (c.tag === 'thigh') c.off[2] -= 0.17;
    else if (c.tag === 'finger') c.off[2] -= 0.019; else c.at = Math.max(0, c.at - 0.35);
  });
}
export function addHead(d: Doc): string {
  const neck = d.bones.find((b) => b.tag === 'neck'); if (!neck) return 'pelvis';
  const tilt = (v: V3, s: number): V3 => norm([v[0] + s * 0.42, v[1], v[2]]);
  const id = copyLimb(d, neck.id, false, () => {}), k = d.bones.filter((b) => b.tag === 'neck').length;
  if (k === 2) { const a = byId(d, neck.id)!, b = byId(d, id)!; a.off[0] += 0.062; b.off[0] -= 0.062; a.dir = tilt(a.dir, 1); b.dir = tilt(b.dir, -1); a.mirror = b.id; b.mirror = a.id; a.len *= 1.35; b.len *= 1.35; }
  else { const b = byId(d, id)!; b.off = [0, 0.02, -0.05]; b.dir = [0, 1, -0.25]; b.len *= 1.6; }
  return id;
}
export function addTail(d: Doc): string {
  let parent = 'pelvis', first = '';
  const dirs: V3[] = [[0, -0.35, -1], [0, -0.7, -1], [0, -0.8, -1], [0, -0.35, -1], [0, 0.15, -1], [0, 0.6, -1]];
  dirs.forEach((dir, i) => {
    const r = 0.05 * (1 - i / 6.6), r2 = 0.05 * (1 - (i + 1) / 6.6), id = 'tail~' + uid();
    d.bones.push({ id, name: `Хвост, звено ${i + 1}`, parent, tag: 'tail', side: 0, at: i ? 1 : 0.1, off: i ? [0, 0, 0] : [0, 0, -0.06], dir: norm(dir), ref: [0, 1, 0], len: 0.16, r: [r, (r + r2) / 2, r2], w: 1, d: 1 });
    parent = id; first ||= id;
  });
  return first;
}
export function addBone(d: Doc, id: string, mirror: boolean): string {
  const ids = pair(d, id, mirror), made = ids.map((i) => {
    const b = byId(d, i)!, n: Bone = { id: 'bone~' + uid(), name: 'Новая кость', parent: i, tag: 'tail', side: b.side, at: 1, off: [0, 0, 0], dir: [...b.dir], ref: [...b.ref], len: Math.max(0.05, b.len * 0.7), r: [b.r[2], b.r[2] * 0.9, b.r[2] * 0.75], w: 1, d: 1 };
    d.bones.push(n); return n;
  });
  if (made.length === 2) { made[0].mirror = made[1].id; made[1].mirror = made[0].id; }
  return made[0].id;
}
export const mirrorVec = fx;

export function growth(b: string, p: V3, n: V3, path: V3[], o: Partial<Growth> = {}): Growth {
  return { id: uid(), kind: 'horn', b, p, n, path, len: 1, r: 0.016, sharp: 0.85, bend: 0, twist: 0, rings: 0.4, color: '#4a4038', ...o };
}

// ---------- заготовки ----------
type Preset = { name: string; make: (d: Doc) => void };
const horns = (d: Doc) => {
  const len = 0.24;
  const g = [1, -1].map((s) => growth('head', [0.98 * s, 0.86, 0.5], [0.45 * s, 0.85, 0.1], [0.25, 0.5, 0.75, 1].map((t) => [(0.62 * t - 0.12 * t * t) * s * len, 0.75 * t * len, (-0.2 * t - 0.5 * t * t) * len]) as V3[], { r: 0.021, bend: 0.25, rings: 0.7 }));
  g[0].mirror = g[1].id; g[1].mirror = g[0].id; d.growths.push(...g);
};
export const PRESETS: Preset[] = [
  { name: 'Обычный', make: () => {} },
  { name: 'Худой', make: (d) => { Object.assign(d.body, { weight: 0.1, muscle: 0.22, height: 1.84, shoulders: 0.94, neckLen: 1.15, stoop: 0.3 }); Object.assign(d.face, { cheeks: 0.86, cheekbones: 1.35, faceLen: 1.1, jawW: 0.88, noseF: 1.2 }); d.colors.hair = '#5b4630'; d.hair.headLen = 0.045; } },
  { name: 'Крепкая', make: (d) => { Object.assign(d.body, { weight: 0.42, muscle: 0.62, height: 1.72, shoulders: 0.95, hips: 1.1, waist: 0.88, bust: 0.42, neckR: 0.88, glutes: 0.6, ribs: 0.93 }); Object.assign(d.face, { jawW: 0.86, chin: 0.82, brow: 0.55, lips: 1.35, eyeS: 1.1, noseF: 0.8, noseW: 0.85, adam: 0 }); Object.assign(d.hair, { headLen: 0.34, body: 0, curl: 0.45, brows: 0.5 }); d.colors.hair = '#6e2f1c'; d.colors.skin = '#dba27f'; d.skin.freckles = 0.45; d.cloth.collar = 0.3; } },
  { name: 'Коренастый', make: (d) => { Object.assign(d.body, { height: 1.32, weight: 0.6, muscle: 0.8, legLen: 0.72, shoulders: 1.18, headSize: 1.3, handSize: 1.3, footSize: 1.2, neckLen: 0.6, neckR: 1.25, armLen: 0.95 }); Object.assign(d.face, { noseW: 1.45, noseF: 1.45, brow: 1.7, jawW: 1.2, earS: 1.2 }); Object.assign(d.hair, { beard: 1, beardLen: 0.085, body: 0.35, headLen: 0.06 }); d.colors.hair = '#8a4a22'; d.colors.skin = '#d09a78'; } },
  { name: 'Громила', make: (d) => { Object.assign(d.body, { height: 2.35, weight: 0.62, muscle: 1, shoulders: 1.32, ribs: 1.14, headSize: 0.84, neckR: 1.12, neckLen: 0.95, handSize: 1.3, armLen: 1.12, stoop: 0.5 }); Object.assign(d.face, { brow: 2.3, jawW: 1.4, jawF: 1.6, chin: 1.4, forehead: 0.8, noseB: 0.6, noseW: 1.5, earP: 0.25 }); d.colors.skin = '#7c8a63'; d.colors.eye = '#b9852a'; Object.assign(d.hair, { head: 0 }); d.skin.moles = 0.5; } },
  { name: 'Рогатая', make: (d) => { Object.assign(d.body, { weight: 0.3, muscle: 0.5, bust: 0.3, shoulders: 0.93, hips: 1.05, waist: 0.88, neckR: 0.86 }); Object.assign(d.face, { slit: 1, eyeGlow: 0.6, eyeT: 0.5, earP: 0.55, jawW: 0.85, cheekbones: 1.4, brow: 0.7 }); d.colors.skin = '#a4453c'; d.colors.eye = '#f2c33c'; d.colors.hair = '#1c1518'; d.hair.headLen = 0.26; d.hair.body = 0; horns(d); addTail(d); } },
  { name: 'Четырёхрукий', make: (d) => { d.body.torsoLen = 1.18; d.body.muscle = 0.6; d.colors.skin = '#6f87a0'; d.colors.eye = '#e8e4d0'; d.hair.head = 0; d.skin.scales = 0.35; duplicate(d, 'clavL', true); } },
  { name: 'Зверолюд', make: (d) => { Object.assign(d.body, { height: 1.95, muscle: 0.75, weight: 0.4, neckR: 1.25, stoop: 0.45, shoulders: 1.12 }); Object.assign(d.face, { jawF: 1.7, noseW: 1.5, noseF: 0.7, brow: 1.6, earP: 0.9, earS: 1.5, slit: 0.6 }); Object.assign(d.hair, { body: 1, bodyLen: 0.035, faceFur: 1, head: 1, headLen: 0.06, beard: 0, fall: 0.6 }); d.colors.fur = '#7a5433'; d.colors.hair = '#3b2616'; d.colors.skin = '#6b4a3a'; d.colors.eye = '#d99a2b'; addTail(d); } },
];
export function preset(i: number): Doc { const d = newDoc(); d.name = PRESETS[i].name; PRESETS[i].make(d); return d; }

export function randomize(d: Doc) {
  const g = () => (Math.random() + Math.random() + Math.random()) / 1.5 - 1;
  for (const [src, tgt, amp] of [[BODY, d.body, 0.55], [FACE, d.face, 0.7]] as const) for (const [, l] of src) for (const s of l) {
    if (['height', 'age', 'bust', 'slit', 'eyeGlow', 'earP', 'stoop'].includes(s.key)) continue;
    tgt[s.key] = s.def + g() * amp * (g() > 0 ? s.max - s.def : s.def - s.min) * 0.8;
    tgt[s.key] = Math.min(s.max, Math.max(s.min, tgt[s.key]));
  }
  d.body.height = 1.72 + g() * 0.25; d.body.age = 22 + Math.random() ** 1.5 * 50; d.body.bust = Math.random() < 0.5 ? 0 : 0.2 + Math.random() * 0.4;
  const pick = (a: string[]) => a[(Math.random() * a.length) | 0];
  d.colors.skin = pick(['#f0c8ab', '#dba27f', '#c98f6b', '#a86f4c', '#7d4e34', '#54331f']); d.colors.eye = pick(['#4f7a4a', '#5d7f9c', '#5a3a22', '#7a5a2c', '#39434a']);
  d.colors.hair = pick(['#17120f', '#2f221b', '#5b3a22', '#8a4a22', '#b58a4e', '#8f8a84']); d.colors.fur = d.colors.hair;
  d.hair.head = Math.random() < 0.12 ? 0 : 0.95; d.hair.headLen = Math.random() < 0.55 ? 0.01 + Math.random() * 0.05 : 0.1 + Math.random() * 0.35; d.hair.curl = Math.random();
  d.hair.beard = d.body.bust === 0 && Math.random() < 0.5 ? 0.5 + Math.random() * 0.5 : 0; d.hair.beardLen = 0.003 + Math.random() ** 2 * 0.06;
  d.skin.freckles = Math.random() < 0.3 ? Math.random() : 0; d.skin.wrinkles = Math.max(0.05, (d.body.age - 30) / 60);
}
export const restoreLimbs = (d: Doc) => { d.bones = humanBones(); };
