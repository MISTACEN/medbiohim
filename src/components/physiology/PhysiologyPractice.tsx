"use client";

import { mediaUrl } from "@/lib/media-url";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  ClipboardList,
  Download,
  FileQuestion,
  FlaskConical,
  GraduationCap,
  Loader2,
  Play,
  Search,
  Stethoscope,
} from "lucide-react";
import PracticalCard from "./PracticalCard";
import StudyItem from "./StudyItem";
import TestRunner from "./TestRunner";
import { LectureView } from "@/components/lectures/LectureView";
import { PracticeLecture, useLectureOpener } from "./practice-lecture";
import { listLectures } from "@/lib/api";
import {
  itemText,
  loadPhysiologyIndex,
  loadPhysiologyManual,
  type PhysiologyIndex,
  type PhysiologyLesson,
  type PhysiologyManual,
  type PhysiologyTestGroup,
} from "@/lib/physiologyContent";

type LectureRecord = React.ComponentProps<typeof LectureView>["lecture"];

type View =
  | { kind: "hub" }
  | { kind: "manual"; slug: string }
  | { kind: "lesson"; lessonId: string }
  | { kind: "lecture"; lessonId: string; lectureId: string }
  | { kind: "final" };

type LessonTab = "questions" | "practice" | "situational" | "tests" | "notes";

function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return `${count} ${one}`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${count} ${few}`;
  return `${count} ${many}`;
}

function semesterLabel(semester: number) {
  return semester % 2 === 1 ? "осенний семестр" : "весенний семестр";
}

function Chip({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "indigo" | "emerald" | "amber" }) {
  const styles = {
    slate: "bg-[var(--surface-muted)] text-[var(--muted)]",
    indigo: "bg-[var(--primary-soft)] text-[var(--primary)]",
    emerald: "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]",
    amber: "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]",
  }[tone];
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${styles}`}>{children}</span>;
}

function downloadName(url: string) {
  return decodeURIComponent(url.split("/").pop() || "материал");
}

function normalizeTitle(value: string) {
  return value
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/g, " ")
    .trim();
}

/** Лекция и занятие называются одинаково (иногда лекция добавляет подтемы). */
function findLectureForLesson(lessonTitle: string, lectures: LectureRecord[]) {
  const target = normalizeTitle(lessonTitle);
  if (!target) return null;
  return (
    lectures.find((lecture) => {
      const title = normalizeTitle(String(lecture.title || ""));
      return title.startsWith(target) || target.startsWith(title);
    }) || null
  );
}

/** Все тестовые задания методички: и привязанные к занятиям, и общие банки. */
function collectTestQuestions(manual: PhysiologyManual) {
  return [...manual.lessons.flatMap((item) => item.tests), ...manual.banks].flatMap((group) => group.questions);
}

/**
 * Вопросы группы занятия. Меню занятий хранит только адрес («банк + подраздел»
 * или диапазон номеров), а не сами вопросы: материализованный срез удвоил бы
 * `stats.questions`. Поэтому срез собирается здесь, по номерам вопросов банка.
 */
function resolveLessonTestQuestions(manual: PhysiologyManual, item: PhysiologyTestGroup) {
  if (item.questions && item.questions.length > 0) return item.questions;
  const bank = manual.banks?.[Number(item.bank ?? 0)];
  if (!bank?.questions?.length) return [];
  const from = Number(item.from) || 1;
  const to = Number(item.to) || bank.questions.length;
  return bank.questions.filter((question) => question.number >= from && question.number <= to);
}

/** Перемешивание Фишера — Йетса: итоговый тест идёт не по темам, а вперемешку. */
function shuffleQuestions<T>(items: T[]): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

export default function PhysiologyPractice({ backHref, backLabel }: { backHref?: string; backLabel?: string }) {
  const [index, setIndex] = useState<PhysiologyIndex | null>(null);
  const [manual, setManual] = useState<PhysiologyManual | null>(null);
  const [view, setView] = useState<View>({ kind: "hub" });
  const [, setTab] = useState<LessonTab>("questions");
  const [group, setGroup] = useState<PhysiologyTestGroup | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lectures, setLectures] = useState<LectureRecord[]>([]);

  useEffect(() => {
    let alive = true;
    loadPhysiologyIndex()
      .then((data) => {
        if (alive) {
          setIndex(data);
          setLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (alive) {
          setError(cause instanceof Error ? cause.message : "Не удалось загрузить практикум");
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    listLectures("physiology")
      .then((result) => {
        const payload = result?.ok ? result.data : result;
        const items = payload?.items || payload?.data?.items || [];
        if (alive && Array.isArray(items)) setLectures(items);
      })
      .catch(() => {
        // Лекции необязательны: занятие работает и без них.
      });
    return () => {
      alive = false;
    };
  }, []);

  const goTo = useCallback((next: View) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const openLecture = useLectureOpener(goTo, setLectures);

  const openManual = useCallback(async (slug: string) => {
    setView({ kind: "manual", slug });
    setGroup(null);
    setQuery("");
    setManual(null);
    setLoading(true);
    try {
      setManual(await loadPhysiologyManual(slug));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить раздел");
    } finally {
      setLoading(false);
    }
  }, []);

  const lesson: PhysiologyLesson | null = useMemo(() => {
    if (view.kind !== "lesson" || !manual) return null;
    return manual.lessons.find((item) => item.id === view.lessonId) || null;
  }, [view, manual]);

  const finalLesson: PhysiologyLesson | null = useMemo(() => {
    if (!manual?.final_lesson_id) return null;
    return manual.lessons.find((item) => item.id === manual.final_lesson_id) || null;
  }, [manual]);

  const finalTestCount = useMemo(() => (manual ? collectTestQuestions(manual).length : 0), [manual]);

  const lectureByLesson = useMemo(() => {
    const map = new Map<string, LectureRecord>();
    if (!manual) return map;
    for (const item of manual.lessons) {
      const lecture = findLectureForLesson(item.title, lectures);
      if (lecture) map.set(item.id, lecture);
    }
    return map;
  }, [manual, lectures]);

  const lessonOrder = useMemo(() => {
    if (!manual || !lesson) return 0;
    return manual.lessons.findIndex((item) => item.id === lesson.id) + 1;
  }, [manual, lesson]);

  const sectionTitle = useMemo(() => {
    if (!manual || !lesson) return "";
    const section = manual.sections.find((item) => item.lesson_ids.includes(lesson.id));
    return section?.title || manual.title;
  }, [manual, lesson]);

  const filteredLessons = useMemo(() => {
    if (!manual) return [];
    const lessons = manual.lessons.filter((item) => item.id !== manual.final_lesson_id);
    const needle = query.trim().toLowerCase();
    if (!needle) return lessons;
    return lessons.filter((item) =>
      (item.title + " " + item.questions.map(itemText).join(" ")).toLowerCase().includes(needle)
    );
  }, [manual, query]);

  if (error) {
    return <div className="card p-6 text-sm text-[var(--status-critical-fg)]">{error}</div>;
  }

  if (loading && !index) {
    return (
      <div className="card flex items-center gap-3 p-6 text-sm text-[var(--muted)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" /> Загружаем практикум…
      </div>
    );
  }

  if (!index) return null;

  if (group) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setGroup(null)}
            className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--primary)] hover:underline"
          >
            <ArrowLeft className="h-4 w-4" /> Назад
          </button>
          <span className="text-sm font-semibold text-[var(--muted)]">{group.title}</span>
        </div>
        <TestRunner group={group} onExit={() => setGroup(null)} />
      </div>
    );
  }

  if (view.kind === "hub") {
    return (
      <div className="space-y-6">
        <header className="rounded-2xl border border-[var(--primary-border)] bg-gradient-to-br from-indigo-50 via-white to-emerald-50 p-6 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">Практикум · физиология</p>
          <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">Все занятия по физиологии</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">
            Семь учебно-методических пособий кафедры разобраны по занятиям: вопросы для самоподготовки,
            практические работы, ситуационные задачи и банки тестов. Исходные файлы доступны для скачивания.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a
              href={mediaUrl(index.reference.url)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm font-semibold text-[var(--text)] hover:border-[var(--primary-border)]"
            >
              <Download className="h-4 w-4" /> {index.reference.title} (PDF)
            </a>
            {backHref && (
              <Link
                href={backHref}
                className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm font-semibold text-[var(--text)] hover:border-[var(--primary-border)]"
              >
                <ArrowLeft className="h-4 w-4" /> {backLabel || "К предмету"}
              </Link>
            )}
          </div>
        </header>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {index.manuals.map((item) => (
            <button
              key={item.slug}
              type="button"
              onClick={() => void openManual(item.slug)}
              className="group flex h-full flex-col rounded-2xl border bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--primary-border)] hover:shadow-md"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-[var(--primary)]">
                  <Stethoscope className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-bold leading-snug text-[var(--text)]">{item.title}</div>
                  <div className="mt-1 text-xs text-[var(--muted)]">
                    {item.semester} семестр · {semesterLabel(item.semester)}
                  </div>
                </div>
              </div>
              <p className="mt-3 line-clamp-3 text-xs leading-5 text-[var(--muted)]">{item.subtitle}</p>
              <div className="mt-auto flex items-center justify-between pt-4 text-xs font-semibold text-[var(--primary)]">
                <span>Открыть занятия</span>
                <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </div>
            </button>
          ))}
        </div>

        <section className="card p-5">
          <h2 className="text-lg font-bold">Скачать пособия</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Оригинальные файлы кафедры — те же, по которым собран практикум.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {index.manuals.map((item) => (
              <a
                key={item.slug}
                href={mediaUrl(item.source_url)}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-3 rounded-xl border bg-[var(--surface-muted)] p-3 text-sm transition hover:border-[var(--primary-border)] hover:bg-white"
              >
                <Download className="h-4 w-4 shrink-0 text-[var(--primary)]" />
                <span className="min-w-0">
                  <span className="block font-semibold leading-snug text-[var(--text)]">{item.title}</span>
                  <span className="block truncate text-xs text-[var(--muted)]">{downloadName(item.source_url)}</span>
                </span>
              </a>
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (loading && !manual) {
    return (
      <div className="card flex items-center gap-3 p-6 text-sm text-[var(--muted)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--primary)]" /> Загружаем раздел…
      </div>
    );
  }

  if (!manual) return null;

  if (view.kind === "lecture") {
    const lecture = lectures.find((item) => String(item.id) === view.lectureId);
    const lectureLesson = manual.lessons.find((item) => item.id === view.lessonId);
    if (lecture && lectureLesson) {
      // У-377: тело приходит отдельным запросом — PracticeLecture покажет загрузку.
      return (
        <PracticeLecture lecture={lecture} onBack={() => setView({ kind: "lesson", lessonId: lectureLesson.id })} />
      );
    }
  }

  if (view.kind === "final" && finalLesson) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setView({ kind: "manual", slug: manual.slug })}
          className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--primary)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> {manual.title}
        </button>

        <header className="rounded-2xl border border-[var(--primary-border)] bg-gradient-to-br from-indigo-50 via-white to-emerald-50 p-5 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">Итоговое занятие · коллоквиум</p>
          <h1 className="mt-1 text-xl font-extrabold leading-snug text-[var(--text)] sm:text-2xl">{finalLesson.title}</h1>
          <p className="mt-2 text-xs text-[var(--muted)]">{manual.title}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip tone="indigo">
              <GraduationCap className="h-3 w-3" /> {plural(finalTestCount, "тест", "теста", "тестов")}
            </Chip>
            <Chip tone="slate">
              <ClipboardList className="h-3 w-3" /> {plural(finalLesson.questions.length, "вопрос", "вопроса", "вопросов")}
            </Chip>
            <Chip tone="amber">
              <FileQuestion className="h-3 w-3" /> {plural(finalLesson.situational.length, "задача", "задачи", "задач")}
            </Chip>
            <Chip tone="emerald">
              <FlaskConical className="h-3 w-3" /> {plural(finalLesson.practical.length, "работа", "работы", "работ")}
            </Chip>
          </div>
        </header>

        <section className="card p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-solid)] text-[var(--on-primary)]">
                <GraduationCap className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-lg font-bold">Смешанный тест</h2>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted)]">
                  Все {plural(finalTestCount, "тестовое задание", "тестовых задания", "тестовых заданий")} методички идут
                  в случайном порядке, как на итоговом занятии. Вопросы с ключом проверяются, остальные — режим разбора.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={!finalTestCount}
              onClick={() =>
                setGroup({
                  title: `Итоговое занятие · ${manual.title}`,
                  questions: shuffleQuestions(collectTestQuestions(manual)),
                })
              }
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--primary-solid)] px-4 py-2.5 text-sm font-bold text-[var(--on-primary)] hover:bg-[var(--primary-solid-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Play className="h-4 w-4" /> Пройти тест
            </button>
          </div>
        </section>

        {finalLesson.questions.length > 0 && (
          <section className="card space-y-3 p-5">
            <h2 className="text-lg font-bold">Контрольные вопросы</h2>
            <ol className="space-y-2.5">
              {finalLesson.questions.map((question, position) => (
                <li key={position} className="flex gap-3 rounded-xl border bg-slate-50/60 p-3 text-sm leading-6 text-[var(--text)]">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-[var(--primary)] shadow-sm">
                    {position + 1}
                  </span>
                  <span className="min-w-0 flex-1"><StudyItem item={question} /></span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {finalLesson.situational.length > 0 && (
          <section className="card space-y-3 p-5">
            <h2 className="text-lg font-bold">Ситуационные задачи</h2>
            {finalLesson.situational.map((task, position) => (
              <article key={position} className="rounded-xl border bg-white p-4 text-sm leading-6 text-[var(--text)]">
                <span className="mb-1 block text-xs font-bold text-[var(--primary)]">Задача {position + 1}</span>
                <StudyItem item={task} />
              </article>
            ))}
          </section>
        )}

        {finalLesson.practical.length > 0 && (
          <section className="card space-y-3 p-5">
            <h2 className="text-lg font-bold">Практические работы</h2>
            {finalLesson.practical.map((work) => (
              <PracticalCard key={work.number} work={work} level="h3" />
            ))}
          </section>
        )}

        {finalLesson.tasks.length > 0 && (
          <section className="card space-y-3 p-5">
            <h2 className="text-lg font-bold">Задания в тетради</h2>
            <ol className="list-decimal space-y-1 pl-5 text-sm leading-6 text-[var(--text)]">
              {finalLesson.tasks.map((task, position) => (
                <li key={position}>
                  <StudyItem item={task} />
                </li>
              ))}
            </ol>
          </section>
        )}

        {finalLesson.essays.length > 0 && (
          <section className="card space-y-3 p-5">
            <h2 className="text-lg font-bold">Темы рефератов</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-[var(--text)]">
              {finalLesson.essays.map((essay, position) => (
                <li key={position}>{essay}</li>
              ))}
            </ul>
          </section>
        )}

        <a
          href={mediaUrl(manual.source.url)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm font-semibold text-[var(--text)] hover:border-[var(--primary-border)]"
        >
          <Download className="h-4 w-4" /> Открыть исходное пособие
        </a>
      </div>
    );
  }

  if (lesson) {
    const lessonLecture = lectureByLesson.get(lesson.id) || null;
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => {
            goTo({ kind: "manual", slug: manual.slug });
            setTab("questions");
          }}
          className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--primary)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> {manual.title}
        </button>

        <header className="rounded-2xl border bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--primary)]">Занятие {lessonOrder}</p>
          <h1 className="mt-1 text-xl font-extrabold leading-snug text-[var(--text)] sm:text-2xl">{lesson.title}</h1>
          <p className="mt-2 text-xs text-[var(--muted)]">{sectionTitle}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip tone="indigo">
              <ClipboardList className="h-3 w-3" /> {plural(lesson.questions.length, "вопрос", "вопроса", "вопросов")}
            </Chip>
            <Chip tone="emerald">
              <FlaskConical className="h-3 w-3" /> {plural(lesson.practical.length, "работа", "работы", "работ")}
            </Chip>
            <Chip tone="amber">
              <FileQuestion className="h-3 w-3" /> {plural(lesson.situational.length, "задача", "задачи", "задач")}
            </Chip>
            <a
              href={mediaUrl(manual.source.url)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--muted)] hover:bg-[var(--surface-muted)]"
            >
              <Download className="h-3 w-3" /> источник
            </a>
          </div>
        </header>

        {/* Всё занятие в одном месте: лекция → тесты → СИТ → ДЗ. Чипы — быстрые переходы к разделу */}
        <nav className="sticky top-2 z-10 flex gap-2 overflow-x-auto rounded-2xl border bg-white/95 p-2 shadow-sm backdrop-blur">
          {[
            { href: "#lesson-lec", label: "Лекция" },
            { href: "#lesson-tests", label: "Тесты" },
            { href: "#lesson-sit", label: "СИТ-задачи" },
            { href: "#lesson-dz", label: "ДЗ" },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="shrink-0 rounded-xl border border-[var(--border)] bg-white px-3.5 py-2 text-sm font-semibold text-[var(--text)] transition hover:border-[var(--primary-border)] hover:text-[var(--primary)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* 1. Лекция: читается здесь же, чтобы не уходить в «Материалы» */}
        <section id="lesson-lec" className="card scroll-mt-24 p-5">
          <h2 className="text-lg font-bold">1 · Лекция</h2>
          {lessonLecture && (
            <div className="mt-3 rounded-xl border border-[var(--primary-border)] bg-indigo-50/50 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">Лекция по теме занятия</p>
                  <p className="mt-1 text-sm font-semibold leading-6 text-[var(--text)]">{lessonLecture.title}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {Math.max(1, Math.round((Number(lessonLecture.body_chars) || String(lessonLecture.body_markdown || "").length) / 1000))} тыс. знаков · мини-тесты для закрепления внутри
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void openLecture(lessonLecture, lesson.id)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--primary-solid)] px-4 py-2.5 text-sm font-bold text-[var(--on-primary)] hover:bg-[var(--primary-solid-hover)]"
                >
                  <BookOpen className="h-4 w-4" /> Читать лекцию
                </button>
              </div>
            </div>
          )}
          <div className="mt-3 space-y-3 text-sm leading-7 text-[var(--text)]">
            {lesson.notes.length ? (
              lesson.notes.map((paragraph, position) => <p key={position}>{paragraph}</p>)
            ) : !lessonLecture ? (
              <p className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-sm text-[var(--status-warn-fg)]">
                Информационный блок в пособии для этого занятия отсутствует.
              </p>
            ) : null}
          </div>
        </section>

        {/* 2. Тесты */}
        <section id="lesson-tests" className="card scroll-mt-24 space-y-3 p-5">
          <h2 className="text-lg font-bold">2 · Тесты занятия</h2>
          {lesson.tests.length ? (
            lesson.tests.map((item) => {
              const questions = resolveLessonTestQuestions(manual, item);
              return (
              <article key={item.title} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-[var(--surface-muted)] p-4">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text)]">{item.title}</div>
                  <div className="mt-1 text-xs text-[var(--muted)]">
                    {plural(questions.length, "вопрос", "вопроса", "вопросов")} ·{" "}
                    {questions.filter((question) => question.answer).length > 0 ? "с проверкой" : "разбор"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGroup({ ...item, questions })}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary-solid)] px-4 py-2 text-sm font-bold text-[var(--on-primary)] hover:bg-[var(--primary-solid-hover)]"
                >
                  <Play className="h-4 w-4" /> Начать
                </button>
              </article>
              );
            })
          ) : (
            <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-sm text-[var(--status-warn-fg)]">
              К занятию не привязан отдельный банк тестов.{" "}
              {manual.banks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setView({ kind: "manual", slug: manual.slug })}
                  className="font-semibold underline"
                >
                  Открыть банки раздела
                </button>
              )}
            </div>
          )}
        </section>

        {/* 3. Ситуационные задачи */}
        <section id="lesson-sit" className="card scroll-mt-24 space-y-3 p-5">
          <h2 className="text-lg font-bold">3 · Ситуационные задачи (СИТ)</h2>
          {lesson.situational.length ? (
            lesson.situational.map((task, position) => (
              <article key={position} className="rounded-xl border bg-white p-4 text-sm leading-6 text-[var(--text)]">
                <span className="mb-1 block text-xs font-bold text-[var(--primary)]">Задача {position + 1}</span>
                <StudyItem item={task} />
              </article>
            ))
          ) : (
            <p className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-sm text-[var(--status-warn-fg)]">
              В этом занятии ситуационные задачи в пособии не приведены.
            </p>
          )}
        </section>

        {/* 4. Домашнее задание: контрольные вопросы + практические работы и задания в тетрадь */}
        <section id="lesson-dz" className="card scroll-mt-24 space-y-4 p-5">
          <h2 className="text-lg font-bold">4 · Домашнее задание</h2>

          <div>
            <h3 className="text-sm font-bold text-[var(--text)]">Контрольные вопросы для самоподготовки</h3>
            {lesson.actuality && <p className="mt-2 rounded-xl bg-indigo-50/60 p-3 text-sm leading-6 text-[var(--text)]">{lesson.actuality}</p>}
            {lesson.questions.length ? (
              <ol className="mt-3 space-y-2.5">
                {lesson.questions.map((question, position) => (
                  <li key={position} className="flex gap-3 rounded-xl border bg-slate-50/60 p-3 text-sm leading-6 text-[var(--text)]">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-[var(--primary)] shadow-sm">
                      {position + 1}
                    </span>
                    <span className="min-w-0 flex-1"><StudyItem item={question} /></span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-sm text-[var(--status-warn-fg)]">
                В этом занятии вопросы для самоподготовки в пособии не выделены — смотрите лекцию и задачи.
              </p>
            )}
            {lesson.essays.length > 0 && (
              <div className="mt-4">
                <h3 className="text-sm font-bold text-[var(--text)]">Темы рефератов</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
                  {lesson.essays.map((essay, position) => (
                    <li key={position}>{essay}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <h3 className="text-sm font-bold text-[var(--text)]">Практические работы и задания в тетрадь</h3>
            {lesson.practical.length ? (
              <div className="mt-3 space-y-3">
                {lesson.practical.map((work) => (
                  <PracticalCard key={work.number} work={work} level="h4" />
                ))}
              </div>
            ) : (
              <p className="mt-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-sm text-[var(--status-warn-fg)]">
                Отдельных практических работ в этом занятии нет.
              </p>
            )}
            {lesson.tasks.length > 0 && (
              <div className="mt-3 rounded-xl border bg-[var(--surface-muted)] p-4">
                <h4 className="text-sm font-bold text-[var(--text)]">Задания в тетради</h4>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-6 text-[var(--text)]">
                  {lesson.tasks.map((task, position) => (
                    <li key={position}>
                      <StudyItem item={task} />
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => setView({ kind: "hub" })}
        className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--primary)] hover:underline"
      >
        <ArrowLeft className="h-4 w-4" /> Все разделы
      </button>

      <header className="rounded-2xl border bg-white p-5 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
          {manual.semester} семестр · {manual.year} · {manual.hours} ч.
        </p>
        <h1 className="mt-1 text-2xl font-extrabold text-[var(--text)]">{manual.title}</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">{manual.subtitle}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Chip tone="indigo">{plural(manual.lessons.length, "занятие", "занятия", "занятий")}</Chip>
          <Chip tone="emerald">{plural(manual.stats.questions, "тест", "теста", "тестов")}</Chip>
          <a
            href={mediaUrl(manual.source.url)}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-muted)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--muted)] hover:bg-[var(--surface-muted)]"
          >
            <Download className="h-3 w-3" /> скачать пособие
          </a>
        </div>
      </header>

      <div className="flex items-center gap-2 rounded-xl border bg-white px-3 py-2">
        <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Найти занятие или вопрос"
          className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
        />
      </div>

      <div className="space-y-4">
        {manual.sections.map((section) => {
          const sectionLessons = filteredLessons.filter((item) => section.lesson_ids.includes(item.id));
          if (!sectionLessons.length) return null;
          return (
            <section key={section.number} className="space-y-2">
              {section.title !== manual.title && (
                <h2 className="px-1 text-sm font-bold uppercase tracking-wide text-[var(--muted)]">{section.title}</h2>
              )}
              <div className="grid gap-2">
                {sectionLessons.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => goTo({ kind: "lesson", lessonId: item.id })}
                    className="flex items-center gap-4 rounded-xl border bg-white p-4 text-left transition hover:border-[var(--primary-border)] hover:shadow-sm"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-sm font-extrabold text-[var(--primary)]">
                      {manual.lessons.findIndex((entry) => entry.id === item.id) + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold leading-snug text-[var(--text)]">{item.title}</span>
                      <span className="mt-1 flex flex-wrap gap-2 text-[11px] text-[var(--muted)]">
                        <span>{plural(item.questions.length, "вопрос", "вопроса", "вопросов")}</span>
                        <span>·</span>
                        <span>{plural(item.situational.length, "задача", "задачи", "задач")}</span>
                        <span>·</span>
                        <span>{plural(item.practical.length, "работа", "работы", "работ")}</span>
                        {item.tests.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-[var(--status-ok-fg)]">тесты</span>
                          </>
                        )}
                        {lectureByLesson.has(item.id) && (
                          <>
                            <span>·</span>
                            <span className="font-semibold text-[var(--primary)]">лекция</span>
                          </>
                        )}
                      </span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-[var(--muted)]" />
                  </button>
                ))}
              </div>
            </section>
          );
        })}
        {!filteredLessons.length && (
          <p className="card p-5 text-sm text-[var(--muted)]">По запросу «{query}» занятий не найдено.</p>
        )}
      </div>

      {finalLesson && (
        <section className="rounded-2xl border border-[var(--primary-border)] bg-gradient-to-br from-indigo-50 via-white to-emerald-50 p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-solid)] text-[var(--on-primary)]">
                <GraduationCap className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--primary)]">Итоговое занятие · коллоквиум</p>
                <h2 className="mt-1 text-lg font-bold leading-snug text-[var(--text)]">{finalLesson.title}</h2>
                <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                  Все тесты методички вперемешку, контрольные вопросы, ситуационные и практические задания.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => goTo({ kind: "final" })}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--primary-solid)] px-4 py-2.5 text-sm font-bold text-[var(--on-primary)] hover:bg-[var(--primary-solid-hover)]"
            >
              Открыть <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Chip tone="indigo">
              <ClipboardList className="h-3 w-3" /> {plural(finalTestCount, "тест", "теста", "тестов")}
            </Chip>
            <Chip tone="amber">
              <FileQuestion className="h-3 w-3" /> {plural(finalLesson.situational.length, "задача", "задачи", "задач")}
            </Chip>
            <Chip tone="emerald">
              <FlaskConical className="h-3 w-3" /> {plural(finalLesson.practical.length, "работа", "работы", "работ")}
            </Chip>
          </div>
        </section>
      )}

      {manual.banks.length > 0 && (
        <section className="card space-y-4 p-5">
          <div className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[var(--primary)]" />
            <h2 className="text-lg font-bold">{manual.banks.length > 1 ? "Тесты по разделам" : "Тесты раздела"}</h2>
          </div>
          <p className="text-sm text-[var(--muted)]">
            Тестовые задания пособия, разложенные по разделам: можно пройти весь раздел подряд или отдельный подраздел.
          </p>
          {manual.banks.map((bank, bankIndex) => {
            const graded = bank.questions.filter((question) => String(question.answer || "").trim()).length;
            return (
              <article key={bank.title} className="rounded-2xl border border-[var(--border)] bg-slate-50/60 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-solid)] text-sm font-extrabold text-[var(--on-primary)]">
                      {bankIndex + 1}
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold leading-snug text-[var(--text)]">{bank.title}</h3>
                      <p className="mt-1 text-xs text-[var(--muted)]">
                        {plural(bank.questions.length, "вопрос", "вопроса", "вопросов")} ·{" "}
                        {graded ? `с проверкой: ${graded} из ${bank.questions.length}` : "разбор без оценки"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setGroup(bank)}
                    className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[var(--primary-solid)] px-4 py-2 text-sm font-bold text-[var(--on-primary)] hover:bg-[var(--primary-solid-hover)]"
                  >
                    <Play className="h-4 w-4" /> Пройти весь раздел
                  </button>
                </div>

                {bank.subsections && bank.subsections.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {bank.subsections.map((subsection) => {
                      const questions = bank.questions.filter(
                        (question) => question.number >= subsection.from && question.number <= subsection.to
                      );
                      return (
                        <button
                          key={subsection.title}
                          type="button"
                          onClick={() => setGroup({ title: `Раздел ${bankIndex + 1} · ${subsection.title}`, questions })}
                          className="group flex items-center justify-between gap-3 rounded-xl border bg-white px-3.5 py-2.5 text-left transition hover:border-[var(--primary-border)] hover:shadow-sm"
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold leading-snug text-[var(--text)]">{subsection.title}</span>
                            <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                              {plural(questions.length, "вопрос", "вопроса", "вопросов")} · вопросы {subsection.from}–{subsection.to}
                            </span>
                          </span>
                          <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)] group-hover:text-[var(--primary)]" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
