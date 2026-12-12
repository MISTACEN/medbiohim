"use client";

import { useEffect, useState } from "react";

export type PracticeState = { topicId?: string; mode: "new" | "weak" };

/**
 * Состояние тренировки по теме и автозапуск из URL.
 *
 * Вынесено из SubjectQuestionBank по архитектурному бюджету (600 строк), но и
 * по смыслу: правило «пришёл из «Что дальше» — сразу открывай тренировку»
 * живёт в одном месте, а не размазано по эффектам компонента.
 *
 * - `?mode=weak` → марафон по провалам (темы нет);
 * - `?topic=<id>` → тренировка этой темы, и она же выбирается в фильтре.
 */
export function useTopicPractice({
  subjectId,
  initialTopicId,
  initialMode,
}: {
  subjectId?: string;
  initialTopicId?: string;
  initialMode?: "weak";
}) {
  const [practice, setPractice] = useState<PracticeState | null>(null);
  const [topicId, setTopicId] = useState("");

  useEffect(() => {
    if (!subjectId) return;
    if (initialMode === "weak") {
      setPractice({ mode: "weak" });
      return;
    }
    if (initialTopicId) {
      setTopicId(initialTopicId);
      setPractice({ topicId: initialTopicId, mode: "new" });
    }
  }, [subjectId, initialMode, initialTopicId]);

  return { practice, setPractice, topicId, setTopicId };
}
