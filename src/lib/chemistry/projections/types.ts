import type { ChemicalRepresentation } from "../types";

export type ProjectionKind = Extract<
  ChemicalRepresentation,
  "fischer" | "haworth" | "newman" | "sawhorse" | "chair"
>;

export type Triple = [string, string, string];

export type ProjectionFidelity = "exact" | "educational" | "approximate" | "schematic";

/** Явные стереохимические данные, если они есть; иначе рендерер честно понижает fidelity. */
export interface FischerInput {
  /** D- или L-ряд; для сахаров выводится из названия, можно задать вручную. */
  series?: "D" | "L";
  /** Явные центры сверху вниз: top/bottom — продолжение цепи, left/right — горизонтальные связи. */
  centers?: Array<{ top?: string; right?: string; bottom?: string; left?: string }>;
  top?: string;
  bottom?: string;
}

export interface HaworthInput {
  /** α/β аномерного центра (только для пираноз/фураноз). */
  anomer?: "alpha" | "beta";
  /** up/down для заместителей по часовой стрелке от аномерного углерода C1. */
  ring?: Array<{ group: string; direction: "up" | "down" }>;
}

export interface NewmanInput {
  conformation?: "staggered" | "eclipsed";
  /** Угол поворота заднего углерода относительно переднего, шаг 60°. */
  angle?: number;
  front?: Triple;
  back?: Triple;
}

export interface SawhorseInput {
  conformation?: "staggered" | "eclipsed";
  /** Угол поворота заднего углерода относительно переднего, шаг 60°. */
  angle?: number;
  front?: Triple;
  back?: Triple;
}

export interface ChairInput {
  /** Кольцевой флип: все ax ↔ eq. */
  flipped?: boolean;
  /** Заместители по кольцу (1..6): отдельно аксиальный и экваториальный. */
  substituents?: Array<{ carbon: number; ax?: string; eq?: string }>;
}

export interface ProjectionInput {
  name?: string;
  smiles?: string;
  formula?: string;
  fischer?: FischerInput;
  haworth?: HaworthInput;
  newman?: NewmanInput;
  sawhorse?: SawhorseInput;
  chair?: ChairInput;
}

export interface ProjectionResult {
  kind: ProjectionKind;
  svg: string;
  fidelity: ProjectionFidelity;
  note?: string;
  /** false — для этой молекулы проекция бессмысленна; svg содержит пояснение, а не геометрию. */
  applicable?: boolean;
}
