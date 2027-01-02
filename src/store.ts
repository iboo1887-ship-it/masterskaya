import type { Doc } from './doc';
import { human } from './skeleton';
export const fresh = (): Doc => ({
  version: 2, name: 'Без имени', bones: human(), muscles: [], strokes: [], hairs: [],
  size: 1, parts: {}, zones: {}, hand: 'human', foot: 'human',
  face: { on: 0, nose: 0.5, noseW: 0.5, lips: 0.5, ears: 0.5, point: 0 }, cloth: { on: 0, sleeve: 0.12, leg: 0.22 },
  skin: { thick: 0.0045, pores: 0.5, gloss: 0.35, veins: 0.15, freckles: 0, scales: 0, wrinkles: 0.1 }, hair: { fall: 0.5, shine: 0.6 },
  eyes: { on: 0, size: 1, slit: 0, glow: 0, tilt: 0 }, colors: { skin: '#c98f6b', eye: '#4f7a4a', cloth: '#3c4749', a: '', b: '', half: '#2f7fd6' },
  pal: 'night', look: { art: 1, facet: 0.35, line: 0.5, glow: 0.6, hair: 0.7, cracks: 0, half: 0, sparks: 1 },
});
export const clone = (d: Doc): Doc => ({ ...structuredClone({ ...d, strokes: [], hairs: [] }), strokes: d.strokes.slice(), hairs: d.hairs.slice() });
export function fix(x: any): Doc {
  if (!x || x.version !== 2 || !Array.isArray(x.bones) || !x.bones.length) throw new Error('Это не файл существа'); const d = fresh();
  for (const k of ['skin', 'hair', 'eyes', 'colors', 'parts', 'zones', 'face', 'cloth', 'look'] as const) Object.assign(d[k], x[k] ?? {}); return { ...d, name: String(x.name ?? ''), pal: x.pal ?? d.pal, off: x.off, size: x.size > 0 ? x.size : 1, hand: x.hand ?? 'human', foot: x.foot ?? 'human', bones: x.bones, muscles: x.muscles ?? [], strokes: x.strokes ?? [], hairs: x.hairs ?? [] };
}
// В localStorage волосы не влезут, поэтому автосохранение лежит в IndexedDB.
const db = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('masterskaya', 1); r.onupgradeneeded = () => r.result.createObjectStore('doc'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function load(): Promise<Doc | null> { try { const d = await db(); return await new Promise((ok) => { const r = d.transaction('doc').objectStore('doc').get('last'); r.onsuccess = () => { try { ok(r.result ? fix(r.result) : null); } catch { ok(null); } }; r.onerror = () => ok(null); }); } catch { return null; } }
async function save(x: Doc) { try { (await db()).transaction('doc', 'readwrite').objectStore('doc').put(x, 'last'); } catch { /* хранилище закрыто */ } }

export class Store {
  private past: Doc[] = []; private next: Doc[] = []; private saved: Doc; private t = 0;
  constructor(public doc: Doc) { this.saved = clone(doc); }
  commit() { this.past.push(this.saved); if (this.past.length > 60) this.past.shift(); this.next = []; this.saved = clone(this.doc); this.keep(); }
  private keep() { clearTimeout(this.t); this.t = window.setTimeout(() => save(this.saved), 500); }
  undo() { const p = this.past.pop(); if (!p) return false; this.next.push(this.saved); this.saved = p; this.doc = clone(p); this.keep(); return true; }
  redo() { const p = this.next.pop(); if (!p) return false; this.past.push(this.saved); this.saved = p; this.doc = clone(p); this.keep(); return true; }
  get can() { return [this.past.length > 0, this.next.length > 0]; }
}
export function download(name: string, data: string) { const a = document.createElement('a'), blob = !data.startsWith('data:'); a.href = blob ? URL.createObjectURL(new Blob([data], { type: 'application/json' })) : data; a.download = name; a.click(); if (blob) setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
