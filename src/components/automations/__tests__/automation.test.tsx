import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  state: { user: { id: "u-1", name: "Тест" } as { id: string } | null, loading: false },
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => auth.state,
}));

vi.mock("@/lib/api/automations", () => ({
  listAutomations: vi.fn(),
  createAutomation: vi.fn(),
  updateAutomation: vi.fn(),
  deleteAutomation: vi.fn(),
  previewAutomation: vi.fn(),
  listAutomationRuns: vi.fn(),
  listAutomationRuleRuns: vi.fn(),
}));

import {
  listAutomationRuns,
  listAutomations,
  previewAutomation,
  updateAutomation,
  type AutomationRuleRow,
} from "@/lib/api/automations";
import AutomationsDashboard from "@/components/automations/AutomationsDashboard";
import {
  EMPTY_FORM,
  buildRulePayload,
  describeActions,
  describeConditions,
  describeTrigger,
  formFromRule,
  formatPreview,
} from "@/components/automations/model";

const RULE: AutomationRuleRow = {
  id: "11111111-1111-4111-8111-111111111111",
  owner_id: "u-1",
  title: "Напоминание о повторении",
  trigger: { code: "time.daily_at", params: { at: "09:00", days: [1, 2, 3, 4, 5, 6, 7] } },
  conditions: [],
  actions: [{ type: "notify.inapp", params: { title: "Пора повторить", body: "", href: "/today" } }],
  scope: { kind: "self" },
  is_active: true,
  max_runs_per_day: 20,
  disabled_reason: null,
  last_run_at: null,
  version: 1,
  created_at: "2026-12-25T00:00:00.000Z",
  updated_at: "2026-12-25T00:00:00.000Z",
};

describe("модель формы автоматизаций", () => {
  it("собирает правило time.daily_at + notify.inapp без лишних полей", () => {
    const payload = buildRulePayload({ ...EMPTY_FORM, title: "  Утреннее напоминание  " });
    expect(payload.title).toBe("Утреннее напоминание");
    expect(payload.trigger).toEqual({ code: "time.daily_at", params: { at: "09:00" } });
    expect(payload.conditions).toEqual([]);
    expect(payload.actions[0].type).toBe("notify.inapp");
    expect(payload.scope).toEqual({ kind: "self" });
    expect(payload.max_runs_per_day).toBe(20);
    expect(payload.is_active).toBe(true);
  });

  it("собирает условие lte числом и карточку SRS с тегом", () => {
    const payload = buildRulePayload({
      ...EMPTY_FORM,
      title: "Слабая попытка",
      triggerCode: "event.test_attempt_completed",
      minQuestions: "5",
      conditionField: "percent",
      conditionOp: "lte",
      conditionValue: "60",
      actionType: "srs.create_card",
      cardFront: "Формула {percent}",
      cardBack: "Ответ",
      cardTag: "chemistry",
    });
    expect(payload.trigger).toEqual({ code: "event.test_attempt_completed", params: { min_questions: 5 } });
    expect(payload.conditions).toEqual([{ field: "percent", op: "lte", value: 60 }]);
    expect(payload.actions[0]).toEqual({
      type: "srs.create_card",
      params: { front: "Формула {percent}", back: "Ответ", tag: "chemistry" },
    });
  });

  it("форма из правила возвращает те же поля (roundtrip)", () => {
    const form = formFromRule({ ...RULE, conditions: [{ field: "weekday", op: "in", value: [1, 3] }] });
    expect(form.title).toBe(RULE.title);
    expect(form.at).toBe("09:00");
    expect(form.conditionValue).toBe("1, 3");
    const payload = buildRulePayload(form);
    expect(payload.conditions).toEqual([{ field: "weekday", op: "in", value: [1, 3] }]);
  });

  it("подписи и предпросмотр читаемы", () => {
    expect(describeTrigger(RULE)).toBe("Каждый день в 09:00");
    expect(describeConditions(RULE)).toBeNull();
    expect(describeActions(RULE)).toEqual(["Уведомление: «Пора повторить»"]);
    expect(
      formatPreview([
        { type: "notify.inapp", params: { title: "Привет", href: "/today" } },
        { type: "srs.create_card", params: { front: "A", back: "B" }, skipped: "srs_card_limit" },
      ]),
    ).toEqual(["Уведомление: «Привет» → /today", "Создать карточку повторения: пропущено (srs_card_limit)"]);
  });
});

describe("AutomationsDashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.state = { user: { id: "u-1" }, loading: false };
  });

  it("гостю показывает приглашение войти и не грузит правила", () => {
    auth.state = { user: null, loading: false };
    render(<AutomationsDashboard />);
    expect(screen.getByText(/Войдите, чтобы настроить автоматизации/i)).toBeTruthy();
    expect(listAutomations).not.toHaveBeenCalled();
  });

  it("показывает список правил и счётчик активных", async () => {
    vi.mocked(listAutomations).mockResolvedValue({
      ok: true,
      data: { items: [RULE], active: 1 },
      requestId: "r1",
    });
    render(<AutomationsDashboard />);
    await waitFor(() => expect(screen.getByText("Напоминание о повторении")).toBeTruthy());
    expect(screen.getByText(/Активных: 1 из 20/)).toBeTruthy();
  });

  it("предпросмотр показывает план без записи", async () => {
    vi.mocked(listAutomations).mockResolvedValue({
      ok: true,
      data: { items: [RULE], active: 1 },
      requestId: "r1",
    });
    vi.mocked(previewAutomation).mockResolvedValue({
      ok: true,
      data: {
        rule_id: RULE.id,
        preview: [{ type: "notify.inapp", params: { title: "Пора повторить", href: "/today" } }],
        writes: false,
      },
      requestId: "r2",
    });
    render(<AutomationsDashboard />);
    await waitFor(() => expect(screen.getByText("Напоминание о повторении")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Что изменится/i }));
    await waitFor(() => expect(screen.getByText(/Уведомление: «Пора повторить» → \/today/)).toBeTruthy());
    expect(updateAutomation).not.toHaveBeenCalled();
  });

  it("журнал загружается по кнопке и показывает статус", async () => {
    vi.mocked(listAutomations).mockResolvedValue({
      ok: true,
      data: { items: [RULE], active: 1 },
      requestId: "r1",
    });
    vi.mocked(listAutomationRuns).mockResolvedValue({
      ok: true,
      data: {
        items: [
          {
            id: "run-1",
            rule_id: RULE.id,
            owner_id: "u-1",
            rule_version: 1,
            trigger_code: "time.daily_at",
            object_type: "day",
            object_id: null,
            dedupe_key: "k",
            status: "done",
            result: null,
            error: null,
            started_at: null,
            finished_at: null,
            created_at: "2026-12-25T01:00:00.000Z",
          },
        ],
      },
      requestId: "r2",
    });
    render(<AutomationsDashboard />);
    await waitFor(() => expect(screen.getByText("Напоминание о повторении")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Журнал срабатываний/i }));
    await waitFor(() => expect(screen.getByText("выполнено")).toBeTruthy());
  });
});
