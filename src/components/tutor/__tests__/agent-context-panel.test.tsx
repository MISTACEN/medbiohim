import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

/**
 * Панель «Что видит ИИ» (OS-AI-ORCHESTRATION, инкремент 1).
 *
 * Проверяем: панель раскрывается, показывает тему/предмет, фрагменты последнего
 * поиска (заголовок + короткий отрывок), число сообщений истории и паспорт
 * агента; полный системный блок и правило ответа в панель не попадают; раскрытая
 * панель не меняет то, что уходит в модель, и сбой /agents её не ломает.
 */
const api = vi.hoisted(() => ({
  aiConversations: vi.fn(),
  aiProviders: vi.fn(),
  aiGetConversation: vi.fn(),
  aiCreateConversation: vi.fn(),
  aiDeleteConversation: vi.fn(),
  aiSendMessage: vi.fn(),
  aiNotesFromFile: vi.fn(),
}));

const kn = vi.hoisted(() => ({
  searchKnowledge: vi.fn(),
  buildContextBlock: vi.fn(),
  citationsOf: vi.fn(),
}));

const client = vi.hoisted(() => ({ api: vi.fn() }));
const agentsApi = vi.hoisted(() => ({ listAgents: vi.fn() }));

vi.mock("@/lib/features-api", () => api);
vi.mock("@/lib/api/client", () => client);
vi.mock("@/lib/knowledge", () => kn);
vi.mock("@/lib/api/agents", () => agentsApi);
vi.mock("@/lib/api", () => ({
  listSubjectsCatalog: vi.fn(async () => ({
    ok: true,
    data: { items: [{ name: "Физиология", slug: "physiology" }] },
  })),
  getTrainerFeedCard: vi.fn(),
  getTrainerImageUrl: vi.fn(),
}));
vi.mock("@/lib/api/myLectures", () => ({ createMyLecture: vi.fn() }));
vi.mock("@/components/ai/TutorMarkdown", () => ({
  TutorMarkdown: ({ content }: { content: string }) => <span>{content}</span>,
}));
vi.mock("@/components/tutor/call/engine/useVoiceCall", () => ({
  useVoiceCall: () => ({
    supported: true,
    status: "listening",
    turns: [],
    interim: "",
    muted: false,
    seconds: 0,
    error: null,
    start: vi.fn(),
    stop: vi.fn(),
    toggleMute: vi.fn(),
    interrupt: vi.fn(),
  }),
}));

import { TutorWorkspace } from "../TutorWorkspace";
import { ANSWER_RULE, CONTEXT_EXCERPT_CHARS, contextFragmentsOf, fragmentExcerpt } from "../knowledge";

const at = "2026-12-04T10:00:00.000Z";
const CONV = {
  id: "c1",
  title: "ЦНС",
  provider: "auto",
  model: null,
  subject_slug: "physiology",
  created_at: at,
  updated_at: at,
};
const ASKED = { id: "u2", role: "user", content: "Что такое ЦНС?", created_at: at };
const ANSWER = { id: "a2", role: "assistant", content: "ЦНС — это головной и спинной мозг.", created_at: at };

const LONG_TEXT =
  "ЦНС — совокупность нервных структур, включающая головной и спинной мозг. " +
  "Подробности о проводящих путях, рефлексах и медиаторах синаптической передачи. ".repeat(3) +
  "ХВОСТ-КОТОРЫЙ-НЕ-ДОЛЖЕН-ПОПАСТЬ";

const RESULT = {
  id: "lec:cns-02#3",
  text: LONG_TEXT,
  score: 12.5,
  source: {
    kind: "lecture",
    title: "ЦНС · лекция 2",
    file: "lectures/physiology/cns-02.md",
    anchor: "#3",
    url: "/subjects/physiology?tab=lectures&lecture=cns-02#3",
  },
};

const CITATION = {
  id: "lec:cns-02#3",
  label: "Лекция",
  title: "ЦНС · лекция 2",
  url: "/subjects/physiology?tab=lectures&lecture=cns-02#3",
  kind: "lecture",
};

const BLOCK =
  "Материалы сайта — опирайся на них и ссылайся на источник:\n\n[1] ЦНС · лекция 2\nЦНС — совокупность нервных структур.";

const PASSPORT = {
  id: "2fdeab82-c292-4869-8640-9fc136e2339f",
  name: "Тьютор по гистологии",
  purpose: "Разбирает ошибки и объясняет препараты",
  model: null,
  role: "mentor",
  allowed_data: ["own_answers"],
  allowed_actions: ["explain"],
  is_active: true,
  created_at: "2026-12-14T12:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState({}, "", "/tools?tab=tutor&subject=physiology&section=cns");
  api.aiConversations.mockResolvedValue({ ok: true, data: { items: [CONV] } });
  api.aiProviders.mockResolvedValue({ ok: true, data: { region: "ru", providers: {}, default: "auto" } });
  api.aiGetConversation.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, messages: [{ id: "a1", role: "assistant", content: "Привет", created_at: at }] },
  });
  api.aiSendMessage.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER },
  });
  client.api.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER },
  });
  kn.searchKnowledge.mockResolvedValue([RESULT]);
  kn.buildContextBlock.mockReturnValue(BLOCK);
  kn.citationsOf.mockReturnValue([CITATION]);
  agentsApi.listAgents.mockResolvedValue([PASSPORT]);
});

async function openPanel() {
  render(<TutorWorkspace />);
  const input = await screen.findByPlaceholderText(/Ваш вопрос/);
  const toggle = screen.getByRole("button", { name: /Что видит ИИ/ });
  fireEvent.click(toggle);
  const panel = await screen.findByRole("region", { name: "Что видит ИИ" });
  return { input, toggle, panel };
}

async function sendQuestion(input: HTMLElement, question: string) {
  fireEvent.change(input, { target: { value: question } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));
  });
}

describe("панель «Что видит ИИ»", () => {
  it("раскрывается и показывает тему, историю, фрагменты и паспорт — без полного промпта", async () => {
    render(<TutorWorkspace />);
    const input = await screen.findByPlaceholderText(/Ваш вопрос/);
    const toggle = screen.getByRole("button", { name: /Что видит ИИ/ });

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("region", { name: "Что видит ИИ" })).toBeNull();

    fireEvent.click(toggle);
    const panel = await screen.findByRole("region", { name: "Что видит ИИ" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");

    expect(within(panel).getByText("ЦНС")).toBeInTheDocument();
    expect(within(panel).getByText(/Предмет: Физиология · раздел: cns · режим: Точный/)).toBeInTheDocument();
    expect(within(panel).getByText(/1 сообщение в переписке/)).toBeInTheDocument();
    expect(within(panel).getByText(/Появятся после вопроса/)).toBeInTheDocument();
    expect(await within(panel).findByText("Тьютор по гистологии")).toBeInTheDocument();
    expect(panel.textContent).toContain("Наставник");

    await sendQuestion(input, "Что такое ЦНС?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(1));

    expect(within(panel).getByText("ЦНС · лекция 2")).toBeInTheDocument();
    expect(within(panel).getByText(/3 сообщения в переписке/)).toBeInTheDocument();
    expect(within(panel).getByText(/ЦНС — совокупность нервных структур/)).toBeInTheDocument();

    // Панель — источники, а не системный промпт: полный хвост фрагмента, блок
    // «Материалы сайта», правило ответа и служебные маркеры в неё не попадают.
    expect(panel.textContent).not.toContain("ХВОСТ-КОТОРЫЙ-НЕ-ДОЛЖЕН-ПОПАСТЬ");
    expect(panel.textContent).not.toContain("Материалы сайта — опирайся");
    expect(panel.textContent).not.toContain("Правило: отвечай по этим материалам");
    expect(panel.textContent).not.toContain("<!--materials-->");
    expect(panel.textContent).toContain("полные тексты фрагментов не показываются");
  });

  it("раскрытая панель не меняет то, что уходит в модель, и не ломает отправку", async () => {
    const { input, panel } = await openPanel();
    expect(await within(panel).findByText("Тьютор по гистологии")).toBeInTheDocument();

    await sendQuestion(input, "Что такое ЦНС?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(1));

    expect(api.aiSendMessage).toHaveBeenCalledWith(
      "c1",
      "Что такое ЦНС?\n\n<!--materials-->\n" + BLOCK + "\n\n" + ANSWER_RULE + "\n<!--/materials-->",
      "auto",
      "physiology",
      "precise",
      undefined,
      undefined,
    );
    expect(await screen.findByText(ANSWER.content)).toBeInTheDocument();
  });

  it("сбой загрузки паспорта и пустой поиск показываются честно, отправка работает", async () => {
    agentsApi.listAgents.mockRejectedValue(new Error("500"));
    kn.searchKnowledge.mockResolvedValue([]);
    const { input, panel } = await openPanel();

    expect(await within(panel).findByText(/Не удалось загрузить паспорт/)).toBeInTheDocument();

    await sendQuestion(input, "Что такое ЦНС?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(1));
    expect(api.aiSendMessage.mock.calls[0][1]).toBe("Что такое ЦНС?");
    expect(panel.textContent).toContain("По последнему вопросу материалов сайта не найдено.");
    expect(await screen.findByText(ANSWER.content)).toBeInTheDocument();
  });

  it("фрагменты для панели: заголовок + короткий отрывок без полного текста", () => {
    const fragments = contextFragmentsOf([RESULT]);
    expect(fragments).toHaveLength(1);
    expect(fragments[0].title).toBe("ЦНС · лекция 2");
    expect(fragments[0].excerpt.length).toBeLessThanOrEqual(CONTEXT_EXCERPT_CHARS);
    expect(fragments[0].excerpt.endsWith("…")).toBe(true);
    expect(fragments[0].excerpt).not.toContain("ХВОСТ-КОТОРЫЙ-НЕ-ДОЛЖЕН-ПОПАСТЬ");
    expect(contextFragmentsOf([])).toEqual([]);
    expect(fragmentExcerpt("  много   пробелов ")).toBe("много пробелов");
  });
});
