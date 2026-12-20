"use client";

/**
 * «Учёба» — центральный учебный хаб.
 *
 * Раскладка (по референсам Stitch, тема Clinical Precision): сверху компактная
 * сводка с цифрами и полосками прогресса, дальше две колонки — слева то, что
 * делаем сегодня (план отработки ошибок, лента «Ближайшее», подготовка), справа
 * вспомогательное (слабые места, карточки, недавнее). Ниже — тяжёлые разделы
 * академического состояния, прогресса и отработок; к ним ведут якоря в шапке,
 * чтобы страница не читалась одной сплошной простынёй.
 *
 * B-236: защищённые разделы монтируются только после готовности сессии, поэтому
 * истёкший токен больше не даёт пачку 401 до `auth/me`. B-238: правая колонка
 * получает данные одним заходом из useStudyHub. B-239: id секций берутся из
 * STUDY_SECTIONS, а HashScroll доводит переход к якорю после рендера.
 *
 * Смысловые блоки страницы:
 *  1. сводка — прогресс, ДЗ, тесты, долги, дни до КР;
 *  2. план на сегодня — трек отработки слабых вопросов последнего полного теста;
 *  3. лента «Ближайшее» — аттестации, ДЗ, отработки одним таймлайном;
 *  4. слабые места, карточки SRS и вспомогательные виджеты справа;
 *  5. ИИ-ассистент с учебным контекстом;
 *  6. подробные разделы: подготовка, учебный план, отработки; прогресс — на /progress.
 *
 * Старые адреса /academic и /assignments ведут сюда якорями; /progress —
 * отдельная страница (Ф6-03), здесь только короткий переход к ней.
 */
import Link from "next/link";
import { FileText, Loader2, LogIn } from "lucide-react";

import { AgendaTimeline } from "@/components/study/AgendaTimeline";
import { AsideMore } from "@/components/study/AsideMore";
import { BadgeCollection } from "@/components/study/BadgeCollection";
import { DailyCard } from "@/components/study/DailyCard";
import { DailyGoalCard } from "@/components/study/DailyGoalCard";
import { DailyQuests } from "@/components/study/DailyQuests";
import { HashScroll } from "@/components/study/HashScroll";
import { StudyShortcuts } from "@/components/study/StudyShortcuts";
import { LazyBelowFold } from "@/components/study/LazyBelowFold";
import { LeagueCard } from "@/components/study/LeagueCard";
import { MistakeLog } from "@/components/study/MistakeLog"; import { MinuteSessionCard } from "@/components/study/MinuteSessionCard"; import { ExamChecklist } from "@/components/study/ExamChecklist";
import { PrepChecklist } from "@/components/study/PrepChecklist";
import { PrepPlan } from "@/components/study/PrepPlan";
import { PresenceBadge } from "@/components/study/PresenceBadge";
import { RecentActivity } from "@/components/study/RecentActivity";
import { SrsDueCard } from "@/components/study/SrsDueCard";
import { StreakHeatmap } from "@/components/study/StreakHeatmap";
import { StudySummaryHeader } from "@/components/study/StudySummaryHeader";
import { StudyAiCards } from "@/components/study/StudyAiCards";
import { TodayPlan } from "@/components/study/TodayPlan";
import { WeakTopics } from "@/components/study/WeakTopics";
import {
  AcademicSectionLazy,
  AssignmentsSectionLazy,
  ExamAgentLazy,
  StudyAssistantLazy,
  StudySectionLazy,
} from "@/components/study/lazy-sections";
import { StudyDataProvider } from "@/components/study/study-data-context";
import { useStudyHub } from "@/components/study/useStudyHub";

/** Заглушка вместо защищённых разделов: пока сессия проверяется или её нет. */
function SessionGate({ loading }: { loading: boolean }) {
  if (loading) {
    return (
      <div className="card flex items-center gap-3 p-6 text-sm text-[var(--muted)]" role="status" aria-live="polite">
        <Loader2 className="h-4 w-4 animate-spin" /> Проверяем сессию — разделы загрузятся сразу после входа.
      </div>
    );
  }
  return (
    <div className="card flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 className="text-base font-bold">Прогресс, отработки и учебный план</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Эти разделы считаются по вашей сессии. Войдите — и они загрузятся без лишних запросов и ошибок.
        </p>
      </div>
      <Link href="/login?next=%2Fstudy" className="btn btn-primary inline-flex w-fit items-center gap-2 text-sm">
        <LogIn className="h-4 w-4" /> Войти
      </Link>
    </div>
  );
}

export default function StudyPage() {
  const hub = useStudyHub();
  const { aside } = hub;

  return (
    <StudyDataProvider value={hub.sources}>
    <div className="mx-auto max-w-[1320px] space-y-5">
      <HashScroll ready={hub.ready} />
      <StudySummaryHeader hub={hub} />

      <div className="grid gap-5 lg:grid-cols-3 lg:items-start">
        <div className="space-y-5 lg:col-span-2">
          {/* QA-07: секция #day-goal есть в разметке сразу — до hub.ready
              показываем скелетон с зарезервированной высотой, чтобы блок не
              появлялся и не сдвигал страницу. */}
          <section id="day-goal" className="scroll-mt-24" aria-label="Серия, цель дня и XP">
            {hub.ready ? (
              <>
                <DailyGoalCard data={aside.summary.data} loading={aside.summary.loading} /> <MinuteSessionCard />
              </>
            ) : (
              <DailyGoalCard data={null} loading />
            )}
          </section>
          <section id="today" className="scroll-mt-24">
            <TodayPlan refreshToken={hub.refreshToken} />
          </section>
          <section id="timeline" className="scroll-mt-24">
            <AgendaTimeline agenda={hub.agenda} loading={hub.agendaLoading} onPrep={hub.setPrepTarget} onPlan={hub.setPlanTarget} />
          </section>
          {hub.ready ? (
            <section id="mistakes" className="scroll-mt-24" aria-label="Дневник ошибок">
              <MistakeLog />
            </section>
          ) : null}
        </div>

        {hub.ready ? (
          <aside className="space-y-5" aria-label="Сводка и вспомогательные блоки">
            <AsideMore
              primary={
                <>
                  <div><PresenceBadge presence={aside.presence.data} loading={aside.presence.loading} /></div>
                  <WeakTopics academic={hub.academic} /> <ExamChecklist />
                  <SrsDueCard summary={aside.srs.data} loading={aside.srs.loading} />
                  <LeagueCard data={aside.league.data} loading={aside.league.loading} />
                  <RecentActivity items={aside.activity.data ?? []} loading={aside.activity.loading} error={aside.activity.error} />
                </>
              }
              secondary={
                <>
                  <StreakHeatmap streak={aside.streak.data} loading={aside.streak.loading} />
                  <DailyCard card={aside.card.data} loading={aside.card.loading} />
                  <DailyQuests data={aside.quests.data} loading={aside.quests.loading} />
                  <BadgeCollection data={aside.badges.data} loading={aside.badges.loading} />
                </>
              }
            />
          </aside>
        ) : (
          <aside aria-hidden />
        )}
      </div>

      {/* Локальный план подготовки и импорт конспекта не требуют сессии:
          StudySection читает программу и localStorage, запросов к API не делает. */}
      <LazyBelowFold id="prep" label="Подготовка" minHeight={420}>
        <StudySectionLazy />
      </LazyBelowFold>

      <LazyBelowFold label="ИИ-помощники" minHeight={280} className="">
        <StudyAiCards exam={hub.ready ? <ExamAgentLazy /> : null} assistant={<StudyAssistantLazy />} />
      </LazyBelowFold>

      <section id="import" className="scroll-mt-24">
        <Link
          href="/study/import"
          className="flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm transition hover:border-[var(--primary)]/50"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)]">
            <FileText className="h-5 w-5 text-[var(--primary)]" />
          </span>
          <span className="min-w-0">
            <span className="block font-bold">Конспект из файла</span>
            <span className="mt-0.5 block text-sm text-[var(--muted)]">Фото лекции, PDF или txt — ИИ соберёт конспект и сохранит в личные лекции</span>
          </span>
        </Link>
      </section>

      {hub.ready ? (
        <>
          <LazyBelowFold id="plan" label="Учебный план" minHeight={380}>
            <div className="mb-3">
              <h2 id="study-plan-title" className="text-lg font-bold tracking-tight">Учебный план</h2>
              <p className="mt-0.5 text-sm text-[var(--muted)]">Официальный план кафедры, текущая сессия и академические требования.</p>
            </div>
            <AcademicSectionLazy />
          </LazyBelowFold>

          <section id="progress" className="scroll-mt-24">
            {/* Ф6-03: подробный прогресс живёт на /progress. Здесь — только
                короткий переход, чтобы /study и /progress не дублировали расчёт. */}
            <StudyShortcuts />
          </section>

          <LazyBelowFold id="assignments" label="Отработки" minHeight={380}>
            <AssignmentsSectionLazy />
          </LazyBelowFold>
        </>
      ) : (
        <SessionGate loading={hub.session.status === "loading"} />
      )}

      {hub.prepTarget ? <PrepChecklist item={hub.prepTarget} onClose={() => hub.setPrepTarget(null)} /> : null}
      {hub.planTarget ? <PrepPlan item={hub.planTarget} onClose={() => hub.setPlanTarget(null)} /> : null}
    </div>
    </StudyDataProvider>
  );
}
