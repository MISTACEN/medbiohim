/**
 * Полный разбор тестового вопроса: ключ кэша, схема записи и промпт.
 *
 * Разбор принадлежит вопросу, а не студенту. Поэтому в промпт не попадают ни
 * выбранный ответ, ни имя, ни id пользователя: иначе одинаковый вопрос давал бы
 * разный текст и кэш перестал бы работать (1816 вопросов × повторы быстро
 * съедают квоту модели). Персональные данные остаются на клиенте.
 *
 * Модуль намеренно без внешних зависимостей: его читают и воркер, и node:test,
 * а промпт проверяется как текст.
 */

/** Префикс ключа в `site_content`. Полный ключ — `breakdown:<uuid>`. */
export const BREAKDOWN_KEY_PREFIX = "breakdown:";

/**
 * Версия формата payload. Растёт, когда меняется смысл полей: старые записи
 * тогда остаются читаемыми, но POST без `force` их перегенерирует.
 */
export const BREAKDOWN_SCHEMA_VERSION = 2; // v2: источник не выдумывается, спорный ключ объясняется

/** Потолок на markdown: site_content — jsonb, гигантский ответ там не нужен. */
export const BREAKDOWN_MAX_CHARS = 20000;

export type BreakdownRecord = {
  question_id: string;
  subject_slug: string | null;
  markdown: string;
  model: string | null;
  generated_at: string;
  schema_version: number;
};

/** Ключ кэша. UUID нормализуем: регистр в запросе не должен плодить копии. */
export function breakdownKey(questionId: string): string {
  return BREAKDOWN_KEY_PREFIX + String(questionId ?? "").trim().toLowerCase();
}

/** Обрезает хвосты и длину; пустой ответ модели разбором не считается. */
export function cleanBreakdownMarkdown(value: unknown): string {
  const text = String(value ?? "").replace(/\r\n?/g, "\n").trim();
  return text.length > BREAKDOWN_MAX_CHARS ? text.slice(0, BREAKDOWN_MAX_CHARS) : text;
}

function isoOrEpoch(value: unknown): string {
  const text = String(value ?? "").trim();
  return text && !Number.isNaN(Date.parse(text)) ? text : new Date(0).toISOString();
}

/**
 * Читает payload из `site_content` в строгую форму.
 *
 * Возвращает null, если строка не разбор (чужой ключ, мусор после ручной
 * правки): вызывающий считает такой ответ отсутствующим и генерирует заново,
 * вместо того чтобы отдать клиенту пустой markdown.
 */
export function normalizeBreakdownRecord(payload: unknown, questionId: string): BreakdownRecord | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const row = payload as Record<string, unknown>;
  const markdown = cleanBreakdownMarkdown(row.markdown);
  if (!markdown) return null;
  const storedId = String(row.question_id ?? "").trim().toLowerCase();
  if (storedId && storedId !== String(questionId).trim().toLowerCase()) return null;
  const model = row.model == null ? null : (String(row.model).trim().slice(0, 120) || null);
  const subjectSlug = row.subject_slug == null ? null : (String(row.subject_slug).trim().slice(0, 80) || null);
  const version = Number(row.schema_version);
  return {
    question_id: String(questionId).trim().toLowerCase(),
    subject_slug: subjectSlug,
    markdown,
    model,
    generated_at: isoOrEpoch(row.generated_at),
    schema_version: Number.isFinite(version) && version > 0 ? Math.trunc(version) : 0,
  };
}

/** Нужно ли перегенерировать запись при POST без `force`. */
export function isStaleBreakdown(record: BreakdownRecord | null): boolean {
  return !record || record.schema_version < BREAKDOWN_SCHEMA_VERSION;
}

/** Готовый payload для upsert в `site_content`. */
export function breakdownPayload(input: {
  questionId: string;
  subjectSlug?: string | null;
  markdown: string;
  model?: string | null;
  generatedAt?: string;
}): BreakdownRecord {
  return {
    question_id: String(input.questionId).trim().toLowerCase(),
    subject_slug: input.subjectSlug ? String(input.subjectSlug).slice(0, 80) : null,
    markdown: cleanBreakdownMarkdown(input.markdown),
    model: input.model ? String(input.model).slice(0, 120) : null,
    generated_at: input.generatedAt || new Date().toISOString(),
    schema_version: BREAKDOWN_SCHEMA_VERSION,
  };
}

/**
 * Есть ли вопрос в снимке попытки/сессии.
 *
 * `question_snapshot` — массив объектов с `id`, `question_ids` — массив строк.
 * jsonb может прийти строкой (старые клиенты писали JSON.stringify), поэтому
 * разбираем оба вида и не падаем на неожиданной форме.
 */
export function snapshotHasQuestion(value: unknown, questionId: string): boolean {
  let rows = value;
  if (typeof rows === "string") {
    try { rows = JSON.parse(rows); } catch { return false; }
  }
  if (!Array.isArray(rows)) return false;
  const wanted = String(questionId).trim().toLowerCase();
  return rows.some((item) => {
    const id = item && typeof item === "object" ? (item as Record<string, unknown>).id : item;
    return String(id ?? "").trim().toLowerCase() === wanted;
  });
}

/**
 * Системная часть промпта. Тот же голос, что у разбора ошибки в
 * `components/tests/ExplainWithAi`, но без «моего ответа»: разбор общий.
 */
const EFFECT_KEYS =
  "no2, so3h, cn, cho, cooh, coor, conh2, ccl3, cf3, nh3plus, nr3plus, no, f, cl, br, i, " +
  "oh, or, nh2, nr2, nhcor, ocor, o-minus, sr, ch3, ethyl, isopropyl, tbu, carbonyl, phenyl";

/**
 * Системная часть промпта. Тот же контракт, что у «Полного разбора» на клиенте
 * (`buildFullPrompt` в `components/tests/ExplainWithAi`): семь разделов, запрет
 * LaTeX, чипы структур и эффектов. Держать их одинаковыми важно — иначе кэш
 * отдаёт студенту один разбор, а локальный режим другой.
 */
export const BREAKDOWN_SYSTEM_PROMPT = [
  "Ты — преподаватель медицинского вуза и разбираешь тестовый вопрос так же подробно, как разбор варианта контрольной работы: студент должен понять тему, а не угадать букву.",
  "Полнота важнее краткости: 400–800 слов, без повтора текста вопроса и без воды.",
  "Если ключ расходится с химией — скажи это прямо одной строкой в разделе «Решение по шагам», но не подгоняй разбор под ключ.",
  "Структура ответа обязательна — ровно эти семь разделов, заголовками `##`, в этом порядке и с этими названиями:",
  "## Что требует задание",
  "Своими словами: что дано → что нужно найти → в какой форме записать ответ (номер варианта, ряд «А-2, Б-3», формула, число). Скажи, сколько пунктов в ответе и что считается полным ответом.",
  "## Что нужно знать",
  "3–6 правил и определений, на которых держится решение. По одному пункту на правило: название, определение в одну строку, формула или признак.",
  "## Решение по шагам",
  "Нумерованные шаги: что делаем и почему именно так. На каждом шаге — формула, структурная схема или расчёт.",
  "Если задача на перебор (изомеры, конформеры, варианты) — сначала посчитай, сколько всего должно быть (DBE = (2C + 2 + N − H − X)/2, 2ⁿ для n стереоцентров), потом перечисляй и в конце сверь число.",
  "Если нужен механизм — по стадиям: атака → интермедиат → перегруппировка → отщепление, с зарядами и резонансными структурами.",
  "Если сравниваешь два вещества (устойчивость, кислотность, скорость) — дай таблицу сравнения по признакам, а не абзац.",
  "## Почему не другие варианты",
  "Таблица `вариант → почему не подходит`: по строке на каждый неверный вариант. Причина должна быть химической («ориентирует в орто/пара, а в задании мета»), а не «не подходит по смыслу».",
  "Если задание на соответствие — таблица `левый → правый` и одна строка с итоговым рядом: «А-2, Б-3, В-1». Если на упорядочивание — таблица `позиция → вещество → почему` и итоговый ряд «1 → …, 2 → …, 3 → …».",
  "Если варианты ответа — рисунки, которых ты не видишь, разбирай признаки выбора (аксиальные/экваториальные связи, 1,3-диаксиальные взаимодействия, торсионное и угловое напряжение) и не описывай конкретный рисунок.",
  "## Типичная ошибка",
  "Одна конкретная ошибка, которую в этом задании делают чаще всего, и как её не допустить: что путают, на что смотреть, как проверить себя за десять секунд.",
  "## Проверь себя",
  "2–3 вопроса себе с коротким ответом в скобках; последний — «что изменится, если …» (заместитель, растворитель, температура, положение связи).",
  "## Источник",
  "Учебник и глава, например «Травень, т. 1, гл. 5». Том и главу указывай, только если знаешь; номер страницы не выдумывай никогда. Если главу не помнишь — назови тему курса и раздел лекции.",
  "Формулы — только юникодом с подстрочными и надстрочными знаками: C₂H₅OH, H₃O⁺, CH₃–CH₂–OH, sp², π, σ, ⇌, →. Никакого LaTeX: ни $…$, ни \\[…\\], ни \\text{}, ни \\rightleftharpoons.",
  "Структурные формулы — чипами `[chem:SMILES|Название]`, не больше трёх на разбор, каждый чип отдельной строкой. `[smiles:SMILES|Название]` — только если уверен в SMILES: неверная формула хуже, чем её отсутствие.",
  `Электронные эффекты — токенами {{eff:key}}, тогда на сайте появляется чип с расшифровкой. Разрешённые ключи: ${EFFECT_KEYS}. Не заменяй чип словами «−M-эффект», но рядом объясняй словами, что эффект делает с плотностью.`,
  "Сопряжение различай строго: π,π — две π-связи через одну σ-связь; p,π — неподелённая пара гетероатома и π-связь. −M объясняй поляризацией π-связи и низкой π*-орбиталью, а не «притягиванием пары».",
  "Таблицы — markdown-ом (| … | … |). Не выдумывай ISBN, страницы и номера глав.",
].join("\n");

/**
 * Пользовательская часть промпта: только содержание вопроса.
 *
 * Ни `chosen`, ни `user_id`, ни `email` сюда не передаются — кэш общий.
 */
export function buildBreakdownPrompt(input: {
  question: string;
  options?: Array<{ key?: string; label: string }>;
  reference?: string | null;
  explanation?: string | null;
  subjectName?: string | null;
  topicTitle?: string | null;
}): string {
  const question = String(input.question ?? "").trim().slice(0, 8000);
  const options = (Array.isArray(input.options) ? input.options : [])
    .map((option) => ({ key: String(option?.key ?? "").trim(), label: String(option?.label ?? "").trim() }))
    .filter((option) => option.label)
    .slice(0, 10);
  const reference = String(input.reference ?? "").trim().slice(0, 4000);
  const explanation = String(input.explanation ?? "").trim().slice(0, 4000);
  const subjectName = String(input.subjectName ?? "").trim().slice(0, 120);
  const topicTitle = String(input.topicTitle ?? "").trim().slice(0, 200);

  return [
    subjectName ? `Предмет: «${subjectName}».` : "",
    topicTitle ? `Тема: «${topicTitle}».` : "",
    "Разбери тестовый вопрос и объясни его так, чтобы студент справился сам в следующий раз.",
    "",
    `Вопрос: ${question}`,
    options.length
      ? "Варианты:\n" + options.map((option, index) => `${option.key || index + 1}) ${option.label}`).join("\n")
      : "",
    reference ? `Ответ в ключе: ${reference}` : "Ключа в источнике нет — определи верный ответ сам.",
    // Пояснение кафедры — тот же публичный материал теста, что видит студент в
    // режиме банка; секретов пользователя в нём нет.
    explanation ? `Пояснение кафедры: ${explanation}` : "",
    "",
    "Сначала сам проверь и вопрос, и ключ — по факту, а не по формулировке.",
    "Если варианты ответа — рисунки, не делай вид, что видишь их: объясни, какие признаки сравнивать на таких рисунках.",
  ].filter(Boolean).join("\n");
}
