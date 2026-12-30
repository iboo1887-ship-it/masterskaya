type Kid = Node | string | null | false | undefined;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, any> = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); for (const k in props) { if (k.startsWith('on')) e.addEventListener(k.slice(2), props[k]); else if (k === 'class') e.className = props[k]; else if (k in e) (e as any)[k] = props[k]; else e.setAttribute(k, props[k]); } e.append(...(kids.filter(Boolean) as (Node | string)[])); return e;
}
let n = 0;
export type Fmt = 'cm' | 'mm' | '%' | 'x' | '';
const show = (v: number, f: Fmt) => f === 'cm' ? (v * 100).toFixed(1) + ' см' : f === 'mm' ? (v * 1000).toFixed(v < 0.0005 ? 2 : 1) + ' мм' : f === '%' ? Math.round(v * 100) + '%' : f === 'x' ? '×' + v.toFixed(1) : v.toFixed(2);
/** Ползунок. curve > 1 даёт точность у малых значений. Двойной щелчок возвращает исходное. */
export function slider(label: string, val: number, min: number, max: number, f: Fmt, input: (v: number) => void, done: () => void = () => {}, def = val, curve = 1) {
  const id = 'r' + n++, to = (v: number) => Math.pow((v - min) / (max - min), 1 / curve), from = (t: number) => min + (max - min) * Math.pow(t, curve), out = h('output', {}, show(val, f)), r = h('input', { type: 'range', id, min: '0', max: '1', step: 'any' }); r.value = String(to(val));
  r.addEventListener('input', () => { const v = from(+r.value); out.textContent = show(v, f); input(v); }); r.addEventListener('change', done); r.addEventListener('dblclick', () => { r.value = String(to(def)); out.textContent = show(def, f); input(def); done(); });
  return h('div', { class: 'row' }, h('label', { htmlFor: id }, label), out, r);
}
export const color = (label: string, val: string, input: (v: string) => void, done: () => void = () => {}) => h('label', { class: 'color' }, h('input', { type: 'color', value: val, oninput: (e: any) => input(e.target.value), onchange: done }), label);
export const btn = (t: string, f: () => void, on = false, dis = false, title = '') => h('button', { class: on ? 'on' : '', onclick: f, disabled: dis, title }, t);
