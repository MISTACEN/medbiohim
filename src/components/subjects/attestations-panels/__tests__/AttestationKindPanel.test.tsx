import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Панель «Контрольные / Зачёт»: тип фильтрует работы, пустое состояние честное,
 * ошибка API — по-русски. Сеть не нужна: `listAttestations` замокан.
 */

const mocks = vi.hoisted(() => ({
  listAttestations: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  listAttestations: mocks.listAttestations,
}));

import AttestationKindPanel from "../AttestationKindPanel";

const CONTROL = {
  slug: "kr-1",
  subject_slug: "physiology",
  subject_name: "Физиология",
  type: "control" as const,
  title: "Контрольная №1",
  description: "Возбудимые ткани",
  course_number: 2,
  semester: 3,
  pass_score: 70,
  is_published: true,
  available_from: null,
  available_to: null,
  stages_count: 2,
  items_count: 99,
  tests_count: 0,
  tasks_count: 0,
  stages: [
    { id: "s1", title: "Этап 1", items: [{ id: "i1", kind: "theory" as const, title: "Вопрос 1" }, { id: "i2", kind: "theory" as const, title: "Вопрос 2" }] },
    { id: "s2", title: "Этап 2", items: [{ id: "i3", kind: "task" as const, title: "Задача" }, { id: "i4", kind: "test" as const, title: "Тест" }, { id: "i5", kind: "theory" as const, title: "Вопрос 5" }] },
  ],
};

const CREDIT = {
  ...CONTROL,
  slug: "zachet",
  type: "credit" as const,
  title: "Зачёт по физиологии",
  stages: [],
  stages_count: 0,
  items_count: 12,
};

beforeEach(() => {
  mocks.listAttestations.mockReset();
  mocks.listAttestations.mockResolvedValue({ ok: true, data: { items: [CONTROL, CREDIT] } });
});

describe("AttestationKindPanel", () => {
  it("показывает только работы своего типа", async () => {
    render(<AttestationKindPanel subjectSlug="physiology" type="control" />);

    expect(await screen.findByText("Контрольная №1")).toBeInTheDocument();
    expect(screen.queryByText("Зачёт по физиологии")).not.toBeInTheDocument();
    expect(mocks.listAttestations).toHaveBeenCalledWith("physiology", "control");

    const card = screen.getByText("Контрольная №1").closest("a");
    expect(card).not.toBeNull();
    expect(card?.getAttribute("href")).toBe("/subjects/physiology/attestations/kr-1");
  });

  it("считает вопросы по этапам и показывает статус", async () => {
    render(<AttestationKindPanel subjectSlug="physiology" type="control" />);

    expect(await screen.findByText("2 этапа")).toBeInTheDocument();
    // Пять материалов в stages важнее счётчика сводки (99).
    expect(screen.getByText("5 вопросов")).toBeInTheDocument();
    expect(screen.getByText("Доступно")).toBeInTheDocument();
  });

  it("честно говорит, что контрольных ещё нет, и что делать", async () => {
    mocks.listAttestations.mockResolvedValue({ ok: true, data: { items: [] } });
    render(<AttestationKindPanel subjectSlug="physiology" type="control" />);

    expect(await screen.findByText("Контрольные работы ещё не опубликованы")).toBeInTheDocument();
    expect(screen.getByText(/повторите материалы лекций и вопросы к экзамену/i)).toBeInTheDocument();
  });

  it("для зачёта использует своё пустое состояние", async () => {
    mocks.listAttestations.mockResolvedValue({ ok: true, data: { items: [] } });
    render(<AttestationKindPanel subjectSlug="physiology" type="credit" />);

    expect(await screen.findByText("Зачёт ещё не опубликован")).toBeInTheDocument();
  });

  it("объясняет ошибку API по-русски и не показывает машинный текст", async () => {
    mocks.listAttestations.mockResolvedValue({ ok: false, error: { code: "NETWORK", message: "Network error" } });
    render(<AttestationKindPanel subjectSlug="physiology" type="control" />);

    expect(await screen.findByText(/Нет связи с сервером/)).toBeInTheDocument();
    expect(screen.queryByText(/Network error/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Повторить/ })).toBeInTheDocument();
  });

  it("скрывает недоступную работу за статусом «Скоро»", async () => {
    const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    mocks.listAttestations.mockResolvedValue({
      ok: true,
      data: { items: [{ ...CONTROL, available_from: future }] },
    });
    render(<AttestationKindPanel subjectSlug="physiology" type="control" />);

    expect(await screen.findByText("Скоро")).toBeInTheDocument();
    expect(screen.getByText("Контрольная №1").closest("a")).toBeNull();
    expect(screen.getByText("Откроется позже")).toBeInTheDocument();
  });
});
