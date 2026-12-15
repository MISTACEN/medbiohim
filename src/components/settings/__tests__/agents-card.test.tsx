/**
 * «Мои ИИ-агенты» (Том IV): паспорт показывается с правами, а не просто именем.
 * Проверяем поведение: пустое состояние честное, создание требует осмысленных
 * имени и назначения, список показывает, что агенту разрешено.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const listAgents = vi.fn();
const createAgent = vi.fn();
const fetchAgentPresets = vi.fn();
const fetchAgentSuggestion = vi.fn();
const updateAgent = vi.fn();
const deleteAgent = vi.fn();

vi.mock("@/lib/api/agents", async () => {
  const actual = await vi.importActual<any>("@/lib/api/agents");
  return {
    ...actual,
    listAgents: (...args: any[]) => listAgents(...args),
    createAgent: (...args: any[]) => createAgent(...args),
    updateAgent: (...args: any[]) => updateAgent(...args),
    deleteAgent: (...args: any[]) => deleteAgent(...args),
    fetchAgentPresets: (...args: any[]) => fetchAgentPresets(...args),
    fetchAgentSuggestion: (...args: any[]) => fetchAgentSuggestion(...args),
  };
});

import { AgentsCard } from "@/components/settings/AgentsCard";

const passport = {
  id: "2fdeab82-c292-4869-8640-9fc136e2339f",
  name: "Тьютор по гистологии",
  purpose: "Разбирает ошибки в тренировке и объясняет препараты",
  model: null,
  allowed_data: ["own_answers"],
  allowed_actions: ["explain"],
  is_active: true,
  created_at: "2026-12-14T12:00:00Z",
};

beforeEach(() => {
  listAgents.mockReset();
  createAgent.mockReset();
  updateAgent.mockReset();
  deleteAgent.mockReset();
  fetchAgentPresets.mockReset();
  fetchAgentPresets.mockResolvedValue([]);
  fetchAgentSuggestion.mockReset();
  fetchAgentSuggestion.mockResolvedValue(null);
});

describe("карточка агентов", () => {
  it("показывает права агента словами, а не ключами", async () => {
    listAgents.mockResolvedValue([passport]);
    render(<AgentsCard />);
    expect(await screen.findByText("Тьютор по гистологии")).toBeTruthy();
    expect(screen.getByText("Мои ответы и ошибки")).toBeTruthy();
    expect(screen.getByText("Объяснять")).toBeTruthy();
    expect(screen.queryByText("own_answers")).toBeNull();
  });

  it("выбор роли заполняет назначение, права и пределы из шаблона", async () => {
    listAgents.mockResolvedValue([]);
    fetchAgentPresets.mockResolvedValue([
      {
        key: "verifier",
        label: "Проверяющий",
        purpose: "Проверяет мои ответы и ссылается на эталон при разборе",
        allowed_data: ["own_answers"],
        allowed_actions: ["check", "explain"],
        limits: { requests_per_day: 30, questions_per_run: 10 },
      },
    ]);
    render(<AgentsCard />);
    fireEvent.click(await screen.findByRole("button", { name: /Создать агента/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Проверяющий" }));
    const form = screen.getByTestId("agent-form");
    const purpose = form.querySelector("textarea") as HTMLTextAreaElement;
    await waitFor(() => expect(purpose.value).toContain("ссылается на эталон"));
    expect((form.querySelector("input") as HTMLInputElement).value).toBe("");
    // «Проверять ответы» отмечено, лимиты из шаблона видны человеку
    expect(screen.getByText(/до 30 запросов/)).toBeTruthy();
  });

  it("не отправляет агента с именем короче трёх символов", async () => {
    listAgents.mockResolvedValue([]);
    render(<AgentsCard />);
    fireEvent.click(await screen.findByRole("button", { name: /Создать агента/i }));
    const form = screen.getByTestId("agent-form");
    fireEvent.change(form.querySelector("input") as HTMLInputElement, { target: { value: "Аб" } });
    fireEvent.change(form.querySelector("textarea") as HTMLTextAreaElement, { target: { value: "Достаточно длинное назначение" } });
    const submit = [...form.querySelectorAll("button")].find((b) => /Создать агента/i.test(b.textContent || ""));
    fireEvent.click(submit as HTMLElement);
    await waitFor(() => expect(screen.getByText("Имя — минимум 3 символа")).toBeTruthy());
    expect(createAgent).not.toHaveBeenCalled();
  });

  it("«Из моих ответов» дописывает в назначение мои слабые темы", async () => {
    listAgents.mockResolvedValue([]);
    fetchAgentSuggestion.mockResolvedValue({
      purpose: "Разбирает мои ошибки. Слабые темы: Кровь (неверно 7 из 10).",
      allowed_data: ["own_answers"],
      allowed_actions: ["explain", "ask"],
      limits: { requests_per_day: 40, questions_per_run: 15 },
    });
    render(<AgentsCard />);
    fireEvent.click(await screen.findByRole("button", { name: /Создать агента/i }));
    fireEvent.click(screen.getByRole("button", { name: /Из моих ответов/i }));
    const form = screen.getByTestId("agent-form");
    await waitFor(() => expect((form.querySelector("textarea") as HTMLTextAreaElement).value).toContain("Кровь (неверно 7 из 10)"));
    expect((screen.getByTestId("agent-limits") as HTMLElement).textContent).toContain("40");
  });
});
