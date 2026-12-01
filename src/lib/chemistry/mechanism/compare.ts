import type { Mechanism, MechanismStep } from "./types";

/**
 * Сравнение двух механизмов «бок о бок».
 *
 * Шаги сопоставляются по номеру, а не по названию: у SN2 два шага, у SN1 три,
 * и третий шаг SN1 — пост-стадия (перенос протона), которой у SN2 нет.
 * Так «шаг 1» у обоих механизмов означает одно и то же место в координате
 * реакции, а не случайно совпавшее название.
 */

export type ComparedStepPair = {
  /** Индекс пары (0-based) — общий для обеих схем. */
  index: number;
  /** Номер шага для человека: 1..N. */
  number: number;
  /** Подпись общей кнопки шага. */
  label: string;
  left: MechanismStep | null;
  right: MechanismStep | null;
};

/** Сколько кнопок шагов показывать: по самому длинному механизму. */
export function compareStepCount(left: Mechanism, right: Mechanism): number {
  return Math.max(left.steps.length, right.steps.length);
}

/** Пары шагов двух механизмов; на недостающей стороне — null. */
export function pairMechanismSteps(left: Mechanism, right: Mechanism): ComparedStepPair[] {
  const total = compareStepCount(left, right);
  const pairs: ComparedStepPair[] = [];
  for (let index = 0; index < total; index += 1) {
    pairs.push({
      index,
      number: index + 1,
      label: `Шаг ${index + 1}`,
      left: left.steps[index] ?? null,
      right: right.steps[index] ?? null,
    });
  }
  return pairs;
}

export type BondDelta = {
  /** Связи, помеченные на шаге как рвущиеся. */
  breaking: string[];
  /** Связи, помеченные на шаге как образующиеся. */
  forming: string[];
  /** Связи, которые были на предыдущем шаге и исчезли на этом. */
  vanished: string[];
  /** Связи, которых на предыдущем шаге не было. */
  appeared: string[];
};

function bondKey(from: string, to: string): string {
  return `${from}–${to}`;
}

/**
 * Что изменилось в связях между шагами: явные статусы шага плюс фактическое
 * появление/исчезновение связей (в данных они не всегда помечены).
 */
export function bondDelta(prev: MechanismStep | null, next: MechanismStep): BondDelta {
  const nextIds = new Set(next.bonds.map((b) => b.id));
  const prevIds = new Set((prev?.bonds ?? []).map((b) => b.id));
  return {
    breaking: next.bonds.filter((b) => b.status === "breaking").map((b) => bondKey(b.from, b.to)),
    forming: next.bonds.filter((b) => b.status === "forming").map((b) => bondKey(b.from, b.to)),
    vanished: prev
      ? prev.bonds.filter((b) => !nextIds.has(b.id)).map((b) => bondKey(b.from, b.to))
      : [],
    appeared: prev
      ? next.bonds.filter((b) => !prevIds.has(b.id)).map((b) => bondKey(b.from, b.to))
      : [],
  };
}

/** Число максимумов на энергопрофиле (горбов). */
export function countHumps(points: { energy: number }[]): number {
  let humps = 0;
  for (let i = 1; i < points.length - 1; i += 1) {
    if (points[i].energy > points[i - 1].energy && points[i].energy >= points[i + 1].energy) {
      humps += 1;
    }
  }
  return humps;
}

/**
 * Подпись к энергопрофилю. Приоритет — явная `energyNote` из данных: профиль
 * учебный (в SN1 всего 4 точки вместо двух явных горбов), поэтому число горбов
 * по точкам не всегда совпадает с тем, что объясняет преподаватель.
 */
export function energyShapeNote(mechanism: Mechanism): string {
  if (mechanism.energyNote) return mechanism.energyNote;
  if (!mechanism.energy || mechanism.energy.length < 3) return "";
  const humps = countHumps(mechanism.energy);
  if (humps <= 0) return "";
  return humps === 1 ? "один горб" : humps === 2 ? "два горба" : `${humps} горба`;
}

/** Короткое имя механизма: «SN2 · бимолекулярное замещение» → «SN2». */
export function shortMechanismName(mechanism: Mechanism): string {
  return mechanism.name.split("·")[0].trim() || mechanism.name;
}

/** Готовая подпись под схемой: «SN2 — один горб». */
export function compareCaption(mechanism: Mechanism): string {
  const note = energyShapeNote(mechanism);
  return note ? `${shortMechanismName(mechanism)} — ${note}` : shortMechanismName(mechanism);
}

/** Есть ли у механизма энергопрофиль (для раскладки «профили под схемами»). */
export function hasEnergyProfile(mechanism: Mechanism): boolean {
  return Boolean(mechanism.energy && mechanism.energy.length > 1);
}
