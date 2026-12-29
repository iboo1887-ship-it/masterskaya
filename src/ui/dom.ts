import type { Slider } from '../creature/template';
type Kid = Node | string | null | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const k in props) { if (k.startsWith('on')) e.addEventListener(k.slice(2), props[k]); else if (k === 'class') e.className = props[k]; else if (k in e) (e as any)[k] = props[k]; else e.setAttribute(k, props[k]); }
  e.append(...(kids.filter(Boolean) as (Node | string)[])); return e;
}
export const show = (s: Slider, v: number) => s.unit === 'м' ? v.toFixed(2) + ' м' : s.unit === 'см' ? (v * 100).toFixed(1) + ' см' : s.unit ? Math.round(v) + ' ' + s.unit : Math.round(v * 100) + '%';
let n = 0;
export function slider(s: Slider, val: number, input: (v: number) => void, done: () => void) {
  const id = 's' + n++, out = h('output', {}, show(s, val));
  const r = h('input', { type: 'range', id, min: String(s.min), max: String(s.max), step: 'any' }) as HTMLInputElement; r.value = String(val);
  r.addEventListener('input', () => { out.textContent = show(s, +r.value); input(+r.value); });
  r.addEventListener('change', done);
  // двойной щелчок возвращает обычное значение
  r.addEventListener('dblclick', () => { r.value = String(s.def); out.textContent = show(s, s.def); input(s.def); done(); });
  return h('div', { class: 'row' }, h('label', { htmlFor: id }, s.label), out, r);
}
