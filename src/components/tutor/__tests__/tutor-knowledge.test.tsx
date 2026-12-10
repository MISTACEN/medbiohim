import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";

/**
 * Тьютор опирается на материалы сайта: вопрос → поиск по индексу предмета →
 * блок «Материалы сайта» в запросе → чипы «Источники» под ответом. В звонке —
 * тот же поиск, но 3 фрагмента и источник проговаривается названием.
 *
 * Сам индекс (`@/lib/knowledge`) подменён: проверяем связку, а не BM25.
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

// Звонок шлёт реплику через транспортный api() напрямую (потолок таймаута —
// в зоне tutor), а не через aiSendMessage (аудит звонка 10.12).
const client = vi.hoisted(() => ({ api: vi.fn() }));

vi.mock("@/lib/features-api", () => api);
vi.mock("@/lib/api/client", () => client);
vi.mock("@/lib/knowledge", () => kn);
vi.mock("@/lib/api", () => ({
  listSubjectsCatalog: vi.fn(async () => ({ ok: true, data: { items: [] } })),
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

import { VOICE_STYLE_SUFFIX, useTutorChat } from "../useTutorChat";
import { stripMaterialsPrompt } from "../knowledge";
import { TutorWorkspace } from "../TutorWorkspace";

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

const RESULT = {
  id: "lec:cns-02#3",
  text: "ЦНС — совокупность нервных структур, включающая головной и спинной мозг.",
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

const BLOCK = "Материалы сайта — опирайся на них и ссылайся на источник:\n\n[1] ЦНС · лекция 2\nЦНС — совокупность нервных структур.";

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState({}, "", "/tools?tab=tutor&section=cns");
  api.aiConversations.mockResolvedValue({ ok: true, data: { items: [CONV] } });
  api.aiProviders.mockResolvedValue({ ok: true, data: { region: "ru", providers: {}, default: "auto" } });
  api.aiGetConversation.mockResolvedValue({
    ok: true,
    data: { conversation: CONV, messages: [{ id: "a1", role: "assistant", content: "Привет", created_at: at }] },
  });
  api.aiSendMessage.mockResolvedValue({ ok: true, data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER } });
  // askVoice ходит напрямую через транспортный api().
  client.api.mockResolvedValue({ ok: true, data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER } });

  kn.searchKnowledge.mockResolvedValue([RESULT]);
  kn.buildContextBlock.mockReturnValue(BLOCK);
  kn.citationsOf.mockReturnValue([CITATION]);
});

async function booted() {
  const hook = renderHook(() => useTutorChat());
  await waitFor(() => expect(hook.result.current.booting).toBe(false));
  return hook;
}

async function ask(hook: Awaited<ReturnType<typeof booted>>, question: string) {
  await act(async () => {
    hook.result.current.setInput(question);
  });
  await act(async () => {
    await hook.result.current.send();
  });
}

describe("тьютор и материалы сайта", () => {
  it("ищет по вопросу в предмете и открытом разделе, top-5", async () => {
    const hook = await booted();
    await ask(hook, "  Что такое ЦНС?  ");

    expect(kn.searchKnowledge).toHaveBeenCalledTimes(1);
    expect(kn.searchKnowledge.mock.calls[0][0]).toEqual({
      subject: "physiology",
      sectionId: "cns",
      query: "Что такое ЦНС?",
      limit: 5,
    });
    expect(api.aiSendMessage).toHaveBeenCalledTimes(1);
  });

  it("кладёт блок «Материалы сайта» и правило в запрос к модели", async () => {
    const hook = await booted();
    await ask(hook, "Что такое ЦНС?");

    const payload = api.aiSendMessage.mock.calls[0][1] as string;
    expect(payload).toContain("Что такое ЦНС?");
    expect(payload).toContain("Материалы сайта");
    expect(payload).toContain("ЦНС · лекция 2");
    expect(payload).toContain("если в них нет ответа — скажи прямо");
    expect(payload).toContain("общие знания");
    // Блок — суффикс к вопросу, сам вопрос остаётся первым.
    expect(payload.startsWith("Что такое ЦНС?")).toBe(true);
  });

  it("служебный блок не виден в ленте, даже если сервер вернул его в реплике", async () => {
    const payloadFromServer = "Что такое ЦНС?\n\n<!--materials-->\n" + BLOCK + "\n<!--/materials-->";
    api.aiSendMessage.mockResolvedValue({
      ok: true,
      data: { conversation: CONV, user_message: { ...ASKED, content: payloadFromServer }, assistant_message: ANSWER },
    });
    const hook = await booted();
    await ask(hook, "Что такое ЦНС?");

    const userMessage = hook.result.current.messages.find((m) => m.role === "user");
    expect(userMessage?.content).toBe("Что такое ЦНС?");
    expect(stripMaterialsPrompt(payloadFromServer)).toBe("Что такое ЦНС?");
    expect(stripMaterialsPrompt("без блока")).toBe("без блока");
  });

  it("отдаёт чипы источников для ответа", async () => {
    const hook = await booted();
    await ask(hook, "Что такое ЦНС?");

    expect(hook.result.current.sourcesFor("a2")).toEqual([CITATION]);
    expect(hook.result.current.sourcesFor("a1")).toEqual([]);
  });

  it("без манифеста работает как раньше: вопрос уходит без блока, без падений", async () => {
    kn.searchKnowledge.mockResolvedValue([]);
    const hook = await booted();
    await ask(hook, "Что такое ЦНС?");

    expect(api.aiSendMessage.mock.calls[0][1]).toBe("Что такое ЦНС?");
    expect(hook.result.current.sourcesFor("a2")).toEqual([]);
    expect(hook.result.current.error).toBeNull();
  });

  it("ошибка поиска не ломает отправку", async () => {
    kn.searchKnowledge.mockRejectedValue(new Error("manifest 404"));
    const hook = await booted();
    await ask(hook, "Что такое ЦНС?");

    expect(api.aiSendMessage).toHaveBeenCalledTimes(1);
    expect(api.aiSendMessage.mock.calls[0][1]).toBe("Что такое ЦНС?");
    expect(hook.result.current.messages.at(-1)?.content).toContain("головной и спинной мозг");
  });

  it("звонок: тот же поиск, 3 фрагмента, источник проговаривается названием", async () => {
    const hook = await booted();

    let reply = "";
    await act(async () => {
      reply = await hook.result.current.askVoice("Что такое ЦНС?");
    });

    expect(kn.searchKnowledge.mock.calls[0][0]).toMatchObject({
      subject: "physiology",
      sectionId: "cns",
      query: "Что такое ЦНС?",
      limit: 3,
    });
    const payload = JSON.parse(client.api.mock.calls[0][1].body).content as string;
    expect(payload).toContain("Материалы сайта");
    expect(payload.endsWith(VOICE_STYLE_SUFFIX)).toBe(true);
    expect(reply).toBe(ANSWER.content + " По лекции «ЦНС · лекция 2».");
  });

  it("берёт предмет из адреса, если в беседе он не выбран", async () => {
    window.history.replaceState({}, "", "/tools?tab=tutor&subject=physiology&section=cns");
    const noSubject = { ...CONV, subject_slug: null };
    api.aiConversations.mockResolvedValue({ ok: true, data: { items: [noSubject] } });
    api.aiGetConversation.mockResolvedValue({
      ok: true,
      data: { conversation: noSubject, messages: [{ id: "a1", role: "assistant", content: "Привет", created_at: at }] },
    });
    api.aiSendMessage.mockResolvedValue({
      ok: true,
      data: { conversation: noSubject, user_message: ASKED, assistant_message: ANSWER },
    });

    const hook = renderHook(() => useTutorChat());
    await waitFor(() => expect(hook.result.current.booting).toBe(false));
    expect(hook.result.current.subjectSlug).toBe("");
    await ask(hook, "Что такое ЦНС?");

    expect(kn.searchKnowledge.mock.calls[0][0]).toMatchObject({ subject: "physiology", sectionId: "cns" });
  });

  it("без предмета не ищет и не падает", async () => {
    const noSubject = { ...CONV, subject_slug: null };
    window.history.replaceState({}, "", "/tools?tab=tutor");
    api.aiConversations.mockResolvedValue({ ok: true, data: { items: [noSubject] } });
    api.aiGetConversation.mockResolvedValue({
      ok: true,
      data: { conversation: noSubject, messages: [{ id: "a1", role: "assistant", content: "Привет", created_at: at }] },
    });
    api.aiSendMessage.mockResolvedValue({
      ok: true,
      data: { conversation: noSubject, user_message: ASKED, assistant_message: ANSWER },
    });

    const hook = renderHook(() => useTutorChat());
    await waitFor(() => expect(hook.result.current.booting).toBe(false));
    await ask(hook, "Что такое ЦНС?");

    expect(kn.searchKnowledge).not.toHaveBeenCalled();
    expect(api.aiSendMessage.mock.calls[0][1]).toBe("Что такое ЦНС?");
  });

  it("рисует чипы «Источники» под ответом и открывает url в новой вкладке", async () => {
    render(<TutorWorkspace />);
    const input = await screen.findByPlaceholderText(/Ваш вопрос/);

    await act(async () => {
      fireEvent.change(input, { target: { value: "Что такое ЦНС?" } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Отправить" }));
    });

    const chip = await screen.findByRole("link", { name: /ЦНС · лекция 2/ });
    expect(chip).toHaveAttribute("href", CITATION.url);
    expect(chip).toHaveAttribute("target", "_blank");
    // Название источника + его раздел/тип (лекция).
    expect(chip).toHaveTextContent("ЦНС · лекция 2");
    expect(chip).toHaveTextContent("Лекция");
    expect(chip.getAttribute("rel")).toContain("noopener");
    expect(screen.getByText("Источники")).toBeInTheDocument();
  });
});
