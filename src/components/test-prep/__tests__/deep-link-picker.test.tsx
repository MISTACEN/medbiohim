import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";

/**
 * У-784: deep link от старосты. Ссылка `?experience=<режим>&count=<N>` должна
 * сразу подставлять режим и объём на экран запуска, а кнопка «Ссылка для группы»
 * — копировать тот же адрес в буфер.
 */

const state = vi.hoisted(() => ({ search: "", writeText: null as unknown }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
}));

vi.mock("@/components/test-prep/InlineBank", () => ({ InlineBank: () => null }));
vi.mock("@/components/test-prep/useMistakeCount", () => ({ useMistakeCount: () => 0 }));
vi.mock("@/components/ui/LoadingBar", () => ({ LoadingBar: () => null }));

import { PreparationModePicker } from "@/components/test-prep/PreparationModePicker";

const URL_ID = "772b8d83-f48f-485d-b076-9f5efc96d214";

function Harness({ initialLimit = 10 }: { initialLimit?: number }) {
  const [limit, setLimit] = useState(initialLimit);
  const page = {
    loading: false,
    error: "",
    meta: { title: "Полный тест", subject: "Физиология" },
    limit,
    setLimit,
    startExperience: vi.fn(),
    id: URL_ID,
    returnHref: "/tests",
    user: { groupId: null },
    authLoading: false,
  };
  return <PreparationModePicker page={page as never} />;
}

function mockClipboard() {
  const written: string[] = [];
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText: vi.fn(async (text: string) => { written.push(text); }) },
    configurable: true,
  });
  return written;
}

beforeEach(() => {
  state.search = "";
});

describe("У-784: deep link на экране запуска", () => {
  it("?experience=control&count=20: выбран «Контрольный», кнопка «Начать · 20», плашка видна", async () => {
    state.search = "experience=control&count=20";
    render(<Harness />);

    const radio = await screen.findByRole("radio", { name: /Контрольный/ });
    expect(radio.getAttribute("aria-checked")).toBe("true");
    expect(await screen.findByRole("button", { name: /Начать · 20/ })).toBeTruthy();
    expect(screen.getByText(/Настройка из ссылки/)).toBeTruthy();
    expect(screen.getByText(/Контрольный · 20 вопросов/)).toBeTruthy();
  });

  it("кнопка «Ссылка для группы» копирует URL с режимом и объёмом", async () => {
    state.search = "experience=control&count=20";
    const written = mockClipboard();
    render(<Harness />);

    fireEvent.click(await screen.findByRole("button", { name: /Ссылка для группы/ }));

    await waitFor(() => expect(written).toHaveLength(1));
    expect(written[0]).toMatch(
      new RegExp(`^https?://[^/]+/tests/preparation/${URL_ID}\\?experience=control&count=20$`),
    );
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(written[0]).toContain("experience=control");
    expect(written[0]).toContain("count=20");
  });

  it("мусорные параметры: без плашки, подсвечена «Подготовка»", () => {
    state.search = "experience=banana&count=15";
    render(<Harness />);

    const radio = screen.getByRole("radio", { name: /Подготовка/ });
    expect(radio.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText(/Настройка из ссылки/)).toBeNull();
    expect(screen.getByRole("button", { name: /Начать · 10/ })).toBeTruthy();
  });

  it("пустой адрес: плашек нет, режим «Подготовка»", () => {
    state.search = "";
    render(<Harness />);

    const radio = screen.getByRole("radio", { name: /Подготовка/ });
    expect(radio.getAttribute("aria-checked")).toBe("true");
    expect(screen.queryByText(/Настройка из ссылки/)).toBeNull();
  });

  it("legacy ?mode=exam подставляет «Экзамен», count не падает, если мусор", () => {
    state.search = "mode=exam&count=banana";
    render(<Harness />);

    const radio = screen.getByRole("radio", { name: /Экзамен/ });
    expect(radio.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText(/Настройка из ссылки/)).toBeTruthy();
  });
});
