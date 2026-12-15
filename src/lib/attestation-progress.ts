/**
 * Прогресс аттестации: два разных числа (У-812 / У-758).
 *
 * Раньше на экране было одно «N %» — сумма отмеченных материалов и правильных
 * тестов, делённая на все элементы. Это процент закрытия ПРОГРАММЫ, но подпись
 * «порог N % пройден» читалась как экзаменационный балл и доказательство
 * освоения. Теперь числа разные и названы прямо:
 *
 *   закрыто материалов  — сколько элементов программы пройдено (repeat/reveal);
 *   верно тестов        — фактическая точность: правильные из проверенных тестов.
 *
 * Закрыть все материалы ≠ ответить на все тесты верно: можно прочитать теорию,
 * отметить задачи и ошибиться в тестах.
 */

export type ProgressItem = { id: string; kind?: string | null };

export type ProgressMarks = {
  read: readonly string[];
  correct: readonly string[];
  tasks: readonly string[];
  /** Тесты, по которым есть вердикт (в т.ч. неверный) — элемент программы закрыт. */
  checked?: readonly string[];
};

export type AttestationProgressSummary = {
  items: number;
  /** Сколько элементов программы закрыто (прочитано / решено / отмечено). */
  closed: number;
  /** Процент закрытия программы — НЕ оценка. */
  completionPct: number;
  tests: number;
  /** Сколько тестов решено верно. */
  testsCorrect: number;
  /** Точность по тестам: верные из всех тестов программы; null — тестов нет. */
  accuracyPct: number | null;
  /** Все материалы закрыты. */
  materialsComplete: boolean;
};

export function summarizeAttestationProgress(
  items: readonly ProgressItem[],
  marks: ProgressMarks,
): AttestationProgressSummary {
  const ids = new Set((items || []).map((item) => String(item?.id || "")).filter(Boolean));
  const testIds = new Set((items || []).filter((item) => item?.kind === "test").map((item) => String(item.id)));
  const read = new Set((marks?.read || []).map(String).filter((id) => ids.has(id)));
  const tasks = new Set((marks?.tasks || []).map(String).filter((id) => ids.has(id)));
  const correct = new Set((marks?.correct || []).map(String).filter((id) => ids.has(id)));
  // Проверенный тест закрыт независимо от вердикта; точность считает только верные.
  const checked = new Set((marks?.checked || []).map(String).filter((id) => ids.has(id)));

  const closed = new Set([...read, ...tasks, ...correct, ...checked]).size;
  const total = ids.size;
  const completionPct = total ? Math.round((closed / total) * 100) : 0;

  const tests = testIds.size;
  const testsCorrect = [...correct].filter((id) => testIds.has(id)).length;
  // Точность считаем по всем тестам программы: верные из общего числа тестов.
  // Непроверенные в числитель не попадают — и это честно: «пока не решено».
  const accuracyPct = tests ? Math.round((testsCorrect / tests) * 100) : null;

  return {
    items: total,
    closed,
    completionPct,
    tests,
    testsCorrect,
    accuracyPct,
    materialsComplete: total > 0 && closed === total,
  };
}
