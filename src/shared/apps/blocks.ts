/**
 * OS-APP-CONSTRUCTOR-1 — реестр разрешённых блоков «мини-инструмента» (app).
 *
 * Единственный источник правды о том, что вообще может лежать в `schema`
 * приложения. Дизайн: docs/OS-APP-CONSTRUCTOR-DESIGN-2026-12-21.md (§3, §4, §7).
 * Инкремент 1: docs/OS-APP-CONSTRUCTOR-INCREMENT1-2026-12-21.md.
 *
 * Правила (дизайн §7 — XSS/JS):
 *  - схема — ЧИСТЫЕ ДАННЫЕ: ни HTML, ни JS, ни обработчиков, ни URL `javascript:`;
 *  - блоки и источники данных — только из белых списков ниже; неизвестный тип
 *    или неизвестный data_source — ошибка валидации, а не «проигнорируем»;
 *  - параметры блока — только объявленные ключи с объявленными типами и
 *    границами; лишний ключ — ошибка;
 *  - ключи `html`, `script`, `onClick`, `dangerouslySetInnerHTML`, `style`,
 *    `javascript` (в любом регистре, на любой глубине) запрещены безусловно.
 *
 * Модуль изоморфный: без React, без DOM, без браузерных API — его импортирует
 * и клиент (`src/lib/apps/blocks.ts` — тонкий реэкспорт), и воркер
 * (`workers/api/src/routes/apps.ts`, пример импорта — `workers/api/src/lib/permissions.ts`).
 * Новых зависимостей нет (в проекте нет zod) — валидация написана руками.
 *
 * Реестр MVP — 7 типов блоков по §4 дизайна. Набор `data_source` в дизайне не
 * зафиксирован; здесь он закреплён как MVP-whitelist и задокументирован:
 *   user_questions   — свои/системные банки вопросов (own_quizzes, tests);
 *   content_links    — связи «термин ↔ определение» (content_links);
 *   srs_cards        — карточки интервального повторения (srs_cards, card_packs);
 *   lectures         — лекции и их фрагменты (site_content/lectures);
 *   progress_stats   — агрегаты прогресса (progress_*, mastery);
 *   workspace_items  — элементы рабочих пространств (workspace_items);
 *   none             — блок без данных (заголовок/текст-заметка).
 */

/** Виды приложений — CHECK `os_app_definitions.kind` (§3.1 дизайна). */
export const APP_KINDS = ["dashboard", "trainer", "tracker", "resource_hub"] as const;
export type AppKind = (typeof APP_KINDS)[number];

/** Источники данных MVP. Всё остальное — 422 при создании/правке. */
export const DATA_SOURCES = [
  "user_questions",
  "content_links",
  "srs_cards",
  "lectures",
  "progress_stats",
  "workspace_items",
  "none",
] as const;
export type DataSource = (typeof DATA_SOURCES)[number];

/** Типы блоков MVP (7 типов §4). */
export const BLOCK_TYPES = [
  "question_drill", // §4.1 личный тест-драйвер
  "match_trainer", // §4.2 тренажёр-подбор «термин ↔ определение»
  "srs_deck", // §4.3 пак карточек SRS по тегу
  "syllabus", // §4.4 конспект-план перед экзаменом
  "progress_widget", // §4.5 дашборд прогресса темы
  "resource_list", // §4.6 групповой хаб ресурсов
  "ai_assistant", // §4.7 ИИ-ассистент по источнику (RAG-пресет платформы)
] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

/** Типы значений параметров блока. */
export type ParamKind = "string" | "int" | "boolean" | "string[]" | "enum";

export type ParamSpec = {
  kind: ParamKind;
  /** Для `string` — максимум символов. Для `string[]` — максимум элементов. Для `int` — максимум значения. */
  max?: number;
  /** Для `string[]` — максимум символов в одном элементе. */
  item_max?: number;
  /** Для `int` — минимум значения. */
  min?: number;
  /** Для `enum` — допустимые значения. */
  values?: readonly string[];
  required?: boolean;
};

export type BlockSpec = {
  type: BlockType;
  /** Человеческое имя для палитры блоков (§6). */
  title: string;
  /** Разрешённые `data_source`; первый — по умолчанию. */
  data_sources: readonly DataSource[];
  /** Объявленные параметры; ключи вне этого набора запрещены. */
  params: Record<string, ParamSpec>;
};

/** Границы самой схемы. */
export const SCHEMA_LIMITS = {
  /** Блоков в одном приложении. */
  maxBlocks: 24,
  /** Байт в сериализованной схеме (jsonb-объект, не больше 64 КиБ). */
  maxBytes: 65536,
  /** Символов в `title`. */
  titleMax: 120,
  /** Символов в `description`. */
  descriptionMax: 1000,
  /** Символов в `block.id` (стабильный ключ блока внутри приложения). */
  blockIdMax: 60,
  /** Символов в `block.title`. */
  blockTitleMax: 120,
  /** Диапазон сетки layout (12-колоночная сетка). */
  layoutMin: 1,
  layoutMax: 12,
  /** Символов в markdown-тексте блока. */
  textMax: 4000,
} as const;

/**
 * Запрещённые ключи схемы (сравнение по нижнему регистру).
 * Даже пустое значение такого ключа — отказ: схема не должна уметь «завести»
 * поле, которое клиент однажды начнёт исполнять (дизайн §7).
 */
export const FORBIDDEN_KEYS = [
  "html",
  "script",
  "onclick",
  "onload",
  "onerror",
  "onmouseover",
  "dangerouslysetinnerhtml",
  "style",
  "javascript",
  "css",
  "iframe",
  "srcdoc",
  "eval",
] as const;

/** Опасные подстроки в строковых значениях (после trim + нижний регистр). */
export const FORBIDDEN_VALUE_PREFIXES = ["javascript:", "vbscript:", "data:text/html"] as const;
export const FORBIDDEN_VALUE_PARTS = ["<script", "<iframe", "<style", "<svg", "onerror=", "onclick=", "onload="] as const;

/**
 * Реестр блоков MVP. Ключи параметров и их границы — контракт: воркер и клиент
 * проверяют схему этим же модулем, поэтому валидация на сервере и в UI
 * не расходятся.
 */
export const BLOCK_SPECS: Record<BlockType, BlockSpec> = {
  question_drill: {
    type: "question_drill",
    title: "Тест-драйв по темам",
    data_sources: ["user_questions"],
    params: {
      topics: { kind: "string[]", max: 12, item_max: 120 },
      count: { kind: "int", min: 1, max: 50 },
      difficulty: { kind: "enum", values: ["easy", "medium", "hard", "mixed"] },
      shuffle: { kind: "boolean" },
    },
  },
  match_trainer: {
    type: "match_trainer",
    title: "Тренажёр-подбор пар",
    data_sources: ["content_links"],
    params: {
      topics: { kind: "string[]", max: 12, item_max: 120 },
      pairs: { kind: "int", min: 2, max: 20 },
    },
  },
  srs_deck: {
    type: "srs_deck",
    title: "Пак карточек SRS",
    data_sources: ["srs_cards"],
    params: {
      tags: { kind: "string[]", max: 10, item_max: 60 },
      count: { kind: "int", min: 1, max: 100 },
      mode: { kind: "enum", values: ["due", "all", "new"] },
    },
  },
  syllabus: {
    type: "syllabus",
    title: "Конспект-план",
    data_sources: ["lectures", "content_links", "workspace_items"],
    params: {
      topics: { kind: "string[]", max: 20, item_max: 120 },
      include_notes: { kind: "boolean" },
      include_schemes: { kind: "boolean" },
    },
  },
  progress_widget: {
    type: "progress_widget",
    title: "Прогресс темы",
    data_sources: ["progress_stats"],
    params: {
      subject_id: { kind: "string", max: 36 },
      topic: { kind: "string", max: 120 },
      period_days: { kind: "int", min: 1, max: 365 },
      metric: { kind: "enum", values: ["mastery", "errors", "coverage", "streak"] },
    },
  },
  resource_list: {
    type: "resource_list",
    title: "Хаб ресурсов",
    data_sources: ["workspace_items", "lectures", "content_links"],
    params: {
      topics: { kind: "string[]", max: 20, item_max: 120 },
      max_items: { kind: "int", min: 1, max: 100 },
      kinds: { kind: "string[]", max: 6, item_max: 20 },
    },
  },
  ai_assistant: {
    type: "ai_assistant",
    title: "ИИ-ассистент по источнику",
    data_sources: ["lectures"],
    params: {
      topics: { kind: "string[]", max: 10, item_max: 120 },
      preset: {
        kind: "enum",
        values: ["explain", "quiz", "summary", "questions", "case"],
      },
      max_sources: { kind: "int", min: 1, max: 12 },
    },
  },
};

/** Человекочитаемый список типов (для палитры и сообщений об ошибках). */
export const BLOCK_TYPE_TITLES: Record<BlockType, string> = Object.fromEntries(
  BLOCK_TYPES.map((type) => [type, BLOCK_SPECS[type].title]),
) as Record<BlockType, string>;

/** Источники, допустимые для типа блока (пустой массив — неизвестный тип). */
export function dataSourcesFor(type: string): readonly DataSource[] {
  return isBlockType(type) ? BLOCK_SPECS[type].data_sources : [];
}

export function isBlockType(value: unknown): value is BlockType {
  return typeof value === "string" && (BLOCK_TYPES as readonly string[]).includes(value);
}

export function isDataSource(value: unknown): value is DataSource {
  return typeof value === "string" && (DATA_SOURCES as readonly string[]).includes(value);
}

export function isAppKind(value: unknown): value is AppKind {
  return typeof value === "string" && (APP_KINDS as readonly string[]).includes(value);
}

/**
 * Описание полей записи `os_app_definitions` — данные вместо zod (в проекте его
 * нет, новых зависимостей не добавляем). Используется `validateAppDefinition`
 * и маршрутом POST/PATCH; формат совпадает с CHECK миграции
 * database/migrations/20261221draft_os_app_definitions.sql.
 */
export const osAppDefinitionSchema = {
  kind: { values: APP_KINDS, required: true },
  title: { min: 1, max: SCHEMA_LIMITS.titleMax, required: true },
  description: { max: SCHEMA_LIMITS.descriptionMax, required: false },
  is_public: { kind: "boolean" as const, required: false },
  schema: { kind: "object" as const, required: true },
} as const;

// ---------------------------------------------------------------------------
// Валидация (руками, без zod — новых зависимостей нет).
// ---------------------------------------------------------------------------

export type ValidationResult = { ok: true; errors: [] } | { ok: false; errors: string[] };

function failWith(errors: string[], message: string): void {
  errors.push(message);
}

/** Запрещённый ключ на любой глубине и в любом регистре (дизайн §7, XSS/JS). */
function scanForbiddenKeys(value: unknown, errors: string[], path: string): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) scanForbiddenKeys(value[i], errors, `${path}[${i}]`);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if ((FORBIDDEN_KEYS as readonly string[]).includes(key.toLowerCase())) {
      failWith(errors, `${path}.${key}: ключ «${key}» запрещён (XSS/JS, дизайн §7)`);
      continue;
    }
    scanForbiddenKeys(child, errors, `${path}.${key}`);
  }
}

/**
 * Опасное строковое значение: URL `javascript:`/`vbscript:`/data:text/html
 * или фрагмент разметки/обработчика. Проверка по trim + lowercase.
 */
export function isDangerousString(value: string): boolean {
  const text = value.trim().toLowerCase();
  if (!text) return false;
  // Опасная схема URL ловится и в середине строки: «см. data:text/html,<svg onload=1>».
  for (const prefix of FORBIDDEN_VALUE_PREFIXES) if (text.includes(prefix)) return true;
  for (const part of FORBIDDEN_VALUE_PARTS) if (text.includes(part)) return true;
  return false;
}

function validateParam(spec: ParamSpec, value: unknown, path: string, errors: string[]): void {
  if (value === undefined || value === null) {
    if (spec.required) failWith(errors, `${path}: обязательный параметр отсутствует`);
    return;
  }
  switch (spec.kind) {
    case "string": {
      if (typeof value !== "string") {
        failWith(errors, `${path}: ожидается строка`);
        return;
      }
      if (isDangerousString(value)) failWith(errors, `${path}: недопустимое значение (HTML/JS/URL javascript:)`);
      if (spec.max !== undefined && value.length > spec.max) failWith(errors, `${path}: не длиннее ${spec.max} символов`);
      return;
    }
    case "int": {
      if (!Number.isInteger(value as number)) {
        failWith(errors, `${path}: ожидается целое число`);
        return;
      }
      const n = value as number;
      if (spec.min !== undefined && n < spec.min) failWith(errors, `${path}: не меньше ${spec.min}`);
      if (spec.max !== undefined && n > spec.max) failWith(errors, `${path}: не больше ${spec.max}`);
      return;
    }
    case "boolean": {
      if (typeof value !== "boolean") failWith(errors, `${path}: ожидается boolean`);
      return;
    }
    case "string[]": {
      if (!Array.isArray(value)) {
        failWith(errors, `${path}: ожидается массив строк`);
        return;
      }
      if (spec.max !== undefined && value.length > spec.max) {
        failWith(errors, `${path}: не больше ${spec.max} элементов`);
        return;
      }
      value.forEach((item, index) => {
        if (typeof item !== "string") {
          failWith(errors, `${path}[${index}]: ожидается строка`);
          return;
        }
        if (isDangerousString(item)) failWith(errors, `${path}[${index}]: недопустимое значение`);
        else if (spec.item_max !== undefined && item.length > spec.item_max) {
          failWith(errors, `${path}[${index}]: не длиннее ${spec.item_max} символов`);
        }
      });
      return;
    }
    case "enum": {
      if (typeof value !== "string" || !(spec.values ?? []).includes(value)) {
        failWith(errors, `${path}: допустимые значения — ${(spec.values ?? []).join(", ")}`);
      }
      return;
    }
  }
}

/** Позиция блока на 12-колоночной сетке (необязательная). */
const LAYOUT_KEYS = new Set(["x", "y", "w", "h", "row"]);
function validateLayout(value: unknown, path: string, errors: string[]): void {
  if (value === undefined || value === null) return;
  if (typeof value !== "object" || Array.isArray(value)) {
    failWith(errors, `${path}: ожидается объект`);
    return;
  }
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!LAYOUT_KEYS.has(key)) {
      failWith(errors, `${path}.${key}: неизвестный ключ layout`);
      continue;
    }
    if (!Number.isInteger(raw as number)) {
      failWith(errors, `${path}.${key}: ожидается целое число`);
      continue;
    }
    const n = raw as number;
    if (n < 0) failWith(errors, `${path}.${key}: не меньше 0`);
    if (key === "w" && n > SCHEMA_LIMITS.layoutMax) failWith(errors, `${path}.${key}: не больше ${SCHEMA_LIMITS.layoutMax}`);
  }
}

/** Ключи блока, разрешённые помимо `params` (всё остальное — ошибка). */
const BLOCK_KEYS = new Set(["id", "type", "title", "data_source", "params", "layout", "text"]);

function validateBlock(block: unknown, path: string, errors: string[]): void {
  if (!block || typeof block !== "object" || Array.isArray(block)) {
    failWith(errors, `${path}: блок — JSON-объект`);
    return;
  }
  const record = block as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!BLOCK_KEYS.has(key)) failWith(errors, `${path}.${key}: неизвестный ключ блока`);
  }
  if (record.id !== undefined) {
    if (typeof record.id !== "string" || !/^[a-z0-9][a-z0-9_-]*$/.test(record.id) || record.id.length > SCHEMA_LIMITS.blockIdMax) {
      failWith(errors, `${path}.id: латиница/цифры/«_»/«-», не длиннее ${SCHEMA_LIMITS.blockIdMax} символов`);
    }
  }
  if (record.title !== undefined) {
    if (typeof record.title !== "string" || record.title.trim().length > SCHEMA_LIMITS.blockTitleMax) {
      failWith(errors, `${path}.title: строка до ${SCHEMA_LIMITS.blockTitleMax} символов`);
    }
  }
  const type = record.type;
  if (!isBlockType(type)) {
    failWith(errors, `${path}.type: неизвестный тип блока «${String(type)}»`);
    return;
  }
  const spec = BLOCK_SPECS[type];
  const source = record.data_source;
  if (typeof source !== "string" || !isDataSource(source)) {
    failWith(errors, `${path}.data_source: неизвестный источник данных «${String(source)}»`);
  } else if (!(spec.data_sources as readonly string[]).includes(source)) {
    failWith(errors, `${path}.data_source: источник «${source}» не разрешён для блока ${type}`);
  }
  if (record.params !== undefined) {
    if (!record.params || typeof record.params !== "object" || Array.isArray(record.params)) {
      failWith(errors, `${path}.params: ожидается объект параметров`);
    } else {
      const params = record.params as Record<string, unknown>;
      for (const key of Object.keys(params)) {
        const paramSpec = spec.params[key];
        if (!paramSpec) {
          failWith(errors, `${path}.params.${key}: неизвестный параметр блока ${type}`);
          continue;
        }
        validateParam(paramSpec, params[key], `${path}.params.${key}`, errors);
      }
    }
  }
  validateLayout(record.layout, `${path}.layout`, errors);
  if (record.text !== undefined) {
    if (typeof record.text !== "string" || record.text.length > SCHEMA_LIMITS.textMax) {
      failWith(errors, `${path}.text: markdown до ${SCHEMA_LIMITS.textMax} символов`);
    } else if (isDangerousString(record.text)) {
      failWith(errors, `${path}.text: недопустимое содержимое (HTML/JS)`);
    }
  }
}

/**
 * Канонический формат схемы (MVP, задокументирован в
 * docs/OS-APP-CONSTRUCTOR-INCREMENT1-2026-12-21.md):
 *   { "blocks": [ { "id"?, "type", "data_source", "params"?, "layout"?, "text"? }, ... ] }
 * Объект-обёртка (а не голый массив, как в §3.1 дизайна), чтобы добавить
 * глобальный layout/тему в следующих инкрементах без смены формата.
 */
export function validateAppSchema(schema: unknown): ValidationResult {
  const errors: string[] = [];
  scanForbiddenKeys(schema, errors, "schema");
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) {
    failWith(errors, "schema: ожидается JSON-объект { blocks: [...] }");
    return { ok: false, errors };
  }
  const record = schema as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (key !== "blocks") failWith(errors, `schema.${key}: неизвестный ключ схемы (допустим только blocks)`);
  }
  if (!Array.isArray(record.blocks)) {
    failWith(errors, "schema.blocks: обязателен массив блоков");
  } else if (record.blocks.length === 0) {
    failWith(errors, "schema.blocks: нужен хотя бы один блок");
  } else {
    if (record.blocks.length > SCHEMA_LIMITS.maxBlocks) {
      failWith(errors, `schema.blocks: не больше ${SCHEMA_LIMITS.maxBlocks} блоков`);
    }
    record.blocks.forEach((block, index) => validateBlock(block, `schema.blocks[${index}]`, errors));
  }
  try {
    if (JSON.stringify(schema).length > SCHEMA_LIMITS.maxBytes) {
      failWith(errors, `schema: сериализованный размер не больше ${SCHEMA_LIMITS.maxBytes} байт`);
    }
  } catch {
    failWith(errors, "schema: не сериализуется в JSON");
  }
  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}

/** Определение приложения целиком (POST/PATCH /apps): поля + схема. */
export function validateAppDefinition(definition: unknown): ValidationResult {
  const errors: string[] = [];
  if (!definition || typeof definition !== "object" || Array.isArray(definition)) {
    failWith(errors, "ожидается JSON-объект приложения");
    return { ok: false, errors };
  }
  const record = definition as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(key in osAppDefinitionSchema)) failWith(errors, `${key}: неизвестное поле приложения`);
  }
  const kind = record.kind;
  if (typeof kind !== "string" || !isAppKind(kind)) {
    failWith(errors, `kind: допустимые значения — ${APP_KINDS.join(", ")}`);
  }
  const title = record.title;
  if (typeof title !== "string" || title.trim().length < 1 || title.length > SCHEMA_LIMITS.titleMax) {
    failWith(errors, `title: обязательно и не длиннее ${SCHEMA_LIMITS.titleMax} символов`);
  }
  if (record.description !== undefined) {
    if (typeof record.description !== "string" || record.description.length > SCHEMA_LIMITS.descriptionMax) {
      failWith(errors, `description: не длиннее ${SCHEMA_LIMITS.descriptionMax} символов`);
    }
  }
  if (record.is_public !== undefined && typeof record.is_public !== "boolean") {
    failWith(errors, "is_public: ожидается boolean");
  }
  if (!("schema" in record)) {
    failWith(errors, "schema: обязательное поле");
  } else {
    const schemaResult = validateAppSchema(record.schema);
    if (!schemaResult.ok) errors.push(...schemaResult.errors);
  }
  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}

