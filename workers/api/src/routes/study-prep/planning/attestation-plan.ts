import { isoToday } from "./dates";
import { buildPlanDays, mergeDoneDays, normalizeDailyMinutes, planIndicators, type PlanAttestation } from "./days";
import type { PrepDay, PrepTopic } from "./types";

/** Виды аттестаций, которые могут соответствовать событию расписания. */
const EVENT_ATTESTATION_TYPE: Record<string, string> = {
  exam: "exam",
  credit: "credit",
  colloquium: "colloquium",
  control_work: "control",
};

/**
 * Состав аттестации для события (S1-D): из site_content берём опубликованную
 * аттестацию предмета нужного типа. Читается сервисным клиентом — ключи
 * attestation:* доступны authenticated лишь частично. Ошибка чтения не должна
 * ломать план: возвращаем null, и план строится только по темам.
 */
export async function loadEventAttestation(service: any, subjectSlug: string, eventKind: string): Promise<PlanAttestation | null> {
  if (!service || !subjectSlug || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(subjectSlug)) return null;
  const wanted = EVENT_ATTESTATION_TYPE[eventKind] ?? "";
  try {
    const { data, error } = await service
      .from("site_content")
      .select("payload")
      .like("key", `attestation:${subjectSlug}:%`)
      .limit(200);
    if (error) return null;
    const now = Date.now();
    const matches = (data || [])
      .map((row: any) => row?.payload)
      .filter((value: any) => value && value.is_published === true && value.slug && Array.isArray(value.stages))
      .filter((value: any) => (wanted ? value.type === wanted : true))
      .filter((value: any) => {
        const from = value.available_from ? Date.parse(value.available_from) : NaN;
        const to = value.available_to ? Date.parse(value.available_to) : NaN;
        if (Number.isFinite(from) && now < from) return false;
        if (Number.isFinite(to) && now > to) return false;
        return true;
      })
      .sort((a: any, b: any) => String(a.slug).localeCompare(String(b.slug)));
    const pick = matches[0];
    if (!pick) return null;
    const stages: any[] = Array.isArray(pick.stages) ? pick.stages : [];
    const countKind = (kind: string) =>
      stages.reduce((sum, stage) => sum + (Array.isArray(stage?.items) ? stage.items.filter((item: any) => item?.kind === kind).length : 0), 0);
    return {
      slug: String(pick.slug),
      title: String(pick.title || "Аттестация"),
      stages_count: stages.length,
      tests_count: countKind("test"),
      tasks_count: countKind("task"),
      pass_score: Number.isFinite(Number(pick.pass_score)) ? Math.round(Number(pick.pass_score)) : null,
      test_id: pick.test_id ? String(pick.test_id) : null,
    };
  } catch {
    return null;
  }
}

/** Добавляет к плану честные индикаторы готовности (S1-H). */
export function withIndicators(plan: any): any {
  const topics: PrepTopic[] = Array.isArray(plan?.topics) ? plan.topics : [];
  return { ...plan, indicators: planIndicators(topics, isoToday()) };
}

/**
 * Пересборка дней сохранённого плана (S1-G/S1-B) с переносом отметок
 * по содержанию шага: протухший план и смена дневного бюджета.
 */
export function rebuildPlanDays(
  row: { days?: unknown; topics?: unknown; event_date?: string | null; subject_slug?: string | null; mastery_pct?: number | null },
  dailyMinutes: number,
): PrepDay[] {
  return mergeDoneDays(
    Array.isArray(row.days) ? (row.days as PrepDay[]) : [],
    buildPlanDays({
      topics: Array.isArray(row.topics) ? (row.topics as PrepTopic[]) : [],
      today: isoToday(),
      eventDate: String(row.event_date),
      subjectSlug: row.subject_slug ?? null,
      readiness: row.mastery_pct ?? 0,
      dailyMinutes: normalizeDailyMinutes(dailyMinutes),
    }),
  );
}
