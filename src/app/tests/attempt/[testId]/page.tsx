"use client";

import { use } from "react";

import { AttemptRunner } from "@/components/test-prep/AttemptRunner";
import { useAttemptRunner } from "@/components/test-prep/useAttemptRunner";
import { RouteFailure, describeRouteFailure } from "@/components/tests/RouteFailure";

export default function AttemptRunnerPage({ params }: { params: Promise<{ testId: string }> }) {
  const { testId } = use(params);
  const page = useAttemptRunner(testId);

  // B-108: попытку не удалось начать (401/403/404/дедлайн) — понятный экран
  // с действием. Ошибки уже начатой попытки остаются внутри раннера, чтобы
  // не терять вопросы.
  if (page.error && !page.loading && page.questions.length === 0) {
    const info = describeRouteFailure(
      { code: page.errorCode, message: page.error },
      { backHref: "/tests", backLabel: "К тестам" },
    );
    return <RouteFailure info={info} onRetry={page.reload} scope="tests/attempt" />;
  }

  return <AttemptRunner page={page} />;
}
