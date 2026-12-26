"use client";

/** Индекс готовности к зачёту (У-782) — вынесен из features-api, там бюджет строк. */
import { apiCached } from "./api/cache";
import type { ApiRequestInit } from "./api/client";

export type ReadinessVerdict = "not_ready" | "close" | "ready";

export type Readiness = {
  /** Итог 0…100. */
  index: number;
  coverage: number;
  accuracy: number;
  repetition: number;
  verdict: ReadinessVerdict;
  /** Вердикт по-русски: «Готов к зачёту», «Почти готов», «Рано…». */
  label: string;
  topics: number;
  started: number;
  /** Что тормозит индекс сильнее всего; null — уже готов. */
  weakest: "coverage" | "accuracy" | "repetition" | null;
};

export async function getReadiness() {
  return apiCached<Readiness>("/tests/readiness", { timeoutMs: 20000 } as ApiRequestInit);
}
