import type { Mechanism, MechanismKind, MechanismStep } from "./types";

/**
 * Сравнение двух механизмов «бок о бок».
 *
 * Шаги сопоставляются по номеру, а не по названию: у SN2 два шага, у SN1 три,
 * и третий шаг SN1 — пост-стадия (перенос протона), которой у SN2 нет.
 * Так «шаг 1» у обоих механизмов означает одно и то же место в координате
 * реакции, а не случайно совпавшее название.
 *
 * Никакой пары «по id» внутри функций нет: сравнивать можно любые два
 * механизма каталога. Пара по умолчанию (SN1 vs SN2) задаётся отдельно,
 * чтобы интерфейс открывался на привычном примере.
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

export type ComparePair = { left: Mechanism; right: Mechanism };

/**
 * Пара по умолчанию — SN1 и SN2. Если в каталоге их нет (свой набор механизмов
 * в тесте или в разделе), берём первые два, чтобы сравнение оставалось
 * доступным для любого списка.
 */
export function defaultComparePair(catalog: Mechanism[]): ComparePair | null {
  if (catalog.length < 2) return null;
  const sn2 = catalog.find((m) => m.id === "sn2");
  const sn1 = catalog.find((m) => m.id === "sn1");
  if (sn2 && sn1) return { left: sn2, right: sn1 };
  const left = sn2 ?? catalog[0];
  const right = catalog.find((m) => m.id !== left.id) ?? catalog[1];
  if (!right) return null;
  return { left, right };
}

/**
 * Пара по выбранным id с откатом к паре по умолчанию: интерфейс может хранить
 * id механизма, которого в этом каталоге нет (например, после смены набора).
 */
export function resolveComparePair(
  catalog: Mechanism[],
  leftId?: string,
  rightId?: string,
): ComparePair | null {
  const fallback = defaultComparePair(catalog);
  if (!fallback) return null;
  const left = catalog.find((m) => m.id === leftId) ?? fallback.left;
  const right = catalog.find((m) => m.id === rightId) ?? fallback.right;
  return { left, right };
}

/**
 * Учебные пары одного типа: замещение SN2↔SN1, элиминирование E2↔E1.
 * Функция нужна интерфейсу, который переключает «тип реакции» и хочет
 * открыть осмысленную пару, а не два первых механизма каталога.
 */
const PREFERRED_PARTNERS: Partial<Record<MechanismKind, [string, string]>> = {
  substitution: ["sn2", "sn1"],
  elimination: ["e2", "e1"],
};

export function comparePairForKind(
  catalog: Mechanism[],
  kind: MechanismKind,
): ComparePair | null {
  const preferred = PREFERRED_PARTNERS[kind];
  if (preferred) {
    const left = catalog.find((m) => m.id === preferred[0]);
    const right = catalog.find((m) => m.id === preferred[1]);
    if (left && right && left.id !== right.id) return { left, right };
  }
  const sameKind = catalog.filter((m) => m.kind === kind);
  if (sameKind.length >= 2) return { left: sameKind[0], right: sameKind[1] };
  return defaultComparePair(catalog);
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

/** Подпись изменения для человека: «c–br рвётся». */
function bondChangeLabel(step: MechanismStep, bondId: string): string | null {
  const bond = step.bonds.find((b) => b.id === bondId);
  if (!bond) return null;
  const key = bondKey(bond.from, bond.to);
  if (bond.status === "breaking") return `${key} рвётся`;
  if (bond.status === "forming") return `${key} образуется`;
  return key;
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

export type StepPairDiff = {
  /** Изменения, которых нет у правого механизма. */
  leftOnly: string[];
  /** Изменения, которых нет у левого механизма. */
  rightOnly: string[];
  /** Изменения, совпавшие у обоих. */
  shared: string[];
};

/** Помеченные изменения шага (рвётся/образуется) в виде читаемых строк. */
function markedChanges(step: MechanismStep | null): string[] {
  if (!step) return [];
  const out: string[] = [];
  for (const bond of step.bonds) {
    if (bond.status !== "breaking" && bond.status !== "forming") continue;
    const label = bondChangeLabel(step, bond.id);
    if (label) out.push(label);
  }
  return out;
}

/**
 * Чем шаги двух механизмов отличаются друг от друга на одном и том же месте
 * координаты реакции. Нужно для подсветки различий в сравнении: SN1 на шаге 1
 * рвёт только C–Br, SN2 — ещё C–Br и сразу образует C–O.
 */
export function stepPairDiff(
  left: MechanismStep | null,
  right: MechanismStep | null,
): StepPairDiff {
  const leftChanges = markedChanges(left);
  const rightChanges = markedChanges(right);
  const leftSet = new Set(leftChanges);
  const rightSet = new Set(rightChanges);
  return {
    leftOnly: leftChanges.filter((item) => !rightSet.has(item)),
    rightOnly: rightChanges.filter((item) => !leftSet.has(item)),
    shared: leftChanges.filter((item) => rightSet.has(item)),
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
