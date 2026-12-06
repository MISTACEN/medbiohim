/**
 * Ф4-05: происхождение контента — источник, версия и статус проверки.
 *
 * Правило проекта: вопрос без происхождения в банк не попадает. Здесь —
 * единственная трактовка полей, общая для схемы контента, валидатора
 * `tools/chem/validate_provenance.mjs` и миграции
 * `database/migrations/20261207_question_provenance.sql`:
 *
 * - `source` — человекочитаемое происхождение («Часть I (ДВГМУ, 2016)»,
 *   «OCR chem2-12-17»). Пусто → статус `unknown`.
 * - `version` — целое ≥ 0. 0 значит «версия не присвоена».
 * - `status`: `checked` — источник есть и версия присвоена; `draft` — источник
 *   есть, но единица ещё не сверена; `unknown` — источника нет.
 * - `checkedAt` — дата сверки (ISO, только дата).
 *
 * Функции не бросают исключений и не зависят от DOM и Node: один и тот же
 * файл импортируют и клиент, и скрипт валидации.
 */

export const PROVENANCE_STATUSES = ["checked", "draft", "unknown"] as const;
export type ProvenanceStatus = (typeof PROVENANCE_STATUSES)[number];

export type QuestionProvenance = {
  source: string | null;
  version: number;
  status: ProvenanceStatus;
  checkedAt: string | null;
};

export type ProvenanceInput = {
  source?: unknown;
  version?: unknown;
  status?: unknown;
  checkedAt?: unknown;
  checked_at?: unknown;
};

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

function cleanVersion(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  return Math.floor(numeric);
}

function cleanDate(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  const date = text.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
}

function cleanStatus(value: unknown): ProvenanceStatus | null {
  const text = String(value ?? "").trim().toLowerCase();
  return (PROVENANCE_STATUSES as readonly string[]).includes(text) ? (text as ProvenanceStatus) : null;
}

/**
 * Приводит поля к канону. `fallback` — происхождение банка целиком: если у
 * единицы источник не указан, он наследуется от сборника (так устроен архив
 * «Часть I», где источник один на весь файл).
 *
 * Статус не может быть «проверен» без источника: если кто-то разметил
 * `checked`, а `source` забыл, честнее показать `unknown`, чем поверить флагу.
 */
export function normalizeProvenance(input: ProvenanceInput = {}, fallback: ProvenanceInput = {}): QuestionProvenance {
  const source = cleanText(input.source) ?? cleanText(fallback.source) ?? null;
  const version = cleanVersion(input.version) ?? cleanVersion(fallback.version) ?? 0;
  const checkedAt = cleanDate(input.checkedAt ?? input.checked_at) ?? cleanDate(fallback.checkedAt ?? fallback.checked_at) ?? null;

  let status = cleanStatus(input.status) ?? cleanStatus(fallback.status) ?? null;
  if (!status) status = source ? (version > 0 ? "checked" : "draft") : "unknown";
  if (!source) status = "unknown";
  if (status === "checked" && version === 0) status = "draft";
  if (status === "checked" && !checkedAt) status = "draft";

  return { source, version, status, checkedAt };
}

export type ProvenanceUnit = QuestionProvenance & { id: string };

export function isProvenanced(unit: { source: string | null }): boolean {
  return Boolean(unit.source && unit.source.trim());
}

export type ProvenanceSummary = {
  total: number;
  withSource: number;
  unknown: number;
  draft: number;
  checked: number;
  /** Единицы без источника — их импорт запрещён без `--allow-unknown`. */
  missing: string[];
};

/** Счётчики для отчёта и для гейта: сколько всего, с источником, unknown. */
export function summarizeProvenance(units: readonly ProvenanceUnit[]): ProvenanceSummary {
  const summary: ProvenanceSummary = { total: units.length, withSource: 0, unknown: 0, draft: 0, checked: 0, missing: [] };
  for (const unit of units) {
    if (isProvenanced(unit)) summary.withSource += 1;
    else summary.missing.push(unit.id);
    if (unit.status === "checked") summary.checked += 1;
    else if (unit.status === "draft") summary.draft += 1;
    else summary.unknown += 1;
  }
  return summary;
}

/** Правило импорта: без источника — только по явному разрешению. */
export function canImportProvenance(units: readonly ProvenanceUnit[], options: { allowUnknown?: boolean } = {}): boolean {
  if (options.allowUnknown) return true;
  return units.every((unit) => isProvenanced(unit));
}
