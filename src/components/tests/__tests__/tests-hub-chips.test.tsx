import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-112: на 375 px чипсы «Пирамида / Все / База / Понимание / Применение»
 * не помещались в контейнер 318 px, «Применение» обрезалось без прокрутки.
 * Контракт: у контейнера min-w-0 + overflow-x-auto + mobile-scroll-x,
 * а чипсы не сжимаются (shrink-0).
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

beforeEach(() => {
  api.hasToken.mockReturnValue(true);
  api.listTests.mockResolvedValue({ ok: true, data: { items: [] } });
  api.getTestCurriculumMap.mockResolvedValue({ ok: true, data: { items: [] } });
});

describe("У-112: чипсы «Пирамида» прокручиваются на 375", () => {
  it("контейнер чипсов сжимается и прокручивается по горизонтали", async () => {
    render(<TestsHub embedded />);

    const label = await screen.findByText("Пирамида");
    const strip = label.parentElement!;
    const cls = strip.className.split(/\s+/);
    expect(cls).toEqual(expect.arrayContaining(["min-w-0", "overflow-x-auto", "mobile-scroll-x"]));

    // «Применение» есть и не сжато: чипсы листаются, а не обрезаются.
    const apply = within(strip).getByRole("button", { name: "Применение" });
    expect(apply.className.split(/\s+/)).toContain("shrink-0");
    expect(within(strip).getByRole("button", { name: "Все" })).toBeInTheDocument();
    expect(within(strip).getByRole("button", { name: "База" })).toBeInTheDocument();
    expect(within(strip).getByRole("button", { name: "Понимание" })).toBeInTheDocument();
  });
});
