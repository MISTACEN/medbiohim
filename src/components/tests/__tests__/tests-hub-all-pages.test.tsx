import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * CATALOG-SHOW-ALL (pack-345): GET /tests отдаёт первую страницу каталога
 * (200 строк из 248, has_more: true), поэтому /tests терял 48 видимых тестов.
 * Контракт: listTestsAll листает страницы limit=500/offset, склеивает items,
 * а TestsHub показывает весь каталог, а не первую страницу.
 */

const api = vi.hoisted(() => ({
  hasToken: vi.fn(() => true),
  listTests: vi.fn(),
  listTestsAll: vi.fn(),
  getTestCurriculumMap: vi.fn(),
}));

const cache = vi.hoisted(() => ({ apiCached: vi.fn() }));

vi.mock("@/lib/api/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/cache")>()),
  apiCached: cache.apiCached,
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  hasToken: api.hasToken,
  listTests: api.listTests,
  listTestsAll: api.listTestsAll,
  getTestCurriculumMap: api.getTestCurriculumMap,
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: { id: "u1", groupId: null }, loading: false }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { listTestsAll } from "@/lib/api/tests";
import { TestsHub } from "@/components/tests/TestsHub";

const row = (id: string, title: string) => ({
  id,
  title,
  subject_slug: "biochemistry",
  subject_name: "Биохимия",
  questions_count: 10,
});

const page = (items: unknown[], extra: Record<string, unknown>) => ({
  ok: true as const,
  requestId: "r-1",
  data: { items, total: 3, limit: 500, offset: 0, ...extra },
});

beforeEach(() => {
  api.hasToken.mockReturnValue(true);
  api.listTests.mockReset();
  api.listTestsAll.mockReset();
  cache.apiCached.mockReset();
  api.getTestCurriculumMap.mockResolvedValue({ ok: true, data: { items: [] } });
});

describe("CATALOG-SHOW-ALL: listTestsAll листает страницы", () => {
  it("склеивает items двух страниц: limit=500, затем offset на число отданных строк", async () => {
    cache.apiCached
      .mockResolvedValueOnce(page([row("t1", "Первый"), row("t2", "Второй"), { title: "без id" }], { has_more: true, offset: 0 }))
      .mockResolvedValueOnce(page([row("t3", "Третий")], { has_more: false, offset: 500 }));

    const res = await listTestsAll("sub-1", "grp-1");

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    // Невалидная строка без id отсеяна guard'ом, остальные склеены по порядку.
    expect(res.data.items.map((item) => item.id)).toEqual(["t1", "t2", "t3"]);
    expect(cache.apiCached).toHaveBeenCalledTimes(2);
    const urls = cache.apiCached.mock.calls.map(([path]) => String(path));
    expect(urls[0]).toContain("limit=500");
    expect(urls[0]).toContain("subject_id=sub-1");
    expect(urls[0]).toContain("group_id=grp-1");
    expect(urls[0]).not.toContain("offset=");
    expect(urls[1]).toContain("limit=500");
    // offset сдвигается на число реально отданных строк (3, включая отсеянную
    // guard'ом): так каталог не теряет строки, даже если сервер урезал limit.
    expect(urls[1]).toContain("offset=3");
  });

  it("ошибка второй страницы — отказ, а не молча усечённый каталог", async () => {
    cache.apiCached
      .mockResolvedValueOnce(page([row("t1", "Первый")], { has_more: true }))
      .mockResolvedValueOnce({ ok: false, requestId: "r-2", error: { code: "DB_UNAVAILABLE", message: "нет" } });

    const res = await listTestsAll();

    expect(res.ok).toBe(false);
    expect(cache.apiCached).toHaveBeenCalledTimes(2);
  });

  it("таймаут каталога — 30 с, а не общий GET-таймаут 12 с (холодный изолят, QA 26.12)", async () => {
    cache.apiCached.mockImplementation(async () => page([row("t1", "Первый")], { has_more: false }));

    await listTestsAll();

    const [, opts] = cache.apiCached.mock.calls[0];
    expect((opts as { timeoutMs?: number }).timeoutMs).toBe(30000);
  });

  it("явный timeoutMs вызывающего не перетирается", async () => {
    cache.apiCached.mockImplementation(async () => page([row("t1", "Первый")], { has_more: false }));

    await listTestsAll(undefined, undefined, undefined, undefined, undefined, { timeoutMs: 45000 } as RequestInit);

    const [, opts] = cache.apiCached.mock.calls[0];
    expect((opts as { timeoutMs?: number }).timeoutMs).toBe(45000);
  });

  it("предохранитель: не больше 10 страниц, даже если сервер всегда говорит has_more", async () => {
    cache.apiCached.mockImplementation(async () => page([row("x", "Тест")], { has_more: true }));

    const res = await listTestsAll();

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(cache.apiCached).toHaveBeenCalledTimes(10);
    expect(res.data.items).toHaveLength(10);
  });
});

describe("CATALOG-SHOW-ALL: TestsHub показывает весь каталог", () => {
  it("3 теста со двух страниц видны в счётчике предмета, listTests не зовётся", async () => {
    api.listTestsAll.mockResolvedValue({
      ok: true,
      requestId: "r-1",
      data: { items: [row("c1", "Каталог 1"), row("c2", "Каталог 2"), row("c3", "Каталог 3")], total: 3, has_more: false },
    });

    render(<TestsHub embedded />);

    const allSubjects = await screen.findByRole("button", { name: /Все предметы/ });
    expect(allSubjects.textContent?.replace(/\s+/g, " ")).toContain("· 3");
    expect(api.listTestsAll).toHaveBeenCalledTimes(1);
    expect(api.listTests).not.toHaveBeenCalled();
  });
});
