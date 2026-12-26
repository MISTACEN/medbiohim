import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * BANK-FALSE-ERROR: на `/tests/bank/<id>` при первой загрузке в консоль
 * попадало `console.error: [route:tests/bank] NOT_FOUND «Материал не найден»`,
 * хотя все запросы отвечали 200 и банк рисовался.
 *
 * Причина — промежуточный рендер между «сессия проверена» и «первый ответ API
 * пришёл»: `useApiRequest` до включения (`enabled: !authLoading`) стартует с
 * `loading: false` и `data: null`, а `loading: true` выставляет уже в эффекте.
 * В этом рендере `page.tsx` видел `error === ""` и `test === null` и монтировал
 * `RouteFailure` с кодом NOT_FOUND. Тест проверяет поведение страницы целиком:
 * пока первая загрузка не завершилась — экран загрузки и ни одной записи
 * `[route:…]` в консоли; настоящие 401/403/404 по-прежнему дают экран отказа.
 */

const auth = vi.hoisted(() => ({
  state: {
    user: { id: "u1", groupId: null as string | null } as { id: string; groupId: string | null } | null,
    loading: true,
  },
}));

const api = vi.hoisted(() => ({
  hasToken: vi.fn(() => true),
  getTestBank: vi.fn(),
  getBankProgress: vi.fn(),
  me: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  hasToken: api.hasToken,
  getTestBank: api.getTestBank,
  getBankProgress: api.getBankProgress,
  me: api.me,
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => auth.state,
}));

vi.mock("next/navigation", () => {
  // Один и тот же объект на все вызовы: в Next это стабильное значение на
  // навигацию, а свежий `new URLSearchParams()` каждый рендер зациклил бы
  // `useTestBank` (queryContext → setContext → рендер).
  const searchParams = new URLSearchParams();
  return {
    useSearchParams: () => searchParams,
    useRouter: () => ({ replace: vi.fn(), push: vi.fn(), prefetch: vi.fn() }),
    usePathname: () => "/tests/bank/aac86ed3-7fc2-4004-930d-a44b4955b57b",
  };
});

// Тяжёлые соседи страницы (редактор, разбор, экспорт в Word) в этом тесте не
// нужны: проверяется условие показа экрана отказа, а не список вопросов.
vi.mock("@/components/tests-hub/bank/BankQuestions", () => ({
  BankQuestions: ({ page }: { page: { questions: unknown[] } }) => (
    <div data-testid="bank-questions">Все вопросы и ответы: {page.questions.length}</div>
  ),
}));
vi.mock("@/components/tests-hub/bank/BankModes", () => ({
  BankModes: () => <div data-testid="bank-modes">Режим прохождения</div>,
}));
vi.mock("@/lib/tests/variant-export", () => ({
  downloadVariantWord: vi.fn(async () => {}),
}));

import TestBankPage from "@/app/tests/bank/[id]/page";

const BANK_ID = "aac86ed3-7fc2-4004-930d-a44b4955b57b";
const BANK_TITLE = "Архив заданий · Занятие 4. Кислотные и основные свойства";

const BANK_DETAIL = {
  ok: true,
  data: {
    test: { id: BANK_ID, title: BANK_TITLE, source_key: "portal_mc_test:chem-archive-l4" },
    questions: [
      {
        id: "q1",
        text: "Кислотные свойства усиливает",
        answer: "A",
        options: [
          { label: "A", correct: true },
          { label: "B", correct: false },
        ],
        type: "mcq",
      },
      {
        id: "q2",
        text: "Основные свойства усиливает",
        answer: "B",
        options: [
          { label: "A", correct: false },
          { label: "B", correct: true },
        ],
        type: "mcq",
      },
    ],
  },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

let consoleError: ReturnType<typeof vi.spyOn>;

/** Записи журнала маршрута — то, что в проде выглядело как `[route:tests/bank] NOT_FOUND`. */
function routeLogs(): unknown[][] {
  const calls = consoleError.mock.calls as unknown[][];
  return calls.filter((call) => String(call[0] ?? "").startsWith("[route:"));
}

beforeEach(() => {
  auth.state.user = { id: "u1", groupId: null };
  auth.state.loading = false;
  api.hasToken.mockReturnValue(true);
  api.getTestBank.mockReset();
  api.getBankProgress.mockReset();
  api.me.mockReset();
  api.getBankProgress.mockResolvedValue({ ok: true, data: { answered: 0, total: 2, wrong: 0, wrong_ids: [] } });
  api.me.mockResolvedValue({ ok: true, data: { roles: [] } });
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BANK-FALSE-ERROR: первая загрузка банка не считается «не найден»", () => {
  it("пока ответ API не пришёл — «Загрузка банка…», RouteFailure не монтируется, console.error молчит", async () => {
    const pending = deferred<typeof BANK_DETAIL>();
    api.getTestBank.mockReturnValue(pending.promise);

    // Первый рендер — сессия ещё проверяется (authLoading: true).
    auth.state.loading = true;
    const params = Promise.resolve({ id: BANK_ID });
    const view = render(<TestBankPage params={params} />);
    expect(screen.getByText("Загрузка банка…")).toBeInTheDocument();
    expect(routeLogs()).toHaveLength(0);

    // Сессия подтверждена, но первый ответ ещё не пришёл: это и есть спорный
    // промежуточный рендер (loading === false, load === null).
    auth.state.loading = false;
    view.rerender(<TestBankPage params={params} />);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Загрузка банка…")).toBeInTheDocument();
    expect(routeLogs()).toHaveLength(0);

    // Ответ пришёл — банк рисуется, отказа и записей в консоли нет.
    pending.resolve(BANK_DETAIL);
    expect(await screen.findByRole("heading", { level: 1, name: BANK_TITLE })).toBeInTheDocument();
    expect(screen.getByTestId("bank-questions")).toHaveTextContent("Все вопросы и ответы: 2");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(routeLogs()).toHaveLength(0);
  });

  it("настоящий 404 после загрузки — «Материал не найден» и одна запись NOT_FOUND", async () => {
    api.getTestBank.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } });
    api.getBankProgress.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } });
    api.me.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND" } });

    render(<TestBankPage params={Promise.resolve({ id: BANK_ID })} />);

    expect(await screen.findByRole("heading", { name: "Материал не найден" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "К тестам" })).toHaveAttribute("href", "/tests");
    await waitFor(() => expect(routeLogs()).toEqual([["[route:tests/bank]", "NOT_FOUND", "Материал не найден"]]));
  });

  it("настоящий 401 — «Нужно войти заново»", async () => {
    api.getTestBank.mockResolvedValue({ ok: false, error: { code: "UNAUTHORIZED" } });
    api.getBankProgress.mockResolvedValue({ ok: false, error: { code: "UNAUTHORIZED" } });
    api.me.mockResolvedValue({ ok: false, error: { code: "UNAUTHORIZED" } });

    render(<TestBankPage params={Promise.resolve({ id: BANK_ID })} />);

    expect(await screen.findByRole("heading", { name: "Нужно войти заново" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Войти" })).toHaveAttribute("href", "/login");
    await waitFor(() => expect(routeLogs()).toEqual([["[route:tests/bank]", "UNAUTHORIZED", "Нужно войти заново"]]));
  });

  it("настоящий 403 — «Нет доступа к разделу»", async () => {
    api.getTestBank.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN" } });
    api.getBankProgress.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN" } });
    api.me.mockResolvedValue({ ok: false, error: { code: "FORBIDDEN" } });

    render(<TestBankPage params={Promise.resolve({ id: BANK_ID })} />);

    expect(await screen.findByRole("heading", { name: "Нет доступа к разделу" })).toBeInTheDocument();
    await waitFor(() => expect(routeLogs()).toEqual([["[route:tests/bank]", "FORBIDDEN", "Нет доступа к разделу"]]));
  });

  it("загрузка завершилась, а теста нет (0 test) — это настоящий 404", async () => {
    api.getTestBank.mockResolvedValue({ ok: true, data: { test: null, questions: [] } });

    render(<TestBankPage params={Promise.resolve({ id: BANK_ID })} />);

    expect(await screen.findByRole("heading", { name: "Материал не найден" })).toBeInTheDocument();
    await waitFor(() => expect(routeLogs()).toEqual([["[route:tests/bank]", "NOT_FOUND", "Материал не найден"]]));
  });
});
