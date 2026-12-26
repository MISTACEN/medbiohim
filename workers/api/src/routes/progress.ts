import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import progressMastery from "./progress-mastery";
import { buildProgressSummary } from "../lib/progress-summary";

const progress = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
// Мастерство по вопросам после последнего полного теста: /progress/mastery.
progress.route("/", progressMastery);
progress.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  try {
    // B-196: шапка `/study` ждёт overall_pct/homework/tests. Сводка собирается
    // best-effort: сбой одной из дополнительных таблиц не валит весь прогресс.
    const [subjects, topics, attemptsRes, groupsRes] = await Promise.all([
      supabase
        .from("user_subject_progress")
        .select("user_id,subject_id,percent,completed_topics_count,last_activity_at,updated_at")
        .eq("user_id", user.id)
        .limit(200),
      supabase
        .from("user_topic_progress")
        .select("user_id,topic_id,status,percent,last_activity_at")
        .eq("user_id", user.id)
        .limit(500),
      supabase
        .from("test_attempts")
        .select("status,percent")
        .eq("user_id", user.id)
        .limit(1000),
      supabase
        .from("group_memberships")
        .select("group_id")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .limit(20),
    ]);
    if (subjects.error && topics.error) {
      console.error("[progress:read]", { subjectError: subjects.error.message, topicError: topics.error.message });
      const { body, status } = fail("DB_UNAVAILABLE", "Прогресс недоступен", 503, rid);
      return c.json(body, status as 503);
    }
    const groupIds = (groupsRes.data || [])
      .map((row) => String(row.group_id || ""))
      .filter(Boolean);
    const homeworksRes = groupIds.length
      ? await supabase.from("homeworks").select("id").in("group_id", groupIds).limit(1000)
      : { data: [], error: null };
    const homeworkRows = homeworksRes.error ? [] : (homeworksRes.data || []);
    const homeworkIds = homeworkRows.map((row) => String(row.id)).filter(Boolean);
    const [homeworkProgressRes, homeworkSubmissionsRes] = homeworkIds.length
      ? await Promise.all([
          supabase
            .from("homework_progress")
            .select("homework_id,completed")
            .eq("user_id", user.id)
            .in("homework_id", homeworkIds)
            .limit(1000),
          supabase
            .from("homework_submissions")
            .select("homework_id,status")
            .eq("user_id", user.id)
            .in("homework_id", homeworkIds)
            .limit(1000),
        ])
      : [{ data: [], error: null }, { data: [], error: null }];
    if (homeworksRes.error || homeworkProgressRes.error || homeworkSubmissionsRes.error) {
      console.error("[progress:homework]", {
        homeworks: homeworksRes.error?.message,
        progress: homeworkProgressRes.error?.message,
        submissions: homeworkSubmissionsRes.error?.message,
      });
    }
    if (attemptsRes.error) console.error("[progress:attempts]", attemptsRes.error.message);

    const headline = buildProgressSummary({
      subjects: subjects.data || [],
      attempts: attemptsRes.error ? [] : (attemptsRes.data || []),
      homeworks: homeworkRows,
      homeworkProgress: homeworkProgressRes.error ? [] : (homeworkProgressRes.data || []),
      homeworkSubmissions: homeworkSubmissionsRes.error ? [] : (homeworkSubmissionsRes.data || []),
    });

    return c.json(ok({
      items: subjects.data || [],
      topics: topics.data || [],
      overall_pct: headline.overall_pct,
      homework: headline.homework,
      tests: headline.tests,
      summary: {
        subjects_count: (subjects.data || []).length,
        topics_count: (topics.data || []).length,
        completed_topics_count: (subjects.data || []).reduce((sum, row) => sum + Number(row.completed_topics_count || 0), 0),
      },
    }, rid));
  } catch (error) {
    console.error("[progress:read]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Прогресс недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

/**
 * FA3 (прогресс v2): сводка «что подтянуть» из уже пишущихся данных.
 * По предметам: точность тестов (средний percent завершённых попыток),
 * точность тренажёра (slug из карточек), посещаемость (attendance_records
 * по занятиям предмета), SRS (всего/к повтору). Плюс активность за 30 дней
 * по датам попыток и ответов тренажёра. Данные независимы: если какой-то
 * источник пуст, его вклад просто отсутствует.
 */
progress.get("/summary", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  // У authenticated отозваны права на trainer_feed_answers: историю тренажёра
  // читает серверный клиент, иначе вклад ответов в сводку молча терялся.
  const trainerDb = createServiceClient(c.env) ?? supabase;
  try {
    // Справочник предметов нужен для имён и резолва slug→id: читаем его в
    // первом же раунде, чтобы не делать два последовательных запроса в конце.
    const [attemptsRes, answersRes, attendanceRes, srsRes, subjectsRes] = await Promise.all([
      supabase.from("test_attempts")
        .select("test_id,percent,status,started_at,tests(subject_id)")
        .eq("user_id", user.id)
        .eq("status", "submitted")
        .gte("started_at", new Date(Date.now() - 90 * 86400000).toISOString())
        .limit(1000),
      trainerDb.from("trainer_feed_answers")
        .select("card_id,is_correct,is_skipped,created_at")
        .eq("user_id", user.id)
        .gte("created_at", new Date(Date.now() - 90 * 86400000).toISOString())
        .limit(5000),
      supabase.from("attendance_records")
        .select("schedule_entry_id,status,schedule_entries(subject_id)")
        .eq("user_id", user.id)
        .limit(2000),
      supabase.from("srs_cards")
        .select("subject_id,subject_slug,due_at")
        .eq("user_id", user.id)
        .limit(2000),
      supabase.from("subjects")
        .select("id,name,slug")
        .limit(1000),
    ]);
    const nameById = new Map<string, { name: unknown; slug: unknown }>();
    const idBySlug = new Map<string, string>();
    for (const row of subjectsRes.data || []) {
      const id = String((row as any).id || "");
      if (!id) continue;
      nameById.set(id, { name: (row as any).name ?? null, slug: (row as any).slug ?? null });
      const slug = String((row as any).slug || "");
      if (slug) idBySlug.set(slug, id);
    }
    if (attemptsRes.error && answersRes.error) {
      console.error("[progress:summary]", { attempts: attemptsRes.error, answers: answersRes.error });
      const { body, status } = fail("DB_UNAVAILABLE", "Сводка прогресса недоступна", 503, rid);
      return c.json(body, status as 503);
    }

    const subjectIds = new Set<string>();
    const testAgg = new Map<string, { attempts: number; percentSum: number }>();
    for (const row of attemptsRes.data || []) {
      const subjectId = String((row as any).tests?.subject_id || "");
      if (!subjectId) continue;
      subjectIds.add(subjectId);
      const agg = testAgg.get(subjectId) || { attempts: 0, percentSum: 0 };
      agg.attempts += 1;
      agg.percentSum += Number(row.percent || 0);
      testAgg.set(subjectId, agg);
    }

    // Тренажёр хранит slug предмета — резолвим в subject_id.
    const trainerAgg = new Map<string, { answered: number; correct: number }>();
    const cardIds = Array.from(new Set((answersRes.data || []).map((row: any) => String(row.card_id))));
    if (cardIds.length) {
      // Пачки по 120 id: `.in(...)` уходит в URL, и полный список карточек
      // у активного студента переполнял строку запроса. Пачки идут параллельно.
      const CARD_CHUNK = 120;
      const chunks: string[][] = [];
      for (let offset = 0; offset < cardIds.length; offset += CARD_CHUNK) {
        chunks.push(cardIds.slice(offset, offset + CARD_CHUNK));
      }
      const cardPages = await Promise.all(chunks.map((chunk) =>
        supabase.from("trainer_feed_cards").select("id,subject_slug").in("id", chunk).limit(CARD_CHUNK),
      ));
      const slugByCard = new Map<string, string>();
      for (const page of cardPages) {
        for (const row of page.data || []) {
          slugByCard.set(String((row as any).id), String((row as any).subject_slug || ""));
        }
      }
      for (const row of answersRes.data || []) {
        if (row.is_skipped === true) continue;
        const slug = slugByCard.get(String(row.card_id)) || "";
        const subjectId = slug ? idBySlug.get(slug) : undefined;
        if (!subjectId) continue;
        subjectIds.add(subjectId);
        const agg = trainerAgg.get(subjectId) || { answered: 0, correct: 0 };
        agg.answered += 1;
        if (row.is_correct === true) agg.correct += 1;
        trainerAgg.set(subjectId, agg);
      }
    }

    // Посещаемость по предметам: статус занятия — явный факт самоотчёта.
    const attendanceAgg = new Map<string, { present: number; total: number }>();
    for (const row of attendanceRes.data || []) {
      const subjectId = String((row as any).schedule_entries?.subject_id || "");
      if (!subjectId) continue;
      subjectIds.add(subjectId);
      const agg = attendanceAgg.get(subjectId) || { present: 0, total: 0 };
      agg.total += 1;
      if (String(row.status) === "present") agg.present += 1;
      attendanceAgg.set(subjectId, agg);
    }

    const srsAgg = new Map<string, { total: number; due: number }>();
    let srsTotal = 0;
    let srsDue = 0;
    const nowIso = new Date().toISOString();
    for (const row of srsRes.data || []) {
      const subjectId = String(row.subject_id || "");
      srsTotal += 1;
      const due = Boolean(row.due_at && row.due_at <= nowIso);
      if (due) srsDue += 1;
      if (!subjectId) continue;
      const agg = srsAgg.get(subjectId) || { total: 0, due: 0 };
      agg.total += 1;
      if (due) agg.due += 1;
      srsAgg.set(subjectId, agg);
    }

    const subjectIdList = Array.from(subjectIds);

    const subjectsOut = subjectIdList.map((subjectId) => {
      const t = testAgg.get(subjectId);
      const tr = trainerAgg.get(subjectId);
      const at = attendanceAgg.get(subjectId);
      const srs = srsAgg.get(subjectId);
      const testAccuracy = t && t.attempts > 0 ? Math.round(t.percentSum / t.attempts) : null;
      const trainerAccuracy = tr && tr.answered > 0 ? Math.round((tr.correct / tr.answered) * 100) : null;
      return {
        subject_id: subjectId,
        name: nameById.get(subjectId)?.name ?? null,
        slug: nameById.get(subjectId)?.slug ?? null,
        test_attempts: t?.attempts || 0,
        test_accuracy: testAccuracy,
        trainer_answered: tr?.answered || 0,
        trainer_accuracy: trainerAccuracy,
        attendance: at && at.total > 0 ? { present: at.present, total: at.total, percent: Math.round((at.present / at.total) * 100) } : null,
        srs: srs ? srs : undefined,
      };
    }).sort((a, b) => (a.test_accuracy ?? a.trainer_accuracy ?? 101) - (b.test_accuracy ?? b.trainer_accuracy ?? 101));

    // «Что подтянуть»: предметы с низкой точностью, где есть данные.
    const focus = subjectsOut
      .filter((s) => {
        const accuracy = s.test_accuracy ?? s.trainer_accuracy;
        return accuracy != null && accuracy < 80;
      })
      .slice(0, 3)
      .map((s) => {
        const accuracy = s.test_accuracy ?? s.trainer_accuracy;
        const source = s.test_accuracy != null ? "тесты" : "тренажёр";
        return { subject_id: s.subject_id, name: s.name, slug: s.slug, accuracy, source };
      });

    // Активность за 30 дней по датам попыток и ответов тренажёра.
    const activity = new Map<string, number>();
    const pushActivity = (iso: string | null | undefined) => {
      if (!iso) return;
      const date = String(iso).slice(0, 10);
      if (date < new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)) return;
      activity.set(date, (activity.get(date) || 0) + 1);
    };
    for (const row of attemptsRes.data || []) pushActivity((row as any).started_at);
    for (const row of answersRes.data || []) pushActivity((row as any).created_at);
    const activity30 = Array.from({ length: 30 }, (_, i) => {
      const date = new Date(Date.now() - (29 - i) * 86400000).toISOString().slice(0, 10);
      return { date, count: activity.get(date) || 0 };
    });

    return c.json(ok({
      subjects: subjectsOut,
      focus,
      activity30,
      srs: { total: srsTotal, due: srsDue },
    }, rid));
  } catch (error) {
    console.error("[progress:summary]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Сводка прогресса недоступна", 503, rid);
    return c.json(body, status as 503);
  }
});

export default progress;
