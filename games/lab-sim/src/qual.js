/**
 * Качественный функциональный анализ — второй опыт лаборатории.
 *
 * Задача как на практикуме по органической химии: в пробирке неизвестное
 * вещество, на полке реагенты. Студент капает, смотрит на признак реакции
 * (осадок, газ, окраска, зеркало) и делает вывод о функциональной группе.
 *
 * Матрица реакций — не выдумка: это те качественные пробы, которые студент
 * делает руками по методичке (FeCl₃ на фенол, Толленс и Cu(OH)₂ на альдегид,
 * NaHCO₃ на карбоновую кислоту, Br₂-вода на анилин и фенол, нингидрин на
 * аминокислоту, 2,4-ДНФГ на карбонил). Наблюдения записаны так, как их
 * описывают в методичке: «выделение пузырьков газа», «фиолетовое
 * окрашивание», «серебряное зеркало», «кирпично-красный осадок».
 */

export const GROUPS = {
  acid: { id: "acid", label: "Карбоновая кислота" },
  phenol: { id: "phenol", label: "Фенол" },
  aldehyde: { id: "aldehyde", label: "Альдегид" },
  ketone: { id: "ketone", label: "Кетон" },
  amine: { id: "amine", label: "Амин (анилин)" },
  alcohol: { id: "alcohol", label: "Спирт" },
  aldose: { id: "aldose", label: "Альдоза (глюкоза)" },
};

export const REAGENTS = {
  nahco3: { id: "nahco3", label: "NaHCO₃" },
  fecl3: { id: "fecl3", label: "FeCl₃" },
  tollens: { id: "tollens", label: "[Ag(NH₃)₂]OH" },
  cuoh2: { id: "cuoh2", label: "Cu(OH)₂" },
  br2: { id: "br2", label: "Br₂-вода" },
  ninhydrin: { id: "ninhydrin", label: "Нингидрин" },
  dnfh: { id: "dnfh", label: "2,4-ДНФГ" },
  na: { id: "na", label: "Na (металл)" },
};

/** Что видно в пробирке: цвет жидкости и признак. */
const NONE = { positive: false, observation: "Видимых изменений нет.", color: null };

export const REACTIONS = {
  // Уксусная кислота: единственная из набора даёт газ с гидрокарбонатом.
  acid: {
    nahco3: { positive: true, observation: "Выделяются пузырьки газа — CO₂.", color: null, gas: true },
    fecl3: { positive: true, observation: "Жёлто-оранжевое окрашивание раствора (фенолят железа).", color: "#c8823a" },
    tollens: NONE,
    cuoh2: { positive: true, observation: "Голубой осадок растворяется, раствор остаётся синим.", color: "#2f7fd0" },
    br2: NONE,
    ninhydrin: NONE,
    dnfh: NONE,
    na: { positive: true, observation: "Выделение водорода, но слабее, чем у спирта.", color: null, gas: true },
  },
  phenol: {
    nahco3: NONE,
    fecl3: { positive: true, observation: "Интенсивное фиолетовое окрашивание.", color: "#6d28d9" },
    tollens: NONE,
    cuoh2: NONE,
    br2: { positive: true, observation: "Белый осадок 2,4,6-трибромфенола.", color: "#f1f5f9", precipitate: true },
    ninhydrin: NONE,
    dnfh: NONE,
    na: { positive: true, observation: "Выделение водорода (фенол — слабая кислота).", color: null, gas: true },
  },
  aldehyde: {
    nahco3: NONE,
    fecl3: NONE,
    tollens: { positive: true, observation: "Серебряное зеркало на стенках пробирки.", color: "#cbd5e1", mirror: true },
    cuoh2: { positive: true, observation: "Кирпично-красный осадок Cu₂O при нагревании.", color: "#b45309", precipitate: true },
    br2: NONE,
    ninhydrin: NONE,
    dnfh: { positive: true, observation: "Жёлто-оранжевый осадок гидразона.", color: "#f59e0b", precipitate: true },
    na: { positive: true, observation: "Слабое выделение водорода.", color: null, gas: true },
  },
  ketone: {
    nahco3: NONE,
    fecl3: NONE,
    tollens: NONE,
    cuoh2: NONE,
    br2: NONE,
    ninhydrin: NONE,
    dnfh: { positive: true, observation: "Жёлто-оранжевый осадок гидразона.", color: "#f59e0b", precipitate: true },
    na: NONE,
  },
  amine: {
    nahco3: NONE,
    fecl3: NONE,
    tollens: NONE,
    cuoh2: NONE,
    br2: { positive: true, observation: "Белый осадок триброманилина.", color: "#f8fafc", precipitate: true },
    ninhydrin: NONE,
    dnfh: NONE,
    na: { positive: true, observation: "Выделение водорода и растворение амина.", color: null, gas: true },
  },
  alcohol: {
    nahco3: NONE,
    fecl3: NONE,
    tollens: NONE,
    cuoh2: NONE,
    br2: NONE,
    ninhydrin: NONE,
    dnfh: NONE,
    na: { positive: true, observation: "Бурное выделение водорода.", color: null, gas: true },
  },
  aldose: {
    nahco3: NONE,
    fecl3: NONE,
    tollens: { positive: true, observation: "Серебряное зеркало — глюкоза окисляется.", color: "#cbd5e1", mirror: true },
    cuoh2: { positive: true, observation: "Кирпично-красный осадок Cu₂O.", color: "#b45309", precipitate: true },
    br2: NONE,
    ninhydrin: NONE,
    dnfh: { positive: true, observation: "Жёлто-оранжевый осадок гидразона.", color: "#f59e0b", precipitate: true },
    na: { positive: true, observation: "Выделение водорода по гидроксилам.", color: null, gas: true },
  },
};

/** Пробы: название видно только после верного вывода. */
export const SAMPLES = [
  { id: "s1", name: "Уксусная кислота", group: "acid" },
  { id: "s2", name: "Фенол", group: "phenol" },
  { id: "s3", name: "Уксусный альдегид", group: "aldehyde" },
  { id: "s4", name: "Анилин", group: "amine" },
  { id: "s5", name: "Этанол", group: "alcohol" },
  { id: "s6", name: "Ацетон", group: "ketone" },
  { id: "s7", name: "Глюкоза", group: "aldose" },
];

export const QUAL_LEVELS = [
  {
    id: "training",
    title: "Тренировка",
    subtitle: "Вещество известно — пробуйте реагенты и читайте признак",
    samples: 1,
    known: true,
    hints: true,
    pool: ["s1", "s2", "s3"],
  },
  {
    id: "unknown",
    title: "Три пробы",
    subtitle: "Названия скрыты: определите группу и не лейте лишнего",
    samples: 3,
    known: false,
    hints: true,
    pool: ["s1", "s2", "s3", "s6"],
  },
  {
    id: "exam",
    title: "Зачёт",
    subtitle: "Четыре пробы без подсказок, штраф за каждый лишний реагент",
    samples: 4,
    known: false,
    hints: false,
    pool: ["s3", "s4", "s5", "s7"],
  },
];

export function reactionFor(sampleGroup, reagentId) {
  const table = REACTIONS[sampleGroup] || {};
  return table[reagentId] || NONE;
}

/** Реагенты, которые дают положительный признак: минимальный набор для вывода. */
export function keyReagents(sampleGroup) {
  const table = REACTIONS[sampleGroup] || {};
  return Object.entries(table)
    .filter(([, reaction]) => reaction.positive)
    .map(([id]) => id);
}

/**
 * Оценка: 30 очков за верную группу, −3 за каждый лишний реагент сверх одного
 * ключевого, 0 за неверную. Звёзды: 3 — без лишних, 2 — один лишний, 1 — два.
 */
export function gradeSample({ correct, reagentsUsed, group }) {
  if (!correct) return { points: 0, stars: 0, extra: Math.max(0, reagentsUsed - 1) };
  const needed = Math.min(1, keyReagents(group).length);
  const extra = Math.max(0, reagentsUsed - needed);
  const points = Math.max(12, 30 - extra * 3);
  const stars = extra === 0 ? 3 : extra === 1 ? 2 : 1;
  return { points, stars, extra };
}

export function levelVerdict(points, maxPoints) {
  const ratio = maxPoints ? points / maxPoints : 0;
  return { ratio, stars: ratio >= 0.9 ? 3 : ratio >= 0.6 ? 2 : ratio > 0 ? 1 : 0 };
}
