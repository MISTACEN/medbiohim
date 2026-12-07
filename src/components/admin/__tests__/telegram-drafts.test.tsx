/**
 * Ф6-05: «Черновики из бота» — что понял бот, чего не хватает,
 * кнопки Подтвердить/Отклонить.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TelegramDrafts } from "@/components/admin/panels/TelegramDrafts";
import type { TelegramDraftRow } from "@/components/admin/panels/model";

const PENDING: TelegramDraftRow = {
  id: "d1",
  group_id: "g1",
  groups: { name: "Гистология · 2 курс", code: "ИСТ-201" },
  status: "pending",
  title: "Конспект по углеводному обмену",
  subject_name: "Биохимия",
  due_at: "2026-12-10T12:00:00+10:00",
  tasks: ["Конспект", "Задачи 1–5"],
  confidence: 0.88,
  missing: ["subject", "due"],
  description: "Написать конспект к пятнице.",
};

describe("Черновики из бота (Ф6-05)", () => {
  it("показывает заголовок, что понял бот и чего не хватает", () => {
    render(<TelegramDrafts
      drafts={[PENDING]}
      confirming={null}
      rejecting={null}
      busy={false}
      onConfirm={() => {}}
      onReject={() => {}}
    />);

    expect(screen.getByText("Черновики из бота · 1 ожидают")).toBeInTheDocument();
    expect(screen.getByText("Конспект по углеводному обмену")).toBeInTheDocument();
    expect(screen.getByText("Предмет: Биохимия")).toBeInTheDocument();
    expect(screen.getByText("Пунктов: 2")).toBeInTheDocument();
    expect(screen.getByText("Не хватает: предмет, срок")).toBeInTheDocument();
  });

  it("полному разбору не мешает «Бот понял всё»", () => {
    render(<TelegramDrafts
      drafts={[{ ...PENDING, missing: [] }]}
      confirming={null}
      rejecting={null}
      busy={false}
      onConfirm={() => {}}
      onReject={() => {}}
    />);
    expect(screen.getByText("Бот понял всё")).toBeInTheDocument();
  });

  it("для ожидающего черновика есть Подтвердить/Отклонить, они вызывают колбэки", () => {
    const onConfirm = vi.fn();
    const onReject = vi.fn();
    render(<TelegramDrafts
      drafts={[PENDING]}
      confirming={null}
      rejecting={null}
      busy={false}
      onConfirm={onConfirm}
      onReject={onReject}
    />);

    fireEvent.click(screen.getByRole("button", { name: /Подтвердить/ }));
    fireEvent.click(screen.getByRole("button", { name: /Отклонить/ }));
    expect(onConfirm).toHaveBeenCalledWith(PENDING);
    expect(onReject).toHaveBeenCalledWith(PENDING);
  });

  it("подтверждённый черновик показывает статус и не даёт кнопок", () => {
    render(<TelegramDrafts
      drafts={[{ ...PENDING, status: "confirmed", homework_id: "hw-123" }]}
      confirming={null}
      rejecting={null}
      busy={false}
      onConfirm={() => {}}
      onReject={() => {}}
    />);
    expect(screen.getByText("Подтверждено")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Подтвердить/ })).not.toBeInTheDocument();
  });
});
