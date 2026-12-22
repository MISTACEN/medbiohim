import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";

/**
 * Исключение источников контекста (OS-AI-ORCHESTRATION, инкремент 2).
 *
 * Проверяем: в панели «Что видит ИИ» у каждого фрагмента и у всего блока
 * «Материалы сайта» есть переключатель «Не отправлять»; исключённый фрагмент
 * НЕ попадает в текст, который уходит в модель (`aiSendMessage`/звонок), а
 * остальные — попадают; без исключений payload прежний; «исключить все» —
 * блок материалов не уходит вовсе; исключения сбрасываются при смене беседы.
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
import { ANSWER_RULE } from "../knowledge";
import { useTutorChat } from "../useTutorChat";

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

// Различимые хвосты: по ним видно, какой фрагмент реально ушёл в модель.
const TAIL_A = "ХВОСТ-ПЕРВОГО-ФРАГМЕНТА-НЕ-ОТПРАВЛЯТЬ";
const TAIL_B = "ХВОСТ-ВТОРОГО-ФРАГМЕНТА-ОСТАВИТЬ";

const RESULT_A = {
  id: "lec:cns-02#3",
  text: `ЦНС — совокупность нервных структур. ${TAIL_A}`,
  score: 12.5,
  source: {
    kind: "lecture",
    title: "ЦНС · лекция 2",
    file: "lectures/physiology/cns-02.md",
    anchor: "#3",
    url: "/subjects/physiology?tab=lectures&lecture=cns-02#3",
  },
};

const RESULT_B = {
  id: "lec:cns-03#1",
  text: `Мозжечок отвечает за координацию движений. ${TAIL_B}`,
  score: 9.1,
  source: {
    kind: "lecture",
    title: "ЦНС · лекция 3",
    file: "lectures/physiology/cns-03.md",
    anchor: "#1",
    url: "/subjects/physiology?tab=lectures&lecture=cns-03#1",
  },
};

const HEADER = "Материалы сайта — опирайся на них и ссылайся на источник:";

/** Блок из результата — как настоящий buildContextBlock: заголовок + текст. */
function blockOf(results: Array<{ text: string; source: { title: string } }>): string {
  if (!Array.isArray(results) || !results.length) return "";
  return (
    HEADER +
    "\n\n" +
    results.map((r, i) => `[${i + 1}] ${r.source.title}\n${r.text}`).join("\n\n")
  );
}

function citationOf(r: { id: string; source: { title: string; url: string; kind: string } }) {
  return { id: r.id, label: "Лекция", title: r.source.title, url: r.source.url, kind: r.source.kind };
}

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
  kn.searchKnowledge.mockResolvedValue([RESULT_A, RESULT_B]);
  kn.buildContextBlock.mockImplementation(
    (results: Array<{ text: string; source: { title: string } }>) => blockOf(results),
  );
  kn.citationsOf.mockImplementation(
    (results: Array<{ id: string; source: { title: string; url: string; kind: string } }>) =>
      results.map(citationOf),
  );
  agentsApi.listAgents.mockResolvedValue([]);
});

async function openPanel() {
  render(<TutorWorkspace />);
  const input = await screen.findByPlaceholderText(/Ваш вопрос/);
  fireEvent.click(screen.getByRole("button", { name: /Что видит ИИ/ }));
  const panel = await screen.findByRole("region", { name: "Что видит ИИ" });
  return { input, panel };
}

async function sendQuestion(input: HTMLElement, question: string) {
  fireEvent.change(input, { target: { value: question } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));
  });
}

const BLOCK_BOTH = blockOf([RESULT_A, RESULT_B]);

describe("исключение источников контекста в тьюторе", () => {
  it("без исключений payload прежний: вопрос + полный блок материалов", async () => {
    const { input } = await openPanel();
    await sendQuestion(input, "Что такое ЦНС?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(1));

    expect(api.aiSendMessage).toHaveBeenCalledWith(
      "c1",
      "Что такое ЦНС?\n\n<!--materials-->\n" + BLOCK_BOTH + "\n\n" + ANSWER_RULE + "\n<!--/materials-->",
      "auto",
      "physiology",
      "precise",
      undefined,
      undefined,
    );
    const payload = api.aiSendMessage.mock.calls[0][1] as string;
    expect(payload).toContain("ЦНС · лекция 2");
    expect(payload).toContain("ЦНС · лекция 3");
    // Панель после поиска: исключений нет.
    expect(screen.queryByText(/исключено/)).toBeNull();
  });

  it("панель отражает исключение фрагмента, а его текст не уходит в модель", async () => {
    const { input, panel } = await openPanel();

    await sendQuestion(input, "Что такое ЦНС?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(1));
    // Первый payload содержал оба фрагмента — иначе проверка «отсутствует» бессмысленна.
    expect(api.aiSendMessage.mock.calls[0][1]).toContain("ЦНС · лекция 2");
    expect(api.aiSendMessage.mock.calls[0][1]).toContain(TAIL_A);

    const toggleA = await within(panel).findByRole("button", { name: "Не отправлять: ЦНС · лекция 2" });
    expect(toggleA).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggleA);
    expect(toggleA).toHaveAttribute("aria-pressed", "true");
    expect(within(panel).getByText("исключено 1")).toBeInTheDocument();
    // Исключённый фрагмент визуально помечен: зачёркнут и приглушён.
    const itemA = toggleA.closest("li");
    expect(itemA).toHaveAttribute("data-excluded", "true");
    expect(itemA?.innerHTML).toContain("line-through");
    // Второй фрагмент не тронут.
    const toggleB = within(panel).getByRole("button", { name: "Не отправлять: ЦНС · лекция 3" });
    expect(toggleB).toHaveAttribute("aria-pressed", "false");

    await sendQuestion(input, "Что ещё?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(2));

    const payload = api.aiSendMessage.mock.calls[1][1] as string;
    // Вопрос не изменился, блок ушёл только со вторым фрагментом.
    expect(payload.startsWith("Что ещё?")).toBe(true);
    expect(payload).not.toContain("ЦНС · лекция 2");
    expect(payload).not.toContain(TAIL_A);
    expect(payload).toContain("ЦНС · лекция 3");
    expect(payload).toContain(TAIL_B);
    expect(payload).toContain(ANSWER_RULE);
    expect(payload).toContain("<!--materials-->");
    expect(payload).toContain("<!--/materials-->");
  });

  it("«Не отправлять материалы сайта» — блок материалов не уходит вовсе", async () => {
    const { input, panel } = await openPanel();

    const excludeAllButton = within(panel).getByRole("button", { name: "Не отправлять материалы сайта" });
    expect(excludeAllButton).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(excludeAllButton);
    expect(excludeAllButton).toHaveAttribute("aria-pressed", "true");

    await sendQuestion(input, "Что такое ЦНС?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(1));

    const payload = api.aiSendMessage.mock.calls[0][1] as string;
    expect(payload).toBe("Что такое ЦНС?");
    expect(payload).not.toContain("ЦНС · лекция 2");
    expect(payload).not.toContain(TAIL_B);
    expect(payload).not.toContain("<!--materials-->");
    // Чипов источников под ответом нет: исключённые не выдаются за опору.
    expect(screen.queryByText("Источники")).toBeNull();
    // А панель по-прежнему показывает найденные фрагменты — с пометкой исключения.
    await waitFor(() => expect(within(panel).getByText("исключено 2")).toBeInTheDocument());
  });

  it("исключения действуют в звонке и сбрасываются при смене беседы", async () => {
    const hook = renderHook(() => useTutorChat());
    await waitFor(() => expect(hook.result.current.booting).toBe(false));

    await act(async () => {
      hook.result.current.setInput("Что такое ЦНС?");
    });
    await act(async () => {
      await hook.result.current.send();
    });
    await act(async () => {
      hook.result.current.toggleFragment("lec:cns-02#3");
    });
    expect(hook.result.current.excludedFragmentIds).toEqual(["lec:cns-02#3"]);

    let reply = "";
    await act(async () => {
      reply = await hook.result.current.askVoice("Что такое мозжечок?");
    });
    const voicePayload = JSON.parse(client.api.mock.calls[0][1].body).content as string;
    expect(voicePayload).not.toContain("ЦНС · лекция 2");
    expect(voicePayload).not.toContain(TAIL_A);
    expect(voicePayload).toContain("ЦНС · лекция 3");
    expect(reply).toContain(ANSWER.content);
    expect(reply).not.toContain("ЦНС · лекция 2");

    // Смена беседы: исключения не переезжают в неё.
    await act(async () => {
      await hook.result.current.loadConversation("c1");
    });
    expect(hook.result.current.excludedFragmentIds).toEqual([]);
    expect(hook.result.current.excludeAllSources).toBe(false);
  });
});
