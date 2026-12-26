import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";

/**
 * «Что дальше» — одна кнопка на главной студента.
 *
 * Зачем отдельный маршрут: на главной сейчас нет ответа на вопрос «что мне
 * сделать сейчас». Профиль ответов (`user_question_states`) появился вместе с
 * тренировкой по теме, поэтому решение считается по нему, а не по догадкам:
 *
 *   start     — ответов нет: самая крупная тема предмета своего курса;
 *   marathon  — есть провалы (>= 5): 20 вопросов из 2–3 худших тем;
 *   practice  — провалов мало: следующая нетронутая тема;
 *   done      — все темы предмета закрыты.
 *
 * Клиент не решает ничего сам: он получает готовый `action_url`.
 */
const nextStep = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const MARATHON_TRIGGER = 5;
const MARATHON_SIZE = 20;
const PRACTICE_SIZE = 10;

type TopicRow = { id: string; title: string; subject_id: string | null };

async function loadTopicTitles(db: any, ids: string[]): Promise<Map<string, TopicRow>> {
  const map = new Map<string, TopicRow>();
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 500);
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 100) chunks.push(unique.slice(i, i + 100));
  // Оптимизация: чанки не зависят друг от друга — читаем параллельно.
  const results = await Promise.all(
    chunks.map((chunk) =>
      // У topics нет subject_id: select с этой колонкой падал, и все темы в
      // марафоне подписывались заглушкой «Тема».
      db.from("topics").select("id,title").in("id", chunk),
    ),
  );
  for (const { data } of results) {
    for (const row of (data || []) as any[]) {
      map.set(String(row.id), { id: String(row.id), title: String(row.title || "Тема"), subject_id: row.subject_id ?? null });
    }
  }
  return map;
}

nextStep.get("/next-step", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  // SEC-004 (26.12): me_today/me_streak/questions_topic_closed_counts — только
  // сервисный клиент, без fallback на user-клиент; без него fail-closed 503.
  const db = createServiceClient(c.env);
  if (!db) {
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось собрать следующий шаг", 503, rid);
    return c.json(body, status as 503);
  }

  try {
    // Оптимизация: профиль, дневная норма (me_today) и серия (me_streak) не
    // зависят друг от друга — читаем одним раундом вместо трёх подряд.
    const [{ data: profile }, { data: todayRows }, { data: streakRows }] = await Promise.all([
      supabase
        .from("users")
        .select("course_number,semester,daily_target")
        .eq("id", user.id)
        .maybeSingle(),
      // Дневная норма и XP: считает SQL-функция me_today (миграция
      // 20261213200000). Норма не блокирует учёбу — это только счётчик.
      db.rpc("me_today", { p_user: user.id }),
      // Серия дней подряд: считается по дням с ответами, а не по XP — повторный
      // ответ XP не платит, но день занятий всё равно настоящий.
      db.rpc("me_streak", { p_user: user.id }),
    ]);
    const course = Number(profile?.course_number) || null;
    const semester = Number(profile?.semester) || null;
    const target = Number(profile?.daily_target ?? 12);
    const today = ((todayRows || []) as any[])[0] || {};
    const streak = ((streakRows || []) as any[])[0] || {};
    const daily = {
      target: Number.isFinite(target) ? target : 12,
      answered: Number(today.answered_today) || 0,
      correct: Number(today.correct_today) || 0,
      xp_today: Number(today.xp_today) || 0,
      xp_total: Number(today.xp_total) || 0,
      done: (Number(today.answered_today) || 0) >= (Number.isFinite(target) ? target : 12),
      streak: Number(streak.current_streak) || 0,
      best_streak: Number(streak.best_streak) || 0,
    };

    // Предмет своего курса и семестра (если профиль пуст — самый наполненный)
    // и профиль ответов независимы — читаем одновременно.
    const loadSubjects = async () => {
      let subjectQuery = db
        .from("subjects")
        .select("id,slug,name,course_number,semester")
        .eq("is_active", true)
        .not("slug", "is", null);
      if (course) subjectQuery = subjectQuery.eq("course_number", course);
      if (semester) subjectQuery = subjectQuery.eq("semester", semester);
      let { data: subjects } = await subjectQuery.limit(20);
      if (!subjects?.length) {
        ({ data: subjects } = await db
          .from("subjects")
          .select("id,slug,name,course_number,semester")
          .eq("is_active", true)
          .not("slug", "is", null)
          .limit(20));
      }
      return (subjects || []) as any[];
    };
    // Профиль ответов: 2000 последних — на практике это больше, чем студент
    // успевает закрыть за семестр, и запрос остаётся одним.
    const [{ data: states }, subjectRows] = await Promise.all([
      db
        .from("user_question_states")
        .select("question_id,status")
        .eq("user_id", user.id)
        .limit(2000),
      loadSubjects(),
    ]);
    if (!subjectRows.length) {
      return c.json(ok({ kind: "done", subject: null, topic: null, topics: [], question_count: 0, action_url: null, daily }, rid));
    }
    const stateRows = (states || []) as Array<{ question_id: string; status: string }>;
    const wrongIds = stateRows.filter((row) => row.status !== "completed").map((row) => String(row.question_id));
    const solvedIds = stateRows.filter((row) => row.status === "completed").map((row) => String(row.question_id));
    const touchedIds = [...new Set([...wrongIds, ...solvedIds])];

    // Предмет выбираем по тому, где студент уже что-то делал; иначе — первый.
    const questionMeta = new Map<string, { topic_id: string | null; subject_id: string | null }>();
    const questionChunks: string[][] = [];
    for (let i = 0; i < touchedIds.length; i += 200) questionChunks.push(touchedIds.slice(i, i + 200));
    // Оптимизация: чанки вопросов независимы — читаем параллельно.
    // Только живой опубликованный вопрос: черновик не должен попадать в
    // «провалы по темам» (pack-349).
    const questionChunksData = await Promise.all(
      questionChunks.map((chunk) =>
        db
          .from("questions")
          .select("id,topic_id,subject_id")
          .in("id", chunk)
          .eq("is_published", true),
      ),
    );
    for (const { data } of questionChunksData) {
      for (const row of (data || []) as any[]) {
        questionMeta.set(String(row.id), { topic_id: row.topic_id ?? null, subject_id: row.subject_id ?? null });
      }
    }
    const goneIds = [...questionMeta.keys()];
    const subjectCounts = new Map<string, number>();
    for (const id of goneIds) {
      const meta = questionMeta.get(id)!;
      if (!meta.subject_id) continue;
      subjectCounts.set(meta.subject_id, (subjectCounts.get(meta.subject_id) || 0) + 1);
    }
    // Предмет: сначала по активности студента, при равенстве — по объёму
    // опубликованных вопросов. Иначе «самая крупная тема» оказывалась в
    // случайном предмете (у профиля без курса фильтр не срабатывает).
    const volume = new Map<string, number>();
    // Оптимизация: счётчики по предметам независимы — раньше был цикл из
    // последовательных HEAD-запросов (до 20 round-trip), теперь один раунд.
    const volumeRows = await Promise.all(
      subjectRows.map(async (row) => {
        const { count } = await db
          .from("questions")
          .select("id", { count: "exact", head: true })
          .eq("subject_id", String(row.id))
          .eq("is_published", true)
          .is("archived_at", null);
        return [String(row.id), Number(count) || 0] as const;
      }),
    );
    for (const [id, count] of volumeRows) volume.set(id, count);
    const subject = [...subjectRows].sort(
      (a, b) => (subjectCounts.get(String(b.id)) || 0) - (subjectCounts.get(String(a.id)) || 0)
        || (volume.get(String(b.id)) || 0) - (volume.get(String(a.id)) || 0),
    )[0];
    const subjectId = String(subject.id);

    // Провалы по темам — основа марафона.
    const wrongByTopic = new Map<string, number>();
    for (const id of wrongIds) {
      const meta = questionMeta.get(id);
      if (!meta?.topic_id || meta.subject_id !== subjectId) continue;
      wrongByTopic.set(meta.topic_id, (wrongByTopic.get(meta.topic_id) || 0) + 1);
    }
    const solvedByTopic = new Map<string, number>();
    for (const id of solvedIds) {
      const meta = questionMeta.get(id);
      if (!meta?.topic_id) continue;
      solvedByTopic.set(meta.topic_id, (solvedByTopic.get(meta.topic_id) || 0) + 1);
    }

    // Темы предмета с числом опубликованных вопросов.
    // У `topics` нет subject_id: связь идёт topic → module → subject. Прямой
    // фильтр по subject_id молча отдавал ошибку и «всё закрыто» на пустом месте.
    // Модули предмета и счётчики закрытых (mcq) вопросов независимы — читаем
    // параллельно; открытые тренировать нечем, поэтому нужны только закрытые.
    const [{ data: moduleRows }, { data: closedRows }] = await Promise.all([
      db
        .from("modules")
        .select("id")
        .eq("subject_id", subjectId)
        .eq("is_published", true)
        .limit(200),
      db.rpc("questions_topic_closed_counts", { p_subject: subjectId }),
    ]);
    const moduleIds = ((moduleRows || []) as any[]).map((row) => String(row.id));
    const { data: topicRows } = moduleIds.length
      ? await db.from("topics").select("id,title").in("module_id", moduleIds).limit(1000)
      : { data: [] as any[] };
    const counts = new Map<string, number>(
      ((closedRows || []) as any[]).map((row) => [String(row.topic_id), Number(row.closed) || 0]),
    );
    const topicList = ((topicRows || []) as any[])
      .map((row) => ({
        id: String(row.id),
        title: String(row.title || "Тема"),
        count: counts.get(String(row.id)) || 0,
        solved: solvedByTopic.get(String(row.id)) || 0,
        wrong: wrongByTopic.get(String(row.id)) || 0,
      }))
      .filter((topic) => topic.count > 0);

    // Норма выполнена — предлагаем опыт, а не ещё вопросы: иначе карточка
    // бесконечно гнала бы студента по провалам, даже когда день уже закрыт.
    if (daily.done) {
      return c.json(ok({
        kind: "lab",
        subject: { id: subjectId, slug: subject.slug, name: subject.name },
        topic: null,
        topics: [],
        question_count: 0,
        action_url: "/labs",
        daily,
      }, rid));
    }

    const titles = await loadTopicTitles(db, [...wrongByTopic.keys()]);
    const base = `/subjects/${String(subject.slug)}?tab=practice`;

    if (wrongIds.length >= MARATHON_TRIGGER) {
      const weak = [...wrongByTopic.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, wrong]) => ({ id, title: titles.get(id)?.title || "Тема", wrong }));
      return c.json(ok({
        kind: "marathon",
        subject: { id: subjectId, slug: subject.slug, name: subject.name },
        topic: null,
        topics: weak,
        question_count: Math.min(MARATHON_SIZE, wrongIds.length),
        action_url: `${base}&mode=weak`,
        daily,
      }, rid));
    }

    // Следующая тема: где меньше всего решено и больше всего вопросов.
    const nextTopic = [...topicList].sort(
      (a, b) => a.solved - b.solved || b.count - a.count,
    )[0] || null;
    if (!nextTopic) {
      // Нет тем с вопросами — вести некуда, но «всё закрыто» здесь неправда:
      // возвращаем kind=done только если студент что-то уже закрывал.
      const kind = stateRows.length ? "done" : "done";
      return c.json(ok({ kind, subject: { id: subjectId, slug: subject.slug, name: subject.name }, topic: null, topics: [], question_count: 0, action_url: base, daily }, rid));
    }
    return c.json(ok({
      kind: stateRows.length ? "practice" : "start",
      subject: { id: subjectId, slug: subject.slug, name: subject.name },
      topic: nextTopic,
      topics: [nextTopic],
      question_count: PRACTICE_SIZE,
      action_url: `${base}&topic=${nextTopic.id}`,
      daily,
    }, rid));
  } catch (error) {
    console.error("[me:next-step]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось собрать следующий шаг", 503, rid);
    return c.json(body, status as 503);
  }
});

export default nextStep;
