/**
 * Смешанные домены: здоровье, присутствие, дашборд, прогресс, academic,
 * заметки, избранное, интеграции университетского портала, внешние платформы
 * (TECH-AUDIT-PLAN-2026-10-27 §6, D5).
 */
import { api } from "./client";
import { apiCached } from "./cache";
import { filterSafe, isAnnouncement, type Announcement } from "@/lib/guards";
import { endpoints } from "../endpoints";
import type {
  AcademicPlan,
  AcademicPlanItem,
  AcademicState,
  Dashboard,
  IntegrationImportInput,
  IntegrationImportResult,
  IntegrationImportsData,
  StudyPlan,
} from "./types";

export async function health() { return api<any>(endpoints.misc.health()); }
export async function presenceHeartbeat() { return api<any>(endpoints.misc.presenceHeartbeat(), { method: "POST", body: "{}" }); }

/** Сколько студентов активно за последние 2 минуты (только агрегат). */
export async function getPresenceCount(options: RequestInit = {}) {
  return api<{ count: number; available: boolean; window_seconds?: number }>(endpoints.misc.presenceCount(), options);
}
export async function getDashboard(options: RequestInit = {}) {
  const r = await api<Dashboard>(endpoints.misc.dashboard(), options);
  if (r?.ok && r.data) r.data = { ...r.data, announcements: filterSafe(r.data?.announcements, isAnnouncement) };
  return r;
}
/** Объявления без тяжёлого дашборда: для счётчика непрочитанных в TopBar. */
export async function getAnnouncements(options: RequestInit = {}) {
  const r = await api<{ items: Announcement[]; count: number }>(endpoints.misc.announcements(), options);
  if (r?.ok && r.data) r.data = { ...r.data, items: filterSafe(r.data?.items, isAnnouncement) };
  return r;
}
export async function getProgress(subjectId?: string, groupId?: string, options: RequestInit = {}) {
  const q = new URLSearchParams();
  if (subjectId) q.set("subject_id", subjectId);
  if (groupId) q.set("group_id", groupId);
  return apiCached<any>(endpoints.misc.progress(q.toString() || undefined), options);
}
/** FA3: сводка прогресса v2 — точность по предметам, активность 30 дней, SRS, «что подтянуть». */
export async function getProgressSummary(options: RequestInit = {}) { return apiCached<any>(endpoints.misc.progressSummary(), options); }
/**
 * Мастерство после последнего полного теста: незакрытые вопросы с числом
 * ошибок, темы с готовностью и готовые строки плана (`plan`) с причиной.
 * Без явного предмета сервер берёт предмет последнего полного прогона.
 */
export async function getProgressMastery(
  query: { subject?: string; limit?: number } = {},
  options: RequestInit = {},
) {
  const params = new URLSearchParams();
  if (query.subject) params.set("subject", query.subject);
  if (query.limit) params.set("limit", String(query.limit));
  return apiCached<any>(endpoints.misc.progressMastery(params.toString() || undefined), options);
}
/** Событие учебной ленты (Фаза 5). */
export type ActivityEvent = {
  id: string;
  kind: string;
  subject_slug: string | null;
  ref_id: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
};
/** Последние события студента: их пишет сервер, клиент только читает. */
export async function getRecentActivity(limit = 10, options: RequestInit = {}) {
  return api<{ items: ActivityEvent[]; count: number }>(endpoints.misc.activity(`limit=${limit}`), options);
}

/** Пункт ночного агента: вопрос банка + эталонный ответ на конкретный день. */
export type ExamAgentItem = {
  id: string;
  plan_id: string;
  day: string;
  question_text: string;
  answer: string | null;
  topic: string | null;
  done: boolean;
  position: number;
};
export type ExamAgentBucket = { day: string; items: ExamAgentItem[]; done: number; total: number };
export type ExamAgentPlan = {
  id: string;
  subject_slug: string | null;
  event_date: string;
  status: string;
  days_left: number;
  today: ExamAgentBucket;
  tomorrow: ExamAgentBucket;
};

/** Планы агента с разборами на сегодня и завтра. */
export async function getExamAgent(options: RequestInit = {}) {
  return api<{ plans: ExamAgentPlan[]; today: string; tomorrow: string; questions_per_day: number }>(
    endpoints.misc.studyPrepAgent(),
    options,
  );
}

/** Запуск агента: план на дату экзамена + разборы на сегодня. */
export async function createExamAgent(subjectSlug: string, eventDate: string) {
  return api<{ plan: { id: string }; day: string; added: number }>(endpoints.misc.studyPrepAgent(), {
    method: "POST",
    body: JSON.stringify({ subject_slug: subjectSlug, event_date: eventDate }),
  });
}

/** Отметка «разобрал» у своего пункта агента. */
export async function setExamAgentItemDone(id: string, done = true) {
  return api<{ item: { id: string; done: boolean } }>(endpoints.misc.studyPrepAgentItem(id), {
    method: "PATCH",
    body: JSON.stringify({ done }),
  });
}
/** Отчёт ночного агента в Telegram — по кнопке, не дожидаясь cron. */
export async function sendExamAgentReport() {
  return api<{ sent: number; day: string }>(endpoints.misc.studyPrepAgentReport(), {
    method: "POST",
    body: "{}",
  });
}

/** Коллекция значков: прогресс и полученные достижения. */
export type Badge = { id: string; title: string; hint: string; goal: number; value: number; earned: boolean };
export async function getAchievements(options: RequestInit = {}) {
  return api<{ badges: Badge[]; earned: number; total: number }>(endpoints.misc.studyPrepAchievements(), options);
}

/** Три цели дня, собранные из очереди SRS и сегодняшних событий. */
export type DailyQuest = {
  id: string;
  title: string;
  hint: string;
  done: boolean;
  progress: number;
  goal: number;
  href: string;
};
export type DailyChest = { bonus: number; unlocked: boolean; claimed: boolean; available: boolean };
export async function getDailyQuests(options: RequestInit = {}) {
  return api<{ date: string; quests: DailyQuest[]; done: number; chest?: DailyChest }>(endpoints.misc.studyPrepQuests(), options);
}

/** Сундук дня: награда за все три цели (сервер сам проверяет идемпотентность). */
export async function claimDailyChest() {
  return api<DailyChest & { reason?: string }>(endpoints.misc.studyPrepChest(), { method: "POST", body: "{}" });
}

/** Серия дней и карта активности за 16 недель. */
export type StudyStreak = {
  current_streak: number;
  longest_streak: number;
  /** Был ли уже учебный день сегодня (попытка теста или карточка SRS). */
  today_active?: boolean;
  last_active?: string | null;
  active_days: number;
  weeks: number;
  days: Array<{ date: string; count: number }>;
  today: string;
};
export async function getStudyStreak(options: RequestInit = {}) {
  return api<StudyStreak>(endpoints.misc.studyPrepStreak(), options);
}

/** Дневная сводка: серия, цель по вопросам за сегодня и XP за ответы. */
export type StudyDailySummary = {
  date: string;
  timezone: string;
  streak: {
    current: number;
    longest: number;
    /** Был ли уже учебный день сегодня (попытка теста или карточка SRS). */
    today_active: boolean;
    last_active: string | null;
  };
  goal: {
    target: number;
    options: number[];
    answered: number;
    correct: number;
    counted: number;
    remaining: number;
    percent: number;
    met: boolean;
  };
  xp: {
    today: number;
    week: number;
    correct_today: number;
    wrong_today: number;
  };
};
export async function getStudySummary(options: RequestInit = {}) {
  return api<StudyDailySummary>(endpoints.misc.studyPrepSummary(), options);
}

/** Смена цели дня: сервер принимает только 10/20/40 вопросов. */
export async function setDailyGoal(goal: number) {
  return api<{ goal: number; options: number[] }>(endpoints.misc.studyPrepGoal(), {
    method: "PATCH",
    body: JSON.stringify({ goal }),
  });
}

/** Лига недели: место среди своей группы по очкам активности (без имён). */
export type WeeklyLeague = {
  available: boolean;
  reason?: string;
  points?: number;
  rank?: number;
  members?: number;
  leader_points?: number;
  next_gap?: number | null;
  days?: number;
};
export async function getWeeklyLeague(options: RequestInit = {}) {
  return api<WeeklyLeague>(endpoints.misc.studyPrepLeague(), options);
}

export async function syncAcademicState() { return api<any>(endpoints.misc.academicSync(), { method: "POST", body: "{}" }); }
export async function getAcademicState(options: RequestInit = {}) { return api<AcademicState>(endpoints.misc.academicState(), options); }
export async function saveAcademicState(payload: Record<string, unknown>) { return api<any>(endpoints.misc.academicState(), { method: "PUT", body: JSON.stringify(payload) }); }
export async function generateAcademicAiPlan(options: RequestInit = {}) { return api<{ plan: AcademicPlan; items: AcademicPlanItem[]; source_state: AcademicState }>(endpoints.misc.academicAiPlan(), { ...options, method: "POST", body: "{}" }); }
/** Фаза 1: план подготовки к событию — сохранённый или предпросмотр правилами. */
export async function getStudyPlan(eventId: string, options: RequestInit = {}, minutes?: number) {
  const path = minutes
    ? `${endpoints.misc.studyPrepPlan(eventId)}&minutes=${encodeURIComponent(String(minutes))}`
    : endpoints.misc.studyPrepPlan(eventId);
  return api<{ plan: StudyPlan; persisted: boolean; service_notice?: string }>(path, options);
}
export async function generateStudyPlan(eventId: string) {
  return api<{ plan: StudyPlan; persisted: boolean; service_notice?: string }>(
    endpoints.misc.studyPrepPlan(),
    { method: "POST", body: JSON.stringify({ schedule_entry_id: eventId }) },
  );
}
/** Фаза 6: сжать повторения предмета под дату события (только раньше, никогда позже). */
export async function compressStudyPlan(planId: string) {
  return api<{ moved: number; target_due: string; event_date: string; scope: string }>(
    endpoints.misc.studyPrepCompress(planId),
    { method: "POST", body: "{}" },
  );
}
export async function toggleStudyPlanItem(planId: string, payload: { day: string; index: number; done: boolean }) {
  return api<{ plan: StudyPlan; persisted: boolean }>(endpoints.misc.studyPrepPlanItem(planId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}
/** S1-B: сменить дневной бюджет плана — воркер пересобирает дни с переносом отметок. */
export async function updateStudyPlanBudget(planId: string, dailyMinutes: number) {
  return api<{ plan: StudyPlan; persisted: boolean }>(endpoints.misc.studyPrepPlanItem(planId), {
    method: "PATCH",
    body: JSON.stringify({ daily_minutes: dailyMinutes }),
  });
}
export async function listNotes(options: RequestInit = {}) { return api<any>(endpoints.misc.notes(), options); }
export async function deleteNote(id: string) { return api<any>(endpoints.misc.note(id), { method: "DELETE" }); }
export async function upsertNote(targetType: string, targetId: string, body: string) { return api<any>(endpoints.misc.notes(), { method: "POST", body: JSON.stringify({ target_type: targetType, target_id: targetId, body }) }); }
export async function listFavorites(options: RequestInit = {}) { return api<any>(endpoints.misc.favorites(), options); }
export async function toggleFavorite(targetType: string, targetId: string) { return api<any>(endpoints.misc.favoritesToggle(), { method: "POST", body: JSON.stringify({ target_type: targetType, target_id: targetId }) }); }
/**
 * University portal imports (ФЕСМУ/ЕИОС/manual selection).
 * Additive helpers for docs/UNIVERSITY-INTEGRATION-CONTRACT.md §3 — the Worker
 * route deduplicates by SHA-256(url) per user and caps a request at 50 items.
 */
export async function integrationImports() { return api<IntegrationImportsData>(endpoints.misc.integrationImports()); }
export async function integrationImport(items: IntegrationImportInput[]) { return api<IntegrationImportResult>(endpoints.misc.integrationImports(), { method: "POST", body: JSON.stringify({ items }) }); }
export async function integrationImportDelete(id: string) { return api<{ deleted: boolean }>(endpoints.misc.integrationImport(id), { method: "DELETE" }); }
export async function trackExternalPlatformClick(payload: { platform: string; title: string; href: string; subject_slug?: string | null }) { return api<any>(endpoints.misc.externalPlatformClick(), { method: "POST", body: JSON.stringify(payload) }); }
export async function externalPlatformStats() { return api<any>(endpoints.misc.externalPlatformStats()); }

/**
 * B-258 / Ф6-08: отметить сам факт открытия страницы (пока только журнал).
 * Сервер сам решает, какой вид события писать; повтор в тот же день не дублируется.
 */
export async function openSurface(surface: "journal") {
  return api<{ kind: string; ref_id: string; logged: boolean }>(endpoints.misc.activityOpen(), {
    method: "POST",
    body: JSON.stringify({ surface }),
  });
}
