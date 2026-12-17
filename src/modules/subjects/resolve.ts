/**
 * У-270 — резолв строки предмета из дублей `public.subjects` (только чтение).
 *
 * Вынесено из `manifest.ts`, чтобы сам манифест (У-275/У-277) оставался в
 * бюджете файла модуля (400 строк). Ничего не меняет в БД: выбирает из уже
 * существующих дублей по `is_active` и числу модулей.
 */

/** Строка предмета из `public.subjects`; читается, но не изменяется (У-270). */
export interface SubjectRow {
  id?: string;
  slug: string;
  name?: string;
  /** Активна ли запись; дубли одного слага различаются по is_active. */
  is_active: boolean;
  /** Число модулей/разделов — вторичный критерий при нескольких активных. */
  module_count: number;
}

/**
 * Развести три строки слага `chemistry_organic_physical` (У-270): дубли одного
 * слага не создают второй движок, но резолв должен выбрать ПРАВИЛЬную строку,
 * а не первую из трёх. Ключение — канонический слаг (см. canonicalSlug).
 */
export function canonicalSlug(slug: string): string {
  const s = String(slug || "").trim().toLowerCase();
  if (s === "chemistry_organic_physical") return "organic_chemistry";
  if (s === "histology_cytology") return "histology";
  return s;
}

/**
 * Активная строка предмета из дублей одного слага (У-270, только чтение).
 *
 * Порядок приоритета:
 *  1. `is_active === true` (неактивные строки отбрасываются);
 *  2. больше модулей — строка с богаче наполнением;
 *  3. иначе — первая (стабильно).
 *
 * Не меняет БД и не переименовывает строки: выбирает из уже существующих дублей.
 */
export function resolveActiveSubjectRow(rows: readonly SubjectRow[]): SubjectRow | null {
  if (!rows.length) return null;
  const active = rows.filter((row) => row.is_active !== false);
  const pool = active.length ? active : rows;
  return [...pool].sort((a, b) => b.module_count - a.module_count)[0] ?? null;
}

/**
 * Разведение дублей: сгруппировать строки по каноническому слагу и для каждой
 * группы вернуть только активную (resolveActiveSubjectRow). Так три строки
 * `chemistry_organic_physical` становятся одним предметом с одной строкой.
 */
export function splitSubjectRowsByCanonical(rows: readonly SubjectRow[]): SubjectRow[] {
  const byCanonical = new Map<string, SubjectRow[]>();
  for (const row of rows) {
    const key = canonicalSlug(row.slug);
    const list = byCanonical.get(key);
    if (list) list.push(row);
    else byCanonical.set(key, [row]);
  }
  const resolved: SubjectRow[] = [];
  for (const group of byCanonical.values()) {
    const picked = resolveActiveSubjectRow(group);
    if (picked) resolved.push(picked);
  }
  return resolved;
}
