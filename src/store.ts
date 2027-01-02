import type { Doc } from './doc';
import { FACE } from './face';
import { human } from './skeleton';
export const fresh = (): Doc => ({
  version: 2, name: 'Без имени', bones: human(), muscles: [], strokes: [], hairs: [],
  size: 1, parts: {}, zones: {}, hand: 'human', foot: 'human',
  face: { on: 0, point: 0, beast: 0, beak: 0, golem: 0, eyes4: 0, ...Object.fromEntries(FACE.filter((x) => x[0] !== 'point').map((x) => [x[0], 0.5])) }, cloth: { on: 0, sleeve: 0.12, leg: 0.22 },
  skin: { thick: 0.0045, pores: 0.5, gloss: 0.35, veins: 0.15, freckles: 0, scales: 0, wrinkles: 0.1, fur: 0, pat: 0 }, hair: { fall: 0.5, shine: 0.6, len: 1, curl: 0, beard: 1 },
  eyes: { on: 0, size: 1, slit: 0, glow: 0, tilt: 0 }, colors: { skin: '#c98f6b', eye: '#4f7a4a', cloth: '#3c4749', a: '', b: '', half: '#2f7fd6', hair: '#3b2517', lip: '#9c2f3c', brow: '#3b2517', liner: '#1a1420', tat: '#8f1f2b', eye2: '', sclera: '#efe9e4', horn: '#3a3029', hornTip: '', coat: '', lining: '', pants: '', boot: '', trim: '', fur: '#e8d9bd', pat: '#2a1c16', plate: '#8f7a55', hat: '', mask: '', cape: '', capeL: '' },
  hero: { race: -1, type: 0, job: 0, hair: 0, beard: 0, horns: 0, tusks: 0, pose: 1, wear: 0 }, gear: {}, body: { bust: 0, hips: 0, waist: 1, neck: 1, fat: 0, belly: 0, tone: 0.6 }, horn: { len: 1, thick: 1, glow: 0.3, twist: 1 },
  marks: { browW: 0.5, browA: 0.5, browD: 0.9, lip: 0, liner: 0, shade: 0, blush: 0.5, stubble: 0, tat: 0, tatGlow: 0, scar: 0, scarSide: 0, arm: 0, lash: 0.45 },
  pal: 'night', look: { art: 2, facet: 0, line: 0.5, glow: 0.6, hair: 0.7, cracks: 0, half: 0, sparks: 1 },
});
/** Загружено существо из прошлой версии редактора. */
export const old = { yes: false };
export const clone = (d: Doc): Doc => ({ ...structuredClone({ ...d, strokes: [], hairs: [] }), strokes: d.strokes.slice(), hairs: d.hairs.slice() });
export function fix(x: any): Doc {
  if (!x || x.version !== 2 || !Array.isArray(x.bones) || !x.bones.length) throw new Error('Это не файл существа'); const d = fresh();
  if (x.hero?.wear === undefined) { old.yes = true; if (x.hero) x = { ...x, hero: { ...x.hero, wear: 0, pose: 0, type: [1, 4, 7, 11][x.hero.type] ?? 1 } }; }
  for (const k of ['skin', 'hair', 'eyes', 'colors', 'parts', 'zones', 'face', 'cloth', 'look', 'marks', 'hero', 'body', 'horn', 'gear'] as const) Object.assign(d[k], x[k] ?? {}); return { ...d, name: String(x.name ?? ''), pal: x.pal ?? d.pal, off: x.off, size: x.size > 0 ? x.size : 1, hand: x.hand ?? 'human', foot: x.foot ?? 'human', bones: x.bones, muscles: x.muscles ?? [], strokes: x.strokes ?? [], hairs: x.hairs ?? [] };
}
// В localStorage волосы не влезут, поэтому автосохранение лежит в IndexedDB.
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('masterskaya', 1); r.onupgradeneeded = () => r.result.createObjectStore('doc'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function load(key = 'last'): Promise<Doc | null> { try { const d = await db(); return await new Promise((ok) => { const r = d.transaction('doc').objectStore('doc').get(key); r.onsuccess = () => { try { ok(r.result ? fix(r.result) : null); } catch { ok(null); } }; r.onerror = () => ok(null); }); } catch { return null; } }
export async function save(x: Doc, key = 'last') { try { (await db()).transaction('doc', 'readwrite').objectStore('doc').put(x, key); } catch { /* хранилище закрыто */ } }

export class Store {
  private past: Doc[] = []; private next: Doc[] = []; private saved: Doc; private t = 0;
  constructor(public doc: Doc) { this.saved = clone(doc); }
  commit() { this.past.push(this.saved); if (this.past.length > 60) this.past.shift(); this.next = []; this.saved = clone(this.doc); this.keep(); }
  private keep() { clearTimeout(this.t); this.t = window.setTimeout(() => save(this.saved), 500); }
  undo() { const p = this.past.pop(); if (!p) return false; this.next.push(this.saved); this.saved = p; this.doc = clone(p); this.keep(); return true; }
  redo() { const p = this.next.pop(); if (!p) return false; this.past.push(this.saved); this.saved = p; this.doc = clone(p); this.keep(); return true; }
  get can() { return [this.past.length > 0, this.next.length > 0]; }
}
/** Отдаёт файл. На странице внутри Claude обычное скачивание запрещено, там файл сохраняет сама площадка. */
export async function download(name: string, data: string): Promise<boolean> {
  const url = data.startsWith('data:'), blob = url ? new Blob([Uint8Array.from(atob(data.split(',')[1]), (c) => c.charCodeAt(0))], { type: 'image/png' }) : new Blob([data], { type: 'application/json' }), host = (window as any).claude;
  if (host?.use) { try { const d = await host.use('downloads'); if (!d) return false; await d.save({ filename: name, data: blob }); return true; } catch { return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); return true;
}
