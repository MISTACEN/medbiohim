"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getColloquiums } from "./colloquium/registry";
import { useProgress } from "./colloquium/useProgress";
import ColloquiumHeader from "./colloquium/ColloquiumHeader";
import ColloquiumTestPlan from "./colloquium/ColloquiumTestPlan";
import TabNav, { type ColloquiumView } from "./colloquium/TabNav";
import PracticeTab from "./colloquium/PracticeTab";
import TasksTab from "./colloquium/TasksTab";
import ReferenceTab from "./colloquium/ReferenceTab";

/** Счётчики одного раздела для внешней оболочки (ось `section`). */
export type ColloquiumSectionCount = {
  id: string;
  title: string;
  questions: number;
  tasks: number;
  tests: number;
};

export type ColloquiumProps = {
  /** Встроенная панель: без внешних отступов страницы. */
  embedded?: boolean;
  subject?: string;
  /**
   * Раздел приходит снаружи: оболочка ведёт ось `section` в URL и решает, что
   * показать. Переданный id главнее внутреннего состояния.
   */
  sectionId?: string;
  /** Студент выбрал раздел в переключателе — сообщаем наружу. */
  onSectionChange?: (id: string) => void;
  /** Ряд разделов рисует оболочка — внутри панели его нет. */
  hideSectionSwitcher?: boolean;
  /**
   * Счётчики разделов: колбэк вызывается по одному разу на раздел при
   * монтировании и при смене subject, а не на каждый рендер.
   */
  onCounts?: (count: ColloquiumSectionCount) => void;
};

/** Уникальные тесты банка раздела: один тест может покрывать несколько тем. */
function testsCount(definition: { topicTests: { items: { id: string }[] }[] }): number {
  return new Set(definition.topicTests.flatMap((block) => block.items.map((item) => item.id))).size;
}

/**
 * Коллоквиум предмета.
 *
 * Страница — оболочка: шапка, вкладки и состояние фильтра. Данные берутся из
 * реестра `colloquium/registry.ts`, поэтому новый коллоквиум (другой предмет,
 * другой семестр) добавляется записью в реестре, а не правкой этого файла.
 *
 * Два режима: самостоятельная страница (переключатель разделов рисует сам) и
 * встраиваемая панель единого раздела «Аттестации» (раздел приходит пропом
 * `sectionId`, переключатель рисует оболочка).
 *
 * Вкладки: отработка вопроса (текст/голос → проверка по тезисам → эталон),
 * ситуационные задачи, справочник ответов и ссылки на существующие тесты банка.
 */
export default function Colloquium({
  embedded = false,
  subject = "physiology",
  sectionId,
  onSectionChange,
  hideSectionSwitcher = false,
  onCounts,
}: ColloquiumProps) {
  const sections = useMemo(() => getColloquiums(subject), [subject]);
  const [innerSectionId, setInnerSectionId] = useState<string>("");
  // Внешний раздел главнее: пока он передан, внутренний выбор не участвует.
  const activeSectionId = sectionId ?? innerSectionId;
  const definition = sections.find((item) => item.id === activeSectionId) ?? sections[0] ?? null;
  const [view, setView] = useState<ColloquiumView>("practice");
  const [topic, setTopic] = useState("all");
  const { map, record } = useProgress();

  const counts = useMemo<ColloquiumSectionCount[]>(
    () =>
      sections.map((section) => ({
        id: section.id,
        title: section.title,
        questions: section.questions.length,
        tasks: section.tasks.length,
        tests: testsCount(section),
      })),
    [sections],
  );

  // Свежий колбэк держим в ref: оболочка может передавать inline-функцию, и
  // счётчики не должны пересчитываться на каждый её рендер.
  const onCountsRef = useRef(onCounts);
  useEffect(() => {
    onCountsRef.current = onCounts;
  }, [onCounts]);

  // Один проход на subject: отдаём счётчики всех разделов наружу.
  useEffect(() => {
    for (const count of counts) onCountsRef.current?.(count);
  }, [counts]);

  // Смена раздела — снаружи или кликом — сбрасывает фильтр темы и вкладку.
  const shownSectionId = definition?.id ?? "";
  useEffect(() => {
    setTopic("all");
    setView("practice");
  }, [shownSectionId]);

  if (!definition) {
    return (
      <p className="card p-4 text-sm text-[var(--muted)]">
        Коллоквиум для этого предмета пока не опубликован.
      </p>
    );
  }

  function selectSection(id: string) {
    if (sectionId === undefined) setInnerSectionId(id);
    onSectionChange?.(id);
  }

  const subjectLabel = definition.subject === "physiology" ? "Физиология" : definition.subject;
  const showSwitcher = sections.length > 1 && !hideSectionSwitcher;

  return (
    <div className={embedded ? "space-y-6" : "mx-auto max-w-6xl space-y-6"}>
      {showSwitcher && (
        <nav className="flex flex-wrap gap-2" aria-label="Разделы курса">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              onClick={() => selectSection(section.id)}
              aria-current={section.id === definition.id ? "true" : undefined}
              className={
                "min-h-11 rounded-xl border px-4 text-sm font-bold transition " +
                (section.id === definition.id
                  ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--text)]"
                  : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]")
              }
            >
              {section.title}
            </button>
          ))}
        </nav>
      )}

      <ColloquiumHeader
        subjectLabel={subjectLabel}
        title={definition.title}
        description={definition.description}
        questions={definition.questions.length}
        tasks={definition.tasks.length}
        tests={testsCount(definition)}
        mixQuestions={definition.mixQuestions}
      />

      <TabNav
        view={view}
        onChange={setView}
        counts={{ practice: definition.questions.length, tasks: definition.tasks.length }}
      />

      {view === "practice" && (
        <PracticeTab
          subjectSlug={definition.subject}
          sectionId={definition.id}
          questions={definition.questions}
          topics={definition.topics}
          map={map}
          onRecord={record}
          topic={topic}
          onTopicChange={setTopic}
        />
      )}

      {view === "tasks" && (
        <TasksTab
          tasks={definition.tasks}
          topics={definition.topics}
          map={map}
          onRecord={record}
          topic={topic}
          onTopicChange={setTopic}
        />
      )}

      {view === "reference" && (
        <ReferenceTab
          questions={definition.questions}
          topics={definition.topics}
          topic={topic}
          onTopicChange={setTopic}
          sectionId={definition.id}
        />
      )}

      {view === "tests" && <ColloquiumTestPlan topicTests={definition.topicTests} mixQuestions={definition.mixQuestions} />}

      <p className="text-xs leading-5 text-[var(--muted)]">
        Вердикт проверки — ориентир по ключевым тезисам, а не экзаменационная оценка: в спорных деталях
        ориентируйтесь на конспект и терминологию преподавателя.
      </p>
    </div>
  );
}
