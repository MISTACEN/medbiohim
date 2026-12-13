"use client";

/**
 * Обёртка над `TopicPractice` для банка вопросов.
 *
 * Вынесена из `SubjectQuestionBank`, чтобы тот держался в архитектурном
 * бюджете (600 строк), и заодно держит одно место, где после тренировки
 * обновляется шапка предмета: счётчик темы обновляется сразу, а «решено N»
 * приходит с сервера, поэтому на выходе делаем `router.refresh()` — один раз
 * за тренировку, а не на каждый ответ.
 */
import { useRouter } from "next/navigation";

import TopicPractice from "@/components/questions/TopicPractice";

export function PracticeOverlay({
  subjectId,
  topicId,
  mode,
  topicTitle,
  onClose,
  onProgress,
}: {
  subjectId: string;
  topicId?: string;
  mode: "new" | "weak";
  topicTitle: string;
  onClose: () => void;
  onProgress: () => void;
}) {
  const router = useRouter();
  return (
    <TopicPractice
      subjectId={subjectId}
      topicId={topicId}
      mode={mode}
      topicTitle={topicTitle}
      onProgress={onProgress}
      onClose={() => {
        onClose();
        router.refresh();
      }}
    />
  );
}
