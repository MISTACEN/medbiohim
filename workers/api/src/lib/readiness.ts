/**
 * Индекс готовности к зачёту (У-782).
 *
 * Три составляющие, каждая 0…1, итог — 0…100:
 *  - покрытие: доля тем программы, к которым студент вообще приступал;
 *  - точность: средняя освоенность тех тем, к которым приступал (лучшая
 *    попытка по теме, `user_topic_progress.percent`);
 *  - повторение: доля тем, которые он повторял (по вопросам темы есть больше
 *    одного ответа — разбор ошибок, а не один проход).
 *
 * Почему точность только по начатым темам: если делить на все темы, индекс
 * дважды штрафует за одно и то же — непройденная тема уже снижает покрытие.
 *
 * Здесь только арифметика: сеть и БД — в маршруте `routes/tests/08-readiness.ts`,
 * поэтому правила проверяются тестом без Hono и Supabase.
 */

export type ReadinessVerdict = "not_ready" | "close" | "ready";

/** Порог «зачёт сдан» и порог «почти»: по ним ставится вердикт, не только число. */
export const READY_THRESHOLD = 80;
export const CLOSE_THRESHOLD = 50;

/** Веса: покрытие важнее точности (иначе «прошёл одно на 95 %» = готов). */
export const READINESS_WEIGHTS = { coverage: 0.45, accuracy: 0.35, repetition: 0.2 } as const;

export type ReadinessTopic = {
  id: string;
  /** Лучший результат по теме, 0…100; 0 — не начинал. */
  percent: number;
  /** По вопросам темы больше одного ответа — тема повторялась. */
  repeated: boolean;
};

export type Readiness = {
  /** Итог 0…100. */
  index: number;
  /** Доли 0…1 для полосок в интерфейсе. */
  coverage: number;
  accuracy: number;
  repetition: number;
  verdict: ReadinessVerdict;
  topics: number;
  started: number;
};

export function clampPercent(value: unknown): number {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, Math.round(number)));
}

export function verdictOf(index: number): ReadinessVerdict {
  if (index >= READY_THRESHOLD) return "ready";
  if (index >= CLOSE_THRESHOLD) return "close";
  return "not_ready";
}

/** Индекс из тем программы. Пустая программа — нули, а не NaN. */
export function computeReadiness(topics: ReadinessTopic[]): Readiness {
  const total = topics.length;
  const startedRows = topics.filter((topic) => clampPercent(topic.percent) > 0);
  const coverage = total ? startedRows.length / total : 0;
  const accuracy = startedRows.length
    ? startedRows.reduce((sum, topic) => sum + clampPercent(topic.percent), 0) / (startedRows.length * 100)
    : 0;
  const repeatedRows = topics.filter((topic) => topic.repeated);
  const repetition = total ? repeatedRows.length / total : 0;
  const index = Math.round(
    (coverage * READINESS_WEIGHTS.coverage + accuracy * READINESS_WEIGHTS.accuracy + repetition * READINESS_WEIGHTS.repetition) * 100,
  );

  return {
    index: Math.max(0, Math.min(100, index)),
    coverage,
    accuracy,
    repetition,
    verdict: verdictOf(index),
    topics: total,
    started: startedRows.length,
  };
}

/**
 * Что тормозит индекс сильнее всего: одна подсказка студенту вместо трёх чисел.
 * Возвращает `null`, когда индекс уже высокий — тогда совет не нужен.
 */
export function weakestPart(readiness: Readiness): "coverage" | "accuracy" | "repetition" | null {
  if (readiness.index >= READY_THRESHOLD) return null;
  const parts: Array<[keyof typeof READINESS_WEIGHTS, number]> = [
    ["coverage", readiness.coverage],
    ["accuracy", readiness.accuracy],
    ["repetition", readiness.repetition],
  ];
  return parts.sort((a, b) => a[1] - b[1])[0][0];
}

/** Вердикт по-русски — для карточки, без «not_ready» в интерфейсе. */
export function verdictLabel(verdict: ReadinessVerdict): string {
  if (verdict === "ready") return "Готов к зачёту";
  if (verdict === "close") return "Почти готов";
  return "Рано: много тем не начато";
}
