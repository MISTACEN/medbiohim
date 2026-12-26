import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Ф6-03: `/progress` — своя страница, а не редирект на `/study#progress`.
 *
 * Проверки: страница реально рендерится (без `redirect`), показывает цифры по
 * предметам и темам, и пропущенные значения печатаются прочерком, а не «null%».
 */

const api = vi.hoisted(() => ({ getProgressSummary: vi.fn(), getProgressMastery: vi.fn() }));
const studyProgress = vi.hoisted(() => ({ options: null as { enabled?: boolean } | null }));
const session = vi.hoisted(() => ({
  current: {
    status: "ready",
    ready: true,
    signedIn: true,
    userId: "u1" as string | null,
    groupId: "g1" as string | null,
  },
}));

vi.mock("@/lib/api", () => ({
  getProgressSummary: (...args: unknown[]) => api.getProgressSummary(...args),
  getProgressMastery: (...args: unknown[]) => api.getProgressMastery(...args),
}));

vi.mock("@/components/study/useStudySession", () => ({
  useStudySession: () => session.current,
}));

vi.mock("@/lib/study/study-data", () => ({
  useStudyProgress: (options: { enabled?: boolean } = {}) => {
    studyProgress.options = options;
    return {
      data: { overall_pct: 55, homework: { total: 4, done: 2 }, tests: { attempts: 3, finished: 1, avg_score: 4 } },
      loading: false,
      error: null,
      fetchedAt: new Date(2026, 11, 7, 10, 30).getTime(),
      refresh: () => {},
    };
  },
}));

import ProgressRoute, { metadata } from "@/app/progress/page";

const ok = (data: unknown) => ({ ok: true as const, data, requestId: "test" });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.removeItem("mb_session_seen");
  studyProgress.options = null;
  session.current = { status: "ready", ready: true, signedIn: true, userId: "u1", groupId: "g1" };
  api.getProgressSummary.mockResolvedValue(
    ok({
      subjects: [
        {
          subject_id: "s-1",
          name: "Гистология",
          slug: "histology",
          test_attempts: 2,
          test_accuracy: 72,
          trainer_answered: 0,
          trainer_accuracy: null,
          attendance: null,
          srs: null,
        },
        {
          subject_id: "s-2",
          name: "Физиология",
          slug: "physiology",
          test_attempts: 0,
          test_accuracy: null,
          trainer_answered: 1,
          trainer_accuracy: null,
          attendance: null,
          srs: null,
        },
      ],
      focus: [{ subject_id: "s-1", name: "Гистология", slug: "histology", accuracy: 72, source: "тестов" }],
      activity30: [],
      srs: { total: 0, due: 0 },
    }),
  );
  api.getProgressMastery.mockResolvedValue(
    ok({
      subject: { slug: "histology", name: "Гистология" },
      topics: [
        { topic_id: "t-1", title: "Эпителий", percent: 35 },
        { topic_id: "t-2", title: "Кровь", percent: 80 },
      ],
    }),
  );
});

describe("/progress: самостоятельная страница", () => {
  it("пока сессия грузится, h1 «Прогресс» уже на странице и он один", () => {
    session.current = { status: "loading", ready: false, signedIn: false, userId: null, groupId: null };
    render(<ProgressRoute />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Прогресс" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Проверяем сессию");
    expect(screen.getByRole("link", { name: /Учёба/ })).toHaveAttribute("href", "/study");
  });

  it("при маркере cookie-сессии запросы стартуют до /auth/me, экран ждёт сессию", async () => {
    window.localStorage.setItem("mb_session_seen", "1");
    session.current = { status: "loading", ready: false, signedIn: false, userId: null, groupId: null };
    render(<ProgressRoute />);

    expect(screen.getByRole("status")).toHaveTextContent("Проверяем сессию");
    await waitFor(() => expect(api.getProgressSummary).toHaveBeenCalled());
    expect(api.getProgressMastery).toHaveBeenCalled();
    expect(studyProgress.options?.enabled).toBe(true);
    window.localStorage.removeItem("mb_session_seen");
  });

  it("гостю шапка видна, но данные не запрашиваются", () => {
    session.current = { status: "ready", ready: false, signedIn: false, userId: null, groupId: null };
    render(<ProgressRoute />);

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Прогресс" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Прогресс считается по вашей сессии" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Войти" })).toHaveAttribute("href", "/login?next=%2Fprogress");
    expect(api.getProgressSummary).not.toHaveBeenCalled();
    expect(api.getProgressMastery).not.toHaveBeenCalled();
  });

  it("рендерится без редиректа и показывает предметы", async () => {
    render(<ProgressRoute />);

    expect(screen.getByRole("heading", { name: "Прогресс" })).toBeInTheDocument();
    expect((await screen.findAllByText("Гистология")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Физиология").length).toBeGreaterThan(0);
    expect(screen.getByText("По предметам")).toBeInTheDocument();
    // Ссылка назад — на «Учёбу», а не самопереадресация.
    expect(screen.getByRole("link", { name: /Учёба/ })).toHaveAttribute("href", "/study");
  });

  it("показывает прогресс симуляций (виджет переехал из удалённого ProgressSection)", async () => {
    render(<ProgressRoute />);
    await screen.findAllByText("Физиология");

    expect(screen.getByText("Симуляции")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Открыть симуляции" })).toHaveAttribute("href", "/labs/simulations");
  });

  it("не печатает «null%»: неизвестное значение — прочерк", async () => {
    render(<ProgressRoute />);
    await screen.findAllByText("Физиология");

    expect(document.body.textContent).not.toContain("null%");
    expect(document.body.textContent).not.toContain("NaN");
    // У физиологии точность неизвестна — рядом с ней прочерк.
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("показывает темы к подтягиванию по последнему прогону", async () => {
    render(<ProgressRoute />);
    expect(await screen.findByText("Темы, где проседает")).toBeInTheDocument();
    expect(screen.getByText("Эпителий")).toBeInTheDocument();
    expect(screen.getByTestId("progress-built")).toHaveTextContent("собрано в 10:30");
  });

  it("канонический URL страницы «Прогресс» — /progress (У-224)", () => {
    expect(metadata.alternates?.canonical).toBe("/progress");
  });

  it("радар ошибок: темы по числу неотработанных вопросов из очереди (У-801)", async () => {
    api.getProgressMastery.mockResolvedValueOnce(
      ok({
        subject: { slug: "histology", name: "Гистология" },
        topics: [
          { topic_id: "t-1", title: "Эпителий", percent: 35 },
          { topic_id: "t-2", title: "Кровь", percent: 80 },
        ],
        queue: [
          { question_id: "q-1", topic_id: "t-1", topic_title: "Эпителий", wrong: 1 },
          { question_id: "q-2", topic_id: "t-2", topic_title: "Кровь", wrong: 2 },
          { question_id: "q-3", topic_id: "t-2", topic_title: "Кровь", wrong: 1 },
        ],
      }),
    );
    render(<ProgressRoute />);
    expect(await screen.findByText("Радар ошибок")).toBeInTheDocument();
    const radar = screen.getByTestId("progress-radar");
    const items = within(radar).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain("Кровь");
    expect(items[0].textContent).toContain("2 вопроса");
    expect(items[1].textContent).toContain("Эпителий");
    const blood = within(radar).getByRole("link", { name: "Отработать: Кровь" });
    expect(blood).toHaveAttribute("href", "/subjects/histology?tab=tests&topic=t-2&start=1");
  });
});
