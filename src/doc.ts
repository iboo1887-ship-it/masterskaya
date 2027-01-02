// Описание существа. Картинка всегда собирается из него, поэтому файл маленький.
import type { V3 } from './math';
export type Tag = 'pelvis' | 'spine' | 'chest' | 'neck' | 'head' | 'clav' | 'uarm' | 'farm' | 'hand' | 'finger' | 'tip' | 'thigh' | 'shin' | 'foot' | 'toe' | 'tail';
export interface Bone { id: string; name: string; parent: string | null; tag: Tag; side: number; mirror?: string; at: number; off: V3; dir: V3; ref: V3; len: number; thick: number; kind?: Kind }
/** Особая форма: коготь, копыто, вытянутая стопа зверя. */
export type Kind = 'claw' | 'hoof' | 'cannon';
export type Zone = 'neck' | 'shoulder' | 'chest' | 'back' | 'belly' | 'arm' | 'fore' | 'hip' | 'thigh' | 'calf';
/** Точка на кости: поперёк в метрах, вдоль в долях длины. Поэтому переезжает вместе с костью. */
export interface Anchor { b: string; p: V3 }
export interface Muscle {
  id: string; mirror?: string; name: string; a: Anchor; b: Anchor;
  bow: V3;          // куда и насколько выгнут середину
  r: number;        // толщина брюшка
  flat: number;     // плоская мышца или круглая
  wa: number; wb: number; // ширина крепления в начале и в конце
  tendon: number;   // доля сухожилия
  tt?: number;      // толщина сухожилия, 1 как у человека
  peak: number;     // где самое толстое место
  dens: number;     // плотность волокон, 1 как у человека
  twist: number; color: string;
  zone?: Zone;      // часть тела, для общей настройки
  auto?: boolean;   // поставлена автоматикой
}
export type SkinTool = 'skin' | 'skinDel' | 'draw' | 'carve' | 'smooth' | 'pinch' | 'grab' | 'paint' | 'spike' | 'scar' | 'glow' | 'all';
export interface Stamp { b: string; p: V3; n: V3; r: number; s: number; v?: V3 }
export interface Stroke { tool: SkinTool; color?: string; det?: number; stamps: Stamp[] }
/** Один волос. d: куда зачёсан, в осях кости. */
export interface Hair { b: string; p: V3; d: V3; l: number; w: number; c: number; k: string; s: number; t?: number } // t: готовая прядь такой ширины
export interface Doc {
  version: 2; name: string; bones: Bone[]; muscles: Muscle[]; strokes: Stroke[]; hairs: Hair[];
  size: number;                                  // во сколько раз существо крупнее сетки мастерской
  parts: Record<string, number>;                 // «кисти целиком», «стопы целиком» и другие
  zones: Partial<Record<Zone, { size: number; dens: number; ten: number }>>;
  off?: Zone[];                                  // части тела, с которых мышцы убраны
  hand: string; foot: string;
  face: Record<string, number>; cloth: Record<string, number>;
  skin: Record<string, number>; hair: Record<string, number>; eyes: Record<string, number>; colors: Record<string, string>;
  hero: { race: number; type: number; job: number; hair: number; beard: number; horns: number; tusks: number; face?: number; pose?: number; wear?: number };
  gear: Record<string, number>;                  // шляпа, плащ, маска, обувь, оружие, тип магии
  body: Record<string, number>; horn: Record<string, number>;
  marks: Record<string, number>;                 // брови, макияж, щетина, татуировки, шрамы
  pal: string; look: Record<string, number>;      // стиль: палитра, грани, контур, свечение
}
