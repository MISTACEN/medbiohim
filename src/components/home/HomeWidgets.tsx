"use client";

/** Виджеты главной: каждая карточка знает только свои данные. */
import Link from "next/link";
import { AlertTriangle, BookOpen, ChevronRight, ClipboardList, FlaskConical, GraduationCap, Microscope, Sparkles } from "lucide-react";
import { TodaySummary } from "@/components/home/TodaySummary";
import { DailyChemistryTask } from "@/components/home/DailyChemistryTask";
import { DailyQuestion } from "@/components/home/DailyQuestion";
import { QuickActionsWidget } from "@/components/home/QuickActionsWidget";
import { PlatformStateWidget, RecentWidget } from "@/components/home/HomeLauncherWidgets";
import { homeworkStatusLabel, str } from "@/components/home/dashboard-model";
import type { HomeDashboardState } from "@/components/home/useHomeDashboard";

type WidgetProps = { page: HomeDashboardState };

/** Карточка виджета: одна поверхность, одна рамка, один отступ. */
const CARD = "cl-card flex h-full flex-col p-5";
/** Строка-ссылка списка: тап не ниже 44 px, чернила текста, hover — акцент. */
const ROW_LINK =
  "flex min-h-[44px] items-center gap-1 text-sm font-medium text-[var(--text)] transition-colors hover:text-[var(--on-primary-soft)]";
/** Тихая ссылка «ко всему разделу» с шевроном. */
const MORE_LINK = "cl-link mt-3 self-start";
/** Небольшая ссылка-действие внизу карточки (пилюля 44 px). */
const PILL_LINK =
  "inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--hairline)] bg-[var(--card)] px-3 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[var(--surface-sunk)]";

function AcademicWidget({ page }: WidgetProps) {
  const { academic, academicError, metrics, planNotice, academicLoading, generatePlan } = page;
  return (
    <section className={`${CARD} gap-4`}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="cl-eyebrow">Академическое состояние</p>
          <h2 className="section-title mt-1">Текущий прогресс и подготовка</h2>
          {academic?.session ? (
            <p className="mt-1 break-words text-sm text-[var(--muted)]">{String(academic.session.title || "Текущая сессия")}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/study#plan" className="cl-btn cl-btn-quiet">
            Открыть план
          </Link>
          <button
            type="button"
            onClick={generatePlan}
            disabled={academicLoading}
            className="cl-btn cl-btn-primary"
          >
            {academicLoading ? "Анализирую…" : "Сформировать план подготовки"}
          </button>
        </div>
      </div>
      {academicError ? (
        <p className="text-sm text-[var(--status-critical-fg)]">{academicError}</p>
      ) : metrics ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Закрыто", metrics?.closed ?? 0],
            ["В процессе", metrics?.in_progress ?? 0],
            ["Не начато", metrics?.not_started ?? 0],
            ["Долги", metrics?.debts ?? 0],
          ].map(([label, value]) => (
            <div key={String(label)} className="cl-sunk px-3 py-3">
              <div className="text-2xl font-semibold tabular-nums leading-none text-[var(--text)]">{String(value)}</div>
              <div className="mt-1.5 text-xs text-[var(--muted)]">{String(label)}</div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-[var(--muted)]">Метрики появятся после загрузки академического состояния. Нули не подставляются.</p>
      )}
      {academic && !academic.plan?.available ? (
        <p className="text-sm text-[var(--status-warn-fg)]">{academic.plan?.message || "Учебный план ещё не загружен."}</p>
      ) : null}
      {planNotice ? <p className="text-sm text-[var(--status-ok-fg)]">{planNotice}</p> : null}
    </section>
  );
}

function TestsWidget({ page }: WidgetProps) {
  const { data, testsPreview } = page;
  return (
    <section className={CARD}>
      <h3 className="section-title inline-flex items-center gap-2">
        <BookOpen className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Тесты
      </h3>
      <div className="mt-3 text-3xl font-semibold tabular-nums leading-none text-[var(--text)]">{(data?.tests || []).length}</div>
      <p className="mt-1 text-sm text-[var(--muted)]">доступно</p>
      <ul className="mt-3">
        {testsPreview.map((test, i) => (
          <li key={str(test, "id") || String(i)}>
            <Link
              href={str(test, "id") ? `/tests?open=${encodeURIComponent(str(test, "id"))}` : "/tests"}
              className={`${ROW_LINK} flex-wrap`}
            >
              {str(test, "title", "name") || "Тест"}
              {str(test, "subject_name") ? <span className="font-normal text-[var(--muted)]"> · {str(test, "subject_name")}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/tests" className={MORE_LINK}>
        К тестам <ChevronRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </section>
  );
}

function SubjectsWidget({ page }: WidgetProps) {
  const { subjects, subjectsError, subjectsView } = page;
  return (
    <section className={CARD}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="section-title">Мои предметы</h3>
        <Link href="/subjects" className="cl-link text-xs">
          Все предметы <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      {subjectsError ? (
        <p className="text-sm text-[var(--status-critical-fg)]">{subjectsError}</p>
      ) : subjects.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Предметы курса появятся после загрузки каталога. Демо-список не подставляется.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
          {subjectsView.slice(0, 8).map(({ subject, control, examDate }) => {
            const dateLabel = examDate
              ? examDate.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" })
              : "";
            return (
              <Link
                key={subject.id}
                href={`/subjects/${encodeURIComponent(subject.id)}`}
                className="cl-sunk flex min-w-0 flex-col p-3 transition-colors hover:border-[var(--primary-line)] hover:bg-[var(--primary-soft)]"
              >
                <div className="line-clamp-2 break-words text-sm font-medium leading-snug text-[var(--text)]" title={subject.name}>{subject.name}</div>
                {control ? (
                  <span
                    className={`mt-1.5 inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      control.isExam
                        ? "bg-[var(--status-critical-fg)] text-[var(--status-solid-ink)]"
                        : "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
                    }`}
                  >
                    {control.label}
                    {dateLabel ? ` · сессия с ${dateLabel}` : ""}
                  </span>
                ) : null}
                <div className="mt-1 text-xs text-[var(--muted)]">
                  {subject.course_number ? `${subject.course_number} курс` : ""}
                  {subject.semester ? ` · ${subject.semester} семестр` : ""}
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/subjects/physiology/lessons" className={PILL_LINK}>
          <BookOpen className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Практикум по физиологии
        </Link>
        <Link href="/trainers" className={PILL_LINK}>
          <Microscope className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Тренажёр
        </Link>
        <Link href="/chemistry" className={PILL_LINK}>
          <FlaskConical className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Химия
        </Link>
        <Link href="/tutor" className={PILL_LINK}>
          <Sparkles className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> AI-тьютор
        </Link>
        <Link href="/study#progress" className={PILL_LINK}>
          <GraduationCap className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Прогресс
        </Link>
      </div>
    </section>
  );
}

function HomeworkWidget({ page }: WidgetProps) {
  const { data } = page;
  return (
    <section className={CARD}>
      <h3 className="section-title mb-3">Задания</h3>
      {(data?.homeworks || []).length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Пока нет заданий</p>
      ) : (
        <ul className="space-y-2">
          {(data?.homeworks || []).slice(0, 6).map((hw, i) => (
            <li key={str(hw, "id") || String(i)}>
              <Link
                href="/homework"
                className="cl-sunk block px-3 py-3 transition-colors hover:border-[var(--primary-line)] hover:bg-[var(--primary-soft)]"
              >
                <div className="break-words text-sm font-medium text-[var(--text)]">{str(hw, "title") || "Задание"}</div>
                <div className="mt-1 text-xs text-[var(--muted)]">
                  {str(hw, "due_at") ? `до ${str(hw, "due_at").slice(0, 10)}` : ""}
                  {homeworkStatusLabel(hw) ? ` · ${homeworkStatusLabel(hw)}` : ""}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AnnouncementsWidget({ page }: WidgetProps) {
  const { data } = page;
  return (
    <section className={CARD}>
      <h3 className="section-title mb-3">Объявления</h3>
      {(data?.announcements || []).length === 0 ? (
        <p className="text-sm text-[var(--muted)]">Нет объявлений</p>
      ) : (
        <ul className="space-y-2">
          {(data?.announcements || []).map((a) => (
            <li key={a.id} className="cl-sunk px-3 py-3">
              <div className="break-words text-sm font-medium text-[var(--text)]">{a.title}</div>
              <p className="mt-1 break-words text-sm leading-relaxed text-[var(--muted)]">{a.body}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function DebtsWidget({ page }: WidgetProps) {
  const { academic } = page;
  if (!academic?.debts?.length) return null;
  return (
    <section className={`${CARD} border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]`}>
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--status-critical-fg)]">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" /> Академические долги
      </div>
      <ul className="space-y-2">
        {academic.debts.slice(0, 5).map((debt, i) => (
          <li key={String(debt.id || i)} className="text-sm text-[var(--text)]">
            <span className="font-medium">{String(debt.subject_name || "Предмет")}</span>
            {debt.note ? <span className="text-[var(--muted)]"> · {String(debt.note)}</span> : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function NoteWidget({ page }: WidgetProps) {
  const { homePrefs, applyHome } = page;
  return (
    <section className={CARD}>
      <h3 className="section-title mb-3 inline-flex items-center gap-2">
        <ClipboardList className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Заметка
      </h3>
      <textarea
        value={homePrefs.note}
        onChange={(event) => applyHome({ ...homePrefs, note: event.target.value.slice(0, 4000) })}
        placeholder="Что не забыть сегодня…"
        aria-label="Заметка на главной"
        rows={5}
        className="cl-sunk min-h-[120px] w-full flex-1 resize-y px-3 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--card)]"
      />
      <p className="mt-2 text-xs text-[var(--muted)]">Видна только вам и сохраняется в аккаунте.</p>
    </section>
  );
}

/** Набор виджетов по id раскладки; отсутствующий ключ HomeDashboard прячет. */
export function homeWidgets(page: HomeDashboardState) {
  return {
    today: (
      <TodaySummary
        date={page.summary.date}
        isToday={page.summary.isToday}
        isTomorrow={page.summaryIsTomorrow}
        lessons={page.summary.rows}
        homeworks={page.activeHomeworks}
        events={page.academic?.upcoming || []}
        subjects={page.subjects}
      />
    ),
    quickActions: <QuickActionsWidget />,
    academic: <AcademicWidget page={page} />,
    tests: <TestsWidget page={page} />,
    chemistry: <DailyChemistryTask />,
    questionOfDay: <DailyQuestion />,
    subjects: <SubjectsWidget page={page} />,
    homeworkList: <HomeworkWidget page={page} />,
    announcements: <AnnouncementsWidget page={page} />,
    debts: <DebtsWidget page={page} />,
    note: <NoteWidget page={page} />,
    recent: <RecentWidget />,
    platformState: <PlatformStateWidget page={page} />,
  };
}
