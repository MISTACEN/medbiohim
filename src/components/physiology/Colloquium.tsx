"use client";

import { useState } from "react";
import { questions, quiz, tasks, topics } from "./colloquium/data";
import { testBank } from "./colloquium/test-bank";
import { useProgress } from "./colloquium/useProgress";
import ColloquiumHeader from "./colloquium/ColloquiumHeader";
import TabNav, { type ColloquiumView } from "./colloquium/TabNav";
import TopicsTab from "./colloquium/TopicsTab";
import QuestionsTab from "./colloquium/QuestionsTab";
import TasksTab from "./colloquium/TasksTab";
import TestBankTab from "./colloquium/TestBankTab";
import QuizTab from "./colloquium/QuizTab";

/**
 * Коллоквиум физиологии. Вкладки сохранены прежние, но «Вопросы» и «Задачи»
 * теперь тренажёр: ответ → проверка по тезисам → эталон после попытки.
 * Данные — src/data/physiology-colloquium.json (нормализация в colloquium/data.ts).
 */
export default function Colloquium({ embedded = false }: { embedded?: boolean }) {
  const [view, setView] = useState<ColloquiumView>("topics");
  const [topic, setTopic] = useState("all");
  const { map, record } = useProgress();

  return (
    <div className={embedded ? "space-y-6" : "mx-auto max-w-6xl space-y-6"}>
      <ColloquiumHeader
        questions={questions.length}
        tasks={tasks.length}
        tests={testBank.length}
        quiz={quiz.length}
      />

      <TabNav view={view} onChange={setView} counts={{ testBank: testBank.length }} />

      {view === "topics" && (
        <TopicsTab
          topics={topics}
          questions={questions}
          map={map}
          onOpen={(topicId) => {
            setTopic(topicId);
            setView("questions");
          }}
        />
      )}

      {view === "questions" && (
        <QuestionsTab map={map} onRecord={record} topic={topic} onTopicChange={setTopic} />
      )}

      {view === "tasks" && (
        <TasksTab map={map} onRecord={record} topic={topic} onTopicChange={setTopic} />
      )}

      {view === "testBank" && <TestBankTab onQuiz={() => setView("quiz")} />}

      {view === "quiz" && <QuizTab />}

      <p className="text-xs leading-5 text-[var(--muted)]">
        Примечание: формулировки структурированы для подготовки по материалу кафедры. Вердикт проверки —
        ориентир по ключевым тезисам, а не экзаменационная оценка; в спорных деталях ориентируйтесь на
        конспект и терминологию преподавателя.
      </p>
    </div>
  );
}
