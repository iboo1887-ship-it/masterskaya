import './ui/style.css';
import { h, slider } from './ui/dom';
import { View } from './engine/view';
import { Store, clone, download, fix } from './engine/store';
import { BODY, CLOTH, FACE, HAIR, SKIN, type Slider } from './creature/template';
import { PRESETS, addBone, addHead, addTail, byId, copyLimb, duplicate, growth, mirrorVec, pair, preset, randomize, removeBone, restoreLimbs, rotateBone } from './creature/ops';
import { dirLocal, nearestBone, norm, sub, toLocal, toWorld, dirWorld } from './creature/skeleton';
import type { Doc, Growth, GrowthKind, Stroke, Tool, V3 } from './creature/types';
import type { Mode } from './creature/gait';

const TABS = { bones: 'Кости', body: 'Тело', face: 'Лицо', sculpt: 'Лепка', growth: 'Отростки', skin: 'Кожа', hair: 'Волосы', cloth: 'Одежда' } as const;
type Tab = keyof typeof TABS;
const HINT: Partial<Record<Tab, string>> = {
  bones: 'Щёлкни по телу или суставу, чтобы выбрать кость. Тяни кружок: меняются длина и направление.',
  sculpt: 'Води по телу левой кнопкой. Мимо тела вращается камера.',
  growth: 'Нажми на тело и проведи линию наружу: вырастет отросток. Просто щелчок сделает короткий.',
};
const TOOLS: [Tool, string][] = [['grab', 'Тянуть'], ['draw', 'Нарастить'], ['carve', 'Вдавить'], ['inflate', 'Надуть'], ['smooth', 'Сгладить'], ['flatten', 'Сплющить'], ['pinch', 'Заострить'], ['scar', 'Шрам']];
const SKINS = ['#f0c8ab', '#dba27f', '#c98f6b', '#a86f4c', '#7d4e34', '#54331f', '#7c8a63', '#6f87a0', '#a4453c', '#8d7fa3'];

const store = new Store(preset(0));
let tab: Tab = 'body', tool: Tool = 'grab', mirror = true, radius = 0.05, power = 0.5, paintColor = '#8a2f24', sel = 'uarmL', gsel: string | null = null, mode: Mode = 'idle', kind: GrowthKind = 'horn';
const small = matchMedia('(max-width: 820px)').matches, FULL = small ? 1.35 : 1, FAST = small ? 2.4 : 1.9;
const editing = () => tab === 'bones' || tab === 'sculpt' || tab === 'growth' || ((tab === 'skin' || tab === 'hair') && brushOn);
let brushOn = false;

// ---------- разметка ----------
const canvas = h('canvas'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), hint = h('div', { class: 'hint' }), panel = h('section', { class: 'panel', 'aria-label': 'Настройки' }), rail = h('nav', { class: 'rail', 'aria-label': 'Разделы' });
const nameIn = h('input', { 'aria-label': 'Имя персонажа', value: store.doc.name, onchange: () => { store.doc.name = nameIn.value; store.commit(); } });
const undoB = h('button', { onclick: () => step(false), title: 'Ctrl+Z' }, 'Отменить'), redoB = h('button', { onclick: () => step(true), title: 'Ctrl+Y' }, 'Вернуть');
const modes = h('div', { class: 'seg', role: 'group', 'aria-label': 'Движение' }), file = h('input', { type: 'file', accept: '.json', hidden: true, onchange: open });
const presetSel = h('select', { 'aria-label': 'Заготовка', onchange: () => { const i = +presetSel.value; presetSel.value = ''; replace(preset(i)); } }, h('option', { value: '' }, 'Заготовка…'), ...PRESETS.map((p, i) => h('option', { value: String(i) }, p.name)));
const stage = h('main', { class: 'stage' }, canvas, hint, h('div', { class: 'cams' }, h('button', { onclick: () => view.frame('body') }, 'Всё тело'), h('button', { onclick: () => view.frame('face') }, 'Лицо')));
stage.insertBefore(svg, hint);
document.getElementById('app')!.append(
  h('header', { class: 'top' }, nameIn, presetSel, h('button', { onclick: () => { const d = clone(store.doc); randomize(d); replace(d); } }, 'Случайный'), h('div', { class: 'gap' }), modes, h('div', { class: 'gap' }), undoB, redoB,
    h('button', { onclick: () => download((store.doc.name || 'существо') + '.json', JSON.stringify(store.doc)) }, 'Сохранить'), h('button', { onclick: () => file.click() }, 'Открыть'), h('button', { onclick: () => download((store.doc.name || 'существо') + '.png', view.shot(), 'image/png') }, 'Снимок'), file),
  rail, panel, stage);

const view = new View(canvas);
new ResizeObserver(() => view.resize(stage.clientWidth, stage.clientHeight)).observe(stage);
view.resize(stage.clientWidth || 800, stage.clientHeight || 600);

// ---------- пересборка ----------
let want = 0;
const rebuild = (q: number) => { want = want ? Math.min(want, q) : q; };
const flush = () => { if (want) { const q = want; want = 0; view.build(store.doc, q); } };
const done = () => { store.commit(); rebuild(FULL); bar(); };
const doneLight = () => { store.commit(); bar(); };
function replace(d: Doc) { const n = store.doc; store.doc = d; if (n !== d) { sel = 'pelvis'; gsel = null; } nameIn.value = d.name; done(); render(); }
function step(fwd: boolean) { if (fwd ? store.redo() : store.undo()) { nameIn.value = store.doc.name; if (!byId(store.doc, sel)) sel = 'pelvis'; if (!store.doc.growths.some((g) => g.id === gsel)) gsel = null; rebuild(FULL); bar(); render(); } }
async function open() { const f = file.files?.[0]; file.value = ''; if (!f) return; try { replace(fix(JSON.parse(await f.text()))); } catch { hint.textContent = 'Не получилось открыть: это не файл существа из мастерской.'; } }
function bar() { undoB.disabled = !store.canUndo; redoB.disabled = !store.canRedo; }
function setMode(m: Mode) { mode = m; drawModes(); }
function drawModes() { const e = editing(); view.mode = e ? 'pose' : mode; modes.replaceChildren(...(['pose', 'idle', 'walk'] as Mode[]).map((m) => h('button', { class: view.mode === m ? 'on' : '', onclick: () => { if (editing()) { brushOn = false; if (['bones', 'sculpt', 'growth'].includes(tab)) tab = 'body'; render(); } setMode(m); } }, { pose: 'Замер', idle: 'Дышит', walk: 'Идёт' }[m]))); }

// ---------- панель ----------
const group = (gs: [string, Slider[]][], obj: Record<string, number>, light = false) => gs.flatMap(([t, l]) => [h('h2', {}, t), ...l.map((s) => slider(s, obj[s.key], (v) => { obj[s.key] = v; if (light) view.paint(store.doc); else rebuild(FAST); }, light ? doneLight : done))]);
const color = (key: string, label: string, shape = false) => h('label', { class: 'color' }, h('input', { type: 'color', value: store.doc.colors[key], oninput: (e: any) => { store.doc.colors[key] = e.target.value; shape ? rebuild(FAST) : view.paint(store.doc); }, onchange: done }), label);
const mirrorBox = () => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: mirror, onchange: (e: any) => { mirror = e.target.checked; render(); } }), 'Зеркально на обе стороны');
const brushRows = () => [slider({ key: '', label: 'Размер кисти', min: 0.008, max: 0.2, def: 0.05, unit: 'см' }, radius, (v) => (radius = v), () => {}), slider({ key: '', label: 'Сила', min: 0.05, max: 1, def: 0.5 }, power, (v) => (power = v), () => {})];
const btn = (t: string, f: () => void, on = false, dis = false) => h('button', { class: on ? 'on' : '', onclick: f, disabled: dis }, t);

function render() {
  const d = store.doc;
  rail.replaceChildren(...(Object.keys(TABS) as Tab[]).map((k) => h('button', { class: k === tab ? 'on' : '', 'aria-current': String(k === tab), onclick: () => { const was = tab; tab = k; brushOn = false; if (k === 'face' && was !== 'face') view.frame('face'); else if (was === 'face' && k !== 'sculpt' && k !== 'skin' && k !== 'hair') view.frame('body'); render(); panel.scrollTop = 0; } }, TABS[k])));
  hint.textContent = HINT[tab] ?? (brushOn ? 'Води кистью по телу. Мимо тела вращается камера.' : 'Тяни мышкой, чтобы вращать. Колёсико приближает.');
  const out: Node[] = [];
  if (tab === 'bones') out.push(...bonesPanel(d));
  if (tab === 'body') out.push(...group(BODY, d.body));
  if (tab === 'face') out.push(...group(FACE, d.face), color('eye', 'Цвет глаз', true));
  if (tab === 'sculpt') out.push(h('div', { class: 'grid2' }, ...TOOLS.map(([t, n]) => btn(n, () => { tool = t; render(); }, tool === t))), ...brushRows(), mirrorBox(),
    h('p', { class: 'keys' }, h('b', {}, 'Shift'), ' сглаживает, ', h('b', {}, 'Ctrl'), ' делает наоборот: вместо наращивания вдавливает. ', h('b', {}, '[ ]'), ' меняют размер.'),
    h('p', {}, 'Сначала настрой габариты, потом лепи: мазки привязаны к костям и переедут вместе с телом, но мелочи могут немного сместиться.'),
    btn('Убрать всю лепку', () => { d.strokes = d.strokes.filter((s) => ['paint', 'hairAdd', 'hairDel'].includes(s.tool)); done(); render(); }, false, !d.strokes.length));
  if (tab === 'growth') out.push(...growthPanel(d));
  if (tab === 'skin') out.push(h('h2', {}, 'Тон'), h('div', { class: 'sw' }, ...SKINS.map((c) => h('button', { style: `background:${c}`, 'aria-label': 'Тон ' + c, onclick: () => { d.colors.skin = c; done(); render(); } }))), color('skin', 'Свой цвет', true), ...group([['Поверхность', SKIN]], d.skin, true),
    h('h2', {}, 'Раскраска'), h('div', { class: 'grid2' }, btn(brushOn ? 'Кисть включена' : 'Красить кистью', () => { brushOn = !brushOn; tool = 'paint'; render(); }, brushOn), btn('Стереть краску', () => { d.strokes = d.strokes.filter((s) => s.tool !== 'paint'); done(); render(); })),
    h('label', { class: 'color' }, h('input', { type: 'color', value: paintColor, oninput: (e: any) => (paintColor = e.target.value) }), 'Цвет кисти: татуировки, пятна, боевая раскраска'), ...(brushOn ? [...brushRows(), mirrorBox()] : []));
  if (tab === 'hair') out.push(color('hair', 'Волосы, брови, борода'), color('fur', 'Волосы на теле и шерсть'), h('h2', {}, 'Кисть'), h('div', { class: 'grid2' }, ...([['hairAdd', 'Растить'], ['hairDel', 'Брить']] as const).map(([t, n]) => btn(n, () => { brushOn = !(brushOn && tool === t); tool = t; render(); }, brushOn && tool === t))), ...(brushOn ? [...brushRows(), mirrorBox()] : []), ...group(HAIR, d.hair));
  if (tab === 'cloth') out.push(h('p', {}, 'Базовый костюм растёт от самого тела, поэтому сидит на любой фигуре. Наборы одежды добавим позже.'), color('cloth', 'Цвет ткани'), ...group([['Крой', CLOTH]], d.cloth), h('h2', {}, 'Протезы'), h('p', {}, 'Сделать конечность протезом можно в разделе «Кости».'), color('metal', 'Металл'), color('mana', 'Свечение маны'));
  panel.replaceChildren(...out); drawModes(); bar(); overlay();
}

function bonesPanel(d: Doc): Node[] {
  const b = byId(d, sel) ?? d.bones[0], ids = pair(d, b.id, mirror), each = (f: (x: typeof b) => void) => ids.forEach((i) => f(byId(d, i)!));
  const s = (label: string, get: number, min: number, max: number, set: (v: number) => void, unit = 'см') => slider({ key: '', label, min, max, def: get, unit }, get, (v) => { set(v); rebuild(FAST); }, done);
  const r0 = Math.max(...b.r), fixed = ['pelvis', 'spine', 'chest'].includes(b.tag), limb = !fixed && b.tag !== 'neck' && b.tag !== 'head';
  const turn = (axis: 0 | 2, a: number) => { each((x) => { const c = Math.cos(a), q = Math.sin(a) * (axis === 2 && x.side < 0 ? -1 : 1), v = x.dir, t: V3 = axis === 0 ? [v[0], v[1] * c - v[2] * q, v[1] * q + v[2] * c] : [v[0] * c - v[1] * q, v[0] * q + v[1] * c, v[2]]; rotateBone(d, x.id, v, t); }); done(); };
  return [
    h('h2', {}, b.name), mirrorBox(),
    s('Длина', b.len, 0.01, Math.max(0.6, b.len * 1.5), (v) => each((x) => (x.len = v))),
    s('Толщина', r0, 0.004, Math.max(0.12, r0 * 2), (v) => { const k = v / Math.max(...b.r); each((x) => (x.r = [x.r[0] * k, x.r[1] * k, x.r[2] * k])); }),
    s('Ширина', b.w, 0.4, 2.2, (v) => each((x) => (x.w = v)), ''), s('Глубина', b.d, 0.4, 2.2, (v) => each((x) => (x.d = v)), ''),
    h('div', { class: 'grid2' }, btn('Вперёд', () => turn(0, -0.12), false, !b.parent), btn('Назад', () => turn(0, 0.12), false, !b.parent), btn('Наружу', () => turn(2, 0.12), false, !b.parent), btn('Внутрь', () => turn(2, -0.12), false, !b.parent)),
    h('div', { class: 'grid2' },
      btn('Убрать', () => { const p = b.parent!; removeBone(d, b.id, mirror); sel = p; done(); render(); }, false, fixed || (b.tag === 'head' || b.tag === 'neck') && d.bones.filter((x) => x.tag === 'head').length < 2),
      btn('Копия', () => { sel = duplicate(d, b.id, mirror); done(); render(); }, false, fixed),
      btn('Добавить кость', () => { sel = addBone(d, b.id, mirror); done(); render(); }),
      btn(b.metal ? 'Снова живая' : 'Протез', () => { const on = !b.metal, set = (id: string) => { const x = byId(d, id)!; x.metal = on; d.bones.filter((c) => c.parent === id).forEach((c) => set(c.id)); }; ids.forEach(set); done(); render(); }, false, !limb)),
    h('h2', {}, 'Добавить целиком'),
    h('div', { class: 'grid2' },
      btn('Пара рук', () => { const c = d.bones.filter((x) => x.tag === 'clav' && x.side > 0).pop(); if (c) { const k = d.bones.filter((x) => x.tag === 'clav' && x.side > 0).length; sel = copyLimb(d, c.id, true, (n) => { n.at = Math.max(0, n.at - 0.42 / k); }); done(); render(); } }, false, !d.bones.some((x) => x.tag === 'clav' && x.side > 0)),
      btn('Пара ног', () => { const c = d.bones.find((x) => x.tag === 'thigh' && x.side > 0); if (c) { const k = d.bones.filter((x) => x.tag === 'thigh' && x.side > 0).length; sel = copyLimb(d, c.id, true, (n) => { n.off[2] -= 0.17 * k; }); done(); render(); } }, false, !d.bones.some((x) => x.tag === 'thigh' && x.side > 0)),
      btn('Хвост', () => { sel = addTail(d); done(); render(); }), btn('Голова', () => { sel = addHead(d); done(); render(); })),
    btn('Вернуть обычный скелет', () => { restoreLimbs(d); sel = 'pelvis'; done(); render(); }),
  ];
}

const KINDS: [GrowthKind, string, Partial<Growth>][] = [['horn', 'Рог', { r: 0.018, sharp: 0.85, rings: 0.5, color: '#4a4038' }], ['spike', 'Шип', { r: 0.013, sharp: 1, rings: 0, color: '#5b5148' }], ['tentacle', 'Щупальце', { r: 0.02, sharp: 0.7, rings: 0.15, color: '#7a3f4a' }], ['crystal', 'Кристалл', { r: 0.014, sharp: 1, rings: 0, color: '#2fd0bd' }]];
function growthPanel(d: Doc): Node[] {
  const g = d.growths.find((x) => x.id === gsel), both = () => d.growths.filter((x) => x.id === gsel || (mirror && g?.mirror === x.id));
  const upd = () => view.buildGrowths(d), s = (key: 'len' | 'r' | 'sharp' | 'bend' | 'twist' | 'rings', label: string, min: number, max: number, unit?: string) => slider({ key, label, min, max, def: key === 'len' ? 1 : 0, unit }, g![key], (v) => { both().forEach((x) => (x[key] = v * (key === 'twist' && x.id !== gsel ? -1 : 1))); upd(); }, doneLight);
  return [
    h('h2', {}, 'Что растить'), h('div', { class: 'grid2' }, ...KINDS.map(([k, n]) => btn(n, () => { kind = k; render(); }, kind === k))), mirrorBox(),
    ...(g ? [h('h2', {}, 'Выбранный: ' + KINDS.find((k) => k[0] === g.kind)![1].toLowerCase()), s('len', 'Длина', 0.2, 4), s('r', 'Толщина', 0.003, 0.08, 'см'), s('sharp', 'Острота', 0, 1), s('bend', 'Изгиб', -1, 1), s('twist', 'Закрутка', -1, 1), s('rings', 'Кольца', 0, 1),
      h('label', { class: 'color' }, h('input', { type: 'color', value: g.color, oninput: (e: any) => { both().forEach((x) => (x.color = e.target.value)); upd(); }, onchange: doneLight }), 'Цвет'),
      h('div', { class: 'grid2' }, btn('Убрать', () => { const z = new Set(both().map((x) => x.id)); d.growths = d.growths.filter((x) => !z.has(x.id)); gsel = null; upd(); doneLight(); render(); }), btn('Снять выбор', () => { gsel = null; render(); }))]
      : [h('p', {}, 'Щёлкни по готовому отростку, чтобы изменить его.')]),
    h('p', {}, `Отростков: ${d.growths.length}`),
  ];
}

// ---------- мышь и касания ----------
type Drag = { t: 'bone'; id: string; joint: V3; moved: boolean } | { t: 'brush'; st: Stroke; mst: Stroke | null; last: V3; n: V3; x: number; y: number; use: Tool } | { t: 'grow'; p: V3; n: V3; bone: number; path: V3[]; px: string };
let drag: Drag | null = null, down: { x: number; y: number } | null = null;

const brushes = () => tab === 'sculpt' || brushOn;
function jointAt(x: number, y: number): string | null { let best: string | null = null, bd = 13; for (const R of view.body.rest) { const s = view.screen(R.b), k = Math.hypot(s.x - x, s.y - y) - (R.id === sel ? 5 : 0); if (k < bd) { bd = k; best = R.id; } } return best; }
function hover(e: PointerEvent) { if (!brushes() || e.pointerType === 'touch') { view.brush(null); return; } const { o, d } = view.ray(e.clientX, e.clientY), k = view.body.pick(o, d); view.brush(k?.p ?? null, radius); }

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || drag || !e.isPrimary) return;
  flush(); down = { x: e.clientX, y: e.clientY };
  const { o, d } = view.ray(e.clientX, e.clientY);
  if (tab === 'bones') { const j = jointAt(e.clientX, e.clientY); if (j) { sel = j; const R = view.body.rest[view.body.bone.get(j)!]; drag = { t: 'bone', id: j, joint: R.b, moved: false }; render(); } }
  else if (brushes()) {
    const k = view.body.pick(o, d); if (!k) return;
    let use = tool; if (tab === 'sculpt') { if (e.shiftKey) use = 'smooth'; else if (e.ctrlKey || e.metaKey) use = tool === 'carve' ? 'draw' : tool === 'draw' ? 'carve' : tool; }
    const mk = (): Stroke => ({ tool: use, stamps: [], ...(use === 'paint' ? { color: paintColor } : {}) });
    drag = { t: 'brush', st: mk(), mst: mirror ? mk() : null, last: k.p, n: k.n, x: e.clientX, y: e.clientY, use }; if (use !== 'grab') stampAt(k.p, k.n);
  } else if (tab === 'growth') { if (!hitGrowth(e)) { const k = view.body.pick(o, d); if (k) drag = { t: 'grow', p: k.p, n: k.n, bone: nearestBone(view.body.rest, k.p), path: [], px: `${e.offsetX},${e.offsetY}` }; } else down = null; }
  if (drag) { view.controls.enabled = false; canvas.setPointerCapture(e.pointerId); }
}, true);
function hitGrowth(e: PointerEvent) { const { r } = view.ray(e.clientX, e.clientY), b = view.ray(e.clientX, e.clientY), hit = r.intersectObjects(view.growths.map((g) => g.mesh), false)[0], sk = view.body.pick(b.o, b.d); if (!hit || (sk && sk.dist < hit.distance - 0.01)) return false; gsel = hit.object.userData.growth; render(); return true; }

function stampAt(p: V3, n: V3, v?: V3) {
  const D = drag as Extract<Drag, { t: 'brush' }>, B = view.body, H = store.doc.body.height / 1.75, a = B.makeStamp(p, n, radius, power, v);
  D.st.stamps.push(a); B.apply(D.st, D.st.stamps.length - 1, D.st.stamps.length);
  if (D.mst) { const m = B.mirrorStamp(a), mid = Math.abs(p[0]) < radius * H * 0.25; if (m && !(mid && D.use !== 'grab')) { D.mst.stamps.push(m); B.apply(D.mst, D.mst.stamps.length - 1, D.mst.stamps.length); } }
  view.touched(D.use === 'paint' ? 'color' : D.use === 'hairAdd' || D.use === 'hairDel' ? 'hair' : 'shape'); if (D.use === 'scar') view.touched('hair');
}
canvas.addEventListener('pointermove', (e) => {
  if (!e.isPrimary) return; if (!drag) { hover(e); return; }
  if (drag.t === 'bone') {
    const R = view.body.rest[view.body.bone.get(drag.id)!]; if (!drag.moved && down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 4) return; drag.moved = true;
    const to = view.onPlane(e.clientX, e.clientY, drag.joint), v = sub(to, R.a), L = Math.max(0.012, Math.hypot(...v)), d = store.doc, b = byId(d, drag.id)!; drag.joint = to;
    const k = L / R.len, keep = !b.parent; for (const id of pair(d, drag.id, mirror)) { const x = byId(d, id)!; x.len = Math.min(1.6, x.len * k); if (!keep) rotateBone(d, id, id === drag.id ? R.Y : mirrorVec(R.Y), id === drag.id ? v : mirrorVec(v)); }
    view.build(d, FAST);
  } else if (drag.t === 'brush') {
    if (drag.use === 'grab') { const to = view.onPlane(e.clientX, e.clientY, drag.last), v = sub(to, drag.last); if (Math.hypot(...v) < 1e-5) return; stampAt(drag.last, drag.n, [v[0] * power * 1.4, v[1] * power * 1.4, v[2] * power * 1.4]); drag.last = to; view.brush(to, radius); return; }
    const gap = radius * 0.25, D = Math.hypot(e.clientX - drag.x, e.clientY - drag.y), steps = Math.min(12, Math.max(1, Math.ceil(D / 6)));
    for (let i = 1; i <= steps; i++) { const { o, d } = view.ray(drag.x + (e.clientX - drag.x) * i / steps, drag.y + (e.clientY - drag.y) * i / steps), k = view.body.pick(o, d); if (!k || Math.hypot(...sub(k.p, drag.last)) < gap) continue; stampAt(k.p, k.n); drag.last = k.p; view.brush(k.p, radius); }
    drag.x = e.clientX; drag.y = e.clientY;
  } else { const p = view.onPlane(e.clientX, e.clientY, drag.p), l = drag.path[drag.path.length - 1] ?? drag.p; if (Math.hypot(...sub(p, l)) > 0.012) { drag.path.push(p); drag.px += ` ${e.offsetX},${e.offsetY}`; overlay(); } }
}, true);
const up = (e: PointerEvent) => {
  if (!e.isPrimary) return; view.controls.enabled = true; const D = drag, d = store.doc; drag = null;
  if (D?.t === 'bone' && D.moved) { done(); render(); }
  else if (D?.t === 'brush') { if (D.st.stamps.length) { d.strokes.push(D.st); if (D.mst?.stamps.length) d.strokes.push(D.mst); if (D.use === 'hairAdd' || D.use === 'hairDel' || D.use === 'scar') view.refreshFur(); store.commit(); if (d.growths.length && !brushOn) view.buildGrowths(d); bar(); } }
  else if (D?.t === 'grow') {
    const R = view.body.rest[D.bone], H = d.body.height / 1.75, ln = 0.12; let pts = D.path.map((p) => sub(p, D.p)); if (!pts.length) pts = [[D.n[0] * ln / 2, D.n[1] * ln / 2, D.n[2] * ln / 2], [D.n[0] * ln, D.n[1] * ln, D.n[2] * ln]];
    if (pts.length > 10) { const s = pts; pts = Array.from({ length: 9 }, (_, i) => s[Math.round((i + 1) / 9 * (s.length - 1))]); }
    const n = norm([D.n[0] + 0.001, D.n[1], D.n[2]]), g = growth(R.id, toLocal(R, D.p), dirLocal(R, n), pts.map((p) => dirLocal(R, [p[0] / H, p[1] / H, p[2] / H])), { kind, ...KINDS.find((k) => k[0] === kind)![2] });
    d.growths.push(g);
    if (mirror && Math.abs(D.p[0]) > 0.012) { const m = view.body.bone.get(byId(d, R.id)?.mirror ?? R.id); if (m !== undefined) { const M = view.body.rest[m], q = growth(M.id, toLocal(M, mirrorVec(toWorld(R, g.p))), dirLocal(M, mirrorVec(dirWorld(R, g.n))), g.path.map((p) => dirLocal(M, mirrorVec(dirWorld(R, p)))), { ...g, id: undefined as any }); q.id = g.id + 'm'; q.b = M.id; q.p = toLocal(M, mirrorVec(toWorld(R, g.p))); q.n = dirLocal(M, mirrorVec(dirWorld(R, g.n))); q.path = g.path.map((p) => dirLocal(M, mirrorVec(dirWorld(R, p)))); q.mirror = g.id; g.mirror = q.id; d.growths.push(q); } }
    gsel = g.id; view.buildGrowths(d); doneLight(); render();
  } else if (!D && down && tab === 'bones' && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) { const { o, d: dir } = view.ray(e.clientX, e.clientY), k = view.body.pick(o, dir); if (k) { sel = view.body.rest[k.bone].id; render(); } }
  down = null;
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', () => view.brush(null));

addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).matches('input:not([type=range]), select')) return; const c = e.ctrlKey || e.metaKey;
  if (c && e.code === 'KeyZ') { e.preventDefault(); step(e.shiftKey); } else if (c && e.code === 'KeyY') { e.preventDefault(); step(true); }
  else if (e.code === 'BracketLeft' || e.code === 'BracketRight') { radius = Math.min(0.2, Math.max(0.008, radius * (e.code === 'BracketLeft' ? 0.85 : 1.18))); if (brushes()) render(); }
});

// ---------- метки костей поверх сцены ----------
function overlay() {
  if (tab === 'growth' && drag?.t === 'grow') { svg.innerHTML = `<polyline class="drawn" points="${drag.px}"/>`; return; }
  if (tab !== 'bones' || !view.body) { if (svg.childNodes.length) svg.innerHTML = ''; return; }
  const b = canvas.getBoundingClientRect(), both = new Set(pair(store.doc, sel, mirror)); let a = '', j = '';
  for (const R of view.body.rest) { const p = view.screen(R.a), q = view.screen(R.b), s = both.has(R.id) ? ' sel' : ''; a += `<line class="bone${s}" x1="${(p.x - b.left).toFixed(1)}" y1="${(p.y - b.top).toFixed(1)}" x2="${(q.x - b.left).toFixed(1)}" y2="${(q.y - b.top).toFixed(1)}"/>`; j += `<circle class="joint${s}" cx="${(q.x - b.left).toFixed(1)}" cy="${(q.y - b.top).toFixed(1)}" r="${s ? 7 : R.tag === 'finger' ? 3 : 4.5}"/>`; }
  svg.innerHTML = a + j;
}

view.build(store.doc, FULL); render(); view.frame('body');
view.renderer.setAnimationLoop(() => { flush(); view.tick(); if (tab === 'bones') overlay(); });
if (import.meta.env.DEV) Object.assign(window, { lab: { view, store, preset, replace } });
