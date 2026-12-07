/**
 * Ф6-05: страница /admin/telegram по-прежнему рендерит панель «Telegram → задания»
 * с блоком «Черновики из бота». Проверяем только композицию, сам панели — в
 * telegram-drafts.test.tsx и остальных тестах компонентов admin.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/admin/panels/TelegramPanel", () => ({
  TelegramPanel: () => <div data-testid="telegram-panel" />,
}));

import AdminTelegramPage from "@/app/admin/telegram/page";

describe("/admin/telegram", () => {
  it("собирает страницу из TelegramPanel (чат, черновики, сообщения)", async () => {
    render(<AdminTelegramPage />);
    expect(await screen.findByTestId("telegram-panel")).toBeInTheDocument();
  });
});
