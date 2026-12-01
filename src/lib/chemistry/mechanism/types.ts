/** Reaction mechanism model — independent of RDKit; UI draws SVG arrows.
 *
 * Координаты шага — в собственной системе 0..480 × 0..300; стрелка может
 * цепляться за атом или за связь, поэтому при сдвиге схемы смысл не теряется.
 */

export type ElectronArrowType = "curly" | "single-electron" | "resonance";

/** Куда цепляется конец стрелки: атом, связь или конкретная точка. */
export type ArrowEndpoint = { x: number; y: number } | { atomId: string } | { bondId: string };

/** Судьба связи на шаге: рвётся, образуется или остаётся. */
export type BondStatus = "breaking" | "forming" | "unchanged";

export interface MechanismAtomRef {
  id: string;
  label: string;
  x: number;
  y: number;
  /** Заряд как строка: «+», «−», «2+». */
  charge?: string;
  /** Сколько неподелённых пар рисовать точками у атома. */
  lonePairs?: number;
}

export interface MechanismBondRef {
  id: string;
  from: string;
  to: string;
  order?: 1 | 2 | 3;
  status?: BondStatus;
}

export interface ElectronArrow {
  id: string;
  type: ElectronArrowType;
  from: ArrowEndpoint;
  to: ArrowEndpoint;
  /** Кривизна: 0 — прямая, 0.35 — обычная дуга, минус — в другую сторону. */
  curvature?: number;
  label?: string;
}

export interface MechanismStep {
  id: string;
  title: string;
  description?: string;
  atoms: MechanismAtomRef[];
  bonds: MechanismBondRef[];
  arrows: ElectronArrow[];
  note?: string;
  /** Какие электронные эффекты объясняют этот шаг (и у какого атома). */
  effects?: { key: string; atomId?: string; note?: string }[];
}

/** Точка энергетической диаграммы: шаг, энергия в условных единицах. */
export interface EnergyPoint {
  label: string;
  energy: number;
  stepId?: string;
}

export type MechanismKind = "substitution" | "elimination" | "addition" | "aromatic";

export interface Mechanism {
  id: string;
  name: string;
  reactionSummary: string;
  kind?: MechanismKind;
  steps: MechanismStep[];
  /** Энергетический профиль: один горб у SN2, два у SN1. */
  energy?: EnergyPoint[];
  /** Подпись к профилю для человека: «один горб», «два горба и интермедиат». */
  energyNote?: string;
  provenance?: { source?: string; note?: string };
}
