import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MnemonicQueue, type MnemonicQueueItem } from "../MnemonicQueue";
// Серверная модель обязана совпадать с клиентским зеркалом: правила публикации
// («только approved + teacher/admin») не должны расходиться между панелью и API.
import {
  MNEMONIC_REVIEWER_ROLES,
  mnemonicStatusLabel,
} from "../../../../workers/api/src/lib/mnemonic-review";

const ITEM: MnemonicQueueItem = {
  id: "mn-1",
  text: "«Надпочечник — три звезды над почкой»: клубочек, пучок, сетчатая зона",
  question: "Какие зоны есть в коре надпочечника?",
  status: "pending",
  source: "gemini",
};

function renderQueue(roles: readonly string[], items: MnemonicQueueItem[] = [ITEM]) {
  const onApprove = vi.fn();
  const onReject = vi.fn();
  render(<MnemonicQueue items={items} roles={roles} onApprove={onApprove} onReject={onReject} />);
  return { onApprove, onReject };
}

describe("MnemonicQueue (У-788)", () => {
  it("teacher видит кнопки «Одобрить»/«Отклонить», решение доходит в колбэк", async () => {
    const { onApprove, onReject } = renderQueue(["teacher"]);
    fireEvent.click(await screen.findByRole("button", { name: "Одобрить" }));
    // Публикация — необратимое действие: подтверждение обязательно.
    fireEvent.click(screen.getByRole("button", { name: "Подтвердить публикацию" }));
    await waitFor(() => expect(onApprove).toHaveBeenCalledTimes(1));
    expect(onApprove).toHaveBeenCalledWith(ITEM);

    fireEvent.click(screen.getByRole("button", { name: "Отклонить" }));
    await waitFor(() => expect(onReject).toHaveBeenCalledTimes(1));
  });

  it("admin решает так же свободно, как teacher", async () => {
    const { onApprove } = renderQueue(["admin"]);
    fireEvent.click(await screen.findByRole("button", { name: "Одобрить" }));
    fireEvent.click(screen.getByRole("button", { name: "Подтвердить публикацию" }));
    await waitFor(() => expect(onApprove).toHaveBeenCalledTimes(1));
  });

  it("student и moderator кнопок решения не получают", async () => {
    renderQueue(["student"], [ITEM]);
    await screen.findByText(ITEM.text);
    expect(screen.queryByRole("button", { name: "Одобрить" })).toBeNull();
  });

  it("для student вместо кнопок — пояснение, что решает преподаватель", async () => {
    renderQueue(["student"], [ITEM]);
    await screen.findByText(ITEM.text);
    expect(screen.queryByRole("button", { name: "Одобрить" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Отклонить" })).toBeNull();
    expect(screen.getByText("Решение принимает преподаватель или администратор.")).toBeInTheDocument();
  });

  it("для moderator то же ограничение, что и для student", async () => {
    renderQueue(["moderator"], [ITEM]);
    await screen.findByText(ITEM.text);
    expect(screen.queryByRole("button", { name: "Одобрить" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Отклонить" })).toBeNull();
  });

  it("пустая очередь показывает заглушку без кнопок", async () => {
    renderQueue(["teacher"], []);
    expect(await screen.findByText(/Очередь пуста/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Одобрить" })).toBeNull();
  });

  it("ошибка загрузки показывается через role=alert", () => {
    render(<MnemonicQueue items={[]} roles={["teacher"]} error="Очередь недоступна" />);
    expect(screen.getByRole("alert")).toHaveTextContent("Очередь недоступна");
  });

  it("серверная и клиентская модели публикаций совпадают", () => {
    expect([...MNEMONIC_REVIEWER_ROLES].sort()).toEqual(["admin", "teacher"]);
    expect(mnemonicStatusLabel("pending")).toBe("На проверке");
  });
});
