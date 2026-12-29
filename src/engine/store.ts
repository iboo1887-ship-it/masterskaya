// Документ, отмена действий и сохранение.
import type { Doc } from '../creature/types';
import { newDoc } from '../creature/template';

// Мазки не меняются после создания, поэтому копируется только список ссылок.
export const clone = (d: Doc): Doc => ({ ...structuredClone({ ...d, strokes: [] }), strokes: d.strokes.slice() });
const KEY = 'masterskaya.autosave';

export class Store {
  doc: Doc; private past: Doc[] = []; private next: Doc[] = []; private saved: Doc; private timer = 0;
  constructor(first: Doc) { this.doc = this.load() ?? first; this.saved = clone(this.doc); }
  private load(): Doc | null { try { const s = localStorage.getItem(KEY); return s ? fix(JSON.parse(s)) : null; } catch { return null; } }
  /** Фиксирует изменение: с этого места работает отмена. */
  commit() {
    this.past.push(this.saved); if (this.past.length > 80) this.past.shift(); this.next = []; this.saved = clone(this.doc);
    clearTimeout(this.timer); this.timer = window.setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(this.doc)); } catch { /* память браузера заполнена или закрыта */ } }, 600);
  }
  undo() { const p = this.past.pop(); if (!p) return false; this.next.push(this.saved); this.saved = p; this.doc = clone(p); return true; }
  redo() { const p = this.next.pop(); if (!p) return false; this.past.push(this.saved); this.saved = p; this.doc = clone(p); return true; }
  get canUndo() { return this.past.length > 0; } get canRedo() { return this.next.length > 0; }
}

/** Проверяет файл и добавляет поля, которых не было в старой версии. */
export function fix(x: any): Doc {
  if (!x || x.version !== 1 || !Array.isArray(x.bones) || !x.bones.some((b: any) => b.tag === 'pelvis' && !b.parent)) throw new Error('Это не файл существа');
  const d = newDoc(); const m = (k: 'body' | 'face' | 'skin' | 'hair' | 'cloth' | 'colors') => Object.assign(d[k], x[k] ?? {}) as any;
  for (const k of ['body', 'face', 'skin', 'hair', 'cloth', 'colors'] as const) m(k);
  d.body.age = Math.max(20, d.body.age || 20); d.body.height = Math.min(2.8, Math.max(1, d.body.height));
  return { ...d, name: String(x.name ?? 'Без имени'), bones: x.bones, strokes: x.strokes ?? [], growths: x.growths ?? [] };
}
export function download(name: string, data: string, type = 'application/json') {
  const a = document.createElement('a'); a.href = data.startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type })); a.download = name; a.click();
  if (!data.startsWith('data:')) setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
