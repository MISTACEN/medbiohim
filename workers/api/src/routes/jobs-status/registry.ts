import { ACTIVITY_RETENTION_DAYS } from "../../jobs/activity-prune";
import { CRON_HOURLY, CRON_NIGHTLY, type JobDefinition } from "./core";
import {
  probeAccountDeletion,
  probeActivityPrune,
  probeAiEvents,
  probeCourseRollover,
  probeExamAgent,
  probeHomeworkReminders,
} from "./probes";

export const JOBS: readonly JobDefinition[] = [
  {
    id: "account-deletion",
    title: "Удаление аккаунтов по запросу",
    description:
      "Исполняет запросы на удаление с истёкшим grace-периодом через Supabase Admin API под service_role.",
    file: "workers/api/src/jobs/account-deletion.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[account-deletion-sweep]",
    manual_trigger: null,
    probe: probeAccountDeletion,
  },
  {
    id: "course-rollover",
    title: "Пересчёт курса групп",
    description:
      "Приводит course_number групп к правилу «1 сентября — новый курс»; id групп и персональные перекрытия не меняет.",
    file: "workers/api/src/jobs/course-rollover.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[course-rollover]",
    manual_trigger: null,
    probe: probeCourseRollover,
  },
  {
    id: "activity-prune",
    title: "Чистка ленты активности",
    description: `Удаляет события ленты активности старше ${ACTIVITY_RETENTION_DAYS} дней.`,
    file: "workers/api/src/jobs/activity-prune.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[activity-prune]",
    manual_trigger: null,
    probe: probeActivityPrune,
  },
  {
    id: "ai-events",
    title: "Разбор событий AI-контура",
    description:
      "Склеивает серии неверных ответов из ai_events и пишет подсказки в user_question_hints; старое разобранное чистит.",
    file: "workers/api/src/jobs/ai-events.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[ai-events-sweep]",
    manual_trigger: {
      method: "POST",
      path: "/api/v1/admin/ai-events/run",
      label: "Запустить сейчас",
    },
    probe: probeAiEvents,
  },
  {
    id: "exam-agent",
    title: "Ночной агент к экзамену",
    description:
      "Для активных планов exam_agent раскладывает разборы вопросов на завтра в study_agent_items и шлёт отчёт в Telegram.",
    file: "workers/api/src/jobs/exam-agent.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[exam-agent]",
    manual_trigger: null,
    probe: probeExamAgent,
  },
  {
    id: "homework-reminders",
    title: "Напоминания о домашних заданиях",
    description:
      "Создаёт in-app уведомления о новых групповых ДЗ и напоминания 24 ч / 2 ч до срока; привязанным дублирует в Telegram.",
    file: "workers/api/src/jobs/homework-reminders.ts",
    crons: [CRON_HOURLY],
    schedule_label: "каждый час, в :17 UTC",
    log_prefix: "[homework-reminders]",
    manual_trigger: null,
    probe: probeHomeworkReminders,
  },
];
