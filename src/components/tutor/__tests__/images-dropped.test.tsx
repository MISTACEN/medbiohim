import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * REVIEW53 Low / wave56: API отдаёт `images_dropped: true` (фото не учтено —
 * Workers AI-фолбэк или BYOM anthropic), фронтенд обязан это показать.
 * Раньше флаг терялся (0 упоминаний в src/).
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
    supported: true, status: "idle", turns: [], interim: "", muted: false, seconds: 0, error: null,
    start: vi.fn(), stop: vi.fn(), toggleMute: vi.fn(), interrupt: vi.fn(),
  }),
}));

import { TutorWorkspace } from "../TutorWorkspace";

const at = "2026-12-04T10:00:00.000Z";
const CONV = { id: "c1", title: "ЦНС", provider: "auto", model: null, subject_slug: null, created_at: at, updated_at: at };
const ASKED = { id: "u2", role: "user", content: "Что на фото?", created_at: at };
const ANSWER = { id: "a2", role: "assistant", content: "Ответ без снимка.", created_at: at };

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState({}, "", "/tools?tab=tutor");
  api.aiConversations.mockResolvedValue({ ok: true, data: { items: [CONV] } });
  api.aiProviders.mockResolvedValue({ ok: true, data: { region: "ru", providers: {}, default: "auto" } });
  api.aiGetConversation.mockResolvedValue({ ok: true, data: { conversation: CONV, messages: [] } });
  client.api.mockResolvedValue({ ok: true, data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER } });
  kn.searchKnowledge.mockResolvedValue([]);
  kn.buildContextBlock.mockReturnValue("");
  kn.citationsOf.mockReturnValue([]);
  agentsApi.listAgents.mockResolvedValue([]);
});

async function sendQuestion(question: string) {
  render(<TutorWorkspace />);
  const input = await screen.findByPlaceholderText(/Ваш вопрос/);
  fireEvent.change(input, { target: { value: question } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Отправить" }));
  });
}

describe("images_dropped в тьюторе", () => {
  it("images_dropped: true от API → пометка «Фото не учтено»", async () => {
    api.aiSendMessage.mockResolvedValue({
      ok: true,
      data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER, images_dropped: true },
    });
    await sendQuestion("Что на фото?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(1));
    expect(await screen.findByText(/Фото не учтено/)).toBeTruthy();
  });

  it("без флага пометки нет", async () => {
    api.aiSendMessage.mockResolvedValue({
      ok: true,
      data: { conversation: CONV, user_message: ASKED, assistant_message: ANSWER },
    });
    await sendQuestion("Что на фото?");
    await waitFor(() => expect(api.aiSendMessage).toHaveBeenCalledTimes(1));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/Фото не учтено/)).toBeNull();
  });
});
