"use client";

/**
 * Данные и действия страницы «Тесты»: переключение вкладок (тесты, химия,
 * история), история попыток и банк по химии. Разметка — в компонентах
 * `TestsViewNav`, `ChemistryBank` и `AttemptsHistory` этой папки.
 */
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import { getChemistryMaster, hasToken, listMyAttemptsPage } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { useApiRequest } from "@/hooks/useApiRequest";
import { useAuth } from "@/components/auth/AuthProvider";
import type { View } from "./model";

export type TestsCatalogController = ReturnType<typeof useTestsCatalog>;

export function useTestsCatalog() {
  const searchParams = useSearchParams();
  const requestedView = searchParams.get("view");
  // Deep-ссылка с главной (/tests?open=<id>): TestsHub подсветит карточку теста.
  // Параметр из URL не удаляем, чтобы подсветка работала и после обновления страницы.
  const openTestId = (searchParams.get("open") || "").trim();
  const { loading: authLoading } = useAuth();
  const [view, setView] = useState<View>("tests");
  const [chemistryPage, setChemistryPage] = useState(1);
  const [chemistryQuery, setChemistryQuery] = useState("");
  const [chemistryKind, setChemistryKind] = useState("");
  const [chemistryFormula, setChemistryFormula] = useState("");

  useEffect(() => {
    if (
      requestedView === "chemistry" ||
      requestedView === "history" ||
      requestedView === "questions" ||
      requestedView === "tests"
    ) {
      setView(requestedView);
    }
  }, [requestedView]);

  function selectView(next: View) {
    setView(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "tests") url.searchParams.delete("view");
      else url.searchParams.set("view", next);
      window.history.replaceState(null, "", url.toString());
    }
  }

  // D9: история попыток через useApiRequest — ручные cancelled-флаги и
  // дублирующая ручная загрузка заменены на reload() хука.
  // P-88: история попыток листается страницами и фильтруется по периоду —
  // раньше отдавались только последние 100 без возможности увидеть остальное.
  const ATTEMPTS_PAGE = 25;
  const [attemptsFilters, setAttemptsFilters] = useState<{ from: string; to: string; subjectId: string }>({
    from: "",
    to: "",
    subjectId: "",
  });
  const [attempts, setAttempts] = useState<any[]>([]);
  const [attemptsTotal, setAttemptsTotal] = useState(0);
  const [attemptsLoading, setAttemptsLoading] = useState(false);
  const [attemptsMoreLoading, setAttemptsMoreLoading] = useState(false);
  const [attemptsError, setAttemptsError] = useState("");

  const loadAttempts = useCallback(async (offset: number) => {
    if (authLoading || !hasToken()) return;
    if (offset === 0) setAttemptsLoading(true);
    else setAttemptsMoreLoading(true);
    setAttemptsError("");
    const result = await listMyAttemptsPage({ ...attemptsFilters, limit: ATTEMPTS_PAGE, offset });
    if (offset === 0) setAttemptsLoading(false);
    else setAttemptsMoreLoading(false);
    if (!result.ok) {
      setAttemptsError(describeApiError(result.error));
      return;
    }
    const items = Array.isArray(result.data?.items) ? result.data.items : [];
    setAttempts((prev) => (offset === 0 ? items : [...prev, ...items]));
    setAttemptsTotal(Number(result.data?.total ?? items.length));
  }, [authLoading, attemptsFilters]);

  useEffect(() => { void loadAttempts(0); }, [loadAttempts]);

  // D9: банк по химии — тот же хук; пауза 250 мс до запроса сохранена,
  // отмена при смене запроса/страницы выполняется через AbortSignal.
  const { data: chemLoad, loading: chemistryLoading, error: chemistryLoadError } = useApiRequest(
    async (signal) => {
      if (authLoading || !hasToken() || view !== "chemistry") return null;
      await new Promise((resolve) => setTimeout(resolve, 250));
      const result = await getChemistryMaster(
        {
          q: chemistryQuery,
          kind: chemistryKind,
          formula: chemistryFormula,
          page: chemistryPage,
          limit: 12,
        },
        { signal },
      );
      if (!result.ok) throw new Error(result.error?.message || "Не удалось загрузить банк по химии.");
      return result.data;
    },
    [authLoading, view, chemistryQuery, chemistryKind, chemistryFormula, chemistryPage]
  );
  const chemistryItems = chemLoad?.items ?? [];
  const chemistryTotal = Number(chemLoad?.pagination?.total || 0);
  const chemistryPages = Math.max(1, Number(chemLoad?.pagination?.pages || 1));
  const chemistryError = chemistryLoadError ?? "";

  return {
    view, selectView, openTestId, authLoading,
    attempts, attemptsTotal, attemptsError, attemptsLoading, attemptsMoreLoading, attemptsFilters,
    setAttemptsFilters, reloadAttempts: () => loadAttempts(0), loadMoreAttempts: () => loadAttempts(attempts.length),
    chemistryPage, setChemistryPage,
    chemistryQuery, setChemistryQuery,
    chemistryKind, setChemistryKind,
    chemistryFormula, setChemistryFormula,
    chemistryItems, chemistryTotal, chemistryPages, chemistryError, chemistryLoading,
  };
}
