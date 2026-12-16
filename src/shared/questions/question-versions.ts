/**
 * У-804: версии и откат учебных вопросов — чистая логика одна на браузер и Worker.
 *
 * Вопрос живёт в таблице `questions`; каждая правка через админку пишет снимок
 * «как было до правки» в `content_versions` (table_name = 'questions'). Здесь:
 *  - `snapshotQuestion` — канонический снимок формулировки, вариантов, эталона и
 *    критериев проверки (answer_pattern, solution_steps) — то, что уходит в журнал
 *    и что возвращается при откате;
 *  - `diffQuestion` — какие поля изменились между двумя снимками (что показать
 *    в панели «История версий» и что отдать в списке версий);
 *  - `rollbackQuestionPatch` — какие колонки вопроса можно вернуть из снимка.
 *
 * Без React, без импорта воркера и БД: те же функции работают в vitest-спеке
 * воркера и в компоненте админки.
 */

/** Колонки вопроса, которые образуют версию и восстанавливаются при откате. */
export const QUESTION_VERSION_FIELDS = [
  "subject_id",
  "module_id",
  "topic_id",
  "type",
  "text",
  "answer",
  "options",
  "answer_pattern",
  "solution_steps",
  "difficulty",
  "is_published",
  "archived_at",
  "source_key",
] as const;

export type QuestionVersionField = (typeof QUESTION_VERSION_FIELDS)[number];

/** Снимок вопроса: только поля версии, значения — как в строке БД. */
export type QuestionSnapshot = Partial<Record<QuestionVersionField, unknown>>;

/** Одно изменённое поле: было (в версии) → стало (сейчас). */
export type QuestionDiffRow = {
  field: QuestionVersionField;
  label: string;
  before: string;
  after: string;
  /** Только для `options`: варианты, которых не было / которые исчезли. */
  added?: string[];
  removed?: string[];
};

export const QUESTION_FIELD_LABEL: Record<QuestionVersionField, string> = {
  subject_id: "Предмет",
  module_id: "Модуль",
  topic_id: "Тема",
  type: "Тип вопроса",
  text: "Формулировка",
  answer: "Эталон ответа",
  options: "Варианты ответа",
  answer_pattern: "Критерий короткого ответа",
  solution_steps: "Критерии развёрнутого ответа",
  difficulty: "Сложность",
  is_published: "Опубликован",
  archived_at: "В архиве",
  source_key: "Источник",
};

/** Длинный текст в diff не должен превращать строку таблицы в километр. */
export const QUESTION_DIFF_TEXT_LIMIT = 600;

function has(source: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(source, key);
}

/**
 * Канонический снимок вопроса. Отсутствующие поля получают ровные значения
 * (пустой текст, пустой список вариантов, null), чтобы снимок из журнала и
 * текущая строка сравнивались без ложных отличий «ключа нет» vs «null».
 */
export function snapshotQuestion(row: Record<string, unknown> | null | undefined): QuestionSnapshot {
  const source = (row || {}) as Record<string, unknown>;
  const out: QuestionSnapshot = {};
  for (const field of QUESTION_VERSION_FIELDS) {
    const raw = has(source, field) ? source[field] : undefined;
    if (field === "options") {
      out[field] = Array.isArray(raw) ? raw : [];
    } else if (field === "answer_pattern" || field === "solution_steps") {
      out[field] = raw && typeof raw === "object" ? raw : null;
    } else {
      out[field] = raw === undefined ? null : raw;
    }
  }
  return out;
}

/** Стабильная сериализация: порядок ключей в jsonb не гарантирован. */
export function stableQuestionValue(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (Array.isArray(value)) return "[" + value.map(stableQuestionValue).join(",") + "]";
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map((key) => JSON.stringify(key) + ":" + stableQuestionValue(record[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function optionLines(options: unknown): string[] {
  if (!Array.isArray(options)) return [];
  return options
    .map((option) => {
      if (option && typeof option === "object") {
        const record = option as Record<string, unknown>;
        const label = String(record.label ?? "").trim();
        if (!label) return "";
        return (record.correct === true ? "✓ " : "· ") + label;
      }
      return "· " + String(option ?? "").trim();
    })
    .filter(Boolean);
}

function answerPatternText(value: unknown): string {
  if (!value || typeof value !== "object") return "—";
  const anyOrder = (value as Record<string, unknown>).any_order === true;
  return anyOrder ? "порядок не важен" : "порядок важен";
}

function solutionStepsText(value: unknown): string {
  if (!Array.isArray(value) || !value.length) return "—";
  return value
    .map((step, index) => {
      const record = (step && typeof step === "object" ? step : {}) as Record<string, unknown>;
      const text = String(record.text ?? "").trim();
      const keywords = Array.isArray(record.keywords) ? record.keywords.map((k) => String(k ?? "").trim()).filter(Boolean) : [];
      return `${index + 1}. ${text}` + (keywords.length ? ` — ${keywords.join(", ")}` : "");
    })
    .join("\n");
}

/** Человекочитаемое значение поля вопроса — для diff и истории версий. */
export function questionFieldText(field: QuestionVersionField, value: unknown): string {
  if (field === "options") {
    const lines = optionLines(value);
    return lines.length ? lines.join("\n") : "—";
  }
  if (field === "answer_pattern") return answerPatternText(value);
  if (field === "solution_steps") return solutionStepsText(value);
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "да" : "нет";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function shortText(value: string, limit = QUESTION_DIFF_TEXT_LIMIT): string {
  return value.length > limit ? `${value.slice(0, limit)}…` : value;
}

/**
 * Что изменилось между снимками: только отличающиеся поля, в порядке
 * QUESTION_VERSION_FIELDS. Направление: `before` → `after` (обычно версия →
 * текущая строка). Для вариантов дополнительно отдаёт added/removed.
 */
export function diffQuestion(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
): QuestionDiffRow[] {
  const left = snapshotQuestion(before);
  const right = snapshotQuestion(after);
  const rows: QuestionDiffRow[] = [];
  for (const field of QUESTION_VERSION_FIELDS) {
    if (stableQuestionValue(left[field]) === stableQuestionValue(right[field])) continue;
    const row: QuestionDiffRow = {
      field,
      label: QUESTION_FIELD_LABEL[field],
      before: shortText(questionFieldText(field, left[field])),
      after: shortText(questionFieldText(field, right[field])),
    };
    if (field === "options") {
      const beforeLines = optionLines(left[field]);
      const afterLines = optionLines(right[field]);
      row.added = afterLines.filter((line) => !beforeLines.includes(line));
      row.removed = beforeLines.filter((line) => !afterLines.includes(line));
    }
    rows.push(row);
  }
  return rows;
}

/** Публикованный ли вопрос в снимке. */
export function isPublishedSnapshot(row: Record<string, unknown> | null | undefined): boolean {
  const snapshot = snapshotQuestion(row);
  return snapshot.is_published === true;
}

/**
 * Патч для отката: только колонки версии, которые есть в снимке. Прочие ключи
 * (id, created_at, вычисления) в UPDATE не попадают.
 */
export function rollbackQuestionPatch(snapshot: unknown): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return patch;
  const source = snapshot as Record<string, unknown>;
  for (const field of QUESTION_VERSION_FIELDS) {
    if (has(source, field)) patch[field] = source[field];
  }
  return patch;
}
