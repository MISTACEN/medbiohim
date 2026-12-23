/**
 * PREP-ERROR-LINE: на экране отказа подготовки (нет текущего вопроса `q`) должна
 * быть ОДНА строка. Раньше над `page.error` всегда печатался статический
 * заголовок «Не удалось загрузить вопросы сессии.», и живая QA видела две
 * строки: техническую и русский текст сервера.
 *
 * Теперь при непустом `page.error` показывается только он; заголовок и
 * подстановка остаются для пустой ошибки.
 */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ page: {} as Record<string, unknown> }));

vi.mock("@/components/test-prep/usePreparation", () => ({
  usePreparation: () => state.page,
}));
vi.mock("@/lib/api", () => ({ flushPendingAnswers: vi.fn(async () => 0) }));
vi.mock("@/components/test-prep/PreparationModePicker", () => ({
  PreparationModePicker: () => <div data-testid="mode-picker" />,
}));
vi.mock("@/components/test-prep/PreparationResults", () => ({
  PreparationResults: () => <div data-testid="results" />,
}));
vi.mock("@/components/test-prep/PreparationRunner", () => ({
  PreparationRunner: () => <div data-testid="runner" />,
}));

import PreparationPage from "@/app/tests/preparation/[id]/page";

const SERVER_ERROR = "Тест состоит только из вопросов-самопроверок — откройте его в режиме решения";
const STATIC_TITLE = "Не удалось загрузить вопросы сессии.";

function pageState(overrides: Record<string, unknown> = {}) {
  return {
    mode: "control",
    loading: false,
    session: null,
    stats: null,
    q: null,
    questions: [] as { id: string }[],
    error: "",
    idx: 0,
    setIdx: vi.fn(),
    router: { push: vi.fn() },
    ...overrides,
  };
}

describe("PREP-ERROR-LINE: экран отказа подготовки", () => {
  beforeEach(() => {
    state.page = pageState();
  });

  it("с непустым page.error показывает только текст ошибки сервера", () => {
    state.page = pageState({ error: SERVER_ERROR });
    render(<PreparationPage />);

    expect(screen.getByText(SERVER_ERROR)).toBeInTheDocument();
    expect(screen.queryByText(STATIC_TITLE)).toBeNull();
    // Подстановка «сессия создана…» при ошибке сервера тоже не нужна.
    expect(screen.queryByText("Сессия создана, но API не вернул список вопросов.")).toBeNull();
  });

  it("с пустым page.error оставляет статический заголовок и подстановку", () => {
    state.page = pageState({ error: "" });
    render(<PreparationPage />);

    expect(screen.getByText(STATIC_TITLE)).toBeInTheDocument();
    expect(screen.getByText("Сессия создана, но API не вернул список вопросов.")).toBeInTheDocument();
  });

  it("с пустым page.error и непустым списком вопросов — подстановка о позиции вне диапазона", () => {
    state.page = pageState({ error: "", questions: [{ id: "q1" }] });
    render(<PreparationPage />);

    expect(screen.getByText(STATIC_TITLE)).toBeInTheDocument();
    expect(screen.getByText("Сохранённая позиция вопроса была вне диапазона.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Открыть вопросы" })).toBeInTheDocument();
  });
});
