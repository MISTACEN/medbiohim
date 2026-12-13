"use client";

import { Suspense } from "react";
import { ClipboardCheck } from "lucide-react";

import { hasToken } from "@/lib/api";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { AttemptsHistory } from "@/components/tests-hub/catalog/AttemptsHistory";
import { ChemistryBank } from "@/components/tests-hub/catalog/ChemistryBank";
import { TestsPageHero } from "@/components/tests-hub/catalog/TestsPageHero";
import { TestsViewNav } from "@/components/tests-hub/catalog/TestsViewNav";
import { useTestsCatalog } from "@/components/tests-hub/catalog/useTestsCatalog";
import TestsHub from "@/components/tests/TestsHub";
import { AssignedTests } from "@/components/tests/AssignedTests";
import { RecommendedTests } from "@/components/tests/RecommendedTests";
import { PracticeView } from "@/components/practice/PracticeView";
import { ScrollTopButton } from "@/components/layout/ScrollTopButton";

function TestsPageInner() {
  const page = useTestsCatalog();

  if (page.authLoading) {
    return (
      <div className="space-y-5">
        {/* QA-09: у /tests не было h1 — первый экран (ожидание сессии) отдавал
            только скелетоны. Заголовок нужен скринридеру и краулеру, который не
            дождётся гидрации. */}
        <h1 className="sr-only">Тесты и банки вопросов</h1>
        <SkeletonCard height={56} />
        <SkeletonCard />
      </div>
    );
  }

  if (!hasToken()) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-4">
        {/* QA-09: гость видел только карточку «Войдите» без заголовка страницы. */}
        <h1 className="page-title">Тесты и банки вопросов</h1>
        <EmptyState
          icon={ClipboardCheck}
          title="Войдите, чтобы проходить тесты"
          description="Банки вопросов, генератор вариантов и история попыток доступны после входа в аккаунт."
          action="Войти"
          actionHref="/login"
        />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5">
      <TestsPageHero page={page} />
      <TestsViewNav page={page} />

      <div className="space-y-5">
        {/* Длинные списки (банк химии, хаб тестов): якорь «Наверх» в начале. */}
        <ScrollTopButton always />
        {/* Назначения — первым блоком: это контролируемая работа со сроком. */}
        {page.view === "tests" && <AssignedTests />}
        {page.view === "tests" && <RecommendedTests />}
        {page.view === "tests" && <TestsHub highlightTestId={page.openTestId} hideHeader hideAssigned />}

        {page.view === "questions" && <PracticeView compact />}

        {page.view === "chemistry" && <ChemistryBank page={page} />}

        {page.view === "history" && <AttemptsHistory page={page} />}
      </div>
    </div>
  );
}

export default function TestsPage() {
  return (
    <Suspense fallback={<SkeletonCard />}>
      <TestsPageInner />
    </Suspense>
  );
}
