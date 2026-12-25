/**
 * P-67: страница занятия навсегда зависала в «Загружаю лекцию и тесты…».
 * Причина — отклонённый промис внутри эффекта (ошибка сети после ретраев)
 * прерывал цепочку до `setLoading(false)`. Здесь эффект получает отказ на
 * первом же запросе и обязан показать ошибку и снять загрузку.
 */
import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const listSubjectsCatalog = vi.fn();
const listLectures = vi.fn();
const listTests = vi.fn();
const getSubjectPlan = vi.fn();

vi.mock("@/lib/api", () => ({ listSubjectsCatalog: () => listSubjectsCatalog() }));
vi.mock("@/lib/api/content", () => ({ listLectures: (...args: unknown[]) => listLectures(...args) }));
// CATALOG-ALL-SUBJECTS (pack-350): хук листает все страницы через listTestsAll —
// оба имени ведут в тот же мок, проверки теста не меняются.
vi.mock("@/lib/api/tests", () => ({
  listTests: (...args: unknown[]) => listTests(...args),
  listTestsAll: (...args: unknown[]) => listTests(...args),
}));
vi.mock("@/lib/api/subjects", () => ({ getSubjectPlan: (...args: unknown[]) => getSubjectPlan(...args) }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "physiology", n: "3" }) }));

import { useTopicPage } from "../useTopicPage";

describe("useTopicPage при сетевом отказе", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("снимает загрузку и показывает ошибку вместо вечного спиннера", async () => {
    listSubjectsCatalog.mockRejectedValue(new Error("network down"));

    const { result } = renderHook(() => useTopicPage());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toMatch(/сервер не ответил/i);
  });
});
