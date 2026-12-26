import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Учебный план вернулся на экран: блок «Официальный учебный план» на /study#plan
 * получил список пунктов с фильтрами и отметкой «пройдено» (CurriculumPlanList
 * поверх CurriculumFilters/CurriculumItemCard/useCurriculumData).
 *
 * Проверки: список не грузится до раскрытия (лишние запросы /study не нужны),
 * поиск фильтрует пункты, «Отметить» пишет academic_state и обновляет карточку,
 * ошибка загрузки показывается текстом, а не пустым экраном.
 */

const api = vi.hoisted(() => ({
  getCurriculum: vi.fn(),
  getAcademicState: vi.fn(),
  saveAcademicState: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  getCurriculum: (...args: unknown[]) => api.getCurriculum(...args),
  getAcademicState: (...args: unknown[]) => api.getAcademicState(...args),
  saveAcademicState: (...args: unknown[]) => api.saveAcademicState(...args),
}));

import { CurriculumPlanList } from "@/components/curriculum/CurriculumPlanList";

const ok = (data: unknown) => ({ ok: true as const, data, requestId: "test" });

const ITEMS = [
  {
    id: "c-1",
    title: "Лекции по цитологии",
    item_type: "lecture",
    course_number: 1,
    semester: 1,
    is_required: true,
    metadata: { lecture_hours: 10, practice_hours: 4, total_hours: 14 },
    subjects: { name: "Гистология", slug: "histology" },
  },
  {
    id: "c-2",
    title: "Экзамен по физиологии",
    item_type: "exam",
    course_number: 2,
    semester: 3,
    is_required: true,
    metadata: {},
    subjects: [{ name: "Физиология", slug: "physiology" }],
  },
];

function openList() {
  render(<CurriculumPlanList />);
  fireEvent.click(screen.getByRole("button", { name: "Пункты плана и отметки о прохождении" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getCurriculum.mockResolvedValue(ok({ items: ITEMS }));
  api.getAcademicState.mockResolvedValue(ok({ states: [] }));
  api.saveAcademicState.mockResolvedValue(ok({}));
});

describe("CurriculumPlanList", () => {
  it("до нажатия кнопки запросов нет, после — показывает пункты и счётчики", async () => {
    render(<CurriculumPlanList />);
    expect(api.getCurriculum).not.toHaveBeenCalled();
    expect(api.getAcademicState).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Пункты плана и отметки о прохождении" }));

    expect(await screen.findByText("Лекции по цитологии")).toBeInTheDocument();
    expect(screen.getByText("Экзамен по физиологии")).toBeInTheDocument();
    expect(api.getCurriculum).toHaveBeenCalledTimes(1);
    expect(api.getAcademicState).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("curriculum-plan-totals")).toHaveTextContent("Пройдено 0 из 2 · осталось 2");
    expect(screen.getByPlaceholderText("Поиск по названию")).toBeInTheDocument();
    expect(screen.getByText(/Часы: лекц\. 10 · практ\. 4 · всего 14/)).toBeInTheDocument();
  });

  it("поиск фильтрует пункты по названию", async () => {
    openList();
    await screen.findByText("Лекции по цитологии");

    fireEvent.change(screen.getByPlaceholderText("Поиск по названию"), { target: { value: "физиолог" } });

    expect(screen.queryByText("Лекции по цитологии")).not.toBeInTheDocument();
    expect(screen.getByText("Экзамен по физиологии")).toBeInTheDocument();
    expect(screen.getByText(/показано 1/)).toBeInTheDocument();
  });

  it("«Отметить» сохраняет academic_state и карточка становится «Готово»", async () => {
    api.getAcademicState
      .mockResolvedValueOnce(ok({ states: [] }))
      .mockResolvedValueOnce(
        ok({
          states: [
            {
              target_type: "curriculum_item",
              target_id: "c-1",
              learning_status: "completed",
              academic_status: "passed",
            },
          ],
        }),
      );
    openList();
    await screen.findByText("Лекции по цитологии");

    const markButtons = screen.getAllByRole("button", { name: "Отметить" });
    expect(markButtons).toHaveLength(2);
    fireEvent.click(markButtons[0]);

    await waitFor(() =>
      expect(api.saveAcademicState).toHaveBeenCalledWith(
        expect.objectContaining({
          target_type: "curriculum_item",
          target_id: "c-1",
          learning_status: "completed",
        }),
      ),
    );
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Готово" })).toHaveLength(1));
    expect(screen.getByTestId("curriculum-plan-totals")).toHaveTextContent("Пройдено 1 из 2 · осталось 1");
  });

  it("ошибка загрузки плана показывается текстом, а не пустым списком", async () => {
    api.getCurriculum.mockResolvedValue({ ok: false, error: { code: "SERVER_ERROR", message: "boom" } });
    openList();

    expect(await screen.findByRole("alert")).toHaveTextContent(/Не удалось/);
  });
});
