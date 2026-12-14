"use client";

import { use } from "react";

import { AttemptReview } from "@/components/test-prep/AttemptReview";

/**
 * Экран разбора завершённой попытки (У-747). Отдельный адрес, а не вкладка
 * попытки: эталон раскрывается только после сдачи.
 */
export default function AttemptReviewPage({ params }: { params: Promise<{ attemptId: string }> }) {
  const { attemptId } = use(params);
  return <AttemptReview attemptId={attemptId} />;
}
