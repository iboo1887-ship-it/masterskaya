// Быстрый старт: собирает существо целиком. Потом любую деталь можно править руками.
import { norm, random, type V3 } from './math';
import type { Doc, Stamp, Stroke, Zone } from './doc';
import { fresh } from './store';
import { addTail, scalePart, setFeet, setHands } from './skeleton';
import { ZONES, baseMuscles } from './muscle';
import { coat, type Coat, type Skin } from './skin';

export const build = (d: Doc, size: number, dens: number, ten: number, only?: Zone[]) => { for (const [z] of ZONES) if (!only || only.includes(z)) d.zones[z] = { size, dens, ten }; };
type HairKit = { what: Coat; dens: number; len: number; w: number; curl: number; color: string; lift: number };
interface Race { name: string; tall: number; make: (d: Doc) => void; hair?: HairKit[] }
const spike = (b: string, p: V3, n: V3, r: number, s: number): Stamp => ({ b, p, n: norm(n), r, s });
const both = (a: Stamp[]): Stamp[] => [...a, ...a.map((x) => ({ ...x, p: [-x.p[0], x.p[1], x.p[2]] as V3, n: [-x.n[0], x.n[1], x.n[2]] as V3 }))];
const horn = (stamps: Stamp[], color = '#3a3029'): Stroke => ({ tool: 'spike', color, det: 0.6, stamps });
const base = (d: Doc) => { baseMuscles(d); d.eyes.on = 1; d.face.on = 1; d.cloth.on = 1; d.strokes.push({ tool: 'all', stamps: [] }); };
const kit = (what: Coat, color: string, len: number, o: Partial<HairKit> = {}): HairKit => ({ what, color, len, dens: 0.55, w: 0.00014, curl: 0.15, lift: 0.2, ...o });

export const RACES: Race[] = [
  { name: 'Ночной эльф', tall: 1.84, make: (d) => { build(d, 0.82, 1.3, 1.1); base(d); d.pal = 'night'; d.look.hair = 0.9; d.look.glow = 0.7; d.hair.fall = 0.95; d.colors.skin = '#9c87b4'; d.colors.eye = '#3fe9ff'; d.colors.cloth = '#1d2140'; d.eyes.glow = 0.8; d.eyes.size = 1.15; d.eyes.tilt = 0.7; d.face.point = 1; d.face.nose = 0.3; d.face.noseW = 0.2; d.face.lips = 0.6; d.cloth.sleeve = 0.02; d.cloth.leg = 0.42; }, hair: [kit('scalp', '#5a48b8', 0.36, { curl: 0.45, lift: 0.02 }), kit('brows', '#3a2f86', 0.007)] },
  { name: 'Человек', tall: 1.76, make: (d) => { base(d); d.look.hair = 0; d.colors.skin = '#d9a07c'; }, hair: [kit('scalp', '#3b2517', 0.05), kit('brows', '#2c1b11', 0.006)] },
  { name: 'Сверхчеловек', tall: 2.05, make: (d) => { build(d, 1.38, 3, 1.6); build(d, 1.1, 2.2, 1.4, ['neck', 'belly', 'hip']); base(d); d.colors.eye = '#c9a227'; d.eyes.glow = 0.35; d.skin.veins = 0.35; d.face.lips = 0.35; d.pal = 'gold'; d.look.half = 2; d.look.cracks = 0.75; d.look.hair = 0.35; d.colors.half = '#4a3f5c'; d.skin.veins = 0.15; d.colors.cloth = '#7a4a2c'; }, hair: [kit('scalp', '#d8cfbd', 0.035), kit('brows', '#b9ab8f', 0.006)] },
  { name: 'Великан', tall: 6.5, make: (d) => { scalePart(d, 'head', 0.82); scalePart(d, 'hand', 1.25); scalePart(d, 'foot', 1.2); for (const b of d.bones) if (b.tag === 'clav') b.len *= 1.14; build(d, 1.32, 1.8, 1.5); base(d); d.skin.thick = 0.007; d.skin.wrinkles = 0.5; d.colors.skin = '#a98a70'; d.face.noseW = 0.95; d.face.nose = 0.75; d.pal = 'fire'; d.look.facet = 0.6; d.look.cracks = 0.55; d.look.hair = 0.3; }, hair: [kit('beard', '#5a4634', 0.09, { curl: 0.5 }), kit('scalp', '#5a4634', 0.045, { curl: 0.3 }), kit('brows', '#4a3828', 0.008)] },
  { name: 'Коротышка', tall: 1.2, make: (d) => { scalePart(d, 'leg', 0.72); scalePart(d, 'head', 1.16); scalePart(d, 'hand', 1.25); scalePart(d, 'foot', 1.35); for (const b of d.bones) if (b.tag === 'clav') b.len *= 1.12; build(d, 1.28, 1.6, 1.3); base(d); d.skin.thick = 0.008; d.face.nose = 0.95; d.face.noseW = 0.9; d.skin.wrinkles = 0.35; d.pal = 'fire'; d.look.hair = 0.45; d.colors.cloth = '#3f4a63'; }, hair: [kit('beard', '#8a4522', 0.14, { curl: 0.35, dens: 0.8 }), kit('scalp', '#8a4522', 0.09, { curl: 0.3 }), kit('brows', '#6e3519', 0.009)] },
  { name: 'Сатир', tall: 1.85, make: (d) => { setFeet(d, 'cloven'); build(d, 1.1, 1.3, 1.1); base(d); d.cloth.leg = 0.12; d.face.point = 0.55; d.eyes.slit = 0.7; d.colors.eye = '#ffffff'; d.eyes.glow = 0.8; d.colors.skin = '#7f93c9'; d.colors.cloth = '#b9b4cf'; d.look.hair = 0.25; d.colors.a = '#ff4a2e'; d.strokes.push(horn(both([spike('head', [0.036, 0.9, 0.05], [0.42, 0.88, 0.12], 0.021, 7.5)]))); }, hair: [kit('legs', '#4a2f1d', 0.035, { dens: 0.8, curl: 0.35 }), kit('scalp', '#4a2f1d', 0.035, { curl: 0.6 }), kit('beard', '#4a2f1d', 0.03, { dens: 0.4 }), kit('brows', '#38220f', 0.008)] },
  { name: 'Ящер', tall: 1.95, make: (d) => { setHands(d, 'claw'); setFeet(d, 'paw'); addTail(d); build(d, 1.12, 1.6, 1.3); base(d); d.cloth.leg = 0.12; d.pal = 'neon'; d.look.facet = 0.5; d.eyes.glow = 0.7; d.colors.cloth = '#2b2440'; d.colors.skin = '#5f8a5c'; d.skin.scales = 0.9; d.skin.gloss = 0.55; d.eyes.slit = 1; d.colors.eye = '#d8a21f'; d.face.nose = 0; d.face.noseW = 0.7; d.face.lips = 0.1; d.face.ears = 0; const back = (b: string, ts: number[], z: number, r: number, h: number) => ts.map((t) => spike(b, [0, t, z], [0, 0.25, -1], r, h)); d.strokes.push(horn([...back('head', [0.98, 0.72, 0.48], -0.09, 0.012, 2.4), ...back('neck', [0.35], -0.05, 0.013, 2.6)], '#2f3b22'), horn(both([spike('head', [0.058, 0.8, -0.05], [0.6, 0.35, -0.7], 0.014, 4.5), spike('head', [0.05, 0.66, 0.045], [0.6, 0.6, 0.1], 0.0095, 2.6), spike('head', [0.052, 0.18, 0.02], [0.9, -0.1, -0.2], 0.0095, 2.6)]), '#2f3b22')); } },
];
export function makeRace(i: number, height: (d: Doc) => number): Doc { const d = fresh(), r = RACES[i]; d.name = r.name; r.make(d); d.size = r.tall / height(d); return d; }
export function raceHair(i: number, sk: Skin) { const rnd = random(77 + i); return (RACES[i].hair ?? []).flatMap((k) => coat(sk, k.what, k, rnd)); }
