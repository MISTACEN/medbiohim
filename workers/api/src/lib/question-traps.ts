/**
 * «Ловушки» (У-781): какие неверные варианты студенты выбирают чаще всего.
 *
 * Логика вынесена из маршрута, чтобы её можно было проверить без БД: здесь
 * живут порог достоверности (answered ≥ 5 — см. У-806 «не считать 100 % на
 * двух ответах») и отбор топ-3 неверных ответов с долей от всех ответивших.
 *
 * Правила, которые нельзя потерять при правках:
 * - строки без ответа (пустой `answer_text`) в «отвечали» не идут;
 * - верные ответы и ещё не оценённые (`is_correct = null`) в ловушки не
 *   попадают — только явно неверные (`is_correct = false`);
 * - доля считается от числа ответивших (`answered`), а не от числа ошибок:
 *   «так отвечали 40 % студентов» должно читаться без калькулятора;
 * - при `answered < 5` список пуст, `enough: false` — по двум ответам
 *   статистику не показываем;
 * - варианты в попытке перемешиваются и ключи переназначаются, поэтому
 *   неверный ответ ищется по подписи варианта (как её сравнивает RPC), а
 *   `option_index` — это позиция в текущем вопросе; не нашли — `null`, и
 *   ловушка остаётся текстом ответа.
 */

import { normalizedAnswer } from "../../../../integrations/cloudflare-api/src/question-format.js";

/** Порог, с которого статистика по вопросу считается достоверной. */
export const TRAPS_MIN_ANSWERED = 5;
/** Сколько неверных вариантов показываем. */
export const TRAPS_LIMIT = 3;

export type TrapAnswerRow = {
  answer_text?: unknown;
  is_correct?: unknown;
};

export type TrapsOption = {
  key?: string | null;
  label?: string | null;
};

export type QuestionTrap = {
  /** Позиция варианта в текущем вопросе; null — ответ не сопоставился с вариантом. */
  option_index: number | null;
  option_key: string | null;
  option_label: string | null;
  /** Подпись варианта, а для несопоставленного ответа — сам ответ студента. */
  answer_text: string;
  wrong_count: number;
  /** Доля выбравших этот вариант среди всех ответивших, 0..1. */
  share: number;
};

export type QuestionTrapsResult = {
  answered: number;
  wrong_total: number;
  enough: boolean;
  traps: QuestionTrap[];
};

/** Подпись ответа: мультивыбор RPC пишет JSON-массивом подписей. */
function answerTextOf(value: unknown): string {
  if (value == null) return "";
  const text = String(value).trim();
  if (!text) return "";
  if (text.startsWith("[")) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => String(item ?? "").trim())
          .filter(Boolean)
          .join(" + ");
      }
    } catch {
      // обычная строка, начинающаяся с «[», — оставляем как есть
    }
  }
  return text;
}

function roundShare(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 1000) / 1000;
}

/**
 * Сводка «ловушек» по строкам ответов `test_answers` одного вопроса.
 *
 * `options` — варианты вопроса в порядке показа (как их отдаёт normalizeQuestion).
 */
export function buildQuestionTraps(
  rows: readonly TrapAnswerRow[],
  options: readonly TrapsOption[],
): QuestionTrapsResult {
  const list = Array.isArray(options) ? options : [];
  let answered = 0;
  let wrongTotal = 0;
  const byAnswer = new Map<string, { text: string; count: number }>();

  for (const row of rows || []) {
    const text = answerTextOf(row?.answer_text);
    if (!text) continue;
    answered += 1;
    if (row?.is_correct !== false) continue;
    wrongTotal += 1;
    const key = normalizedAnswer(text);
    if (!key) continue;
    const current = byAnswer.get(key);
    if (current) current.count += 1;
    else byAnswer.set(key, { text, count: 1 });
  }

  const enough = answered >= TRAPS_MIN_ANSWERED;
  // Без вариантов «ловушки» бессмысленны: у свободного ответа нет неверных
  // вариантов, которые можно назвать. Порог проверяем и здесь, чтобы чистая
  // функция не зависела от того, что маршрут отсекает открытые вопросы сам.
  if (!enough || !byAnswer.size || list.length < 2) {
    return { answered, wrong_total: wrongTotal, enough, traps: [] };
  }

  // Подпись и ключ ищем среди вариантов вопроса. Подпись важнее: ключи в
  // снимке попытки перенумеровываются при перемешивании.
  const indexByLabel = new Map<string, number>();
  const indexByKey = new Map<string, number>();
  list.forEach((option, index) => {
    const label = normalizedAnswer(option?.label ?? "");
    if (label && !indexByLabel.has(label)) indexByLabel.set(label, index);
    const key = normalizedAnswer(option?.key ?? "");
    if (key && !indexByKey.has(key)) indexByKey.set(key, index);
  });

  const traps: QuestionTrap[] = [...byAnswer.values()]
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, "ru"))
    .slice(0, TRAPS_LIMIT)
    .map((item) => {
      const norm = normalizedAnswer(item.text);
      const index = indexByLabel.get(norm) ?? indexByKey.get(norm) ?? -1;
      const option = index >= 0 ? list[index] : null;
      const label = option && String(option.label ?? "").trim()
        ? String(option.label).trim()
        : null;
      const key = option && String(option.key ?? "").trim()
        ? String(option.key).trim()
        : null;
      return {
        option_index: index >= 0 ? index : null,
        option_key: key,
        option_label: label,
        answer_text: label ?? item.text,
        wrong_count: item.count,
        share: roundShare(item.count, answered),
      };
    });

  return { answered, wrong_total: wrongTotal, enough: true, traps };
}
