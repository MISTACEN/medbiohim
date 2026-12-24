/**
 * MEDBIOHIM OS — мини-приложения: подписи, дефолты блоков и чистые помощники.
 *
 * Схема хранится как чистые данные (реестр `src/shared/apps/blocks.ts`), здесь —
 * только представление и подготовка черновика к сохранению.
 */
import { BLOCK_SPECS, type AppKind, type BlockType, type DataSource } from "@/lib/apps/blocks";
import type { AppBlock } from "@/lib/api/apps";

export const KIND_LABELS: Record<AppKind, string> = {
  dashboard: "Дашборд",
  trainer: "Тренажёр",
  tracker: "Трекер",
  resource_hub: "Хаб ресурсов",
};

export const KIND_HINTS: Record<AppKind, string> = {
  dashboard: "Сводка прогресса и виджеты на одном экране",
  trainer: "Тесты, пары и карточки для активного повторения",
  tracker: "Чек-лист тем и отметки о прохождении",
  resource_hub: "Подборка материалов и ссылок по темам",
};

export const PARAM_LABELS: Record<string, string> = {
  topics: "Темы (через запятую)",
  count: "Количество",
  difficulty: "Сложность",
  shuffle: "Перемешивать",
  pairs: "Пар в раунде",
  tags: "Теги (через запятую)",
  mode: "Режим",
  include_notes: "Включать заметки",
  include_schemes: "Включать схемы",
  subject_id: "ID предмета",
  topic: "Тема",
  period_days: "Период, дней",
  metric: "Метрика",
  max_items: "Максимум элементов",
  kinds: "Типы (через запятую)",
  preset: "Пресет",
  max_sources: "Максимум источников",
};

export const ENUM_LABELS: Record<string, Record<string, string>> = {
  difficulty: { easy: "легко", medium: "средне", hard: "сложно", mixed: "смешанно" },
  mode: { due: "к повторению", all: "все", new: "новые" },
  metric: { mastery: "освоенность", errors: "ошибки", coverage: "покрытие", streak: "серия" },
  preset: { explain: "объяснить", quiz: "вопросы", summary: "конспект", questions: "вопросы к теме", case: "кейс" },
};

const DEFAULT_PARAMS: Record<BlockType, Record<string, unknown>> = {
  question_drill: { count: 10, difficulty: "mixed", shuffle: true },
  match_trainer: { pairs: 6 },
  srs_deck: { count: 20, mode: "due" },
  syllabus: { include_notes: true, include_schemes: false },
  progress_widget: { period_days: 30, metric: "mastery" },
  resource_list: { max_items: 20 },
  ai_assistant: { preset: "explain", max_sources: 4 },
};

export function makeBlock(type: BlockType, index: number): AppBlock {
  const spec = BLOCK_SPECS[type];
  return {
    id: `${type.replace(/_/g, "-")}-${index + 1}`,
    type,
    data_source: spec.data_sources[0] as DataSource,
    params: { ...DEFAULT_PARAMS[type] },
  };
}

export function blockKey(block: AppBlock, index: number): string {
  return block.id || `${block.type}-${index}`;
}

/** Список из строки ввода «через запятую / с новой строки». */
export function parseList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n;]/)) {
    const value = part.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
    if (out.length >= 20) break;
  }
  return out;
}

/** Убирает пустые значения, чтобы схема прошла валидацию реестра. */
export function normalizeBlockForSave(block: AppBlock): AppBlock {
  const params: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(block.params || {})) {
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && value.trim() === "") continue;
    if (Array.isArray(value)) {
      const list = value.map((item) => String(item).trim()).filter(Boolean);
      if (list.length) params[key] = list;
      continue;
    }
    params[key] = value;
  }
  const out: AppBlock = { type: block.type, data_source: block.data_source };
  if (block.id && block.id.trim()) out.id = block.id.trim();
  if (block.title && block.title.trim()) out.title = block.title.trim();
  if (Object.keys(params).length) out.params = params;
  if (block.text && block.text.trim()) out.text = block.text;
  return out;
}

/** Короткая строка параметров для карточки блока. */
export function blockSummary(block: AppBlock): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(block.params || {})) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      if (!value.length) continue;
      parts.push(`${PARAM_LABELS[key] || key}: ${value.join(", ")}`);
      continue;
    }
    if (typeof value === "boolean") {
      if (value) parts.push(PARAM_LABELS[key] || key);
      continue;
    }
    const label = ENUM_LABELS[key]?.[String(value)] || String(value);
    parts.push(`${PARAM_LABELS[key] || key}: ${label}`);
  }
  return parts.join(" · ");
}

export function errorMessage(
  result: { ok: boolean; error?: { message?: string; code?: string } } | null | undefined,
  fallback: string,
): string {
  return result?.error?.message || fallback;
}
