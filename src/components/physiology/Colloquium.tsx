"use client";

import { useMemo, useState } from "react";
import { getColloquium } from "./colloquium/registry";
import { useProgress } from "./colloquium/useProgress";
import ColloquiumHeader from "./colloquium/ColloquiumHeader";
import ColloquiumTestPlan from "./colloquium/ColloquiumTestPlan";
import TabNav, { type ColloquiumView } from "./colloquium/TabNav";
import PracticeTab from "./colloquium/PracticeTab";
import TasksTab from "./colloquium/TasksTab";
import ReferenceTab from "./colloquium/ReferenceTab";

/**
 * Коллоквиум предмета.
 *
 * Страница — оболочка: шапка, вкладки и состояние фильтра. Данные берутся из
 * реестра `colloquium/registry.ts`, поэтому новый коллоквиум (другой предмет,
 * другой семестр) добавляется записью в реестре, а не правкой этого файла.
 *
 * Вкладки: отработка вопроса (текст/голос → проверка по тезисам → эталон),
 * ситуационные задачи, справочник ответов и ссылки на существующие тесты банка.
 */
export default function Colloquium({ embedded = false, subject = "physiology" }: {
  embedded?: boolean;
  subject?: string;
}) {
  const definition = useMemo(() => getColloquium(subject), [subject]);
  const [view, setView] = useState<ColloquiumView>("practice");
  const [topic, setTopic] = useState("all");
  const { map, record } = useProgress();

  if (!definition) {
    return (
      <p className="card p-4 text-sm text-[var(--muted)]">
        Коллоквиум для этого предмета пока не опубликован.
      </p>
    );
  }

  const subjectLabel = definition.subject === "physiology" ? "Физиология" : definition.subject;
  const testsCount = new Set(definition.topicTests.flatMap((block) => block.items.map((item) => item.id))).size;

  return (
    <div className={embedded ? "space-y-6" : "mx-auto max-w-6xl space-y-6"}>
      <ColloquiumHeader
        subjectLabel={subjectLabel}
        title={definition.title}
        description={definition.description}
        questions={definition.questions.length}
        tasks={definition.tasks.length}
        tests={testsCount}
        mixQuestions={definition.mixQuestions}
      />

      <TabNav
        view={view}
        onChange={setView}
        counts={{ practice: definition.questions.length, tasks: definition.tasks.length }}
      />

      {view === "practice" && (
        <PracticeTab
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
