/**
 * OS-WORKFLOW-JOBS (инкремент 1): экран «Фоновые задачи».
 *
 * Держит контракт экрана: загрузка против ошибки (взаимоисключающе), карточки
 * задач с расписанием и статусом, кнопка «Запустить сейчас» только у задачи с
 * ручным триггером, честное предупреждение без service_role.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ adminJobs: vi.fn(), adminAiEventsRun: vi.fn() }));

vi.mock("@/lib/api", () => ({ hasToken: () => true }));
vi.mock("@/lib/api/admin", () => ({
  adminJobs: api.adminJobs,
  adminAiEventsRun: api.adminAiEventsRun,
}));

import AdminJobsPage from "@/app/admin/jobs/page";

const PAYLOAD = {
  generated_at: "2026-12-20T12:00:00.000Z",
  service_role: true,
  cron_triggers: { nightly: "17 3 * * *", hourly: "17 * * * *" },
  run_history: {
    available: false,
    note: "Таблицы прогонов пока нет: итог задачи пишется в логи Cloudflare Worker по префиксу.",
  },
  jobs: [
    {
      id: "ai-events",
      title: "Разбор событий AI-контура",
      description: "Склеивает серии неверных ответов и пишет подсказки.",
      file: "workers/api/src/jobs/ai-events.ts",
      crons: ["17 3 * * *"],
      schedule_label: "каждый день, 03:17 UTC",
      log_prefix: "[ai-events-sweep]",
      manual_trigger: { method: "POST", path: "/api/v1/admin/ai-events/run", label: "Запустить сейчас" },
      status: "pending" as const,
      status_label: "Ждёт cron",
      evidence: "необработанных событий: 2 — разберёт ночной cron или кнопка «Запустить сейчас»",
      last_seen_at: null,
      details: { pending: 2 },
    },
    {
      id: "activity-prune",
      title: "Чистка ленты активности",
      description: "Удаляет события ленты старше 180 дней.",
      file: "workers/api/src/jobs/activity-prune.ts",
      crons: ["17 3 * * *"],
      schedule_label: "каждый день, 03:17 UTC",
      log_prefix: "[activity-prune]",
      manual_trigger: null,
      status: "ok" as const,
      status_label: "Есть свежие следы",
      evidence: "записей старше 180 дней нет — чистить нечего",
      last_seen_at: null,
      details: {},
    },
  ],
};

beforeEach(() => {
  api.adminJobs.mockReset();
  api.adminAiEventsRun.mockReset();
});

describe("Фоновые задачи: экран (OS-WORKFLOW-JOBS)", () => {
  it("пока ответа нет — только «Читаем задачи…», без ошибки и карточек", async () => {
    api.adminJobs.mockReturnValue(new Promise(() => {}));

    render(<AdminJobsPage />);

    await waitFor(() => expect(screen.getByText(/Читаем задачи…/)).toBeInTheDocument());
    expect(screen.queryByText("Статус задач недоступен")).not.toBeInTheDocument();
    expect(screen.queryByText("Разбор событий AI-контура")).not.toBeInTheDocument();
  });

  it("рисует карточки: название, статус, cron, префикс лога и доказательство", async () => {
    api.adminJobs.mockResolvedValue({ ok: true, data: PAYLOAD });

    render(<AdminJobsPage />);

    await waitFor(() => expect(screen.getByText("Разбор событий AI-контура")).toBeInTheDocument());
    expect(screen.getByText("Чистка ленты активности")).toBeInTheDocument();
    expect(screen.getAllByText("Ждёт cron").length).toBeGreaterThan(0);
    expect(screen.getByText("Есть свежие следы")).toBeInTheDocument();
    const aiCard = screen.getByLabelText("Разбор событий AI-контура");
    expect(within(aiCard).getByText(/каждый день, 03:17 UTC/)).toBeInTheDocument();
    expect(screen.getByText("[ai-events-sweep]")).toBeInTheDocument();
    expect(screen.getByText(/необработанных событий: 2/)).toBeInTheDocument();
    expect(screen.getByText(/Таблицы прогонов пока нет/)).toBeInTheDocument();
    expect(screen.queryByText(/Читаем задачи…/)).not.toBeInTheDocument();
  });

  it("«Запустить сейчас» есть только у задачи с ручным триггером", async () => {
    api.adminJobs.mockResolvedValue({ ok: true, data: PAYLOAD });

    render(<AdminJobsPage />);

    await waitFor(() => expect(screen.getByText("Разбор событий AI-контура")).toBeInTheDocument());
    const buttons = screen.getAllByRole("button", { name: /Запустить сейчас/ });
    expect(buttons).toHaveLength(1);
    const activityCard = screen.getByLabelText("Чистка ленты активности");
    expect(activityCard.textContent).toContain("Только просмотр");
    expect(activityCard.textContent).not.toContain("Запустить сейчас");
  });

  it("клик «Запустить сейчас» вызывает ручной триггер и перечитывает статус", async () => {
    api.adminJobs.mockResolvedValue({ ok: true, data: PAYLOAD });
    api.adminAiEventsRun.mockResolvedValue({ ok: true, data: { pending: 2, processed: 2, hints: 1 } });

    render(<AdminJobsPage />);

    const button = await screen.findByRole("button", { name: /Запустить сейчас/ });
    fireEvent.click(button);

    await waitFor(() => expect(api.adminAiEventsRun).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText(/Запущено: просмотрено 2, обработано 2/)).toBeInTheDocument());
    await waitFor(() => expect(api.adminJobs).toHaveBeenCalledTimes(2));
  });

  it("ошибка API не выдаётся за пустой список", async () => {
    api.adminJobs.mockResolvedValue({ ok: false, error: { code: "UPSTREAM" } });

    render(<AdminJobsPage />);

    await waitFor(() => expect(screen.getByText("Статус задач недоступен")).toBeInTheDocument());
    expect(screen.queryByText("Разбор событий AI-контура")).not.toBeInTheDocument();
    expect(screen.queryByText(/Читаем задачи…/)).not.toBeInTheDocument();
  });

  it("без service_role показывает предупреждение и статусы «Пропускается»", async () => {
    api.adminJobs.mockResolvedValue({
      ok: true,
      data: {
        ...PAYLOAD,
        service_role: false,
        jobs: PAYLOAD.jobs.map((job) => ({
          ...job,
          status: "skipped" as const,
          status_label: "Пропускается",
          evidence: "SUPABASE_SERVICE_ROLE_KEY не настроен — задача честно пропускается",
          last_seen_at: null,
        })),
      },
    });

    render(<AdminJobsPage />);

    await waitFor(() =>
      expect(screen.getAllByText(/SUPABASE_SERVICE_ROLE_KEY не настроен/).length).toBeGreaterThan(0),
    );
    expect(screen.getAllByText("Пропускается").length).toBe(2);
  });
});
