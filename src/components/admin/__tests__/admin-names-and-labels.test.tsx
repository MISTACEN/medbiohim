/**
 * B-042/B-217/B-218: у иконочных кнопок админки есть имя с объектом, а у полей
 * формы ДЗ — настоящие подписи. Тест держит выборки по aria-label: они не
 * возвращают null и не дают двух одинаковых имён на разные строки.
 */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  api: vi.fn(),
  adminListHomeworks: vi.fn(),
  adminCreateHomework: vi.fn(),
  adminDeleteHomework: vi.fn(),
  adminListCommunity: vi.fn(),
  adminUpdateCommunity: vi.fn(),
  adminDeleteCommunity: vi.fn(),
  listGroups: vi.fn(),
  listSubjects: vi.fn(),
}));

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: apiMock.api,
    adminListHomeworks: apiMock.adminListHomeworks,
    adminCreateHomework: apiMock.adminCreateHomework,
    adminDeleteHomework: apiMock.adminDeleteHomework,
    adminListCommunity: apiMock.adminListCommunity,
    adminUpdateCommunity: apiMock.adminUpdateCommunity,
    adminDeleteCommunity: apiMock.adminDeleteCommunity,
    listGroups: apiMock.listGroups,
    listSubjects: apiMock.listSubjects,
  };
});

import { AdminMissingTools } from "@/components/admin/AdminMissingTools";
import { DiagnosticumSetsAdmin } from "@/components/admin/DiagnosticumSetsAdmin";

const SETS = {
  ok: true,
  data: {
    items: [
      {
        id: "first",
        title: "Первая диагностика",
        items: [
          { exam: "1", key: "nerve-myelin" },
          { exam: "2", key: "blood-smear" },
        ],
      },
    ],
  },
};

beforeEach(() => {
  apiMock.api.mockReset().mockResolvedValue(SETS);
  apiMock.adminListHomeworks.mockReset().mockResolvedValue({ ok: true, data: { items: [] } });
  apiMock.adminListCommunity.mockReset().mockResolvedValue({ ok: true, data: { items: [] } });
  apiMock.listGroups.mockReset().mockResolvedValue({ ok: true, data: { items: [] } });
  apiMock.listSubjects.mockReset().mockResolvedValue({ ok: true, data: { items: [] } });
  apiMock.adminCreateHomework.mockReset().mockResolvedValue({ ok: true, data: {} });
  apiMock.adminDeleteHomework.mockReset().mockResolvedValue({ ok: true, data: {} });
});

describe("админка: имена строк и подписи полей (B-042, B-217, B-218)", () => {
  it("стрелки набора называют позицию, а удаление — её ключ", async () => {
    render(<DiagnosticumSetsAdmin />);

    expect(await screen.findByLabelText("Переместить позицию 1 ниже")).toBeInTheDocument();
    expect(screen.getByLabelText("Переместить позицию 2 выше")).toBeInTheDocument();
    expect(screen.getByLabelText("Удалить позицию 2 — blood-smear")).toBeInTheDocument();

    const rowButtons = screen.getAllByRole("button", { name: /^(Переместить позицию|Удалить позицию)/ });
    const names = rowButtons.map((button) => button.getAttribute("aria-label"));
    expect(new Set(names).size).toBe(names.length);
    expect(screen.queryByRole("button", { name: "↑" })).toBeNull();
  });

  it("у формы ДЗ подписаны название, срок, предмет, группа и описание", async () => {
    render(<AdminMissingTools />);

    expect(await screen.findByLabelText("Название домашнего задания")).toBeInTheDocument();
    expect(screen.getByLabelText("Срок сдачи")).toBeInTheDocument();
    expect(screen.getByLabelText("Предмет")).toBeInTheDocument();
    expect(screen.getByLabelText("Группа")).toBeInTheDocument();
    expect(screen.getByLabelText("Условие и описание задания")).toBeInTheDocument();
  });

  it("«Удалить» в строке ДЗ называет задание, а не повторяется", async () => {
    apiMock.adminListHomeworks.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: "hw-1", title: "Кровь: морфология клеток" },
          { id: "hw-2", title: "Эпителии: классификация" },
        ],
      },
    });
    render(<AdminMissingTools />);

    expect(await screen.findByRole("button", { name: "Удалить задание «Кровь: морфология клеток»" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Удалить задание «Эпителии: классификация»" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Удалить" })).toBeNull();
  });
});
