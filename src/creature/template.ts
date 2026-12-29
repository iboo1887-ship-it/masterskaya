import type { Bone, Doc, Tag, V3 } from './types';

export interface Slider { key: string; label: string; min: number; max: number; def: number; pct?: boolean; unit?: string }
const s = (key: string, label: string, def = 1, min = 0.6, max = 1.5): Slider => ({ key, label, min, max, def });
const p = (key: string, label: string, def: number): Slider => ({ key, label, min: 0, max: 1, def });

export const BODY: [string, Slider[]][] = [
  ['Общее', [
    { key: 'height', label: 'Рост', min: 1.0, max: 2.8, def: 1.75, unit: 'м' },
    p('weight', 'Вес', 0.35), p('muscle', 'Мышцы', 0.4),
    { key: 'age', label: 'Возраст', min: 20, max: 90, def: 30, unit: 'лет' },
    p('stoop', 'Сутулость', 0.1),
  ]],
  ['Торс', [
    s('torsoLen', 'Длина торса'), s('shoulders', 'Ширина плеч', 1, 0.6, 1.8), s('ribs', 'Грудная клетка'),
    s('depth', 'Толщина корпуса'), s('waist', 'Талия'), s('hips', 'Ширина таза'),
    p('belly', 'Живот', 0.15), p('bust', 'Объём груди', 0), p('glutes', 'Ягодицы', 0.4),
  ]],
  ['Части тела', [
    s('headSize', 'Размер головы'), s('neckLen', 'Длина шеи', 1, 0.3, 3), s('neckR', 'Толщина шеи'),
    s('armLen', 'Длина рук'), s('armR', 'Толщина рук'), s('handSize', 'Кисти', 1, 0.6, 2),
    s('legLen', 'Длина ног', 1, 0.5, 1.6), s('legR', 'Толщина ног'), s('footSize', 'Стопы', 1, 0.6, 2),
  ]],
];

export const FACE: [string, Slider[]][] = [
  ['Череп', [
    s('skullW', 'Ширина черепа', 1, 0.75, 1.35), s('skullH', 'Высота черепа', 1, 0.75, 1.5),
    s('skullL', 'Затылок', 1, 0.75, 1.6), s('forehead', 'Лоб', 1, 0.7, 1.4), s('brow', 'Надбровные дуги', 1, 0.3, 2.4),
    s('faceLen', 'Длина лица', 1, 0.8, 1.3),
  ]],
  ['Челюсть и щёки', [
    s('cheekbones', 'Скулы', 1, 0.4, 1.9), s('cheeks', 'Щёки', 1, 0.75, 1.35), s('jawW', 'Ширина челюсти', 1, 0.7, 1.5),
    s('jawF', 'Выступ челюсти', 1, 0.6, 1.8), s('chin', 'Подбородок', 1, 0.5, 1.9),
  ]],
  ['Нос', [
    s('noseL', 'Длина носа', 1, 0.6, 1.6), s('noseW', 'Ширина носа', 1, 0.5, 1.9),
    s('noseF', 'Выступ носа', 1, 0.3, 2), s('noseB', 'Переносица', 1, 0.4, 1.8), { ...s('noseT', 'Кончик вверх', 0, -1, 1) },
  ]],
  ['Глаза', [
    s('eyeS', 'Размер глаз', 1, 0.6, 1.6), s('eyeX', 'Расстояние', 1, 0.75, 1.35), { ...s('eyeY', 'Высота', 0, -1, 1) },
    p('lid', 'Прищур', 0.28), { ...s('eyeT', 'Наклон', 0, -1, 1) }, p('slit', 'Вертикальный зрачок', 0), p('eyeGlow', 'Свечение', 0),
  ]],
  ['Рот и уши', [
    s('mouthW', 'Ширина рта', 1, 0.6, 1.6), s('lips', 'Губы', 1, 0.4, 2),
    s('earS', 'Размер ушей', 1, 0.4, 2), p('earP', 'Острые уши', 0), p('adam', 'Кадык', 0.2),
  ]],
  ['Живость', [p('asym', 'Асимметрия', 0.2)]],
];

export const SKIN: Slider[] = [
  p('blush', 'Румянец', 0.35), p('freckles', 'Веснушки', 0), p('moles', 'Родинки', 0.15), p('pores', 'Поры и рельеф', 0.4),
  p('wrinkles', 'Морщины', 0.1), p('veins', 'Вены', 0), p('scales', 'Чешуя', 0), p('gloss', 'Блеск', 0.3), p('dirt', 'Грязь', 0),
];
export const HAIR: [string, Slider[]][] = [
  ['Голова', [p('head', 'Густота', 0.9), { key: 'headLen', label: 'Длина', min: 0.003, max: 0.6, def: 0.03, unit: 'см' }, p('curl', 'Волнистость', 0.25), p('line', 'Залысины', 0), p('brows', 'Брови', 0.7)]],
  ['Борода', [p('beard', 'Густота', 0), { key: 'beardLen', label: 'Длина', min: 0.002, max: 0.1, def: 0.01, unit: 'см' }]],
  ['Тело', [
    p('body', 'Волосатость: от гладкой кожи до шерсти', 0.08),
    { key: 'bodyLen', label: 'Длина', min: 0.002, max: 0.07, def: 0.007, unit: 'см' },
    p('chestH', 'Грудь и живот', 0.5), p('backH', 'Спина', 0.2), p('armsH', 'Руки', 0.5), p('legsH', 'Ноги', 0.6),
    p('faceFur', 'Шерсть на лице', 0),
  ]],
  ['Волос', [p('thick', 'Толщина волоса', 0.4), p('fall', 'Насколько свисает', 0.5)]],
];
export const CLOTH: Slider[] = [
  { key: 'sleeve', label: 'Рукава', min: 0, max: 1, def: 0.12 },
  { key: 'leg', label: 'Штанины', min: 0.1, max: 1, def: 0.18 },
  p('collar', 'Ворот', 0.35),
];

const defs = (g: Slider[] | [string, Slider[]][]) => {
  const flat = (g as any[]).flatMap((x) => (Array.isArray(x) ? x[1] : [x])) as Slider[];
  return Object.fromEntries(flat.map((x) => [x.key, x.def]));
};

const norm = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

export function humanBones(): Bone[] {
  const out: Bone[] = [];
  const add = (id: string, name: string, parent: string | null, tag: Tag, len: number, dir: V3, r: V3, o: Partial<Bone> = {}) =>
    out.push({ id, name, parent, tag, side: 0, at: 1, off: [0, 0, 0], dir: norm(dir), ref: [0, 0, 1], len, r, w: 1, d: 1, ...o });
  add('pelvis', 'Таз', null, 'pelvis', 0.1, [0, 1, 0], [0.108, 0.112, 0.105], { w: 1.34, d: 0.92 });
  add('spine', 'Поясница', 'pelvis', 'spine', 0.15, [0, 1, 0.02], [0.105, 0.098, 0.108], { w: 1.24, d: 0.88 });
  add('chest', 'Грудная клетка', 'spine', 'chest', 0.235, [0, 1, -0.05], [0.112, 0.126, 0.086], { w: 1.24, d: 0.86 });
  add('neck', 'Шея', 'chest', 'neck', 0.105, [0, 1, 0.16], [0.055, 0.047, 0.046], { off: [0, -0.012, -0.008], w: 1, d: 1 });
  add('head', 'Голова', 'neck', 'head', 0.21, [0, 1, 0], [0.041, 0.045, 0.045]);
  for (const side of [1, -1]) {
    const S = side > 0 ? 'L' : 'R', n = side > 0 ? 'левая' : 'правая', nn = side > 0 ? 'левое' : 'правое';
    const m = (id: string) => ({ side, mirror: id + (side > 0 ? 'R' : 'L') });
    const arm: V3 = [0.4 * side, -0.916, 0.0], fa: V3 = [0.33 * side, -0.93, 0.14];
    add('thigh' + S, 'Бедро, ' + nn, 'pelvis', 'thigh', 0.425, [0.035 * side, -1, 0.0], [0.084, 0.071, 0.052], { ...m('thigh'), at: 0, off: [0.092 * side, -0.005, 0] });
    add('shin' + S, 'Голень, ' + n, 'thigh' + S, 'shin', 0.41, [0.01 * side, -1, -0.04], [0.053, 0.047, 0.033], m('shin'));
    add('foot' + S, 'Стопа, ' + n, 'shin' + S, 'foot', 0.135, [0.1 * side, -0.32, 1], [0.034, 0.033, 0.024], { ...m('foot'), ref: [0, 1, 0], w: 1.12, d: 1 });
    add('toe' + S, 'Носок, ' + nn.replace('ое', 'ый'), 'foot' + S, 'toe', 0.05, [0.06 * side, 0, 1], [0.024, 0.021, 0.016], { ...m('toe'), ref: [0, 1, 0], w: 1.75, d: 0.85 });
    add('clav' + S, 'Плечевой пояс, ' + nn.replace('ое', 'ый'), 'chest', 'clav', 0.135, [side, -0.04, -0.03], [0.05, 0.048, 0.05], { ...m('clav'), at: 0.86, off: [0.03 * side, 0, -0.008] });
    add('uarm' + S, 'Плечо, ' + nn, 'clav' + S, 'uarm', 0.285, arm, [0.049, 0.041, 0.035], m('uarm'));
    add('farm' + S, 'Предплечье, ' + nn, 'uarm' + S, 'farm', 0.25, fa, [0.036, 0.0355, 0.0235], m('farm'));
    add('hand' + S, 'Кисть, ' + n, 'farm' + S, 'hand', 0.085, fa, [0.024, 0.032, 0.029], { ...m('hand'), w: 0.55, d: 1.2 });
    const names = ['указательный', 'средний', 'безымянный', 'мизинец'];
    const lens = [0.043, 0.048, 0.044, 0.034], z = [0.029, 0.0095, -0.01, -0.029];
    for (let i = 0; i < 4; i++) {
      const fd: V3 = [0.25 * side, -0.95, 0.14 + (1.5 - i) * 0.05], f2: V3 = [0.08 * side, -0.97, 0.16 + (1.5 - i) * 0.03];
      add(`f${i}a` + S, `Палец, ${names[i]}`, 'hand' + S, 'finger', lens[i], fd, [0.0098, 0.0092, 0.0088], { ...m(`f${i}a`), off: [0, i === 3 ? 0.01 : 0, z[i]] });
      add(`f${i}b` + S, `Палец, ${names[i]}, кончик`, `f${i}a` + S, 'finger', lens[i] * 0.95, f2, [0.0088, 0.0084, 0.0065], m(`f${i}b`));
    }
    add('tha' + S, 'Большой палец', 'hand' + S, 'finger', 0.045, [0.05 * side, -0.72, 0.7], [0.014, 0.012, 0.0105], { ...m('tha'), at: 0.18, off: [0, 0, 0.024] });
    add('thb' + S, 'Большой палец, кончик', 'tha' + S, 'finger', 0.036, [0.02 * side, -0.92, 0.38], [0.0105, 0.0102, 0.008], m('thb'));
  }
  return out;
}

export function newDoc(): Doc {
  return {
    version: 1, name: 'Без имени', bones: humanBones(),
    body: defs(BODY), face: defs(FACE), skin: defs(SKIN), hair: defs(HAIR), cloth: defs(CLOTH),
    colors: { skin: '#c98f6b', eye: '#4f7a4a', hair: '#2f221b', fur: '#4a3526', cloth: '#39444a', metal: '#8b8f92', mana: '#35d6c0' },
    strokes: [], growths: [],
  };
}

let n = 0;
export const uid = () => Date.now().toString(36) + (n++).toString(36);
