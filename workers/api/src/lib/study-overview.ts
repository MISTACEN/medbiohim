/**
 * У-223 / У-379: BFF `GET /api/v1/study/overview` — одна сводка для `/study`.
 *
 * Аудит (T-08, 7.6): холодный вход на `/study` уходил 27 запросами, из них
 * академика, прогресс, SRS, лига и активность — пять независимых ручек, которые
 * нужны шапке и правой колонке сразу. Здесь они собираются в один ответ.
 *
 * Контракт (docs/architecture/STUDY-OVERVIEW-BFF.md):
 *   — `partial: true` и `null` в поле, если источник не ответил; остальные поля
 *     при этом остаются заполненными (частичный отказ не валит сводку);
 *   — `unavailable` — список таких полей, `errors` — причина по каждому;
 *   — отдельные эндпоинты (`/progress`, `/srs/summary`, `/league`, `/activity`,
 *     `/academic/state`) остаются для точечных обновлений и ничего не теряют.
 *
 * Почему не подзапросы к готовым роутам: их `requireAuth` заново проверяет JWT
 * через Supabase auth (сетевой вызов) — пять подзапросов дали бы пять лишних
 * проверок. Поэтому здесь те же чтения БД, но одним махом, а формы ответов
 * сведены к «ядру» полей, которые реально читает страница.
 */
import { buildProgressSummary } from "./progress-summary.ts";
import { KIND_POINTS, leagueStanding, weekStartUtc } from "./league-standings.ts";

export const STUDY_OVERVIEW_SOURCES = ["academic", "progress", "srs", "league", "activity"] as const;
export type StudyOverviewSource = (typeof STUDY_OVERVIEW_SOURCES)[number];

export type AcademicCore = {
  metrics: { closed: number; in_progress: number; not_started: number; debts: number; tracked: number };
  debts: Array<{
    target_type: string;
    target_id: string;
    subject_id: string | null;
    learning_status: string;
    academic_status: string;
  }>;
};

export type ProgressCore = {
  overall_pct: number | null;
  homework: { total: number; done: number };
  tests: { attempts: number; finished: number; avg_score: number | null };
  summary: { subjects_count: number; topics_count: number; completed_topics_count: number };
};

export type SrsCore = {
  due: number;
  learning: number;
  total: number;
  subjects: Array<{ subject_slug: string; count: number }>;
};

export type LeagueCore = {
  week_start: string;
  points: number;
  rank: number | null;
  total: number | null;
  league: string;
  next: { name: string; remaining: number } | null;
};

export type ActivityCore = Array<{
  id: string;
  kind: string;
  subject_slug: string | null;
  ref_id: string | null;
  payload: unknown;
  created_at: string;
}>;

export type StudyOverview = {
  partial: boolean;
  generated_at: string;
  academic: AcademicCore | null;
  progress: ProgressCore | null;
  srs: SrsCore | null;
  league: LeagueCore | null;
  activity: ActivityCore | null;
  unavailable: StudyOverviewSource[];
  errors: Partial<Record<StudyOverviewSource, string>>;
};

const DEBT_STATUSES = new Set(["failed", "retake_required"]);

/** Ядро академики: те же счётчики, что `metrics` у `/academic/state`. */
export function buildAcademicCore(states: readonly any[]): AcademicCore {
  const rows = Array.isArray(states) ? states : [];
  const debts = rows.filter((row) => DEBT_STATUSES.has(String(row?.academic_status || "")));
  const count = (predicate: (row: any) => boolean) => rows.filter(predicate).length;
  return {
    metrics: {
      closed: count((row) => row?.learning_status === "completed" || row?.academic_status === "passed"),
      in_progress: count((row) => row?.learning_status === "in_progress"),
      not_started: count((row) => row?.learning_status === "not_started"),
      debts: debts.length,
      tracked: rows.length,
    },
    debts: debts.slice(0, 10).map((row) => ({
      target_type: String(row?.target_type || ""),
      target_id: String(row?.target_id || ""),
      subject_id: row?.subject_id ? String(row.subject_id) : null,
      learning_status: String(row?.learning_status || ""),
      academic_status: String(row?.academic_status || ""),
    })),
  };
}

/** Ядро SRS: сколько карточек пора повторить и сколько ещё в обучении. */
export function buildSrsCore(cards: readonly any[], now = new Date()): SrsCore {
  const rows = Array.isArray(cards) ? cards : [];
  const nowMs = now.getTime();
  let due = 0;
  let learning = 0;
  const subjects = new Map<string, number>();
  for (const row of rows) {
    const dueAt = row?.due_at ? Date.parse(String(row.due_at)) : Number.NaN;
    if (Number.isFinite(dueAt) && dueAt <= nowMs) due += 1;
    if (Number(row?.reps ?? 0) > 0 && Number(row?.interval ?? 0) < 2) learning += 1;
    const slug = String(row?.subject_slug || "");
    if (!slug) continue;
    subjects.set(slug, (subjects.get(slug) || 0) + 1);
  }
  return {
    due,
    learning,
    total: rows.length,
    subjects: [...subjects.entries()]
      .map(([subject_slug, count]) => ({ subject_slug, count }))
      .sort((a, b) => b.count - a.count),
  };
}

/** Ядро лиги: очки, место и уровень по той же шкале, что `GET /league`. */
export function buildLeagueCore(input: {
  weekStart: string;
  points: number;
  rank: number | null;
  total: number | null;
}): LeagueCore {
  const points = Number.isFinite(input.points) ? input.points : 0;
  const standing = leagueStanding(points);
  return {
    week_start: input.weekStart,
    points,
    rank: input.rank,
    total: input.total,
    league: standing.league,
    next: standing.next ? { name: standing.next.name, remaining: standing.next.min - points } : null,
  };
}

/** Сообщение об ошибке источника: не пробрасываем наружу стек и SQL. */
function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message.slice(0, 200);
  if (typeof error === "string" && error) return error.slice(0, 200);
  return "unavailable";
}

/**
 * Собирает сводку из источников. Каждый источник — своя функция: упавший
 * превращается в `null` + запись в `unavailable`/`errors`, а `partial: true`.
 * Нет загрузчика — то же самое, что отказ: страница не должна гадать, почему
 * поля нет.
 */
export async function assembleStudyOverview(
  loaders: Partial<Record<StudyOverviewSource, () => Promise<unknown>>>,
  now = new Date(),
): Promise<StudyOverview> {
  const settled = await Promise.all(
    STUDY_OVERVIEW_SOURCES.map(async (source) => {
      const loader = loaders[source];
      if (typeof loader !== "function") return { source, value: null, error: "no_loader" };
      try {
        return { source, value: await loader(), error: null };
      } catch (error) {
        return { source, value: null, error: errorMessage(error) };
      }
    }),
  );

  const overview: StudyOverview = {
    partial: false,
    generated_at: now.toISOString(),
    academic: null,
    progress: null,
    srs: null,
    league: null,
    activity: null,
    unavailable: [],
    errors: {},
  };
  for (const entry of settled) {
    if (entry.error) {
      overview.partial = true;
      overview.unavailable.push(entry.source);
      overview.errors[entry.source] = entry.error;
      continue;
    }
    switch (entry.source) {
      case "academic": overview.academic = entry.value as AcademicCore; break;
      case "progress": overview.progress = entry.value as ProgressCore; break;
      case "srs": overview.srs = entry.value as SrsCore; break;
      case "league": overview.league = entry.value as LeagueCore; break;
      case "activity": overview.activity = entry.value as ActivityCore; break;
    }
  }
  return overview;
}

type Db = {
  from: (table: string) => any;
};

async function loadAcademic(db: Db, userId: string): Promise<AcademicCore> {
  const { data, error } = await db
    .from("student_academic_states")
    .select("target_type,target_id,subject_id,learning_status,academic_status")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(2000);
  if (error) throw new Error(error.message || "academic unavailable");
  return buildAcademicCore(data || []);
}

async function loadProgress(db: Db, userId: string): Promise<ProgressCore> {
  const [subjects, topics, attempts, groups] = await Promise.all([
    db.from("user_subject_progress").select("percent,completed_topics_count").eq("user_id", userId).limit(200),
    db.from("user_topic_progress").select("topic_id").eq("user_id", userId).limit(500),
    db.from("test_attempts").select("status,percent").eq("user_id", userId).limit(1000),
    db.from("group_memberships").select("group_id").eq("user_id", userId).eq("is_active", true).limit(20),
  ]);
  if (subjects.error && topics.error) throw new Error(subjects.error.message || topics.error.message || "progress unavailable");
  const groupIds = (groups.error ? [] : groups.data || [])
    .map((row: any) => String(row?.group_id || ""))
    .filter(Boolean);
  const homeworks = groupIds.length
    ? await db.from("homeworks").select("id").in("group_id", groupIds).limit(1000)
    : { data: [], error: null };
  const homeworkRows = homeworks.error ? [] : homeworks.data || [];
  const homeworkIds = homeworkRows.map((row: any) => String(row?.id || "")).filter(Boolean);
  const [homeworkProgress, homeworkSubmissions] = homeworkIds.length
    ? await Promise.all([
        db.from("homework_progress").select("homework_id,completed").eq("user_id", userId).in("homework_id", homeworkIds).limit(1000),
        db.from("homework_submissions").select("homework_id,status").eq("user_id", userId).in("homework_id", homeworkIds).limit(1000),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];

  const subjectRows = subjects.error ? [] : subjects.data || [];
  const headline = buildProgressSummary({
    subjects: subjectRows,
    attempts: attempts.error ? [] : attempts.data || [],
    homeworks: homeworkRows,
    homeworkProgress: homeworkProgress.error ? [] : homeworkProgress.data || [],
    homeworkSubmissions: homeworkSubmissions.error ? [] : homeworkSubmissions.data || [],
  });
  return {
    overall_pct: headline.overall_pct,
    homework: headline.homework,
    tests: headline.tests,
    summary: {
      subjects_count: subjectRows.length,
      topics_count: topics.error ? 0 : (topics.data || []).length,
      completed_topics_count: subjectRows.reduce(
        (sum: number, row: any) => sum + Number(row?.completed_topics_count || 0),
        0,
      ),
    },
  };
}

async function loadSrs(db: Db, userId: string, now: Date): Promise<SrsCore> {
  const { data, error } = await db
    .from("srs_cards")
    .select("due_at,reps,interval,subject_slug")
    .eq("user_id", userId)
    .limit(2000);
  if (error) throw new Error(error.message || "srs unavailable");
  return buildSrsCore(data || [], now);
}

async function loadLeague(db: Db, service: any | null, userId: string, now: Date): Promise<LeagueCore> {
  const weekStart = weekStartUtc(now);
  // Служебный клиент умеет RPC-агрегат — место в рейтинге считается в SQL.
  let leaders: Array<{ user_id: string; points: number }> | null = null;
  if (service && typeof service.rpc === "function") {
    try {
      const { data, error } = await service.rpc("medbiohim_week_leaderboard", { p_week_start: weekStart, p_limit: 50 });
      if (!error && Array.isArray(data)) {
        leaders = data
          .map((row: any) => ({ user_id: String(row?.user_id || ""), points: Number(row?.points || 0) }))
          .filter((row: { user_id: string }) => row.user_id);
      }
    } catch {
      // RPC не применена — считаем свои очки ниже, без места в рейтинге.
    }
  }
  if (leaders) {
    const sorted = [...leaders].sort((a, b) => b.points - a.points);
    const index = sorted.findIndex((row) => row.user_id === userId);
    return buildLeagueCore({
      weekStart,
      points: index >= 0 ? sorted[index].points : 0,
      rank: index >= 0 ? index + 1 : null,
      total: sorted.length,
    });
  }
  const { data, error } = await db
    .from("activity_events")
    .select("kind")
    .eq("user_id", userId)
    .gte("created_at", weekStart)
    .limit(2000);
  if (error) throw new Error(error.message || "league unavailable");
  let points = 0;
  for (const row of data || []) points += KIND_POINTS[String(row?.kind || "")] || 0;
  return buildLeagueCore({ weekStart, points, rank: null, total: null });
}

async function loadActivity(db: Db, userId: string): Promise<ActivityCore> {
  const { data, error } = await db
    .from("activity_events")
    .select("id,kind,subject_slug,ref_id,payload,created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(10);
  if (error) throw new Error(error.message || "activity unavailable");
  return (data || []) as ActivityCore;
}

export type StudyOverviewDeps = {
  db: Db;
  service?: any | null;
  userId: string;
  now?: Date;
};

/** Один заход в БД вместо пяти ручек: все источники стартуют параллельно. */
export async function loadStudyOverview({ db, service = null, userId, now = new Date() }: StudyOverviewDeps): Promise<StudyOverview> {
  return assembleStudyOverview(
    {
      academic: () => loadAcademic(db, userId),
      progress: () => loadProgress(db, userId),
      srs: () => loadSrs(db, userId, now),
      league: () => loadLeague(db, service, userId, now),
      activity: () => loadActivity(db, userId),
    },
    now,
  );
}
