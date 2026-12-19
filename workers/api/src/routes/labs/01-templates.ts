import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { MISSING_RELATION, labsQuery } from "./shared";

import type { LabsRouter } from "./types";

/**
 * У-040b: в карточке предмета в `/labs/templates?subject=` уходит slug предмета
 * (`chemistry`, `organic_chemistry`, `inorganic_chemistry`,
 * `chemistry_organic_physical`), а `lab_templates.subject_area` допускает только
 * `physiology|biochemistry|histology|anatomy|pharmacology` (check в
 * 20261213120000_labs_public_tables.sql). Шаблоны химии заведены как
 * `biochemistry`, поэтому фильтр по слагу химии возвращал 0 — маппим слаги
 * химии в `biochemistry`, остальные значения пропускаем как есть.
 */
export const CHEMISTRY_SUBJECT_SLUGS: readonly string[] = [
  "chemistry",
  "organic_chemistry",
  "inorganic_chemistry",
  "chemistry_organic_physical",
];

export function resolveLabSubjectArea(subject: string | null | undefined): string | undefined {
  const slug = String(subject ?? "").trim();
  if (!slug) return undefined;
  return CHEMISTRY_SUBJECT_SLUGS.includes(slug.toLowerCase()) ? "biochemistry" : slug;
}

export function registerTemplateRoutes(labs: LabsRouter) {
labs.get("/templates", requireAuth, async (c) => {
  const rid = requestId();
  
  try {
    const subject = resolveLabSubjectArea(c.req.query("subject"));
    const difficulty = c.req.query("difficulty");
    
    if (difficulty && !['beginner', 'intermediate', 'advanced'].includes(difficulty)) {
      return c.json(fail("VALIDATION_ERROR", "Некорректный уровень сложности", 422, rid), 422);
    }
    
    const { data, error } = await labsQuery(c, (client) => {
      let query = client.from("lab_templates").select("*").eq("is_published", true);
      if (subject) query = query.eq("subject_area", subject);
      if (difficulty) query = query.eq("difficulty_level", difficulty);
      return query.order("created_at", { ascending: false }).limit(50);
    });
    
    if (error) {
      const code = String((error as { code?: unknown }).code || "");
      console.error("[labs:templates]", code);
      // Схема labs не опубликована в PostgREST и public-вьюх ещё нет
      // (миграция 20261107150000). Это не сбой запроса — раздел готовится:
      // отдаём пустой каталог, чтобы страница не падала в 503.
      if (MISSING_RELATION.has(code)) {
        return c.json(ok({
          items: [],
          available: false,
          note: "Раздел лабораторных готовится: каталог шаблонов ещё не опубликован.",
        }, rid));
      }
      return c.json(fail("DB_UNAVAILABLE", "Шаблоны лабораторных недоступны", 503, rid), 503);
    }
    
    return c.json(ok({ items: data || [], available: true }, rid));
  } catch (error) {
    console.error("[labs:templates]", error);
    return c.json(fail("LABS_UNAVAILABLE", "Интерактивные лаборатории временно недоступны", 503, rid), 503);
  }
});
}
