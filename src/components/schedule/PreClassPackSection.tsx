"use client";

/**
 * Подключение У-783 PreClassPackCard в панель занятия (LessonDrawer).
 *
 * Панель открывается только по клику студента на занятие, поэтому загрузка
 * вопросов здесь не влияет на начальный рендер /schedule. Дополнительно
 * запрашиваем банк только если занятие через 1–2 дня (когда подборка due).
 * Загрузка — через useApiRequest (D9): отмена и отказ от setState после
 * размонтирования без ручных cancelled-флагов.
 */
import { useApiRequest } from "@/hooks/useApiRequest";
import type { ScheduleItem, SubjectPlanWeek } from "@/lib/api/types";
import { listQuestionTopics, listTopicPractice } from "@/lib/api/content";
import { PreClassPackCard } from "@/components/schedule/PreClassPackCard";
import { buildPreClassPack, matchLessonTopic, type PreClassQuestion } from "@/lib/pre-class-pack";

type Pack = { topicId: string; questions: PreClassQuestion[] } | null;

export function PreClassPackSection({ selected, lesson }: { selected: ScheduleItem; lesson: SubjectPlanWeek | null }) {
  const subjectId = String(selected.subject_id || "");
  const date = String(selected.date || "");
  const subject = String(selected.subject_name || "");
  const due = buildPreClassPack({ lesson: { date, subject }, questions: [] }).due;
  const enabled = due && Boolean(subjectId);
  // Названия недели плана — ключ перезапроса: объект lesson может приходить
  // новым по ссылке при каждом рендере панели.
  const lessonKey = [lesson?.lecture, lesson?.practice, lesson?.title].join("|");

  const { data: pack } = useApiRequest<Pack>(
    async () => {
      const topicsRes = await listQuestionTopics(subjectId);
      if (!topicsRes.ok) return null;
      const raw = (topicsRes.data as { items?: Array<{ id: string; title: string }> })?.items;
      const list = Array.isArray(raw) ? raw : Array.isArray(topicsRes.data) ? (topicsRes.data as Array<{ id: string; title: string }>) : [];
      const topicId = matchLessonTopic(lesson, list);
      if (!topicId) return null;
      const questionsRes = await listTopicPractice({ subject_id: subjectId, topic_id: topicId, limit: 20 });
      if (!questionsRes.ok) return null;
      const items = (questionsRes.data as { items?: Array<{ id: string; topic_id?: string | null; text?: string | null }> })?.items;
      const rows = Array.isArray(items) ? items : [];
      return {
        topicId,
        questions: rows.map((q) => ({ id: String(q.id), topicKey: String(q.topic_id || topicId), text: q.text ?? null })),
      };
    },
    [enabled, subjectId, lessonKey, date],
    { enabled },
  );

  if (!due || !pack || !pack.questions.length) return null;
  return (
    <div className="mt-4" data-testid="lesson-pre-class-pack">
      <PreClassPackCard
        lesson={{ date, subject, topicKeys: [pack.topicId] }}
        questions={pack.questions}
        prepHref={`/tests?topic=${encodeURIComponent(pack.topicId)}`}
      />
    </div>
  );
}
