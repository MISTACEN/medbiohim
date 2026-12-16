/**
 * У-800 «Прогрессивные уровни освоения»: вопрос идёт от узнавания (MCQ)
 * к воспроизведению, свободному ответу и применению; переход — по
 * прозрачному критерию, который можно объяснить студенту словами.
 *
 * Чистая функция без сети — её же потом берёт `LevelPill` и раннер вопросов.
 */

export type MasteryLevel = "recognize" | "recall" | "free" | "apply";

export type MasteryStats = {
  attempts: number;
  correct: number;
  /** Сколько верных ответов подряд (последняя серия, а не всего). */
  streak: number;
  /** Уровень, на котором студент сейчас находится (если уже известен). */
  lastLevel?: MasteryLevel | null;
};

export type MasteryProgress = {
  level: MasteryLevel;
  /** Следующий уровень или null, если студент на последнем. */
  next: MasteryLevel | null;
  /** Готов ли перевод на следующий уровень прямо сейчас. */
  ready: boolean;
  /** Причина по-русски — то, что показывается под бейджем. */
  reason: string;
};

export const MASTERY_LEVELS: readonly MasteryLevel[] = ["recognize", "recall", "free", "apply"];

export const MASTERY_LEVEL_LABELS: Record<MasteryLevel, string> = {
  recognize: "узнавание",
  recall: "воспроизведение",
  free: "свободный ответ",
  apply: "применение",
};

const ORDER: Record<MasteryLevel, number> = { recognize: 0, recall: 1, free: 2, apply: 3 };

/** recognize → recall: не меньше 3 верных подряд. */
export const RECALL_STREAK = 3;
/** recall → free: не меньше 5 верных И хотя бы одна ошибка в recall. */
export const FREE_MIN_CORRECT = 5;
/** free → apply: не меньше 7 верных подряд. */
export const APPLY_STREAK = 7;

function clampLevel(value: unknown): MasteryLevel {
  return MASTERY_LEVELS.includes(value as MasteryLevel) ? (value as MasteryLevel) : "recognize";
}

function nextOf(level: MasteryLevel): MasteryLevel | null {
  return level === "apply" ? null : MASTERY_LEVELS[ORDER[level] + 1];
}

function readyCheck(level: MasteryLevel, stats: MasteryStats): { ready: boolean; reason: string } {
  const streak = Number.isFinite(stats.streak) ? Math.max(0, Math.trunc(stats.streak)) : 0;
  if (level === "recognize") {
    if (streak >= RECALL_STREAK) {
      return { ready: true, reason: `${streak} верных подряд — можно без вариантов` };
    }
    const left = RECALL_STREAK - streak;
    return { ready: false, reason: `до перехода без вариантов — ещё ${left} верн${left === 1 ? "ый" : "ых"} подряд` };
  }
  if (level === "recall") {
    if (stats.correct >= FREE_MIN_CORRECT && stats.attempts > stats.correct) {
      return { ready: true, reason: "5 верных и ошибка уже была — можно свободный ответ" };
    }
    if (stats.correct < FREE_MIN_CORRECT) {
      const left = FREE_MIN_CORRECT - stats.correct;
      return { ready: false, reason: `до свободного ответа — ещё ${left} верн${left === 1 ? "ый" : "ых"}` };
    }
    return { ready: false, reason: "нужна хотя бы одна ошибка в воспроизведении — без неё переход преждевременен" };
  }
  if (level === "free") {
    if (streak >= APPLY_STREAK) {
      return { ready: true, reason: `${streak} верных подряд — можно применять` };
    }
    const left = APPLY_STREAK - streak;
    return { ready: false, reason: `до применения — ещё ${left} верн${left === 1 ? "ый" : "ых"} подряд` };
  }
  return { ready: false, reason: "высший уровень освоения" };
}

/** Причина перехода, когда критерии уже дотянули до следующего уровня. */
function crossingReason(level: MasteryLevel, stats: MasteryStats): string {
  const streak = Number.isFinite(stats.streak) ? Math.max(0, Math.trunc(stats.streak)) : 0;
  if (level === "recall") return `${streak} верных подряд — можно без вариантов`;
  if (level === "free") return "5 верных и ошибка уже была — можно свободный ответ";
  if (level === "apply") return `${streak} верных подряд — можно применять`;
  return "начинаем с узнавания";
}

/**
 * Уровень по статистике вопроса. Уровень не понижается сам: он считается
 * как максимум между последним известным уровнем и тем, до которого дотянули
 * критерии (ошибка возвращает к узнаванию только через новую логику раннера,
 * не здесь). Когда критерии только что перевели на следующий уровень —
 * `ready: true`, и причина объясняет, за что перевод.
 */
export function levelFromStats(stats: MasteryStats): MasteryProgress {
  const byCriteria = ((): MasteryLevel => {
    const streak = Number.isFinite(stats.streak) ? Math.max(0, Math.trunc(stats.streak)) : 0;
    if (streak >= APPLY_STREAK) return "apply";
    if (stats.correct >= FREE_MIN_CORRECT && stats.attempts > stats.correct) return "free";
    if (streak >= RECALL_STREAK) return "recall";
    return "recognize";
  })();

  const last = stats.lastLevel ? clampLevel(stats.lastLevel) : "recognize";
  if (ORDER[byCriteria] > ORDER[last]) {
    const level = byCriteria;
    return { level, next: nextOf(level), ready: true, reason: crossingReason(level, stats) };
  }
  const level = last;
  const check = readyCheck(level, stats);
  return { level, next: nextOf(level), ready: check.ready, reason: check.reason };
}
