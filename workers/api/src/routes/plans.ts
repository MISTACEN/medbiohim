import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { cached } from "../lib/cache";
import { getRedis } from "../lib/redis";

const plans = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** `waitUntil` есть только в реальном Worker; в тестах контекста нет. */
function waitUntilOf(c: any) {
  try {
    return (task: Promise<unknown>) => c.executionCtx.waitUntil(task);
  } catch {
    return undefined;
  }
}

/** Разбор необязательного числового фильтра: null — не задан, NaN — ошибка. */
function parseOptionalNumber(value: string | undefined, max: number) {
  if (value == null || value.trim() === "") return null;
  const number = Number(value);
  return Number.isInteger(number) && number > 0 && number <= max ? number : Number.NaN;
}

/** Служебная ошибка: не-200 ответ плана нельзя класть в кэш. */
class PlanNotCacheableError extends Error {
  response: Response;
  constructor(response: Response) {
    super("subject plan response is not cacheable");
    this.response = response;
  }
}

// Compatibility alias used by older clients — same data as GET /curriculum
plans.get("/plans", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  try {
    let { data, error }: { data: any[] | null; error: any } = await supabase
      .from("curriculum_items")
      .select("id,subject_id,module_id,topic_id,course_number,semester,item_type,title,description,planned_date,due_at,order_index,is_required,is_active,source,metadata,subjects(name,slug,course_number,semester)")
      .eq("is_active", true)
      .order("course_number", { ascending: true })
      .order("semester", { ascending: true })
      .order("order_index", { ascending: true })
      .limit(1000);
    if (error) {
      console.warn("[plans:/plans]", String(error.message || "").slice(0, 160));
      const plain = await supabase
        .from("curriculum_items")
        .select("id,subject_id,module_id,topic_id,course_number,semester,item_type,title,description,planned_date,due_at,order_index,is_required,is_active,source,metadata")
        .eq("is_active", true)
        .order("course_number", { ascending: true })
        .order("semester", { ascending: true })
        .order("order_index", { ascending: true })
        .limit(1000);
      data = plain.data;
      error = plain.error;
    }
    if (error) {
      return c.json(ok({ items: [], degraded: true, service_notice: "Учебный план временно недоступен.", source: "supabase_curriculum" }, rid));
    }
    return c.json(ok({ items: data || [], count: (data || []).length, source: "supabase_curriculum" }, rid));
  } catch (err) {
    console.error("[plans:/plans]", err);
    return c.json(ok({ items: [], degraded: true, service_notice: "Учебный план временно недоступен.", source: "supabase_curriculum" }, rid));
  }
});

plans.get("/subjects-catalog", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  try {
    const { data, error } = await supabase
      .from("subjects")
      .select("id,slug,name,short_name,course_number,semester,specialty_slug,control_type,credits,total_hours,color_hex")
      .eq("is_active", true)
      .limit(300);
    if (error) {
      console.error("[plans:subjects-catalog]", error.message);
      const { body, status } = fail("DB_UNAVAILABLE", "Каталог недоступен", 503, rid);
      return c.json(body, status as 503);
    }
    const items = (data || []).map((item) => ({
      ...item,
      title: item.short_name || item.name,
      course: item.course_number,
    }));
    return c.json(ok({ items }, rid));
  } catch (error) {
    console.error("[plans:subjects-catalog]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Каталог недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

plans.get("/subject-plans", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  // У-387: главная просила три `/subject-plans/:slug` подряд (по одному на
  // предмет дня). `?slugs=a,b,c` отдаёт те же планы одним ответом: клиент
  // делает один запрос вместо N, логика плана не дублируется.
  const slugsParam = c.req.query("slugs");
  if (slugsParam) {
    // Формат токена: `slug`, `slug:course` или `slug:course:semester` — курс и
    // семестр у предметов дня могут различаться, поэтому они едут с каждым.
    const specs = [...new Set(String(slugsParam).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean))].slice(0, 8);
    if (!specs.length) {
      const { body, status } = fail("VALIDATION_ERROR", "slugs пуст", 422, rid);
      return c.json(body, status as 422);
    }
    const positive = (value: string | undefined): number | null => {
      const number = Number(value);
      return value && Number.isInteger(number) && number > 0 ? number : null;
    };
    const items = await Promise.all(specs.map(async (spec) => {
      const [slug, courseRaw, semesterRaw] = spec.split(":");
      try {
        const response = await resolveSubjectPlan(c, slug, positive(courseRaw), positive(semesterRaw));
        const payload = (await response.json()) as { ok?: boolean; data?: { plan?: unknown; available?: boolean; source?: string }; error?: { code?: string } };
        if (response.status === 200 && payload?.ok !== false) {
          return { slug, available: Boolean(payload?.data?.available), plan: payload?.data?.plan ?? null, source: payload?.data?.source ?? null };
        }
        return { slug, available: false, plan: null, error: payload?.error?.code || `HTTP_${response.status}` };
      } catch {
        return { slug, available: false, plan: null, error: "DB_UNAVAILABLE" };
      }
    }));
    return c.json(ok({ items }, rid));
  }
  try {
    const { data, error } = await supabase
      .from("curriculum_items")
      .select("subject_id,course_number,semester,subjects(slug,name)")
      .eq("is_active", true)
      .limit(500);
    if (error) {
      console.error("[plans:list]", error.message);
      const { body, status } = fail("DB_UNAVAILABLE", "Учебные планы недоступны", 503, rid);
      return c.json(body, status as 503);
    }
    const unique = new Map<string, { slug: string; subject_slug: string; title: string; course: number | null; semester: number | null }>();
    for (const row of data || []) {
      const subject = row.subjects as unknown as { slug?: string | null; name?: string | null } | null;
      if (!subject?.slug) continue;
      if (!unique.has(subject.slug)) {
        unique.set(subject.slug, {
          slug: subject.slug,
          subject_slug: subject.slug,
          title: subject.name || subject.slug,
          course: row.course_number ?? null,
          semester: row.semester ?? null,
        });
      }
    }
    return c.json(ok({ items: [...unique.values()] }, rid));
  } catch (error) {
    console.error("[plans:list]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Учебные планы недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

/**
 * План одного предмета. Вынесено из обработчика, чтобы bulk-запрос (`?slugs=`)
 * переиспользовал ту же цепочку (site_content → RPC → curriculum_items), а не
 * вторую копию. Возвращает готовый JSON-ответ воркера.
 */
async function resolveSubjectPlan(c: any, slug: string, courseOverride?: number | null, semesterOverride?: number | null): Promise<Response> {
  const rid = requestId();
  const supabase = c.get("supabase");
  // Планы кафедры из site_content (subject_plan:<slug>): правка в БД
  // применяется без деплоя статики, поэтому список слагов — только те, для
  // которых в site_content есть размеченный план.
  const allowedPlanSlugs = new Set([
    "histology",
    "physiology",
    "organic_chemistry",
    "chemistry_organic_physical",
    "optics",
    "probability",
    "informatics",
  ]);
  const databaseSlug = slug === "organic_chemistry" ? "chemistry_organic_physical" : slug;

  const requestedCourse = courseOverride != null ? courseOverride : parseOptionalNumber(c.req.query("course"), 8);
  const requestedSemester = semesterOverride != null ? semesterOverride : parseOptionalNumber(c.req.query("semester"), 16);
  if (Number.isNaN(requestedCourse) || Number.isNaN(requestedSemester)) {
    const { body, status } = fail("VALIDATION_ERROR", "Invalid course or semester filter", 422, rid);
    return c.json(body, status as 422);
  }

  try {
    if (allowedPlanSlugs.has(slug)) {
      const { data: restored, error: rpcError } = await supabase.rpc("medbiohim_get_student_subject_plan", {
        p_subject_slug: slug,
        p_course_number: requestedCourse,
        p_semester: requestedSemester,
      });
      if (rpcError) {
        if (String(rpcError.code || "") === "42501") {
          const { body, status } = fail("FORBIDDEN", "Доступ к учебному плану доступен участникам МБХ", 403, rid);
          return c.json(body, status as 403);
        }
        console.error("[plans:student-rpc]", {
          code: String(rpcError.code || "").slice(0, 32),
        });
      } else {
        const subject = restored?.subject && typeof restored.subject === "object" ? restored.subject : null;
        const sourcePlan = restored?.plan && typeof restored.plan === "object" ? restored.plan : null;
        if (subject && sourcePlan && Array.isArray(sourcePlan.weeks) && sourcePlan.weeks.length > 0) {
          const weeks = sourcePlan.weeks.map((week: any, index: number) => ({
            ...week,
            n: week?.n ?? week?.week ?? index + 1,
            week: week?.week ?? week?.n ?? index + 1,
            date: week?.date || week?.planned_date || null,
            lecture: week?.lecture || "",
            practice: week?.practice || "",
            preparations: Array.isArray(week?.preparations) ? week.preparations : [],
          }));
          const plan = {
            ...sourcePlan,
            subject: subject.name || sourcePlan.subject || slug,
            subject_slug: subject.slug || databaseSlug,
            description: subject.description || sourcePlan.description || "",
            course_number: subject.course_number ?? sourcePlan.course ?? requestedCourse,
            semester: subject.semester ?? sourcePlan.semester ?? requestedSemester,
            control: subject.control_type ?? sourcePlan.control ?? sourcePlan.control_type ?? null,
            hours: {
              lecture: subject.lecture_hours ?? sourcePlan.hours?.lecture ?? sourcePlan.lecture_hours ?? null,
              practice: subject.practice_hours ?? sourcePlan.hours?.practice ?? sourcePlan.practice_hours ?? null,
              self_study: subject.self_study_hours ?? sourcePlan.hours?.self_study ?? sourcePlan.self_study_hours ?? null,
              total: subject.total_hours ?? sourcePlan.hours?.total ?? sourcePlan.total_hours ?? null,
            },
            total_hours: subject.total_hours ?? sourcePlan.total_hours ?? sourcePlan.hours?.total ?? null,
            credits: subject.credits ?? sourcePlan.credits ?? null,
            note: sourcePlan.note || sourcePlan.source_note || "",
            source: "site_content",
            weeks,
          };
          return c.json(ok({
            plan,
            subject,
            schedule_count: null,
            schedule_sample: [],
            available: true,
            source: "site_content",
          }, rid));
        }
      }
    }

    let subjectQuery = supabase
      .from("subjects")
      .select("id,slug,name,course_number,semester,control_type,total_hours,credits,lecture_hours,practice_hours,self_study_hours,description")
      .eq("slug", databaseSlug)
      .eq("is_active", true);
    if (requestedCourse != null) subjectQuery = subjectQuery.eq("course_number", requestedCourse);
    if (requestedSemester != null) subjectQuery = subjectQuery.eq("semester", requestedSemester);
    const { data: subjectRows, error: subjectError } = await subjectQuery
      .order("course_number", { ascending: true })
      .order("semester", { ascending: true })
      .limit(1);
    const subject = subjectRows?.[0] || null;
    if (subjectError || !subject) {
      const { body, status } = fail("NOT_FOUND", "Учебный план не найден", 404, rid);
      return c.json(body, status as 404);
    }
    const { data: items, error } = await supabase
      .from("curriculum_items")
      .select("id,title,description,item_type,planned_date,due_at,order_index,is_required,source,metadata,module_id,topic_id,course_number,semester")
      .eq("subject_id", subject.id)
      .eq("is_active", true)
      .order("planned_date", { ascending: true, nullsFirst: false })
      .order("order_index", { ascending: true })
      .limit(500);
    if (error) {
      console.error("[plans:detail]", { code: String(error.code || "").slice(0, 32) });
      const { body, status } = fail("DB_UNAVAILABLE", "Не удалось загрузить учебный план", 503, rid);
      return c.json(body, status as 503);
    }
    const weeks = (items || []).map((item: any, index: number) => {
      const metadata = item.metadata && typeof item.metadata === "object" ? item.metadata : {};
      return {
        id: item.id,
        date: item.planned_date || metadata.date || null,
        week: metadata.week ?? metadata.calendar_week ?? index + 1,
        lecture: item.item_type === "lecture" ? item.title : (metadata.lecture || null),
        practice: ["practice", "lab", "seminar"].includes(String(item.item_type || "").toLowerCase())
          ? item.title
          : (metadata.practice || null),
        title: item.title,
        description: item.description,
        preparations: Array.isArray(metadata.preparations) ? metadata.preparations : [],
        item_type: item.item_type,
        is_required: item.is_required,
      };
    });
    return c.json(ok({
      plan: {
        subject: subject.name,
        subject_slug: subject.slug,
        title: subject.name,
        control: subject.control_type ?? null,
        course_number: subject.course_number ?? null,
        semester: subject.semester ?? null,
        total_hours: subject.total_hours ?? null,
        credits: subject.credits ?? null,
        hours: {
          lecture: subject.lecture_hours ?? null,
          practice: subject.practice_hours ?? null,
          self_study: subject.self_study_hours ?? null,
          total: subject.total_hours ?? null,
        },
        items: items || [],
        weeks,
        source: "supabase_curriculum",
      },
      subject,
      available: weeks.length > 0,
      source: "supabase_curriculum",
    }, rid));
  } catch (error) {
    console.error("[plans:detail]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Учебный план недоступен", 503, rid);
    return c.json(body, status as 503);
  }
}

plans.get("/subject-plans/:slug", requireAuth, async (c) => {
  const rid = requestId();
  const slug = String(c.req.param("slug") || "").trim().toLowerCase();
  // Валидация та же, что в resolveSubjectPlan: некорректный course/semester
  // получает 422 до кэша и не может туда попасть.
  const course = parseOptionalNumber(c.req.query("course"), 8);
  const semester = parseOptionalNumber(c.req.query("semester"), 16);
  if (Number.isNaN(course) || Number.isNaN(semester)) {
    const { body, status } = fail("VALIDATION_ERROR", "Invalid course or semester filter", 422, rid);
    return c.json(body, status as 422);
  }
  const user = c.get("user");
  try {
    // Доступ и содержимое плана зависят от пользователя (RPC под RLS),
    // поэтому userId всегда в ключе. Кэшируем только 200; 403/404/503
    // бросают служебную ошибку до записи в Redis.
    const payload = await cached<{ body: any }>(
      "subject-plans:detail",
      { userId: user.id, slug, course, semester },
      async () => {
        const response = await resolveSubjectPlan(c, slug);
        if (response.status !== 200) throw new PlanNotCacheableError(response);
        const body = await response.json();
        return { body };
      },
      { store: getRedis(c.env), waitUntil: waitUntilOf(c) },
    );
    const body = payload && typeof payload.body === "object" && payload.body ? payload.body : {};
    // Конверт ok(): { ok, data, requestId }; из кэша приходит старый rid —
    // подставляем текущий, чтобы клиент видел id своего запроса.
    return c.json({ ...body, requestId: rid }, 200);
  } catch (error) {
    if (error instanceof PlanNotCacheableError) return error.response;
    console.error("[plans:detail:cache]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Учебный план недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

plans.get("/subject-materials", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  const subject = c.req.query("subject_id") || c.req.query("subject_slug") || c.req.query("subject");
  try {
    let query = supabase
      .from("materials")
      .select("id,title,type,subject_id,module_id,topic_id,file_id,external_url,content_html,source_key,order_index,is_published,created_at")
      .eq("is_published", true)
      .limit(200);
    if (subject) {
      if (/^[0-9a-f-]{36}$/i.test(subject)) {
        query = query.eq("subject_id", subject);
      } else {
        // Legacy subject slugs are not unique. Include materials linked to
        // every matching catalog row instead of letting maybeSingle() hide them.
        const { data: subjectRows, error: subjectError } = await supabase
          .from("subjects")
          .select("id")
          .eq("slug", subject);
        if (subjectError) {
          console.error("[plans:materials:subject-scope]", subjectError.message);
          const { body, status } = fail("DB_UNAVAILABLE", "Не удалось определить предмет материалов", 503, rid);
          return c.json(body, status as 503);
        }
        const subjectIds = [...new Set((subjectRows || [])
          .map((row: { id?: unknown }) => String(row.id || ""))
          .filter((id: string) => /^[0-9a-f-]{36}$/i.test(id)))];
        if (!subjectIds.length) return c.json(ok({ items: [] }, rid));
        query = query.in("subject_id", subjectIds);
      }
    }
    const { data, error } = await query.order("order_index", { ascending: true });
    if (error) {
      console.error("[plans:materials]", error.message);
      const { body, status } = fail("DB_UNAVAILABLE", "Материалы недоступны", 503, rid);
      return c.json(body, status as 503);
    }
    return c.json(ok({ items: data || [] }, rid));
  } catch (error) {
    console.error("[plans:materials]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Материалы недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

export default plans;
