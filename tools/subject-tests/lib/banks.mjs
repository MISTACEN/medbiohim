// Метаданные банков «полных тестов» и чистые правила посева.
//
// Стабильный ключ банка — `slug#<номер занятия/темы>`: slug предмета плюс
// порядковый номер банка внутри предмета (meta.order, он же order_index
// модуля/теста). Ключ не зависит от заголовков: переименование модуля в
// админке не создаёт второй модуль при повторном прогоне.
//
// В БД стабильный якорь — `tests.source_key = "full:<bank>"` (уникальный
// частичный индекс tests_subject_source_key_uq). Модуль и тема находятся
// сначала через существующий тест (module_id/topic_id), и только потом по
// заголовку — см. tools/content/seed_subject_banks.mjs.

export const BANKS = {
  "legacy_qbs:biology": { subject: "biology", title: "Общая биология", order: 1 },
  legacy_ticks: { subject: "biology", title: "Паразитология", order: 2 },
  "legacy_qbs:history": { subject: "history", title: "История России", order: 1 },
  "legacy_qbs:inorganic_chemistry": { subject: "inorganic_chemistry", title: "Неорганическая химия", order: 1 },
  // ВНИМАНИЕ (SUBJ-NORMALIZE этап 2, docs/SUBJECT-NORMALIZATION-STAGE2-2026-12-21.md §5A):
  // после применения 20261221draft_subject_normalization_stage2.sql вопросы физики
  // переезжают в mechanics_electricity (88) и optics (4 mcq), математика — в
  // математический_анализ (40, 13 из них уже archived). Маппинг subject здесь
  // НЕ меняем, пока SQL не применён (иначе preflight сидера сломается); после
  // применения — обновить subject/key вместе с сидером.
  "legacy_qbs:physics": { subject: "physics", title: "Физика", order: 1 },
  "legacy_qbs:math": { subject: "math", title: "Математика", order: 1 },
  "legacy_qbs:математический_анализ": {
    subject: "математический_анализ",
    title: "Математический анализ",
    order: 1,
  },
};

/** Стабильный ключ банка: `<slug>#<номер занятия>`. */
export function bankKey(bank) {
  const meta = BANKS[bank];
  if (!meta) throw new Error(`неизвестный банк «${bank}»`);
  return `${meta.subject}#${meta.order}`;
}

/** Ключ теста в БД (он же якорь идемпотентности). */
export function testSourceKey(bank) {
  return `full:${bank}`;
}

export function moduleTitle(bank) {
  return BANKS[bank].title;
}

export function topicTitle(bank) {
  return `${BANKS[bank].title} — банк вопросов`;
}

export function testTitle(bank) {
  return `${BANKS[bank].title} — полный тест`;
}

/**
 * Каноническая строка среди дублей одного и того же естественного ключа.
 * Порядок: меньший order_index, затем меньший id — предсказуемо и без
 * зависимости от порядка выдачи БД.
 */
export function canonicalOf(rows) {
  if (!rows || !rows.length) return null;
  return [...rows].sort((a, b) => {
    const ao = Number.isFinite(Number(a.order_index)) ? Number(a.order_index) : 0;
    const bo = Number.isFinite(Number(b.order_index)) ? Number(b.order_index) : 0;
    if (ao !== bo) return ao - bo;
    return String(a.id).localeCompare(String(b.id));
  })[0];
}

/**
 * Разбор вопросов банка на «готовые» и «карантин».
 * mcq готов, если у варианта есть correct=true; иначе пробуем восстановить
 * индекс по answer (только для отчёта: сам ответ не переписываем).
 */
export function classifyQuestions(rows, { mode = "abort", parseOptions, resolveCorrectIndexes }) {
  const ready = [];
  const quarantined = [];
  for (const row of rows) {
    if (String(row.type).toLowerCase() !== "mcq") {
      ready.push(row);
      continue;
    }
    const options = parseOptions(row.options);
    if (options.some((o) => o.correct === true)) {
      ready.push(row);
      continue;
    }
    const res = resolveCorrectIndexes(options, row.answer);
    const repairable = res.indexes.length === 1 && !res.order;
    if (mode === "include") {
      ready.push(row);
      continue;
    }
    quarantined.push({
      ...row,
      repairable,
      reason: row.answer
        ? "нет options[].correct (answer распознаётся однозначно)"
        : "нет options[].correct и нет answer",
    });
  }
  return { ready, quarantined };
}

/**
 * Потолок детерминированной оценки банка: доля вопросов, которые RPC вообще
 * может засчитать (mcq с флагом + открытые с эталоном).
 */
export function readiness({ bankTotal, mcqBroken, openNoAnswer }) {
  const deterministic = Math.max(0, bankTotal - mcqBroken - openNoAnswer);
  const percent = bankTotal ? Math.round((deterministic / bankTotal) * 1000) / 10 : 0;
  return { deterministic, percent };
}

/** Публиковать ли тест: порог 0 = публиковать всегда. */
export function publishDecision(readyPercent, minPercent = 0) {
  if (!minPercent) return true;
  return readyPercent >= minPercent;
}
