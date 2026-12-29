// Описание существа. Всё, что видно на экране, строится из этого объекта.
export type V3 = [number, number, number];

export type Tag =
  | 'pelvis' | 'spine' | 'chest' | 'neck' | 'head' | 'clav' | 'uarm' | 'farm' | 'hand'
  | 'finger' | 'thigh' | 'shin' | 'foot' | 'toe' | 'tail';

export interface Bone {
  id: string;
  name: string;
  parent: string | null;
  tag: Tag;
  side: number;          // 1 левая сторона, -1 правая, 0 середина
  mirror?: string;       // парная кость на другой стороне
  at: number;            // место крепления на родителе: 0 начало, 1 конец
  off: V3;               // сдвиг от точки крепления
  dir: V3;               // направление кости
  ref: V3;               // куда смотрит «перед» кости
  len: number;
  r: V3;                 // радиус в начале, середине и конце
  w: number;             // ширина сечения
  d: number;             // глубина сечения
  metal?: boolean;       // протез
}

export type Tool =
  | 'draw' | 'carve' | 'inflate' | 'smooth' | 'flatten' | 'pinch' | 'grab'
  | 'paint' | 'scar' | 'hairAdd' | 'hairDel';

// Мазок хранится в координатах кости, поэтому переживает смену габаритов.
export interface Stamp { b: string; p: V3; n: V3; r: number; s: number; v?: V3 }
export interface Stroke { tool: Tool; color?: string; stamps: Stamp[] }

export type GrowthKind = 'horn' | 'spike' | 'tentacle' | 'crystal';
export interface Growth {
  id: string; mirror?: string; kind: GrowthKind;
  b: string; p: V3; n: V3;
  path: V3[];            // форма отростка относительно места крепления
  len: number; r: number; sharp: number; bend: number; twist: number; rings: number;
  color: string;
}

export interface Doc {
  version: 1;
  name: string;
  bones: Bone[];
  body: Record<string, number>;
  face: Record<string, number>;
  skin: Record<string, number>;
  hair: Record<string, number>;
  cloth: Record<string, number>;
  colors: Record<string, string>;
  strokes: Stroke[];
  growths: Growth[];
}
