"use client";

/** Вкладки «План», «Аттестации», «Тесты», «База вопросов», «Лекции», «Материалы». */
import ChemPlan from "@/components/subjects/ChemPlan";
import { PlanTab } from "@/components/subjects/PlanTab";
import { SubjectAssignments } from "@/components/subjects/SubjectAssignments";
import { HistologyWeeklyTests } from "@/components/histology-weekly/HistologyWeeklyTests";
import SubjectModules from "@/components/subjects/SubjectModules";
import SubjectSimulations from "@/components/labs/SubjectSimulations";
import { DB_FIRST_PLAN_SLUGS } from "@/lib/subject-plan-static";
import type { TabId } from "@/components/subjects/tabs-config";
import dynamic from "next/dynamic";

// Тяжёлые вкладки грузятся по требованию: карточка предмета открывается с
// шапкой и лёгкими панелями, а тесты/база/лекции/материалы/аттестации
// подтягиваются только когда вкладка реально выбрана.
const tabLoading = () => (
  <div className="space-y-3 py-6" aria-label="Загрузка вкладки">
    <div className="h-9 w-48 animate-pulse rounded-xl bg-[var(--surface-muted)]" />
    <div className="card h-40 animate-pulse" />
  </div>
);
const TestsHub = dynamic(() => import("@/components/tests/TestsHub").then((m) => m.TestsHub), { ssr: false, loading: tabLoading });
import { ScrollTopButton } from "@/components/layout/ScrollTopButton";

const SubjectQuestionBank = dynamic(() => import("@/components/questions/SubjectQuestionBank"), { ssr: false, loading: tabLoading });
const LecturesTab = dynamic(() => import("@/components/subjects/LecturesTab").then((m) => m.LecturesTab), { ssr: false, loading: tabLoading });
const MaterialsTab = dynamic(() => import("@/components/subjects/MaterialsTab").then((m) => m.MaterialsTab), { ssr: false, loading: tabLoading });
const AttestationsHub = dynamic(() => import("@/components/subjects/attestations-hub/AttestationsHub").then((m) => m.AttestationsHub), { ssr: false, loading: tabLoading });
import type { SubjectController } from "@/components/subjects/useSubjectPage";

export function SubjectStudyPanels({ page }: { page: SubjectController }) {
  const {
    tab,
    attestationKind,
    slug,
    subject,
    subjectId,
    user,
    plan,
    modules,
    topicItems,
    topicProgressById,
    planSummary,
    planSessions,
    topicBusy,
    resourceErrors,
    cycleTopicStatus,
    openTopicMaterial,
    selectTab,
    openLectureById,
    openMaterialById,
    activeLecture,
    setActiveLecture,
    lectureLoading,
    lectureError,
    subjectLectures,
    orderedLectures,
    planLectureWeeks,
    materialsRich,
    subjectLibrary,
    searchParams,
    histology,
  } = page;

  return (
    <>
      {tab === "plan" && DB_FIRST_PLAN_SLUGS.has(slug) && (
        <ChemPlan
          subjectSlug={slug}
          apiPlan={plan}
          courseNumber={subject?.course_number ?? 2}
          semester={subject?.semester ?? 3}
        />
      )}
      {tab === "plan" && !DB_FIRST_PLAN_SLUGS.has(slug) && (
        <PlanTab
          plan={plan}
          resourceErrors={resourceErrors}
          planSessions={planSessions || []}
          planSummary={planSummary}
          modules={modules}
          topicItems={topicItems}
          topicProgressById={topicProgressById}
          topicBusy={topicBusy}
          cycleTopicStatus={cycleTopicStatus}
          openTopicMaterial={openTopicMaterial}
          isAdmin={user?.role === "admin"}
          onSelectTab={(t) => selectTab(t as TabId)}
          onOpenLecture={openLectureById}
          subjectHref={`/subjects/${encodeURIComponent(slug)}`}
        />
      )}

      {/* Единый раздел «Аттестации»: типы работ (kind) и разделы курса
          (section) — две оси, обе в URL. Старые адреса ?tab=exam, ?tab=tickets
          и ?tab=colloquium приводятся к ?tab=attestations&kind=… выше. */}
      {tab === "attestations" && (
        <AttestationsHub
          subjectSlug={slug}
          subjectName={subject?.name}
          initialKind={attestationKind}
          initialSection={searchParams.get("section") || ""}
        />
      )}

      {/* Унификация: физиология и гистология показывают единый DB-TestsHub
          (банки + «Полные тесты»); статический PhysiologyTests/HistologyTests
          больше не рендерим (одни и те же вопросы дважды). */}
      {/* У-042b: тесты по занятиям — вопросы банков гистологии, разложенные по
          18 занятиям плана (seeds/content/histology/tests-by-week.json). */}
      {tab === "tests" && slug === "histology" && (
        <div className="mb-4">
          <HistologyWeeklyTests />
        </div>
      )}
      {tab === "tests" && (
        <SubjectAssignments subjectId={subject?.id || subjectId} />
      )}
      {tab === "tests" && (
        <TestsHub
          subjectId={subject?.id || subjectId}
          subjectSlug={slug}
          subjectName={subject?.name}
          course={subject?.course_number ?? 2}
          semester={subject?.semester ?? 3}
          initialTopicId={searchParams.get("topic") || undefined}
          autoStart={searchParams.get("start") === "1"}
          embedded
        />
      )}

      {tab === "practice" && (
        <div className="space-y-3">
          <ScrollTopButton always />
          <SubjectQuestionBank
            subjectId={subject?.id || ""}
            subjectSlug={slug}
            subjectName={subject?.name}
            initialTopicId={searchParams.get("topic") || undefined}
            initialMode={searchParams.get("mode") === "weak" ? "weak" : undefined}
          />
          <SubjectModules
            slug={slug}
            name={subject?.name}
            subjectId={subject?.id || subjectId}
            topics={modules
              .flatMap((m) => (m.topics || []).map((tp: { id?: string; title?: string }) => ({ id: String(tp.id || ""), title: String(tp.title || "") })))
              .filter((tp) => tp.id && tp.title)}
          />
          <SubjectSimulations slug={slug} name={subject?.name} />
          {modules.length > 0 && (
            <section className="card p-5">
              <h2 className="text-lg font-bold">Темы предмета</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {histology ? "Темы, к которым привязаны микропрепараты, электронограммы и задания МБХ." : "Темы и практические задания предмета."}
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {modules.slice(0, 6).map((m, i) => (
                  <div key={m.id || i} className="rounded-xl border p-3 text-sm font-medium">
                    {m.title}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {tab === "lectures" && (
        <LecturesTab
          activeLecture={activeLecture}
          lectureLoading={lectureLoading}
          lectureError={lectureError}
          subjectLectures={subjectLectures}
          orderedLectures={orderedLectures}
          planLectureWeeks={planLectureWeeks}
          onOpenLecture={openLectureById}
          onCloseLecture={() => setActiveLecture(null)}
        />
      )}

      {tab === "materials" && (
        <MaterialsTab
          histology={Boolean(histology)}
          materialsRich={materialsRich}
          subjectLibrary={subjectLibrary}
          onRead={(m: any) => openMaterialById(String(m.id || ""), m)}
          onSelectTab={selectTab}
        />
      )}
    </>
  );
}
