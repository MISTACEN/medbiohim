/** Загрузка данных предмета: ядро страницы и медленные вспомогательные панели. */
import {
  getProgress,
  getSubject,
  getSubjectGradebook,
  getSubjectPlan,
  getSubjectPlanProgress,
  listLectures,
  listMaterials,
  listSubjectsCatalog,
  listTestsAll,
  type ApiTest,
  type SubjectPlan,
} from "@/lib/api";
import { listSubjectMaterials } from "@/lib/content-api";
import { slugNames } from "@/components/subjects/tabs-config";
import { describeApiError } from "@/lib/errors";
import { hasSessionMarker } from "@/lib/auth/session";

export type Subject = {
  id: string;
  name: string;
  course_number?: number | null;
  semester?: number | null;
  control_type?: string | null;
  total_hours?: number | null;
  credits?: number | null;
  slug?: string | null;
};
export type Module = { id?: string; title?: string; topics?: { id?: string; title?: string }[] };

/**
 * Ф1-17 / B-251: предмета нет в каталоге и API отдал 404. Это не «ошибка
 * запроса»: страница обязана показать 404-экран, а не пустую оболочку с
 * «Повторить». Отдельный тип — чтобы страница отличила 404 от сбоя сети.
 */
export class SubjectNotFoundError extends Error {
  readonly code = "SUBJECT_NOT_FOUND" as const;
  constructor(message: string) {
    super(message);
    this.name = "SubjectNotFoundError";
  }
}

/** Данные предмета закрыты для гостя; 401 не должен выглядеть как 404/сбой сети. */
export class SubjectAuthRequiredError extends Error {
  readonly code = "UNAUTHORIZED" as const;
  constructor(message = "Нужно войти, чтобы открыть предмет.") {
    super(message);
    this.name = "SubjectAuthRequiredError";
  }
}

/**
 * D9: результат первого этапа загрузки предмета — ядро страницы (предмет,
 * модули, план, тесты). `ready: false` — версия «ещё не готовы» (bootstrap
 * авторизации), страница показывает скелетон.
 */
export type SubjectCoreLoad =
  | { ready: false }
  | {
      ready: true;
      subjectId: string;
      slug: string;
      subject: Subject;
      modules: Module[];
      topicItems: any[];
      plan: SubjectPlan | null;
      tests: ApiTest[];
      /**
       * Каталог тестов (медленный listTestsAll) вынесен во вторую волну —
       * ядро страницы не ждёт его холодного снимка. Пока тесты не пришли,
       * секция «tests» в снапшоте остаётся «loading», а не «empty».
       */
      testsLoading?: boolean;
      resourceErrors: Record<string, string>;
    };

/**
 * Ядро страницы: каталог, предмет и план. Каталог и предмет стартуют
 * параллельно — Vercel → SpaceWeb иначе превращается в водопад. Каталог тестов
 * (listTestsAll) грузится второй волной, в `loadSubjectAux`.
 */
export async function loadSubjectCore({
  params,
  authLoading,
  sessionMarker = false,
  signal,
}: {
  params: Promise<{ id: string }>;
  authLoading: boolean;
  /** Маркер прошлой cookie-сессии позволяет начать запрос до /auth/me. */
  sessionMarker?: boolean;
  groupId?: string;
  signal: AbortSignal;
}): Promise<SubjectCoreLoad> {
  // Гостя без маркера не будим пачкой защищённых запросов. У вернувшегося
  // пользователя куки уже могут быть валидны, поэтому /auth/me не превращает
  // загрузку страницы в водопад: API сам подтвердит сессию либо вернёт 401.
  // W58-AUTH-GATE-NOAUTHWAIT: ядро стартует сразу, если в браузере есть
  // маркер сессии — запросы с cookie авторизуются на сервере без /auth/me.
  // Гость без маркера ждёт bootstrap, как раньше.
  if (authLoading && !(sessionMarker || hasSessionMarker())) return { ready: false };
  try {
    const p = await params;
    const routeId = p.id;
    // Catalog and subject are independent: start both requests immediately
    // so Vercel -> SpaceWeb latency does not create a waterfall.
    const [cat, r] = await Promise.all([listSubjectsCatalog({ signal }), getSubject(routeId, { signal })]);
    const isUnauthorized = (result: any) =>
      !result?.ok && String(result.error?.code || "").toUpperCase() === "UNAUTHORIZED";
    if (isUnauthorized(cat) || isUnauthorized(r)) throw new SubjectAuthRequiredError();
    const hit = cat.ok
      ? cat.data.items.find((x: any) => x.id === routeId || x.slug === routeId) ||
        cat.data.items.find((x: any) => x.name.toLowerCase() === decodeURIComponent(routeId).toLowerCase())
      : null;
    if (!r.ok && !hit) {
      // Ф1-17: 404 по несуществующему предмету — отдельный тип, страница
      // отрисует not-found вместо карточки с ошибкой запроса.
      if (r.error.code === "NOT_FOUND") throw new SubjectNotFoundError(describeApiError(r.error));
      throw new Error(describeApiError(r.error));
    }
    // Cloudflare returns the subject row directly; the legacy SpaceWeb
    // contract may wrap it as { subject, modules }. Accept both shapes and
    // retain the catalog row as a safe fallback so a shape mismatch cannot
    // blank the entire subject page.
    const responseData: any = r.ok ? r.data : null;
    const subjectPayload = responseData?.subject || responseData?.item ||
      (responseData?.id ? responseData : null);
    const s: any = { ...(hit || {}), ...(subjectPayload || {}) };
    if (!s.name && hit?.name) s.name = hit.name;
    if (!s.slug && hit?.slug) s.slug = hit.slug;
    if (s.course_number == null && hit?.course_number != null) s.course_number = hit.course_number;
    if (s.semester == null && hit?.semester != null) s.semester = hit.semester;
    const moduleRows = responseData?.modules || responseData?.subject?.modules || [];
    const modules: Module[] = Array.isArray(moduleRows) ? (moduleRows as Module[]) : [];
    const slug = slugNames[(s?.name || "").toLowerCase()] || s?.slug || "";
    let subject: Subject = s;
    let plan: SubjectPlan | null = null;
    const resourceErrors: Record<string, string> = {};
    if (s?.id) {
      // Render the core subject view as soon as the subject row and its plan
      // arrive. The test catalog (listTestsAll) can take seconds on a cold
      // Worker snapshot, so it now loads in the auxiliary wave — the page does
      // not stay on the skeleton because of it.
      const planRequest = slug ? getSubjectPlan(slug, s.course_number ?? 2, s.semester ?? 3, { signal }) : Promise.resolve({ ok: false } as any);
      const pr = await planRequest;
      if (pr.ok) {
        const planData = pr.data.plan || pr.data;
        const planSubject = pr.data.subject && typeof pr.data.subject === "object" ? pr.data.subject : {};
        const planWeeks = Array.isArray(planData.weeks) ? planData.weeks : (Array.isArray(planData.items) ? planData.items.map((item: any, index: number) => {
          const metadata = item.metadata && typeof item.metadata === "object" ? item.metadata : {};
          const kind = String(item.item_type || "").toLowerCase();
          return {
            ...item,
            date: item.planned_date || metadata.date || null,
            week: metadata.week ?? metadata.calendar_week ?? index + 1,
            lecture: kind === "lecture" ? item.title : (metadata.lecture || item.title),
            practice: ["practice", "lab", "seminar"].includes(kind) ? item.title : (metadata.practice || null),
            preparations: Array.isArray(item.preparations) ? item.preparations : (Array.isArray(metadata.preparations) ? metadata.preparations : []),
          };
        }) : []);
        // Some older API versions return the subject and plan as separate
        // resources. Merge workload fields defensively so the page header
        // never goes blank merely because one response omitted them.
        const planSubjectFields: Record<string, unknown> = {
          id: planSubject.id,
          name: planSubject.name || (typeof planData.subject === "string" ? planData.subject : planData.title),
          slug: planSubject.slug || planData.subject_slug || slug,
          course_number: planSubject.course_number ?? planData.course_number ?? planData.course,
          semester: planSubject.semester ?? planData.semester,
          control_type: planSubject.control_type ?? planData.control ?? planData.control_type,
          total_hours: planSubject.total_hours ?? planData.total_hours ?? planData.hours?.total,
          credits: planSubject.credits ?? planData.credits,
          lecture_hours: planSubject.lecture_hours ?? planData.hours?.lecture,
          practice_hours: planSubject.practice_hours ?? planData.hours?.practice,
          self_study_hours: planSubject.self_study_hours ?? planData.hours?.self_study,
          description: planSubject.description ?? planData.description,
        };
        const merged: any = { ...(planSubject || {}), ...(s || {}) };
        for (const [key, value] of Object.entries(planSubjectFields)) {
          if ((merged[key] == null || merged[key] === "") && value != null && value !== "") merged[key] = value;
        }
        subject = merged;
        plan = { ...planData, weeks: planWeeks, control: planData.control || pr.data.plan_meta?.control };
      } else {
        if (isUnauthorized(pr)) throw new SubjectAuthRequiredError();
        resourceErrors.plan = pr.error?.message || "Не удалось загрузить учебный план.";
      }
    }
    // Вспомогательные панели (зачётка, прогресс, план) ждут id предмета, а не
    // slug/алиас маршрута: для /subjects/chemistry и /subjects/physiology
    // раньше уходило «chemistry»/«physiology» вместо UUID строки subjects.
    const subjectId = String(s?.id || routeId);
    return { ready: true, subjectId, slug, subject, modules, topicItems: responseData?.items || [], plan, tests: [] as ApiTest[], testsLoading: true, resourceErrors };
  } catch (cause) {
    // Ф1-17: тип 404 нельзя терять в общей обёртке — страница различает
    // «предмета нет» и «запрос не удался» именно по нему.
    if (cause instanceof SubjectNotFoundError || cause instanceof SubjectAuthRequiredError) throw cause;
    throw new Error(cause instanceof Error && cause.message ? cause.message : "Не удалось загрузить предмет");
  }
}

/** Этап 2 — медленные вспомогательные панели (зачётка, материалы, прогресс). */
export async function loadSubjectAux({
  subjectId,
  slug,
  groupId,
  subject,
  signal,
}: {
  subjectId: string;
  slug: string;
  groupId?: string;
  /** Строка предмета из ядра: курс/семестр для каталога тестов. */
  subject?: Subject | null;
  signal: AbortSignal;
}) {
  if (!subjectId) return null;
  const s: any = subject || { id: subjectId, slug };
  return Promise.all([
    getSubjectGradebook(subjectId, { signal }),
    listSubjectMaterials({ subjectId }, { signal }),
    getProgress(subjectId, groupId, { signal }),
    listMaterials(slug ? { subjectSlug: slug } : {}, { signal }),
    listLectures(slug, { signal }),
    getSubjectPlanProgress(subjectId, { signal }),
    // Каталог тестов — в этой же волне: странице он нужен для счётчиков и
    // вкладки «Тесты», но не должен держать скелетон ядра.
    listTestsAll(s.id, groupId, slug, s.course_number ?? 2, s.semester ?? 3, { signal }),
  ]);
}
