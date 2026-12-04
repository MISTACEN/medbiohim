"use client";

import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { listTests } from "@/lib/api/tests";
import { RouteFailure, describeRouteFailure } from "@/components/tests/RouteFailure";

const LEGACY_ID = "chemistry-alcohols-phenols-ethers";
const SOURCE_KEY = "manual:chemistry-alcohols-phenols-ethers:full-80";

export default function MethodicalTestRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  // B-108: при 401/403/404 маршрут больше не уводит молча в другой раздел —
  // показывает причину и даёт повторить поиск теста.
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError(null);
    const openCommonTest = async () => {
      if (id !== LEGACY_ID) {
        router.replace("/tests?view=chemistry");
        return;
      }

      const result = await listTests(undefined, undefined, "chemistry_organic_physical", 2, 3);
      if (!active) return;
      if (!result.ok) {
        setError({
          code: String(result.error?.code || ""),
          message: "Не удалось открыть методический тест: сервер не отдал список тестов.",
        });
        return;
      }
      const test = result.data.items.find((item: any) => item.source_key === SOURCE_KEY);

      router.replace(test
        ? `/tests/preparation/${test.id}?mode=prepare&count=80&subject=chemistry_organic_physical&return=${encodeURIComponent("/tests?view=chemistry")}`
        : "/tests?view=chemistry");
    };

    void openCommonTest();
    return () => { active = false; };
  }, [id, router, attempt]);

  if (error) {
    return (
      <RouteFailure
        info={describeRouteFailure(error, { backHref: "/tests?view=chemistry", backLabel: "К химии" })}
        onRetry={() => setAttempt((value) => value + 1)}
        scope="tests/methodical"
      />
    );
  }

  return (
    <main className="mx-auto flex min-h-[40vh] w-full max-w-3xl items-center justify-center px-4 py-10 text-center">
      <p className="text-sm font-semibold text-slate-600">Открываем тест в общем тренажёре…</p>
    </main>
  );
}
