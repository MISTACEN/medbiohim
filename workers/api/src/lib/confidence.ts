/**
 * Уровни уверенности по вопросу (Том II, вопрос «узнаю / воспроизвожу / применяю»).
 *
 * Смысл: «ответил верно» и «владею» — разные вещи. Студент, который один раз
 * угадал, и студент, который сначала ошибся, потом разобрал и ответил верно,
 * выглядят в статистике одинаково, а знают по-разному.
 *
 * Уровни:
 *  - `new`        — по вопросу нет ответов;
 *  - `recognize`  — узнаёт: последний ответ неверный, или верных мало;
 *  - `reproduce`  — воспроизводит: последний ответ верный, но вопрос задавался мало;
 *  - `apply`      — применяет: верно повторил, и до этого была ошибка, которую он
 *                   исправил (то есть разобрался, а не угадал).
 *
 * Считается по истории ответов, а не хранится в таблице: пока это только
 * показ, и «правило перехода» не должно расходиться с тем, что видит студент.
 * Когда появится колонка `confidence` в `user_question_states`, эта функция
 * станет источником правила записи — поведение останется тем же.
 */

export type ConfidenceLevel = "new" | "recognize" | "reproduce" | "apply";

export type ConfidenceAnswer = {
  is_correct: boolean | null;
  /** ISO-время ответа; без него порядок не восстановить. */
  answered_at?: string | null;
};

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  new: "не пробовал",
  recognize: "узнаю",
  reproduce: "воспроизвожу",
  apply: "применяю",
};

export const CONFIDENCE_HINTS: Record<ConfidenceLevel, string> = {
  new: "Вопроса вы ещё не касались.",
  recognize: "Последний ответ был неверным — пока это уровень узнавания.",
  reproduce: "Ответили верно один раз: воспроизвести сможете, применять — пока нет.",
  apply: "Ошибку разобрали и ответили верно повторно — это уровень применения.",
};

/** Сколько верных подряд считаем уверенным владением. */
export const APPLY_STREAK = 1;

/**
 * Уровень уверенности из истории ответов по одному вопросу.
 *
 * `history` — ответы по этому вопросу, в любом порядке: функция сама сортирует
 * по `answered_at` (новые сначала). Неверный последний ответ всегда опускает до
 * «узнаю» — иначе разобранная когда-то ошибка продолжала бы считаться знанием.
 */
export function confidenceOf(history: ConfidenceAnswer[]): ConfidenceLevel {
  const rows = [...(history || [])].filter((row) => row && typeof row === "object");
  if (!rows.length) return "new";
  const ordered = rows
    .map((row, index) => ({ row, index, at: Date.parse(String(row.answered_at || "")) }))
    // Сортировка стабильная: одинаковое время — исходный порядок (пришёл новее).
    .sort((a, b) => {
      const aValid = Number.isFinite(a.at);
      const bValid = Number.isFinite(b.at);
      if (aValid && bValid && a.at !== b.at) return b.at - a.at;
      if (aValid !== bValid) return aValid ? -1 : 1;
      return a.index - b.index;
    })
    .map((item) => item.row);

  const last = ordered[0];
  if (last.is_correct !== true) return "recognize";

  // Верный последний ответ: сколько верных подряд с конца и была ли ошибка до.
  let streak = 0;
  for (const row of ordered) {
    if (row.is_correct === true) streak += 1;
    else break;
  }
  const hadError = ordered.some((row) => row.is_correct === false);
  if (hadError && streak >= APPLY_STREAK) return "apply";
  if (ordered.length === 1) return "reproduce";
  // Несколько верных подряд без единой ошибки — тоже владение, но осторожнее:
  // «применяю» ставим только после исправленной ошибки, остальное — воспроизведение.
  return "reproduce";
}

export function confidenceLabel(level: ConfidenceLevel): string {
  return CONFIDENCE_LABELS[level] ?? CONFIDENCE_LABELS.new;
}

/**
 * Сводка уровней по теме: сколько вопросов в каждом состоянии.
 *
 * Читается из сохранённого поля `user_question_states.confidence` — того же,
 * что пишет маршрут ответа. Раньше сводку считала SQL-функция по истории
 * попыток: два источника на одно число рано или поздно расходятся, поэтому
 * источник теперь один.
 */
export type ConfidenceRow = { confidence?: string | null };

export type ConfidenceCounts = {
  recognition: number;
  reproduction: number;
  application: number;
  /** Вопросы, по которым есть состояние (то есть хотя бы раз отвечали). */
  solved: number;
};

export function confidenceCounts(rows: ConfidenceRow[]): ConfidenceCounts {
  const counts: ConfidenceCounts = { recognition: 0, reproduction: 0, application: 0, solved: 0 };
  for (const row of rows || []) {
    switch (row?.confidence) {
      case "recognize":
        counts.recognition += 1;
        counts.solved += 1;
        break;
      case "reproduce":
        counts.reproduction += 1;
        counts.solved += 1;
        break;
      case "apply":
        counts.application += 1;
        counts.solved += 1;
        break;
      default:
        break;
    }
  }
  return counts;
}

/**
 * Следующий уровень от текущего и нового ответа — для записи в базу (Том II).
 *
 * Нужна отдельная функция, потому что при записи истории под рукой нет: есть
 * только сохранённый уровень и факт «верно/неверно». Правило обязано совпадать
 * с `confidenceOf`:
 *  - неверно → «узнаю» (уровень падает, как и при пересчёте истории);
 *  - верно после «узнаю» (то есть ошибка была и её исправили) → «применяю»;
 *  - верно впервые или после «воспроизвожу» → «воспроизвожу»;
 *  - «применяю» не понижается верным ответом.
 */
export function nextConfidenceFrom(current: ConfidenceLevel | null | undefined, isCorrect: boolean | null): ConfidenceLevel {
  const base = (current && current in CONFIDENCE_LABELS ? current : "new") as ConfidenceLevel;
  if (isCorrect !== true) return "recognize";
  if (base === "recognize") return "apply";
  if (base === "apply") return "apply";
  return "reproduce";
}
