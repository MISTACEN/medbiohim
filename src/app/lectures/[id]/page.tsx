"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { getLecture, getSubjectPlan, type Lecture } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { useApiRequest } from "@/hooks/useApiRequest";
import { DB_FIRST_PLAN_SLUGS } from "@/lib/subject-plan-static";
import { sessionsFromApiPlanWeeks } from "@/lib/subject-plan-next";
import { readLecture, saveLecture, savedAtLabel } from "@/lib/offline-lecture";
import { LectureAbstractCard } from "@/components/lecture/LectureAbstractCard";

// Сам текст лекции — это рендерер блоков, химические фигуры, тренажёры и режим
// экзамена; панель «ИИ-действия» тянет pptxgenjs и подкаст. Обе части грузим
// после ответа API: страница-оболочка и скелетон весят копейки.
const lectureLoading = () => (
  <div className="space-y-3 py-6" aria-label="Загрузка лекции">
    <div className="h-9 w-2/3 animate-pulse rounded-xl bg-slate-200" />
    <div className="card h-64 animate-pulse" />
  </div>
);
const LectureView = dynamic(() => import("@/components/lectures/LectureView").then((m) => m.LectureView), { ssr: false, loading: lectureLoading });
const LectureAiActions = dynamic(() => import("@/components/lectures/LectureAiActions"), { ssr: false });

export default function LectureViewPage() {
  const params = useParams();
  const id = String(params?.id || "");

  // Снимок лекции на устройстве: читаем без сети (У-112).
  const [offlineSavedAt, setOfflineSavedAt] = useState<number | null>(null);

  const loadLecture = useCallback(async () => {
    const r = await getLecture(id);
    if (!r.ok) {
      const code = (r.error as { code?: string } | undefined)?.code;
      const cached = readLecture(id);
      if (cached && (code === "NETWORK" || code === "TIMEOUT")) {
        setOfflineSavedAt(cached.savedAt);
        return cached.lecture as Lecture;
      }
      throw new Error(describeApiError(r.error) || "Не найдено");
    }
    // API отдаёт лекцию плоско (поля в data), но старые сборки — в data.lecture.
    const data = (r.data?.lecture || r.data || null) as Lecture | null;
    if (data) {
      saveLecture(id, data);
      setOfflineSavedAt(null);
    }
    return data;
  }, [id]);

  const { data: lec, error, loading, reload } = useApiRequest<Lecture | null>(loadLecture, [id], {
    enabled: Boolean(id),
  });

  // Номер занятия ищем в плане предмета из API (/subject-plans/:slug) по
  // lecture_id: API лекции не отдаёт поле topic, поэтому без этого ссылка
  // «Лекция + тест по теме» не рисуется. Статический JSON не читается.
  const subjectSlug = String((lec as { subject_slug?: string } | null)?.subject_slug || "");
  const { data: lessonNumber } = useApiRequest<number | null>(async (signal) => {
    if (!subjectSlug || !id || !DB_FIRST_PLAN_SLUGS.has(subjectSlug)) return null;
    try {
      const res = await getSubjectPlan(subjectSlug, undefined, undefined, { signal });
      if (!res?.ok) return null;
      const payload = res.data?.plan || res.data;
      const weeks = Array.isArray(payload?.weeks) ? payload.weeks : payload?.items;
      const sessions = sessionsFromApiPlanWeeks(weeks);
      const session = sessions.find(
        (entry) => String(entry.lecture?.lectureId || "") === id
      );
      return session?.lecture?.num ?? session?.num ?? null;
    } catch {
      return null;
    }
  }, [subjectSlug, id], { enabled: Boolean(subjectSlug && id) });

  if (loading) return <div className="card p-6 text-sm text-[var(--muted)]">Загрузка лекции…</div>;
  if (error || !lec) {
    return (
      <div className="space-y-4">
        <Link href="/lectures" className="inline-flex items-center gap-2 text-sm text-[var(--primary)]">
          <ArrowLeft className="h-4 w-4" /> К списку
        </Link>
        <div className="card space-y-3 p-6 text-sm text-[var(--status-critical-fg)]">
          <p>{error || "Лекция не найдена"}</p>
          {/* «Повторить» рядом с ошибкой: без него единственный выход — уход со
              страницы и повторный вход, а на телефоне это два лишних шага. */}
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border)] px-4 font-semibold text-[var(--foreground)]"
          >
            Повторить
          </button>
        </div>
      </div>
    );
  }

  // То же оформление, что при чтении лекции прямо в предмете.
  return (
    <div className="mx-auto max-w-6xl">
      {/* Фаза 4: конспект с пропусками по этой лекции. */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2">
        <span className="text-xs text-[var(--muted)]">Проверить знание терминов по тексту лекции</span>
        <Link
          href={`/lectures/${encodeURIComponent(id)}/learn`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:bg-[var(--primary-soft)]"
        >
          Конспект с пропусками →
        </Link>
      </div>
      {offlineSavedAt && (
        <div
          className="mb-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn-fg)]"
          data-testid="offline-lecture-banner"
        >
          Нет связи — показана копия с устройства от {savedAtLabel(offlineSavedAt)}. Свежая версия подтянется, когда появится сеть.
        </div>
      )}
      <LectureView
        lecture={lec}
        lectureId={id}
        lessonNumber={lessonNumber}
        backHref="/lectures"
        backLabel="Все модули"
      />

      <LectureAbstractCard
        className="mt-4"
        title={String(lec?.title || "")}
        text={String((lec as { body_markdown?: string; body_md?: string } | null)?.body_markdown || (lec as { body_md?: string } | null)?.body_md || "")}
      />

      <LectureAiActions
        lectureId={id}
        title={String(lec?.title || "")}
        subjectSlug={lec?.subject_slug ?? null}
        excerpt={String(lec?.body_markdown || "")}
      />
    </div>
  );
}
