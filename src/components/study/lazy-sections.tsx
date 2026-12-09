"use client";

/**
 * У-222/У-225: тяжёлые разделы /study отдельными чанками.
 *
 * Вынесено из `app/study/page.tsx`, чтобы страница оставалась в бюджете
 * `appPageLimit` и не обрастала пятью `dynamic()` подряд. Реальное отложенное
 * монтирование делает `LazyBelowFold`: `next/dynamic` только режет бандл, а
 * IntersectionObserver решает, когда этот чанк вообще запрашивать.
 */
import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

/** Заглушка тяжёлого раздела: занимает место, но не тянет чанк. */
export function SectionSkeleton({ label }: { label: string }) {
  return (
    <div className="card flex items-center gap-2 p-6 text-sm text-[var(--muted)]" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {label}
    </div>
  );
}

export const StudySectionLazy = dynamic(
  () => import("@/components/learning/StudySection").then((module) => module.StudySection),
  { ssr: false, loading: () => <SectionSkeleton label="Собираем план подготовки…" /> },
);

export const AcademicSectionLazy = dynamic(
  () => import("@/components/learning/AcademicSection").then((module) => module.AcademicSection),
  { ssr: false, loading: () => <SectionSkeleton label="Читаем академическое состояние…" /> },
);

export const AssignmentsSectionLazy = dynamic(
  () => import("@/components/learning/AssignmentsSection").then((module) => module.AssignmentsSection),
  { ssr: false, loading: () => <SectionSkeleton label="Открываем трекер отработок…" /> },
);

export const ExamAgentLazy = dynamic(() => import("@/components/study/ExamAgent"), {
  ssr: false,
  loading: () => <SectionSkeleton label="Готовим агента к экзамену…" />,
});

export const StudyAssistantLazy = dynamic(
  () => import("@/components/study/StudyAssistant").then((module) => module.StudyAssistant),
  { ssr: false, loading: () => <SectionSkeleton label="Открываем ассистента…" /> },
);
