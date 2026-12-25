import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * B-137/B-138: отказ API на меню тестов — это экран с «Повторить», а не
 * вечная строка «Загружаю меню тестов…»; сбой загрузки подразделов методичек
 * виден и повторяем, а не проглатывается молча.
 */

const api = vi.hoisted(() => ({
  hasToken: vi.fn(() => true),
  listTests: vi.fn(),
  getTestCurriculumMap: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  hasToken: api.hasToken,
  listTests: api.listTests,
  // CATALOG-SHOW-ALL (pack-345): хаб грузит каталог через listTestsAll — тот же мок.
  listTestsAll: api.listTests,
  getTestCurriculumMap: api.getTestCurriculumMap,
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", groupId: null }, loading: false }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { TestsHub } from "@/components/tests/TestsHub";

const PHYS_FULL = {
  id: "manual-1",
  title: "Полный тест · Раздел 1. Кровь",
  subject_slug: "physiology",
  subject_name: "Физиология",
  source_key: "phys_full:blood",
  question_count: 40,
};

beforeEach(() => {
  api.hasToken.mockReturnValue(true);
  api.getTestCurriculumMap.mockResolvedValue({ ok: true, data: { items: [] } });
  api.listTests.mockReset();
});

describe("B-137: отказ /api/v1/tests", () => {
  it("показывает понятный отказ и «Повторить» вместо вечной загрузки", async () => {
    api.listTests.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN" } });

    render(<TestsHub embedded />);

    await screen.findByRole("alert");
    expect(screen.getByText("Не удалось загрузить меню тестов")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument();
    expect(screen.queryByText(/Загружаю меню тестов/)).toBeNull();
  });

  it("«Повторить» действительно повторяет запрос", async () => {
    api.listTests.mockResolvedValueOnce({ ok: false, error: { code: "FORBIDDEN" } });
    render(<TestsHub embedded />);

    const retry = await screen.findByRole("button", { name: "Повторить" });
    api.listTests.mockResolvedValue({ ok: true, data: { items: [] } });
    fireEvent.click(retry);

    await waitFor(() => expect(api.listTests).toHaveBeenCalledTimes(2));
  });
});

describe("B-138: подразделы методичек", () => {
  it("404 файла показывается текстом с действием, а не обрезанным «(4…»", async () => {
    api.listTests.mockResolvedValue({ ok: true, data: { items: [PHYS_FULL] } });
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) => ({ ok: false, status: 404 }) as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);

    try {
      render(<TestsHub embedded />);

      await screen.findByText(/Подразделы методичек загрузились не полностью/)
      expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument();
      // Никакого технического «(404)» в интерфейсе.
      expect(screen.queryByText(/Не удалось загрузить материал \(/)).toBeNull();
      // MIGRATE-15: методичка читается из API коллекций, а не из статики.
      const requested = fetchMock.mock.calls.map(([input]) => decodeURIComponent(String(input)));
      expect(requested.some((url) => url.includes("/content-collections/physiology:blood"))).toBe(true);
      expect(requested.some((url) => url.includes("/physiology/blood.json"))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
