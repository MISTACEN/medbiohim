/**
 * Наборы диагностикума из базы с фолбэком на код.
 *
 * Состав «Первой диагностики» раньше был зашит в `sets.ts`: любое изменение
 * требовало правки кода и деплоя. Теперь состав читается из
 * `diagnosticum_sets` (миграция `20261129000000_diagnosticum_sets.sql`), а
 * `FIRST_DIAGNOSTICUM` остаётся запасным вариантом: нет таблицы, пусто или
 * ошибка чтения — набор работает как раньше, а не исчезает.
 */
import type { AuthVariables } from "../../middleware/auth";
import { mapSetRows } from "../../../../../src/shared/diagnosticum/sets-core";
import { isMissingTable } from "./shared";
import { FIRST_DIAGNOSTICUM, type DiagnosticumSet } from "./sets";

/** Читает активные наборы. Никогда не бросает: ошибка = фолбэк на код. */
export async function loadActiveSets(
  client: AuthVariables["supabase"],
): Promise<DiagnosticumSet[]> {
  const { data, error } = await client
    .from("diagnosticum_sets")
    .select("id,title,items,is_active")
    .eq("is_active", true)
    .order("id");

  if (error) {
    if (!isMissingTable(error)) console.warn("[diagnosticum:sets:read]", error.message);
    return [FIRST_DIAGNOSTICUM];
  }

  const sets = mapSetRows(data);
  return sets.length ? sets : [FIRST_DIAGNOSTICUM];
}
