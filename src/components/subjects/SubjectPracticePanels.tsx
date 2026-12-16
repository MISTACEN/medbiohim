"use client";

/** Вкладки «Тренажёры», «Препараты», «Лабораторные», «Прогресс». */
import Link from "next/link";
import TabFallback from "@/components/subjects/TabFallback";
import { overallPercent } from "@/components/physiology/progress-overall";
import dynamic from "next/dynamic";

// Тренажёры и лабораторные — самые тяжёлые вкладки карточки предмета; грузим
// их только при выборе вкладки.
const tabLoading = () => <div className="card h-40 animate-pulse" aria-label="Загрузка вкладки" />;
const SubjectTrainersHub = dynamic(() => import("@/components/trainers/SubjectTrainersHub").then((m) => m.SubjectTrainersHub), { ssr: false, loading: tabLoading });
const Labs = dynamic(() => import("@/components/Labs"), { ssr: false, loading: tabLoading });
import type { SubjectController } from "@/components/subjects/useSubjectPage";

export function SubjectPracticePanels({ page }: { page: SubjectController }) {
  const { tab, slug, subject, subjectId, histology, selectTab, tests, materials, progress, planSummary } = page;
  // B-110: Worker /progress не отдаёт overall_pct — «Общий» считается из того,
  // что реально приходит (строка предмета, иначе доля освоенных тем плана).
  const overall = overallPercent(progress, subject?.id || subjectId, planSummary);

  return (
    <>
      {/* «Микропрепараты» отдельным режимом больше не рисуются: атлас,
          тренажёр и разбор живут в одном экране «Тренажёры», а старый
          адрес ?tab=trainer нормализуется в него в normalizeTab. */}
      {tab === "trainers" && (
        histology ? (
          <SubjectTrainersHub lectureHref={`/subjects/${encodeURIComponent(subjectId)}?tab=lectures`} />
        ) : (
          <TabFallback
            title="Тренажёры"
            description="Интерактивные тренажёры по этому предмету пока не подключены. Можно отработать материал в базе вопросов или в тестах."
            onOpenTab={selectTab}
          />
        )
      )}

      {tab === "labs" && (
        <section className="space-y-3">
          <div className="card p-5">
            <h2 className="text-lg font-bold">Интерактивные лабораторные</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">
              Пошаговые лабораторные работы по этому предмету: задания внутри сессии, ответы и проверка преподавателем.
            </p>
          </div>
          <Labs subject={slug} />
        </section>
      )}

      {/* Аттестации (коллоквиум, экзамен, билеты) живут в едином разделе
          attestations-hub: второй экземпляр списка дублировал бы его. */}

      {tab === "progress" && (
        <div className="page-above-nav">
        <section className="card p-5">
          <h2 className="text-lg font-bold">Прогресс</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-[var(--background)] p-4">
              <div className="text-xs text-[var(--muted)]">Общий</div>
              <b className="text-2xl">{overall != null ? `${overall}%` : "—"}</b>
            </div>
            <div className="rounded-xl bg-[var(--background)] p-4">
              <div className="text-xs text-[var(--muted)]">Тесты</div>
              <b className="text-2xl">{tests.length}</b>
            </div>
            <div className="rounded-xl bg-[var(--background)] p-4">
              <div className="text-xs text-[var(--muted)]">Материалы</div>
              <b className="text-2xl">{materials.length}</b>
            </div>
          </div>
          {tests.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {tests.slice(0, 6).map((t) => (
                <Link key={t.id} href={"/tests/preparation/" + encodeURIComponent(t.id)} className="inline-flex min-h-11 items-center rounded-xl border px-3 py-2 text-sm hover:bg-[var(--background)]">
                  {t.title || t.name || "Тест"} · {t.questions_count || 0} вопросов
                </Link>
              ))}
            </div>
          )}
        </section>
        </div>
      )}
    </>
  );
}
