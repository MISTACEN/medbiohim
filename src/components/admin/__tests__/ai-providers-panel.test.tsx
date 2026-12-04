/**
 * «ИИ-провайдеры»: матрица доступности без секретов.
 *
 * Держим три правила:
 *  - сводка «X из Y» считается по статусам, а не по порядку строк;
 *  - причина недоступности — по-русски, без технических кодов вроде
 *    `degraded: 401 ... — проверьте /ai/diagnostics`;
 *  - ни значение ключа, ни хвост `···a1b2` в DOM не попадают.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockApi = vi.hoisted(() => vi.fn());

vi.mock("@/lib/api", () => ({
  hasToken: () => true,
  api: mockApi,
}));

import AdminAiProvidersPage from "@/app/admin/ai/page";
import { describeProbeFailure, redactSecrets } from "@/components/admin/AiProvidersPanel";

const PROVIDERS = {
  region: "ru",
  default: "groq",
  providers: {
    groq: { configured: true, available: true, model: "openai/gpt-oss-20b" },
    gemini: {
      configured: true,
      available: false,
      model: "gemini-3.6-flash",
      reason: "Gemini недоступен из региона backend (RU) без настроенного регионального прокси.",
    },
    mistral: { configured: false, available: false, model: "mistral-small-latest" },
    custom: { configured: true, available: false, model: "claude-sonnet", reason: "своя модель (Claude) · ···a1b2" },
  },
};

beforeEach(() => {
  mockApi.mockReset();
  window.localStorage.clear();
});

describe("ИИ-провайдеры: матрица доступности", () => {
  it("пока ответа нет — скелетон, а не пустая таблица", async () => {
    mockApi.mockReturnValue(new Promise(() => {}));

    render(<AdminAiProvidersPage />);

    expect(await screen.findByLabelText("Загружаем статус провайдеров")).toBeInTheDocument();
    expect(screen.queryByText(/из \d+ доступны/)).not.toBeInTheDocument();
    expect(screen.queryByText("OpenAI")).not.toBeInTheDocument();
  });

  it("считает «X из Y», показывает ключ, статус и модель", async () => {
    mockApi.mockResolvedValue({ ok: true, data: PROVIDERS });

    render(<AdminAiProvidersPage />);

    expect(await screen.findByTestId("available-count")).toHaveTextContent("1 из 4");
    expect(screen.getByText(/Регион бэкенда:/)).toHaveTextContent("ru");
    expect(screen.getByText(/По умолчанию:/)).toHaveTextContent("Groq");

    const groq = within(screen.getByTestId("provider-groq"));
    expect(groq.getByText("Доступен")).toBeInTheDocument();
    expect(groq.getByText("есть")).toBeInTheDocument();
    expect(groq.getByText("openai/gpt-oss-20b")).toBeInTheDocument();

    const gemini = within(screen.getByTestId("provider-gemini"));
    expect(gemini.getByText("Недоступен")).toBeInTheDocument();
    expect(gemini.getByText(/без настроенного регионального прокси/)).toBeInTheDocument();

    const mistral = within(screen.getByTestId("provider-mistral"));
    expect(mistral.getByText("Выключен")).toBeInTheDocument();
    expect(mistral.getByText("нет")).toBeInTheDocument();
    expect(mistral.getByText(/MISTRAL_API_KEY/)).toBeInTheDocument();
  });

  it("переводит degraded-причину и не показывает служебный маршрут", async () => {
    mockApi.mockResolvedValue({
      ok: true,
      data: {
        region: "ru",
        default: "auto",
        providers: {
          mistral: {
            configured: true,
            available: false,
            model: "mistral-small-latest",
            reason: "degraded: 401 Unauthorized — проверьте /ai/diagnostics",
          },
        },
      },
    });

    render(<AdminAiProvidersPage />);

    const row = within(await screen.findByTestId("provider-mistral"));
    await waitFor(() => expect(row.getByText(/ключ не принят \(HTTP 401\)/)).toBeInTheDocument());
    expect(row.queryByText(/\/ai\/diagnostics/)).not.toBeInTheDocument();
    expect(row.queryByText(/degraded:/)).not.toBeInTheDocument();
  });

  it("не показывает значения ключей и хвост ключа из BYOM", async () => {
    mockApi.mockResolvedValue({ ok: true, data: PROVIDERS });

    render(<AdminAiProvidersPage />);

    await screen.findByTestId("provider-custom");
    expect(document.body.textContent).not.toContain("a1b2");
    expect(within(screen.getByTestId("provider-custom")).getByText(/\[скрыто\]/)).toBeInTheDocument();
  });

  it("ошибка API — отдельное сообщение с повтором, без скелетона", async () => {
    mockApi.mockResolvedValue({ ok: false, error: { code: "UPSTREAM", message: "upstream" } });

    render(<AdminAiProvidersPage />);

    expect(await screen.findByText("Не удалось получить статус провайдеров")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Повторить/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Загружаем статус провайдеров")).not.toBeInTheDocument();
    expect(screen.queryByTestId("available-count")).not.toBeInTheDocument();
  });

  it("«Проверить сейчас» дергает /ai/diagnostics и обновляет строки", async () => {
    mockApi.mockImplementation((path: string) => {
      if (path === "/ai/diagnostics") {
        return Promise.resolve({
          ok: true,
          data: {
            providers: [
              { id: "groq", configured: true, ok: true, ms: 420, model: "openai/gpt-oss-20b" },
              { id: "gemini", configured: true, ok: false, code: "TIMEOUT" },
            ],
          },
        });
      }
      return Promise.resolve({ ok: true, data: PROVIDERS });
    });

    render(<AdminAiProvidersPage />);
    await screen.findByTestId("provider-groq");

    fireEvent.click(screen.getByRole("button", { name: /Проверить сейчас/ }));

    await waitFor(() => expect(screen.getByText(/Живая проверка выполнена/)).toBeInTheDocument());
    expect(mockApi).toHaveBeenCalledWith("/ai/diagnostics", expect.objectContaining({ timeoutMs: 90000 }));

    const gemini = within(screen.getByTestId("provider-gemini"));
    await waitFor(() => expect(gemini.getByText(/не уложился в таймаут/)).toBeInTheDocument());
    expect(within(screen.getByTestId("provider-groq")).getByText("420 мс")).toBeInTheDocument();
    expect(screen.getByTestId("last-probe")).not.toHaveTextContent("ещё не запускали");
  });

  it("подсказки по включению на месте", async () => {
    mockApi.mockResolvedValue({ ok: true, data: PROVIDERS });

    render(<AdminAiProvidersPage />);

    expect(await screen.findByText("Как включить провайдера")).toBeInTheDocument();
    expect(screen.getAllByText(/GEMINI_VERCEL_PROXY_URL/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/OPENROUTER_MODEL/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Workers AI/)).toBeInTheDocument();
  });

  it("подсказка GigaChat: base64-креды, прокси Layero и команда проверки", async () => {
    mockApi.mockResolvedValue({ ok: true, data: PROVIDERS });

    render(<AdminAiProvidersPage />);

    const hint = await screen.findByText(/GIGACHAT_FALLBACK_BASE_URL/);
    const section = hint.closest("section") as HTMLElement;
    const text = section.textContent || "";

    expect(text).toContain("GigaChat");
    expect(text).toContain("GIGACHAT_CREDENTIALS");
    expect(text).toContain("base64");
    expect(text).toContain("client_id:client_secret");
    expect(text).toContain("GIGACHAT_RELAY_SECRET");
    expect(text).toContain("--provider=gigachat");
    // Подсказка не должна печатать значения ключей и Basic-заголовок.
    expect(text).not.toMatch(/Basic\s+[A-Za-z0-9+/=]{8,}/);
    expect(text).not.toMatch(/[A-Za-z0-9+/]{40,}={0,2}/);
  });

  it("выключенный GigaChat объясняет формат GIGACHAT_CREDENTIALS", async () => {
    mockApi.mockResolvedValue({
      ok: true,
      data: {
        region: "ru",
        default: "auto",
        providers: { gigachat: { configured: false, available: false, model: "GigaChat-2-Max" } },
      },
    });

    render(<AdminAiProvidersPage />);

    const row = within(await screen.findByTestId("provider-gigachat"));
    expect(row.getByText(/base64 client_id:client_secret/)).toBeInTheDocument();
    expect(row.getByText("Выключен")).toBeInTheDocument();
  });
});

describe("причины отказа по-русски", () => {
  it("распознаёт коды провайдеров", () => {
    expect(describeProbeFailure("429 429")).toBe("превышен лимит запросов (HTTP 429)");
    expect(describeProbeFailure("fell back to mistral")).toBe("сам провайдер отказал, ответ дал Mistral");
    expect(describeProbeFailure("TIMEOUT 0")).toBe("не уложился в таймаут");
    expect(describeProbeFailure("")).toBe("провайдер не ответил при последнем вызове");
  });

  it("вырезает токены и хвосты ключей", () => {
    expect(redactSecrets("key sk-proj-abcdef123456 отклонён")).toBe("key [скрыто] отклонён");
    expect(redactSecrets("хвост ···a1b2")).toBe("хвост [скрыто]");
  });
});
