/**
 * Единый реестр режимов прохождения (пак 5, стр. 39).
 *
 * До этого «что умеет режим» было размазано по компонентам: `view.ts`
 * (`revealAnswers`, `hideNumbers`, `canClarifyWithAi`), `nav-lock.ts`,
 * `QuestionCard.tsx`, `PreparationRunner.tsx`, `preparation.ts` (таймер),
 * `PreparationModePicker.tsx` (карточки режимов). Чтобы объединить тренажёр
 * и экзамен в один поток без потери функций, возможности режимов сведены в
 * одну таблицу. Она — единственный источник правды: карточки выбора режима
 * берутся из `MODE_META`, а проверки «можно ли в этом режиме…» — из
 * `supports(mode, capability)`.
 *
 * Правило: ни одна возможность не исчезает при слиянии. `ALL_CAPABILITIES`
 * покрывает объединение возможностей всех режимов, а `diffCapabilities`
 * показывает, чего режиму не хватает до другого.
 */
export const EXPERIENCES = ["prepare", "solve", "control", "exam"] as const;
export type Experience = (typeof EXPERIENCES)[number];

export type ModeCapability =
  /** Вердикт и эталон видны сразу после ответа. */
  | "instantVerdict"
  /** Разбор «Пояснение кафедры» после проверки ответа. */
  | "explanation"
  /** «Не понял вопрос — спросить ИИ» до ответа (подсказка). */
  | "aiClarify"
  /** Структуры веществ в карточке вопроса. */
  | "inlineStructures"
  /** Enter подтверждает ввод; «Следующий» ждёт ответа. */
  | "answerBeforeNext"
  /** Номера вопросов скрыты. */
  | "hideNumbers"
  /** Назад нельзя до сдачи. */
  | "navLock"
  /** Таймер обязателен, даже если у теста нет лимита. */
  | "timerRequired"
  /** Можно запустить «только мои ошибки» / «весь банк» / ссылкой deep-link. */
  | "flexibleScope"
  /** Ответ уходит в ведомость / историю как оцениваемая попытка. */
  | "gradedRun";

export type ModeCapabilities = Record<ModeCapability, boolean>;

export type ModeMeta = {
  id: Experience;
  /** Полное название (как в EXPERIENCE_LABEL). */
  title: string;
  /** Короткая подпись на карточке. */
  short: string;
  /** Описание одной строкой. */
  desc: string;
};

export const ALL_CAPABILITIES: readonly ModeCapability[] = [
  "instantVerdict",
  "explanation",
  "aiClarify",
  "inlineStructures",
  "answerBeforeNext",
  "hideNumbers",
  "navLock",
  "timerRequired",
  "flexibleScope",
  "gradedRun",
];

export const MODE_META: readonly ModeMeta[] = [
  {
    id: "prepare",
    title: "Подготовка",
    short: "проверка сразу",
    desc: "Отвечаете и сразу видите вердикт, эталон и пояснение.",
  },
  {
    id: "solve",
    title: "Решение",
    short: "проверка в конце",
    desc: "Отвечаете подряд, эталоны открываются после завершения.",
  },
  {
    id: "control",
    title: "Контрольный",
    short: "без подсказок",
    desc: "Как на занятии: без эталонов и без разбора до конца.",
  },
  {
    id: "exam",
    title: "Экзамен",
    short: "строго",
    desc: "Без номеров вопросов и эталонов, с учётом лимита времени.",
  },
];

/**
 * Матрица возможностей. Каждая клетка подтверждена кодом (см. аудит
 * `tools/ops/audit-test-modes.mjs`): тренировка — единственный режим с
 * мгновенным вердиктом и разбором; контрольный и экзамен — строгие
 * (без возврата назад, с обязательным таймером); экзамен дополнительно
 * прячет номера; ИИ-подсказка до ответа есть везде, кроме экзамена.
 */
export const MODE_CAPABILITIES: Record<Experience, ModeCapabilities> = {
  prepare: {
    instantVerdict: true,
    explanation: true,
    aiClarify: true,
    inlineStructures: true,
    answerBeforeNext: true,
    hideNumbers: false,
    navLock: false,
    timerRequired: false,
    flexibleScope: true,
    gradedRun: false,
  },
  solve: {
    instantVerdict: false,
    explanation: false,
    aiClarify: true,
    inlineStructures: false,
    answerBeforeNext: false,
    hideNumbers: false,
    navLock: false,
    timerRequired: false,
    flexibleScope: true,
    gradedRun: true,
  },
  control: {
    instantVerdict: false,
    explanation: false,
    aiClarify: true,
    inlineStructures: false,
    answerBeforeNext: false,
    hideNumbers: false,
    navLock: true,
    timerRequired: true,
    flexibleScope: true,
    gradedRun: true,
  },
  exam: {
    instantVerdict: false,
    explanation: false,
    aiClarify: false,
    inlineStructures: false,
    answerBeforeNext: false,
    hideNumbers: true,
    navLock: true,
    timerRequired: true,
    flexibleScope: true,
    gradedRun: true,
  },
};

export function isExperience(value: unknown): value is Experience {
  return (EXPERIENCES as readonly string[]).includes(String(value));
}

/** Неизвестный режим ведёт себя как тренировка — как и в `view.ts`. */
export function capabilitiesOf(experience: unknown): ModeCapabilities {
  const key = isExperience(experience) ? experience : "prepare";
  return MODE_CAPABILITIES[key];
}

export function supports(experience: unknown, capability: ModeCapability): boolean {
  return capabilitiesOf(experience)[capability] === true;
}

/** Карточки выбора режима — тот же список, что рендерит PreparationModePicker. */
export function modeCards(): ModeMeta[] {
  return MODE_META.map((meta) => ({ ...meta }));
}

/** Объединение возможностей нескольких режимов: при слиянии ничего не теряется. */
export function unionCapabilities(experiences: readonly Experience[]): ModeCapability[] {
  const union = new Set<ModeCapability>();
  for (const experience of experiences) {
    for (const capability of ALL_CAPABILITIES) {
      if (supports(experience, capability)) union.add(capability);
    }
  }
  return ALL_CAPABILITIES.filter((capability) => union.has(capability));
}

/** Чего не хватает режиму `from` по сравнению с `to` — список для отчёта. */
export function diffCapabilities(from: Experience, to: Experience): ModeCapability[] {
  return ALL_CAPABILITIES.filter((capability) => supports(to, capability) && !supports(from, capability));
}
