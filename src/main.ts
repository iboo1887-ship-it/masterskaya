import './style.css';
import { add, dot, hex, len, mul, norm, sub, uid, flip, random, lerp, type V3 } from './math';
import type { Doc, Hair, Muscle, SkinTool, Stroke, Zone } from './doc';
import { Scene, type Layer } from './scene';
import { Store, download, fix, fresh, load, old, save, clone } from './store';
import { FEET, HANDS, PARTS, addTail, anchor, copy, dirL, dirW, fingers, get, grow as sprout, pair, remove, scalePart, setFeet, setHands, toLocal, toWorld, turn } from './skeleton';
import { BUILDS, ZONES, base, baseMuscles, facts, mirrored, tuned } from './muscle';
import { coat, plant, type Coat } from './skin';
import { HAIRDOS } from './hairdo';
import { FACES, RACES, TYPES, build, chance, grow, makeHero, stock, enlist } from './auto';
import { MeshoptSimplifier } from 'meshoptimizer';
import { PALETTES, palette } from './art';
import { btn, color, h, slider, unit } from './ui';
import '@fontsource/forum/cyrillic-400.css';
import '@fontsource/forum/latin-400.css';
import { PARTS as SECTIONS, section, type Ctx, type Part } from './create';

type Step = 'bones' | 'muscles' | 'skin' | 'hair' | 'eyes' | 'style';
type BoneTool = 'len' | 'turn' | 'thick'; type MusTool = 'add' | 'edit'; type HairTool = 'plant' | 'comb' | 'cut' | 'long' | 'dye' | 'shave';
const STEPS: [Step, string][] = [['bones', 'Кости'], ['muscles', 'Мышцы'], ['skin', 'Кожа'], ['hair', 'Волосы'], ['eyes', 'Глаза'], ['style', 'Стиль']];
const SKIN_T: [SkinTool, string][] = [['skin', 'Нарастить'], ['skinDel', 'Снять'], ['draw', 'Утолстить'], ['carve', 'Вдавить'], ['smooth', 'Сгладить'], ['pinch', 'Заострить'], ['grab', 'Тянуть'], ['spike', 'Шип'], ['scar', 'Шрам'], ['paint', 'Красить'], ['glow', 'Светящийся узор']];
const HAIR_T: [HairTool, string][] = [['plant', 'Сажать'], ['comb', 'Расчёсывать'], ['cut', 'Стричь'], ['long', 'Отращивать'], ['dye', 'Красить'], ['shave', 'Сбрить']];
const HINTS: Record<string, string> = {
  len: 'Потяни <b>кружок на суставе</b>, чтобы удлинить кость. Щелчок выбирает кость.', turn: 'Потяни <b>кружок на суставе</b>, чтобы повернуть кость вместе со всем, что на ней.', thick: 'Веди кость <b>вверх</b>, чтобы стала толще, <b>вниз</b>, чтобы тоньше.',
  add: 'Нажми на кость и <b>веди к другой кости</b>: вырастет мышца. Каждая линия это один пучок волокон.', edit: 'Щёлкни по мышце. <b>Жёлтые точки</b> переставляют крепления, <b>белая</b> выгибает середину.',
  skin: 'Води по телу: кожа нарастает под кистью. Едва заметный контур показывает, где её ещё нет.', skinDel: 'Снимает кожу и открывает то, что под ней.', draw: 'Наращивает мягкие ткани: нос, губы, жир, складки.', carve: 'Вдавливает кожу.', smooth: 'Разглаживает неровности.', pinch: 'Собирает кожу в острый край.', grab: 'Захватывает и тянет, как глину.', paint: 'Красит кожу: пятна, губы, татуировки.',
  glow: 'Рисует маной по коже: линии светятся цветом палитры. <b>Ctrl</b> стирает.', style: 'Выбери палитру. Она меняет свет, тени, фон и цвет магии сразу у всего существа.',
  spike: 'Щелчок вытягивает шип или рог. Веди, и вырастет ряд. Потом его можно <b>тянуть, гнуть и сглаживать</b>.', scar: 'Веди, как лезвием: бороздка с приподнятыми краями.',
  plant: 'Сажает корни в кожу. Задержи кисть, чтобы стало гуще.', comb: 'Веди в ту сторону, куда должны лежать волосы.', cut: 'Укорачивает волосы под кистью.', long: 'Удлиняет волосы под кистью.', dye: 'Красит волосы под кистью.', shave: 'Убирает волосы вместе с корнями.', eyes: 'Глаза встают в глазницы черепа и следят за курсором.',
};
/** Новое существо сразу с полным набором мышц: лишнее убирают, нужное добавляют. */
const begin = () => { const d = fresh(); baseMuscles(d); return d; };
const faceted = await MeshoptSimplifier.ready.then(() => true, () => false); const saved = await load(), outdated = old.yes && !!saved, firstRun = !saved || (outdated && saved.hero.race < 0); if (saved && firstRun) await save(clone(saved), 'before'); const before = await load('before'), store = new Store(saved ?? begin());
let step: Step = 'bones', bt: BoneTool = 'len', mt: MusTool = 'edit', kt: SkinTool = 'skin', ht: HairTool = 'plant', mirror = true, sel = 'uarmL', msel: string | null = null, radius = 0.045, power = 0.5, see = 1, skinOld = true;
let other = 0.009, paint = '#8f3b34', horn = '#4a3d32', spikeH = 3, det = 0.55, sync = true, zone: Zone | 'all' = 'all', next = base(), hs = { dens: 0.45, len: 0.04, w: 0.00012, curl: 0.15, color: '#3b2517', lift: 0.45 };
const on: Record<Layer, boolean> = { bones: true, muscles: true, skin: true, hair: true };

// ---------- разметка ----------
const cv = h('canvas'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'over');
const steps = h('div', { class: 'steps', role: 'group', 'aria-label': 'Слои' }), tools = h('div', { class: 'tools', role: 'group', 'aria-label': 'Инструменты' }), panel = h('section', { class: 'panel', 'aria-label': 'Свойства' }), hint = h('div', { class: 'hint' });
const nm = h('input', { value: store.doc.name, 'aria-label': 'Имя существа', onchange: () => { store.doc.name = nm.value; store.commit(); } }), ub = btn('↶', () => back(false), false, false, 'Отменить, Ctrl+Z'), rb = btn('↷', () => back(true), false, false, 'Вернуть, Ctrl+Y');
const file = h('input', { type: 'file', accept: '.json', hidden: true, onchange: async () => { const f = file.files?.[0]; file.value = ''; if (f) try { replace(fix(JSON.parse(await f.text()))); } catch { hint.textContent = 'Этот файл не открылся: он не из мастерской или из старой версии.'; } } });
const start: HTMLSelectElement = h('select', { 'aria-label': 'Быстрый старт', title: 'Собрать существо целиком', onchange: () => { const [k, i] = start.value.split(':'); start.value = ''; race(+i, k === 'bare'); } }, h('option', { value: '' }, 'Собрать за меня…'), ...([['bare', 'Кости и мышцы, кожу сделаю сам'], ['full', 'Готовое целиком']] as const).map(([k, t]) => h('optgroup', { label: t }, ...RACES.map((x, i) => h('option', { value: `${k}:${i}` }, x.name)))));
const rail = h('nav', { class: 'rail', 'aria-label': 'Разделы героя' }), modes = h('div', { class: 'steps modes', role: 'group', 'aria-label': 'Режим' }), lot = btn('Случайный герой', async () => { await busy('Бросаю кости…'); await finish(chance(tall)); });
const gameB = btn('Как в игре', () => { view.game = !view.game; gameB.className = view.game ? 'on' : ''; if (view.game && !view.skin) { view.buildSkin(D()); skinOld = false; } else if (view.skin) view.buildHair(D()); view.facet(); marks(); draw(); if (view.game) { view.frame('all'); hint.innerHTML = view.skin && view.skin.covered() > 0.5 ? `Таким существо будет в игре: <b>${Math.round(view.tris).toLocaleString('ru')}</b> треугольников.` : 'В игре существо ходит в коже. Сначала натяни её в разделе <b>«Кожа»</b>.'; } }, false, false, 'Показать облегчённую модель');
document.getElementById('app')!.append(cv, svg, h('header', { class: 'top' }, modes, nm, start, lot, h('div', { class: 'gap' }), steps, h('div', { class: 'gap' }), ub, rb, btn('Сохранить', () => give((store.doc.name || 'существо') + '.json', JSON.stringify(store.doc, (_, v) => (typeof v === 'number' ? +v.toPrecision(5) : v)))), btn('Открыть', () => file.click()), btn('Снимок', () => give((store.doc.name || 'существо') + '.png', view.shot())), file),
  tools, rail, panel, hint, h('div', { class: 'dolly' }, btn('Всё тело', () => view.close('full')), btn('По пояс', () => view.close('bust')), btn('Лицо', () => view.close('head'))), h('div', { class: 'cams' }, btn('Всё тело', () => view.frame('all')), btn('Ближе к выбранному', () => { const m = store.doc.muscles.find((x) => x.id === msel); view.frame(step === 'muscles' && m ? m.b.b : step === 'eyes' ? 'head' : sel); }), gameB, before ? btn('Прошлое существо', () => replace(clone(before))) : '', btn('Начать заново', () => { replace(begin()); hint.innerHTML = 'Скелет с мышцами. Прошлое существо вернёт <b>Ctrl+Z</b> или стрелка вверху.'; })));
const give = async (n: string, x: string) => { if (!(await download(n, x))) { wait.textContent = 'Файл не сохранился'; wait.hidden = false; setTimeout(() => (wait.hidden = true), 2500); } };
const wait = h('div', { class: 'wait', hidden: true, role: 'status' }); document.getElementById('app')!.append(wait);
const view = new Scene(cv); view.faceted = faceted; const fit = () => view.size(innerWidth, innerHeight); addEventListener('resize', () => { fit(); if (ready0) setMode(mode); }); fit(); let ready0 = false; setTimeout(() => (ready0 = true), 4000);

// ---------- герой ----------
let mode: 'hero' | 'lab' = store.doc.hero.race >= 0 ? 'hero' : 'lab', part: Part = 'race'; const group0 = { face: 'Форма', gear: 'Голова' };
const ctx: Ctx = {
  d: () => store.doc, redraw: () => draw(), height: () => view.height(), group: group0, look: () => { view.look2(store.doc); view.style(store.doc); }, save: () => light(), eyes: () => view.buildEyes(store.doc), horns: () => view.buildHorns(store.doc),
  form: () => void (async () => { await busy('Леплю…'); store.commit(); rebuild(); draw(); ready(); })(),
  hair: () => void (async () => { await busy('Причёсываю…'); grow(store.doc, view.skin!); store.commit(); view.buildHair(store.doc); view.style(store.doc); draw(); ready(); })(),
  hero: (r, t) => void remake(r, t),
};
/** Новое тело, а лицо, причёска, цвета и одежда остаются, если раса та же. */
async function remake(r: number, t: number, dress = false) { await busy(RACES[r].name + '…'); const o = store.doc, d = makeHero(r, t, tall); if (o.hero.race === r) { const fem = d.face.fem, lim = TYPES[t].fem > 0.6; for (const k of ['face', 'marks', 'colors', 'look', 'horn', 'skin', 'eyes'] as const) Object.assign(d[k], o[k]); d.face.fem = fem; if (lim) { d.hero.beard = 0; d.marks.stubble = 0; } d.pal = o.pal; if (TYPES[o.hero.type].fem > 0.6 === lim) { d.hero.hair = o.hero.hair; d.hair = { ...o.hair }; if (!lim) d.hero.beard = o.hero.beard; } d.hero.horns = o.hero.horns; d.hero.tusks = o.hero.tusks; d.hero.face = o.hero.face; if (!dress) { d.hero.wear = o.hero.wear; d.hero.pose = o.hero.pose; } d.gear = { ...o.gear }; if (o.name !== RACES[r].name) d.name = o.name; } if (o.hero.race !== r && o.hero.race >= 0 && !dress && !stock(o)) { d.hero.wear = o.hero.wear || d.hero.wear; d.gear = { ...o.gear, shoes: d.gear.shoes ?? (o.hero.race === 10 ? 0 : o.gear.shoes) }; for (const k of ['coat', 'lining', 'pants', 'boot', 'trim', 'hat', 'mask', 'cape', 'capeL']) d.colors[k] = o.colors[k]; d.hero.job = o.hero.job; } if (o.hero.race === r) d.hero.job = o.hero.job; await finish(d); }
async function finish(d: Doc) { store.doc = d; view.build(d); view.buildSkin(d); grow(d, view.skin!, true); view.buildHair(d); skinOld = false; nm.value = d.name; for (const k in on) on[k as Layer] = true; msel = null; unit.k = d.size; store.commit(); view.style(d); marks(); draw(); view.close(part === 'race' || part === 'body' || part === 'job' || part === 'wear' || part === 'gear' || part === 'arms' || part === 'light' ? 'full' : 'head'); ready(); }
const NEAR: Record<Part, 'full' | 'bust' | 'head' | 'eyes'> = { race: 'full', body: 'full', face: 'head', hair: 'head', eyes: 'eyes', skin: 'head', marks: 'head', horns: 'bust', wear: 'full', gear: 'full', arms: 'full', job: 'full', light: 'bust' };
function setMode(m: 'hero' | 'lab') { mode = m; if (view.posing !== (m === 'hero')) { view.posing = m === 'hero'; skinOld = true; } document.body.classList.toggle('hero', m === 'hero'); const small = innerWidth < 821; view.offset(m === 'hero' && !small ? -210 : 0, m === 'hero' && small ? Math.round(innerHeight * 0.2) : 0); if (m === 'hero') { view.brush(null); if (D().hero.race < 0) { void finish(makeHero(0, 0, tall)); return; } step = 'skin'; kt = 'skin'; see = 1; for (const k in on) on[k as Layer] = true; if (!view.skin || skinOld) rebuild(); view.close(NEAR[part]); } else { if (skinOld) rebuild(); go('skin'); view.frame('all'); } marks(); draw(); }

// ---------- состояние ----------
const D = () => store.doc, needSkin = () => step === 'skin' || step === 'hair' || D().strokes.length > 0;
const idle = () => new Promise((ok) => setTimeout(ok, 30));
/** Собирает расу: скелет и мышцы, затем кожу, затем волосы. */
async function race(i: number, bare = false, type = 0) { await busy(RACES[i].name); const d = makeHero(i, type, tall); store.doc = d;
  if (bare) { d.strokes = []; d.hairs = []; d.face.on = 0; d.cloth.on = 0; d.hero.horns = d.hero.tusks = 0; view.build(d); } else { view.build(d); view.buildSkin(d); grow(d, view.skin!, true); }
  sel = 'pelvis'; msel = null; nm.value = d.name; for (const k in on) on[k as Layer] = true; step = bare ? 'muscles' : 'skin'; mt = 'edit'; kt = 'skin'; store.commit(); if (bare) rebuild(); else { view.buildHair(d); view.style(d); skinOld = false; marks(); } draw(); view.frame('all'); ready(); }
const tall = (x: Doc) => { view.build(x); return view.height(); };
/** Пока тяжёлое собирается, видно, что программа занята. */
const busy = async (t: string) => { wait.textContent = t; wait.hidden = false; await idle(); }, ready = () => { wait.hidden = true; };
function rebuild(skin = true) { unit.k = D().size; view.build(D()); view.ruler(D().size, step === 'bones' && Math.abs(view.height() * D().size / 1.75 - 1) > 0.04); if (skin) { if (needSkin()) { view.buildSkin(D()); skinOld = false; } else { view.dropSkin(); skinOld = true; } } marks(); }
function done(skin = true) { store.commit(); if (skin) rebuild(); draw(); }
function light() { store.commit(); bar(); }
function replace(d: Doc) { store.doc = d; sel = 'pelvis'; msel = null; nm.value = d.name; store.commit(); rebuild(); draw(); }
function back(f: boolean) { if (!(f ? store.redo() : store.undo())) return; if (D().hero.race < 0 && mode === 'hero') { mode = 'lab'; document.body.classList.remove('hero'); view.offset(0, 0); } nm.value = D().name; if (!get(D(), sel)) sel = 'pelvis'; if (!D().muscles.some((m) => m.id === msel)) msel = null; rebuild(); draw(); }
function bar() { [ub.disabled, rb.disabled] = store.can.map((x) => !x); }
function marks() { const m = D().muscles.find((x) => x.id === msel); view.select(new Set(step === 'bones' ? pair(D(), sel, mirror) : []), new Set(step === 'muscles' && m ? [m.id, ...(mirror && m.mirror ? [m.mirror] : [])] : [])); const full = (view.game || (step !== 'bones' && step !== 'muscles' && !(step === 'skin' && kt === 'skinDel'))) && see > 0.99 && !!view.skin && !skinOld && view.skin.covered() > 0.97; for (const k in on) view.layer[k as Layer].visible = on[k as Layer] && !(full && (k === 'bones' || k === 'muscles')); view.wake(500, true); view.showGhost(mode === 'lab' && step === 'skin' && on.skin && !(view.skin && view.skin.covered() > 0.97)); view.see(see); view.ruler(D().size, step === 'bones' && Math.abs(view.height() * D().size / 1.75 - 1) > 0.04); }
function go(s: Step) { step = s; if (s === 'eyes' || s === 'style') on.skin = on.hair = true; if (s === 'skin' || s === 'hair') { on.skin = on.hair = true; if (s === 'hair') on.hair = true; if (!view.skin || skinOld) { view.buildSkin(D()); skinOld = false; } } if (s === 'bones' || s === 'muscles') on.skin = on.hair = !view.skin || view.skin.covered() < 0.97; if (s === 'bones') on.bones = true; if (s === 'muscles') { on.muscles = on.bones = true; } if (s === 'eyes') view.frame('head'); view.brush(null); marks(); draw(); }

// ---------- панели ----------
const EYE = (o: boolean) => { const b = h('span'); b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>${o ? '' : '<path d="M4 20 20 4"/>'}</svg>`; return b; };
function draw() {
  modes.replaceChildren(btn('Герой', () => setMode('hero'), mode === 'hero'), btn('Мастерская', () => setMode('lab'), mode === 'lab'));
  if (mode === 'hero') { rail.replaceChildren(...SECTIONS.map(([k, t]) => h('button', { class: k === part ? 'on' : '', 'aria-current': String(k === part), onclick: () => { part = k; draw(); panel.scrollTop = 0; view.close(NEAR[k]); } }, t))); const y = panel.scrollTop; panel.replaceChildren(...section(part, ctx)); panel.scrollTop = y; bar(); overlay(); return; }
  steps.replaceChildren(...STEPS.map(([k, t], i) => h('div', {}, h('button', { class: k === step ? 'on' : '', 'aria-pressed': String(k === step), title: 'Клавиша ' + (i + 1), onclick: () => go(k) }, t), k !== 'eyes' && k !== 'style' && h('button', { class: 'eye' + (on[k as Layer] ? '' : ' off'), 'aria-label': (on[k as Layer] ? 'Скрыть: ' : 'Показать: ') + t.toLowerCase(), onclick: () => { on[k as Layer] = !on[k as Layer]; marks(); draw(); } }, EYE(on[k as Layer])))));
  const T: Node[] = [], d = D(), mir = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: mirror, onchange: (e: any) => { mirror = e.target.checked; marks(); draw(); } }), 'Зеркало');
  const set = <X extends string>(l: [X, string][], cur: X, f: (x: X) => void) => l.map(([k, t]) => btn(t, () => { f(k); draw(); }, k === cur));
  if (step === 'bones') T.push(...set([['len', 'Длина'], ['turn', 'Поворот'], ['thick', 'Толщина']] as [BoneTool, string][], bt, (x) => (bt = x)));
  if (step === 'muscles') T.push(...set([['add', 'Новая мышца'], ['edit', 'Править']] as [MusTool, string][], mt, (x) => { mt = x; if (x === 'add') msel = null; marks(); }));
  if (step === 'muscles' && !d.muscles.length) { mt = 'add'; (T[0] as HTMLElement).className = 'on'; (T[1] as HTMLElement).className = ''; (T[1] as HTMLButtonElement).disabled = true; }
  if (step === 'skin') T.push(...set(SKIN_T, kt, (x) => { if ((x === 'glow') !== (kt === 'glow')) [radius, other] = [other, radius]; kt = x; })); if (step === 'hair') T.push(...set(HAIR_T, ht, (x) => (ht = x)));
  if (step !== 'eyes' && step !== 'style') T.push(h('hr'), mir); if (step === 'bones') T.push(h('label', { class: 'check', title: 'Меняешь один палец, меняются все на этой кисти или стопе' }, h('input', { type: 'checkbox', checked: sync, onchange: (e: any) => { sync = e.target.checked; draw(); } }), 'Пальцы вместе')); tools.style.display = step === 'eyes' || step === 'style' ? 'none' : ''; tools.replaceChildren(...T);
  hint.innerHTML = HINTS[{ bones: bt, muscles: mt, skin: kt, hair: ht, eyes: 'eyes', style: 'style' }[step]]; if (step === 'hair' && !d.strokes.some((s) => s.tool === 'skin')) hint.innerHTML = 'Волосы растут из кожи. Сначала нарасти её в разделе <b>«Кожа»</b>.';
  panel.replaceChildren(...{ bones: pBones, muscles: pMuscles, skin: pSkin, hair: pHair, eyes: pEyes, style: pStyle }[step](d)); bar(); overlay();
}
const brushUi = () => [slider('Размер кисти', radius, 0.006, 0.2, 'cm', (v) => (radius = v), undefined, 0.045, 2), slider('Сила', power, 0.05, 1, '%', (v) => (power = v), undefined, 0.5)];
/** Кости, которые меняются вместе с выбранной: пара с другой стороны и остальные пальцы. */
const group = (d: Doc, id: string) => [...new Set(pair(d, id, mirror).flatMap((x) => (sync ? fingers(d, x) : [x])))];
function pBones(d: Doc): Node[] {
  const b = get(d, sel) ?? d.bones[0], ids = group(d, b.id), live = () => { view.build(d); marks(); hideSkin(); }, core = ['pelvis', 'spine', 'chest'].includes(b.tag), last = (b.tag === 'neck' || b.tag === 'head') && d.bones.filter((x) => x.tag === 'head').length < 2;
  const rel = (k: 'len' | 'thick', v: number) => { const q = v / b[k]; ids.forEach((i) => (get(d, i)![k] *= q)); live(); }, T = view.height(), S0 = d.size, tall = T * d.size;
  const chips = (l: [string, string][], cur: string, f: (k: string) => void) => h('div', { class: 'chips' }, ...l.map(([k, t]) => btn(t, () => { f(k); if (!get(d, sel)) sel = 'pelvis'; if (d.muscles.some((m) => m.auto)) baseMuscles(d); msel = null; done(); }, k === cur)));
  return [h('h2', {}, 'Всё существо'), slider('Рост', tall / d.size, 0.2 / d.size, 30 / d.size, 'cm', (v) => { d.size = v * S0 / T; view.ruler(d.size, true); }, () => { unit.k = d.size; done(); }, 1.75 / d.size, 3, true),
    ...PARTS.map(([k, t]) => slider(t, d.parts[k] ?? 1, 0.3, 3, 'x', (v) => { scalePart(d, k, v); live(); }, done, 1, 1.6, true)),
    h('h2', {}, 'Какие кисти'), chips(HANDS, d.hand, (k) => setHands(d, k)), h('h2', {}, 'Какие стопы'), chips(FEET, d.foot, (k) => setFeet(d, k)),
    h('h2', {}, 'Кость: ' + b.name.toLowerCase()), slider('Длина', b.len, 0.005, Math.max(0.5, b.len * 2.5), 'cm', (v) => rel('len', v), done, b.len, 1.8, true), slider('Толщина', b.thick, 0.2, Math.max(3, b.thick * 2), 'x', (v) => rel('thick', v), done, 1, 1.4, true),
    h('div', { class: 'two' }, btn('Копия', () => { sel = copy(d, b.tag === 'head' ? b.parent! : b.id, mirror); if (d.muscles.some((m) => m.auto)) baseMuscles(d); done(); }, false, core), btn('Убрать', () => { const p = b.parent!; remove(d, b.id, mirror); sel = p; msel = null; done(); }, false, core || last)), h('div', { class: 'two' }, btn('Новая кость', () => { sel = sprout(d, b.id, mirror); done(); }), btn('Хвост', () => { sel = addTail(d); done(); })),
    h('p', {}, 'Число рядом с ползунком можно вписать руками, для костей без ограничений. Лишняя пара рук: «Ключица и лопатка» → «Копия».')];
}
function pMuscles(d: Doc): Node[] {
  const m = d.muscles.find((x) => x.id === msel), two = () => (m ? d.muscles.filter((x) => x.id === m.id || (mirror && x.id === m.mirror)) : []), t: any = m ?? next;
  const s = (k: 'r' | 'flat' | 'wa' | 'wb' | 'tendon' | 'peak' | 'dens' | 'twist', l: string, a: number, b: number, f: 'cm' | '%' | 'x', def: number, c = 1) => slider(l, t[k], a, b, f, (v) => { if (m) { two().forEach((x) => (x[k] = k === 'twist' && x.id !== m.id ? -v : v)); view.buildMuscles(d, new Set(two().map((x) => x.id))); marks(); hideSkin(); fact(); } else (next as any)[k] = v; }, m ? done : undefined, def, c);
  const dl = h('dl', { class: 'facts' }), fact = () => { const P = m && view.paths.get(m.id); if (!m || !P) return; const f = facts(tuned(m, d), P), z = d.size; f.length *= z; f.area *= z * z; f.force *= z * z; f.fibers *= z * z; const row = (a: string, b: string, bad = false) => [h('dt', {}, a), h('dd', { class: bad ? 'bad' : '' }, b)]; dl.replaceChildren(...row('Длина', (f.length * 100).toFixed(1) + ' см'), ...row('Сечение', f.area.toFixed(1) + ' см²'), ...row('Волокон, примерно', (f.fibers > 2e6 ? (f.fibers / 1e6).toFixed(1) + ' млн' : Math.round(f.fibers / 1000).toLocaleString('ru') + ' тыс.')), ...row('Тяга', f.force < 1000 ? Math.round(f.force) + ' Н' : (f.force / 1000).toFixed(1) + ' кН'), ...row('Запас сухожилия', f.safe < 1 ? 'порвётся' : '×' + f.safe.toFixed(1), f.safe < 1.5)); }; fact();
  const zs = d.zones, cur = zone === 'all' ? ZONES.map((x) => x[0]) : [zone], Z = zs[cur[0]] ?? { size: 1, dens: 1, ten: 1 }, zset = (k: 'size' | 'dens' | 'ten', v: number) => { for (const c of cur) zs[c] = { ...(zs[c] ?? { size: 1, dens: 1, ten: 1 }), [k]: v }; view.buildMuscles(d, new Set(d.muscles.filter((x) => x.zone && cur.includes(x.zone)).map((x) => x.id))); hideSkin(); show(); }, show = () => view.select(new Set(), new Set(d.muscles.filter((x) => zone !== 'all' && x.zone === zone).map((x) => x.id)));
  const body = [h('h2', {}, 'Мышцы целиком'), ...(d.muscles.some((x) => x.auto) ? [] : [h('p', {}, 'Поставит полный набор мышц на всё тело. Каждую потом можно править отдельно.')]), h('div', { class: 'chips' }, ...BUILDS.map(([t, a, b, c]) => btn(t, () => { build(d, a, b, c); d.off = []; baseMuscles(d); msel = null; mt = 'edit'; done(); }))),
    ...(d.muscles.some((x) => x.auto) || d.off?.length ? [h('h2', {}, 'Настроить часть тела'), h('div', { class: 'chips' }, btn('Всё тело', () => { zone = 'all'; draw(); show(); }, zone === 'all'), ...ZONES.map(([k, t]) => btn(t, () => { zone = k; msel = null; draw(); show(); }, zone === k))), slider('Объём', Z.size, 0.4, 2.5, 'x', (v) => zset('size', v), done, 1), slider('Плотность волокон', Z.dens, 0.5, 6, 'x', (v) => zset('dens', v), done, 1), slider('Прочность сухожилий', Z.ten, 0.3, 4, 'x', (v) => zset('ten', v), done, 1),
      (() => { const have = d.muscles.some((x) => zone === 'all' || x.zone === zone); return h('div', { class: 'two' }, btn(zone === 'all' ? 'Убрать все' : 'Убрать часть', () => { d.muscles = d.muscles.filter((x) => zone !== 'all' && x.zone !== zone); d.off = zone === 'all' ? ZONES.map((x) => x[0]) : [...(d.off ?? []), zone]; done(); }, false, !have), btn(zone === 'all' ? 'Вернуть все' : 'Вернуть часть', () => { if (zone === 'all') { d.off = []; baseMuscles(d); } else baseMuscles(d, zone); done(); }, false, zone !== 'all' && !d.off?.includes(zone) && have)); })()] : [])];
  if (!m && d.muscles.length && !d.strokes.length) body.push(h('h2', {}, 'Дальше: кожа'), h('div', { class: 'two' }, btn('Сразу на всё тело', () => wear(d)), btn('Вручную, кистью', () => { kt = 'skin'; go('skin'); })));
  return [...(m ? [] : body), ...(m ? [h('input', { class: 'name', value: m.name, 'aria-label': 'Название мышцы', onchange: (e: any) => { two().forEach((x) => (x.name = e.target.value)); light(); } }), dl] : [h('h2', {}, 'Новая мышца руками')]),
    s('r', 'Толщина', 0.003, 0.06, 'cm', 0.018, 1.5), s('dens', 'Плотность волокон', 0.5, 5, 'x', 1), s('flat', 'Плоская', 0, 1, '%', 0.15), s('tendon', 'Сухожилия', 0, 1, '%', 0.3), s('peak', 'Где толще', 0.2, 0.8, '%', 0.5), s('wa', 'Ширина начала', 0.002, 0.08, 'cm', 0.004, 1.5), s('wb', 'Ширина конца', 0.002, 0.08, 'cm', 0.004, 1.5), s('twist', 'Скрученность', -1, 1, '%', 0),
    color('Цвет мяса', t.color, (v) => { if (m) { two().forEach((x) => (x.color = v)); view.buildMuscles(d, new Set(two().map((x) => x.id))); marks(); } else next.color = v; }, m ? light : undefined),
    ...(m ? [h('div', { class: 'two' }, btn('Пучок рядом', () => { const R = view.rs[view.by.get(m.a.b)!], P = view.paths.get(m.id)!, i = 12, T = norm(sub(P.p[i + 1], P.p[i - 1])), S = norm([T[1] * P.n[i][2] - T[2] * P.n[i][1], T[2] * P.n[i][0] - T[0] * P.n[i][2], T[0] * P.n[i][1] - T[1] * P.n[i][0]]), c: Muscle = structuredClone(m); c.id = uid(); delete c.mirror; const k = m.r * 1.3; for (const e of [c.a, c.b]) { const Q = view.rs[view.by.get(e.b)!]; e.p = toLocal(Q, add(toWorld(Q, e.p), S, k * 0.45)); } c.bow = add(c.bow, dirL(R, S), k * 0.8); put(c); }), btn('Убрать', () => { const z = new Set(two().map((x) => x.id)); d.muscles = d.muscles.filter((x) => !z.has(x.id)); msel = null; done(); }))] : []),
    ...(d.muscles.length ? [h('h2', {}, 'Все мышцы'), h('div', { class: 'list' }, ...d.muscles.filter((x) => !(x.mirror && d.muscles.findIndex((y) => y.id === x.mirror) < d.muscles.indexOf(x) && d.muscles.some((y) => y.id === x.mirror))).map((x) => btn(x.name, () => { msel = x.id; mt = 'edit'; marks(); draw(); }, x.id === msel || x.mirror === msel)))] : [])];
}
/** Кожа одной кнопкой: всё тело, лицо, глаза и базовый костюм. */
function wear(d: Doc) { d.strokes.push({ tool: 'all', stamps: [] }); d.cloth.on = 1; d.face.on = 1; d.eyes.on = 1; step = 'skin'; on.skin = true; done(); }
const SKINS = ['#f0c8ab', '#dba27f', '#c98f6b', '#a86f4c', '#7d4e34', '#54331f', '#7c8a63', '#6f87a0', '#a4453c', '#8d7fa3'];
function pSkin(d: Doc): Node[] {
  const s = (k: string, l: string) => slider(l, d.skin[k], 0, 1, '%', (v) => { d.skin[k] = v; view.look2(d); }, light, 0), tone = (c: string) => { d.colors.skin = c; done(); };
  const fc = (o: Record<string, number>, k: string, l: string, a = 0) => slider(l, o[k], a, 1, '%', (v) => (o[k] = v), done, 0.5), sculpt = !['skin', 'skinDel', 'smooth', 'grab'].includes(kt);
  return [...(!view.skin || view.skin.covered() < 0.97 ? [h('h2', {}, 'Натянуть кожу'), btn('Сразу на всё тело', () => wear(d), true), h('p', { class: 'after' }, 'Или сам: выбери «Нарастить» и води кистью по мышцам.')] : []), h('h2', {}, 'Кисть'), ...brushUi(), ...(sculpt ? [slider('Детализация', det, 0, 1, '%', (v) => (det = v), undefined, 0.55)] : []), ...(kt === 'spike' ? [slider('Высота шипа', spikeH, 0.5, 12, 'x', (v) => (spikeH = v), undefined, 3, 1.5), color('Цвет рога', horn, (v) => (horn = v))] : []), ...(kt === 'paint' ? [color('Цвет краски', paint, (v) => (paint = v))] : []),
    h('h2', {}, 'По частям'), ...(d.cloth.on ? [] : [btn('Надеть базовый костюм', () => { d.cloth.on = 1; done(); })]), btn(d.face.on ? 'Убрать готовое лицо' : 'Сделать нос, губы и уши', () => { d.face.on = d.face.on ? 0 : 1; done(); }),
    ...(d.face.on ? [fc(d.face, 'nose', 'Нос'), fc(d.face, 'noseW', 'Ширина носа'), fc(d.face, 'lips', 'Губы'), fc(d.face, 'ears', 'Уши'), fc(d.face, 'point', 'Острые уши')] : []), ...(d.cloth.on ? [h('h2', {}, 'Базовый костюм'), color('Ткань', d.colors.cloth, (v) => { d.colors.cloth = v; view.look2(d); }, light), fc(d.cloth, 'sleeve', 'Рукава'), fc(d.cloth, 'leg', 'Штанины', 0.1)] : []), h('h2', {}, 'Какая кожа'), h('div', { class: 'sw' }, ...SKINS.map((c) => h('button', { style: `background:${c}`, class: d.colors.skin === c ? 'on' : '', 'aria-label': 'Тон ' + c, onclick: () => tone(c) }))), color('Свой тон', d.colors.skin, () => {}, undefined), slider('Толщина кожи и жира', d.skin.thick, 0.0015, 0.03, 'mm', (v) => (d.skin.thick = v), done, 0.0045, 1.6), s('pores', 'Поры'), s('gloss', 'Влажный блеск'), s('veins', 'Вены'), s('wrinkles', 'Морщины'), s('freckles', 'Веснушки'), s('scales', 'Чешуя'), h('h2', {}, 'Посмотреть сквозь кожу'), slider('Видимость кожи', see, 0.1, 1, '%', (v) => { see = v; view.see(v); }, undefined, 1), h('p', {}, `Покрыто кожей: ${view.skin ? Math.round(view.skin.covered() * 100) : 0}%`)].map((e) => { if (e instanceof HTMLLabelElement && e.textContent === 'Свой тон') e.firstElementChild!.addEventListener('change', (v: any) => tone(v.target.value)); return e; });
}
function pHair(d: Doc): Node[] {
  const w = (k: 'fall' | 'shine', l: string) => slider(l, d.hair[k], 0, 1, '%', (v) => { d.hair[k] = v; view.look2(d); }, light, 0.5);
  return [h('h2', {}, 'Кисть'), ...brushUi(), h('h2', {}, 'Посадить сразу'), h('div', { class: 'chips' }, ...([['scalp', 'Причёска'], ['brows', 'Брови'], ['beard', 'Борода'], ['mane', 'Грива'], ['arms', 'На руках'], ['legs', 'На ногах'], ['fur', 'Шерсть везде']] as [Coat, string][]).map(([k, t]) => btn(t, () => { const n = coat(view.skin!, k, hs, rnd); if (!n.length) { hint.innerHTML = 'Здесь пока нет кожи. Сначала нарасти её в разделе <b>«Кожа»</b>.'; return; } d.hairs.push(...n); store.commit(); view.buildHair(d); view.wake(); draw(); })), btn('Сбрить всё', () => { d.hairs = []; store.commit(); view.buildHair(d); view.wake(); draw(); }, false, !d.hairs.length)), h('p', {}, 'Возьмёт длину, цвет и завиток из настроек ниже.'), h('h2', {}, 'Какой волос сажать'), slider('Длина', hs.len, 0.002, 0.7, 'cm', (v) => (hs.len = v), undefined, 0.04, 2.6), slider('Толщина', hs.w, 0.00005, 0.0012, 'mm', (v) => (hs.w = v), undefined, 0.00012, 2), slider('Густота', hs.dens, 0.05, 1, '%', (v) => (hs.dens = v), undefined, 0.45), slider('Завиток', hs.curl, 0, 1, '%', (v) => (hs.curl = v), undefined, 0.15), slider('Торчит', hs.lift, 0, 1, '%', (v) => (hs.lift = v), undefined, 0.45), color('Цвет', hs.color, (v) => (hs.color = v)), h('h2', {}, 'Все волосы'), w('fall', 'Тяжесть'), w('shine', 'Блеск'), h('p', {}, `Посажено: ${d.hairs.length.toLocaleString('ru')}`)];
}
function pEyes(d: Doc): Node[] {
  const e = d.eyes, s = (k: string, l: string, a: number, b: number, def: number) => slider(l, e[k], a, b, '%', (v) => { e[k] = v; view.buildEyes(d); }, done, def);
  return [h('h2', {}, 'Глаза'), btn(e.on ? 'Убрать глаза' : 'Вставить глаза', () => { e.on = e.on ? 0 : 1; done(); }, !e.on), ...(e.on ? [h('p', {}), color('Радужка', d.colors.eye, (v) => { d.colors.eye = v; view.buildEyes(d); }, light), s('size', 'Размер', 0.7, 1.35, 1), s('slit', 'Вертикальный зрачок', 0, 1, 0), s('glow', 'Свечение', 0, 1, 0), s('tilt', 'Наклон разреза', -1, 1, 0)] : [h('p', {}), h('p', {}, 'Если кожа на лице уже есть, под глаза в ней сам появится разрез.')])];
}

function pStyle(d: Doc): Node[] {
  const L = d.look, art = L.art > 0.5, p = palette(d.pal), heavy = () => { store.commit(); rebuild(); draw(); }, s = (k: string, l: string, def: number, f: () => void = () => view.style(d), end = light) => slider(l, L[k], 0, 1, '%', (v) => { L[k] = v; f(); }, end, def);
  const mode = h('div', { class: 'two' }, btn('Рисунок', () => { L.art = 1; heavy(); }, art), btn('Реализм', () => { L.art = 0; heavy(); }, !art)); if (!art) return [h('h2', {}, 'Вид'), mode, h('p', {}, 'Поры, влажная кожа и отдельные волосы. Тяжелее для компьютера.')];
  const sw = (x: typeof p) => h('button', { class: 'pal' + (x.id === d.pal ? ' on' : ''), 'aria-pressed': String(x.id === d.pal), onclick: () => { d.pal = x.id; d.colors.a = d.colors.b = ''; store.commit(); view.style(d); draw(); } }, h('i', { style: `background:linear-gradient(${x.sky.join()})` }, h('b', { style: `background:${x.a}` }), h('b', { style: `background:${x.b}` })), x.name);
  return [h('h2', {}, 'Вид'), mode, h('h2', {}, 'Палитра'), h('div', { class: 'pals' }, ...PALETTES.map(sw)), color('Главный свет', d.colors.a || p.a, (v) => { d.colors.a = v; view.style(d); }, light), color('Второй свет', d.colors.b || p.b, (v) => { d.colors.b = v; view.style(d); }, light),
    h('h2', {}, 'Рисунок'), s('facet', 'Гладкий или гранёный', 0.35, () => view.facet()), s('line', 'Контур', 0.5, () => { view.style(d); view.facet(); }, heavy), s('glow', 'Свечение', 0.6), s('hair', 'Мана в волосах', 0.7), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: L.sparks > 0.5, onchange: (e: any) => { L.sparks = e.target.checked ? 1 : 0; view.style(d); light(); } }), 'Искры в воздухе'),
    h('h2', {}, 'Изменён маной'), h('div', { class: 'chips' }, ...['Целый', 'Половина лица', 'Половина тела'].map((t, i) => btn(t, () => { L.half = i; if (i && !L.cracks) L.cracks = 0.5; store.commit(); view.style(d); draw(); }, Math.round(L.half) === i))), ...(L.half > 0.5 ? [color('Цвет изменённой половины', d.colors.half, (v) => { d.colors.half = v; view.style(d); }, light)] : []), s('cracks', 'Светящиеся трещины', 0)];
}

// ---------- мышь, перо, касания ----------
type Drag = { t: 'bone'; id: string; p: V3; go: boolean; y: number; k: number } | { t: 'new'; m: Muscle; q: Muscle | null } | { t: 'end'; which: 'a' | 'b' | 'mid'; p: V3 } | { t: 'skin'; use: SkinTool; a: Stroke; b: Stroke | null; p: V3; n: V3; x: number; y: number } | { t: 'hair'; p: V3; n: V3; x: number; y: number; ch: boolean };
let drag: Drag | null = null, down: { x: number; y: number } | null = null, timer = 0; const rnd = random(Date.now() % 1e6 + 1);
const hideSkin = () => { if (view.skin && !skinOld) { skinOld = true; view.layer.skin.visible = view.layer.hair.visible = false; } };
const M = () => D().muscles.find((m) => m.id === msel);
const near = (x: number, y: number, p: V3, r: number) => { const s = view.screen(p); return Math.hypot(s.x - x, s.y - y) < r; };
function joint(x: number, y: number) { let b: string | null = null, m = 14; for (const R of view.rs) { const s = view.screen(R.b), d = Math.hypot(s.x - x, s.y - y) - (R.id === sel ? 6 : 0); if (d < m) { m = d; b = R.id; } } return b; }
/** Точка на кости под курсором. Мимо кости берётся ближайшая на экране. */
function onBone(x: number, y: number, max = 60): { id: string; p: V3 } | null {
  const k = view.hit(x, y, 'bones'); if (k) return { id: k.id, p: k.p }; let b: { id: string; p: V3 } | null = null, m = max; for (const R of view.rs) for (let i = 0; i <= 6; i++) { const p = lerp(R.a, R.b, i / 6), s = view.screen(p), d = Math.hypot(s.x - x, s.y - y); if (d < m) { m = d; b = { id: R.id, p }; } } return b;
}
const at = (id: string, p: V3) => anchor(view.rs[view.by.get(id)!], p);
function put(m: Muscle) { const d = D(), q = mirror ? mirrored(m, d, view.rs, view.by) : null; if (q) m.mirror = q.id; m.name = m.name === 'Мышца' ? 'Мышца ' + (d.muscles.filter((x) => /^Мышца \d/.test(x.name) && !x.mirror?.length).length + Math.ceil(d.muscles.length / 2) + 1) : m.name; if (q) q.name = m.name; d.muscles.push(m, ...(q ? [q] : [])); msel = m.id; done(); }
function twin(m: Muscle) { const o = m.mirror && mirror ? D().muscles.find((x) => x.id === m.mirror) : null; if (!o) return [m.id]; const q = mirrored(m, D(), view.rs, view.by); if (q) { o.a = q.a; o.b = q.b; o.bow = q.bow; } return [m.id, o.id]; }

cv.addEventListener('pointerdown', (e) => {
  if (mode === 'hero' || e.button !== 0 || drag || !e.isPrimary) return; const x = e.clientX, y = e.clientY; down = { x, y };
  if (step === 'bones') { let j = bt === 'thick' ? view.hit(x, y, 'bones')?.id ?? null : joint(x, y); if (j) { sel = j; const R = view.rs[view.by.get(j)!]; drag = { t: 'bone', id: j, p: R.b, go: false, y, k: get(D(), j)!.thick }; marks(); draw(); } }
  else if (step === 'muscles') {
    const m = M(), P = m && view.paths.get(m.id);
    if (mt === 'edit' && m && P) for (const [w, p] of [['mid', P.p[12]], ['a', P.p[0]], ['b', P.p[24]]] as ['a' | 'b' | 'mid', V3][]) if (near(x, y, p, 14)) { drag = { t: 'end', which: w, p }; break; }
    if (!drag && mt === 'add') { const k = view.hit(x, y, 'bones'); if (k) { const s = at(k.id, k.p); drag = { t: 'new', m: { ...structuredClone(next), id: 'new', a: s, b: { ...s, p: [...s.p] } }, q: null }; } }
  } else if (step === 'skin' && view.skin) { const { o, d } = view.ray(x, y), k = view.skin.pick(o, d); if (k) { let use = kt; erase = e.ctrlKey || e.metaKey; if (e.shiftKey && !['skin', 'skinDel', 'paint', 'glow'].includes(kt)) use = 'smooth'; if (e.ctrlKey || e.metaKey) use = ({ skin: 'skinDel', skinDel: 'skin', draw: 'carve', carve: 'draw' } as any)[kt] ?? kt; const mk = (): Stroke => ({ tool: use, stamps: [], ...(['skin', 'skinDel', 'smooth', 'grab'].includes(use) ? {} : { det }), ...(use === 'paint' ? { color: paint } : use === 'spike' ? { color: horn } : {}) }); drag = { t: 'skin', use, a: mk(), b: mirror ? mk() : null, p: k.p, n: k.n, x, y }; if (use !== 'grab') dab(k.p, k.n); } }
  else if (step === 'hair' && view.skin) { const { o, d } = view.ray(x, y), k = view.skin.pick(o, d, false); if (k) { drag = { t: 'hair', p: k.p, n: k.n, x, y, ch: false }; if (ht !== 'comb') { strand(k.p, k.n, [0, 0, 0]); clearInterval(timer); timer = window.setInterval(() => { if (drag?.t === 'hair') strand(drag.p, drag.n, [0, 0, 0]); }, 110); } } }
  if (drag) { view.ctl.enabled = false; cv.setPointerCapture(e.pointerId); }
}, true);

let erase = false;
function dab(p: V3, n: V3, v?: V3) {
  const g = drag as Extract<Drag, { t: 'skin' }>, s = view.skin!, a = s.stamp(p, n, radius, g.use === 'spike' ? spikeH : g.use === 'glow' && erase ? -power : power, v); g.a.stamps.push(a); s.apply(g.a, g.a.stamps.length - 1, g.a.stamps.length);
  if (g.b) { const m = s.flip(a); if (m && (g.use === 'grab' || g.use.startsWith('skin') || Math.abs(p[0]) > radius * (g.use === 'spike' ? 0.6 : 0.25))) { g.b.stamps.push(m); s.apply(g.b, g.b.stamps.length - 1, g.b.stamps.length); } }
  if (g.use === 'skin' || g.use === 'skinDel') view.touch('mask'); else if (g.use === 'paint') view.touch('color', 'lum'); else if (g.use === 'glow') view.touch('lum'); else if (g.use === 'spike' || g.use === 'scar') view.touch('position', 'normal', 'color'); else view.touch('position', 'normal');
}
function strand(p: V3, n: V3, mv: V3) {
  const g = drag as Extract<Drag, { t: 'hair' }>, d = D(), s = view.skin!, spots: [V3, V3, V3][] = [[p, n, mv]]; if (mirror && Math.abs(p[0]) > radius * 0.3) spots.push([flip(p), flip(n), flip(mv)]);
  for (const [c, m, v] of spots) {
    if (ht === 'plant') { const neu = plant(s, c, m, radius, hs, view.hairsNear(c, radius).map((i) => d.hairs[i]), rnd); if (neu.length) { d.hairs.push(...neu); g.ch = true; } continue; }
    const hit = view.hairsNear(c, radius); if (!hit.length) continue; g.ch = true;
    if (ht === 'shave') { const z = new Set(hit); d.hairs = d.hairs.filter((_, i) => !z.has(i)); view.buildHair(d); continue; }
    for (const i of hit) { const q = d.hairs[i], R = view.rs[view.by.get(q.b)!]; let w: Hair = q, dir: V3 | null = null;
      if (ht === 'comb') { let u = dirW(R, q.d); const L = len(v) || 1; u = norm(add(norm(u), v, (0.35 + power) / L * Math.min(1, L / 0.004))); const i2 = s.snap(toWorld(R, q.p)), nn = i2 >= 0 ? s.nrm(i2) : m, k = dot(u, nn); if (k < 0.16) u = norm(add(u, nn, 0.16 - k)); dir = u; w = { ...q, d: dirL(R, u) }; }
      if (ht === 'cut') w = { ...q, l: Math.max(0.0015, q.l * (1 - 0.12 * power)) }; if (ht === 'long') w = { ...q, l: Math.min(0.9, q.l * (1 + 0.1 * power) + 0.0004) }; if (ht === 'dye') w = { ...q, k: hs.color };
      d.hairs[i] = w; view.setHair(i, dir, w.l, hex(w.k)); }
  }
  if (ht === 'plant' && g.ch) view.buildHair(d);
}
cv.addEventListener('pointermove', (e) => {
  if (mode === 'hero' || !e.isPrimary) return; const x = e.clientX, y = e.clientY, d = D();
  if (!drag) { if ((step === 'skin' || step === 'hair') && view.skin && e.pointerType !== 'touch') { const { o, d: dd } = view.ray(x, y); view.brush(view.skin.pick(o, dd, step === 'skin')?.p ?? null, radius); } return; }
  if (drag.t === 'bone') {
    if (!drag.go && down && Math.hypot(x - down.x, y - down.y) < 4) return; drag.go = true; const R = view.rs[view.by.get(drag.id)!], id = drag.id, ids = pair(d, id, mirror), all = group(d, id); hideSkin();
    if (bt === 'thick') { const v = Math.max(0.1, drag.k * Math.exp((drag.y - y) / 160)) / get(d, id)!.thick; all.forEach((i) => (get(d, i)!.thick *= v)); }
    else { const to = view.plane(x, y, drag.p), v = sub(to, R.a); if (bt === 'len') { const s0 = view.screen(R.a), s1 = view.screen(R.b), L2 = (s1.x - s0.x) ** 2 + (s1.y - s0.y) ** 2, t = L2 > 400 ? ((x - s0.x) * (s1.x - s0.x) + (y - s0.y) * (s1.y - s0.y)) / L2 : dot(v, R.Y) / R.len; const l = Math.max(0.004, R.len * Math.max(0.05, t)) / R.len; all.forEach((i) => (get(d, i)!.len *= l)); } else if (get(d, drag.id)!.parent) { ids.forEach((i) => turn(d, i, i === id ? R.Y : flip(R.Y), i === id ? v : flip(v))); } drag.p = view.rs[view.by.get(drag.id)!].b; }
    view.build(d); marks(); overlay();
  } else if (drag.t === 'new') {
    const A = view.rs[view.by.get(drag.m.a.b)!], pa = toWorld(A, drag.m.a.p), k = onBone(x, y, 26), p = k?.p ?? view.plane(x, y, pa); drag.m.b = k ? at(k.id, k.p) : at(drag.m.a.b, p); if (len(sub(p, pa)) < 0.012) return;
    drag.q = mirror ? mirrored(drag.m, d, view.rs, view.by) : null; if (drag.q) drag.q.id = 'new2'; view.buildMuscles({ ...d, muscles: [...d.muscles, drag.m, ...(drag.q ? [drag.q] : [])] }, new Set(['new', 'new2'])); view.select(new Set(), new Set(['new', 'new2']));
  } else if (drag.t === 'end') {
    const m = M()!; if (drag.which === 'mid') { const p = view.plane(x, y, drag.p), R = view.rs[view.by.get(m.a.b)!]; m.bow = add(m.bow, dirL(R, sub(p, drag.p))); drag.p = p; } else { const k = onBone(x, y, 40); if (k) m[drag.which] = at(k.id, k.p); }
    view.buildMuscles(d, new Set(twin(m))); marks(); hideSkin(); overlay();
  } else if (drag.t === 'skin') {
    if (drag.use === 'grab') { const p = view.plane(x, y, drag.p), v = sub(p, drag.p); if (len(v) < 1e-5) return; dab(drag.p, drag.n, mul(v, 0.5 + power)); drag.p = p; view.brush(p, radius); return; }
    const n = Math.min(14, Math.max(1, Math.ceil(Math.hypot(x - drag.x, y - drag.y) / 6))); for (let i = 1; i <= n; i++) { const { o, d: dd } = view.ray(drag.x + (x - drag.x) * i / n, drag.y + (y - drag.y) * i / n), k = view.skin!.pick(o, dd); if (!k || len(sub(k.p, drag.p)) < radius * (drag.use === 'spike' ? 1.7 : 0.25)) continue; dab(k.p, k.n); drag.p = k.p; view.brush(k.p, radius); } drag.x = x; drag.y = y;
  } else { const { o, d: dd } = view.ray(x, y), k = view.skin!.pick(o, dd, false); if (!k) return; const v = sub(k.p, drag.p), L = len(v); if (L < Math.max(0.0015, ht === 'comb' ? 0 : radius * 0.3)) return; strand(k.p, k.n, v); drag.p = k.p; drag.n = k.n; view.brush(k.p, radius); }
}, true);
const up = (e: PointerEvent) => {
  if (mode === 'hero' || !e.isPrimary) return; view.ctl.enabled = true; clearInterval(timer); const g = drag, d = D(); drag = null; const still = down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5;
  if (g?.t === 'bone' && g.go) done(); else if (g?.t === 'end') done();
  else if (g?.t === 'new') { const pa = toWorld(view.rs[view.by.get(g.m.a.b)!], g.m.a.p), k = onBone(e.clientX, e.clientY, 60); if (k && len(sub(k.p, pa)) > 0.02) { const m: Muscle = { ...g.m, id: uid(), b: at(k.id, k.p) }; put(m); } else { view.buildMuscles(d, new Set()); if (still) { msel = null; const h2 = view.hit(e.clientX, e.clientY, 'muscles'); if (h2) { msel = h2.id; mt = 'edit'; } } else hint.innerHTML = 'Мышца не закрепилась: доведи линию <b>до другой кости</b>.'; marks(); if (still) draw(); } }
  else if (g?.t === 'skin') { if (g.a.stamps.length) { d.strokes.push(g.a, ...(g.b?.stamps.length ? [g.b] : [])); light(); if (d.hairs.length && !['paint', 'glow'].includes(g.use)) view.buildHair(d); } }
  else if (g?.t === 'hair') { if (g.ch) { light(); draw(); } }
  else if (still) { if (step === 'bones') { const k = view.hit(e.clientX, e.clientY, 'bones'); if (k) { sel = k.id; marks(); draw(); } } if (step === 'muscles') { const k = view.hit(e.clientX, e.clientY, 'muscles'); msel = k?.id ?? null; if (k) mt = 'edit'; marks(); draw(); } }
  down = null;
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { if (!drag) view.brush(null); });
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).matches('input:not([type=range]):not([type=checkbox])')) return; const c = e.ctrlKey || e.metaKey;
  if (c && e.code === 'KeyZ') { e.preventDefault(); back(e.shiftKey); } else if (c && e.code === 'KeyY') { e.preventDefault(); back(true); } else if (mode === 'hero') return; else if (!c && /^Digit[1-6]$/.test(e.code)) go(STEPS[+e.code[5] - 1][0]);
  else if (e.code === 'BracketLeft' || e.code === 'BracketRight') { radius = Math.min(0.2, Math.max(0.006, radius * (e.code === 'BracketLeft' ? 0.85 : 1.18))); draw(); } else if (e.code === 'Delete' && step === 'muscles' && M()) { const m = M()!, z = new Set([m.id, mirror ? m.mirror : '']); D().muscles = D().muscles.filter((x) => !z.has(x.id)); msel = null; done(); }
});

// ---------- метки поверх сцены ----------
function overlay() {
  let s = ''; if (mode === 'hero') { if (svg.innerHTML) svg.innerHTML = ''; return; } const f = (p: V3) => { const q = view.screen(p); return [q.x.toFixed(1), q.y.toFixed(1)]; };
  if (step === 'bones') { const S = new Set(pair(D(), sel, mirror)); let j = ''; for (const R of view.rs) { const a = f(R.a), b = f(R.b), c = S.has(R.id) ? ' sel' : ''; s += `<line class="bn${c}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`; if (bt !== 'thick') j += `<circle class="jt${c}" cx="${b[0]}" cy="${b[1]}" r="${c ? 7 : ['finger', 'tip', 'toe'].includes(R.tag) ? 3 : 5}"/>`; } s += j; }
  if (step === 'muscles' && mt === 'edit') { const P = msel && view.paths.get(msel); if (P) { s += `<polyline class="ln" points="${P.p.map((p) => f(p).join()).join(' ')}"/>`; for (const [i, c] of [[0, ''], [24, ''], [12, ' mid']] as [number, string][]) { const p = f(P.p[i]); s += `<circle class="hd${c}" cx="${p[0]}" cy="${p[1]}" r="7"/>`; } } }
  if (svg.innerHTML !== s) svg.innerHTML = s;
}
if (mode === 'hero' && !store.doc.bones.length) store.doc = begin(); view.wake(); view.tick(); await busy('Собираю героя…'); view.posing = mode === 'hero' || firstRun; if (firstRun) { mode = 'hero'; await finish(makeHero(0, 0, tall)); } else if (outdated) await remake(store.doc.hero.race, store.doc.hero.type, true); else rebuild(); setMode(mode); ready(); view.gl.setAnimationLoop(() => { if (view.tick() && (step === 'bones' || step === 'muscles')) overlay(); });
if (import.meta.env.DEV) Object.assign(window, { lab: { FACES, enlist, DOS: HAIRDOS, hairNow: async () => { const d = store.doc; d.hair.fall = HAIRDOS[d.hero.hair].fall; grow(d, view.skin!); view.buildHair(d); view.style(d); }, ctx, setMode, setPart: (p: Part) => { part = p; draw(); view.close(NEAR[p]); }, finish, makeHero, tall, view, store, fresh, replace, go, draw, rebuild, race } });
