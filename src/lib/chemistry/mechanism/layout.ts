import type {
  ArrowEndpoint,
  BondStatus,
  MechanismAtomRef,
  MechanismBondRef,
  MechanismStep,
} from "./types";

/** Радиус кружка атома в SVG-координатах. */
export const ATOM_RADIUS = 15;

export type Pt = { x: number; y: number };

export type ResolvedEndpoint = {
  point: Pt;
  atomId?: string;
  bondId?: string;
};

export type ArrowGeometry = {
  d: string;
  start: Pt;
  end: Pt;
  control: Pt;
  labelAt: Pt;
};

function norm(v: Pt): Pt {
  const len = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / len, y: v.y / len };
}

function perp(v: Pt): Pt {
  return { x: -v.y, y: v.x };
}

export function bondMidpoint(
  bond: MechanismBondRef,
  atoms: MechanismAtomRef[],
): Pt | null {
  const a = atoms.find((t) => t.id === bond.from);
  const b = atoms.find((t) => t.id === bond.to);
  if (!a || !b) return null;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

export function resolveEndpoint(
  endpoint: ArrowEndpoint,
  step: Pick<MechanismStep, "atoms" | "bonds">,
): ResolvedEndpoint | null {
  if ("x" in endpoint) return { point: { x: endpoint.x, y: endpoint.y } };
  if ("atomId" in endpoint) {
    const atom = step.atoms.find((t) => t.id === endpoint.atomId);
    return atom ? { point: { x: atom.x, y: atom.y }, atomId: atom.id } : null;
  }
  const bond = step.bonds.find((b) => b.id === endpoint.bondId);
  if (!bond) return null;
  const mid = bondMidpoint(bond, step.atoms);
  return mid ? { point: mid, bondId: bond.id } : null;
}

/**
 * Стрелка начинается у границы атома и заканчивается на границе атома-цели,
 * поэтому не «протыкает» кружки и не ломается при сдвиге схемы.
 */
export function arrowGeometry(
  from: ArrowEndpoint,
  to: ArrowEndpoint,
  step: Pick<MechanismStep, "atoms" | "bonds">,
  curvature = 0.35,
): ArrowGeometry | null {
  const a = resolveEndpoint(from, step);
  const b = resolveEndpoint(to, step);
  if (!a || !b) return null;

  const dir = norm({ x: b.point.x - a.point.x, y: b.point.y - a.point.y });
  const n = perp(dir);

  let start = a.point;
  if (a.atomId) {
    const pad = ATOM_RADIUS + 2;
    start = { x: a.point.x + dir.x * pad, y: a.point.y + dir.y * pad };
  } else if (a.bondId) {
    const off = curvature >= 0 ? 8 : -8;
    start = { x: a.point.x + n.x * off, y: a.point.y + n.y * off };
  }

  let end = b.point;
  if (b.atomId) {
    const pad = ATOM_RADIUS + 4;
    end = { x: b.point.x - dir.x * pad, y: b.point.y - dir.y * pad };
  } else if (b.bondId) {
    const off = curvature >= 0 ? -6 : 6;
    end = { x: b.point.x + n.x * off, y: b.point.y + n.y * off };
  }

  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.hypot(dx, dy) || 1;
  const control = {
    x: (start.x + end.x) / 2 + n.x * dist * curvature,
    y: (start.y + end.y) / 2 + n.y * dist * curvature,
  };

  return {
    d: `M ${round(start.x)} ${round(start.y)} Q ${round(control.x)} ${round(control.y)} ${round(end.x)} ${round(end.y)}`,
    start,
    end,
    control,
    labelAt: { x: control.x + n.x * 10, y: control.y + n.y * 10 - 4 },
  };
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

export type BondStyle = {
  dash?: string;
  /** Токен темы, а не «сырой» цвет: статусные цвета идут через var(). */
  stroke: string;
  width: number;
  opacity: number;
};

export function bondStyle(status: BondStatus | undefined): BondStyle {
  switch (status) {
    case "breaking":
      return { dash: "6 5", stroke: "var(--status-critical-fg)", width: 2.4, opacity: 1 };
    case "forming":
      return { dash: "6 5", stroke: "var(--status-ok-fg)", width: 2.4, opacity: 1 };
    default:
      return { stroke: "var(--foreground)", width: 2.2, opacity: 1 };
  }
}

export type EnergyGeometry = {
  d: string;
  points: { x: number; y: number; label: string; stepId?: string }[];
};

/** Профиль энергии: ломаная со скруглением, нормированная в width × height. */
export function energyProfile(
  points: { label: string; energy: number; stepId?: string }[],
  width = 360,
  height = 120,
  padding = 18,
): EnergyGeometry {
  if (points.length === 0) return { d: "", points: [] };
  const min = Math.min(...points.map((p) => p.energy));
  const max = Math.max(...points.map((p) => p.energy));
  const span = max - min || 1;
  const usableW = width - padding * 2;
  const usableH = height - padding * 2;
  const mapped = points.map((p, i) => ({
    x: padding + (points.length === 1 ? usableW / 2 : (usableW * i) / (points.length - 1)),
    y: padding + usableH - ((p.energy - min) / span) * usableH,
    label: p.label,
    stepId: p.stepId,
  }));
  const d = mapped
    .map((p, i) => {
      if (i === 0) return `M ${round(p.x)} ${round(p.y)}`;
      const prev = mapped[i - 1];
      const cx = round((prev.x + p.x) / 2);
      return `Q ${cx} ${round(prev.y)} ${round(p.x)} ${round(p.y)}`;
    })
    .join(" ");
  return { d, points: mapped };
}
