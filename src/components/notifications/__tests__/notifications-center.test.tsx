import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const auth = { user: { id: "u-1", name: "Студент" } as any, loading: false };
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => auth }));

const listMyNotifications = vi.fn();
const markNotificationsRead = vi.fn();
vi.mock("@/lib/api/notifications", () => ({
  listMyNotifications: (...a: unknown[]) => listMyNotifications(...a),
  markNotificationsRead: (...a: unknown[]) => markNotificationsRead(...a),
}));

import { NotificationsCenter } from "@/components/notifications/NotificationsCenter";

const items = [
  { id: "n-1", kind: "group", title: "Новое задание в группе", body: "Срок до пятницы", href: "/homework", read_at: null, created_at: "2026-12-16T05:00:00.000Z" },
  { id: "n-2", kind: "workshop", title: "Карточка одобрена", body: null, href: null, read_at: "2026-12-15T05:00:00.000Z", created_at: "2026-12-15T05:00:00.000Z" },
];

describe("NotificationsCenter — личный центр уведомлений", () => {
  beforeEach(() => {
    listMyNotifications.mockReset();
    markNotificationsRead.mockReset();
    markNotificationsRead.mockResolvedValue({ ok: true });
  });

  it("показывает список, серверный счётчик и ссылку на объект", async () => {
    listMyNotifications.mockResolvedValue({ ok: true, data: { items, unread: 3 } });
    render(<NotificationsCenter />);
    expect((await screen.findByTestId("notifications-unread")).textContent).toContain("Непрочитанных: 3");
    expect(screen.getByText("Новое задание в группе")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Открыть/ }).getAttribute("href")).toBe("/homework");
    expect(screen.getByText("новое")).toBeInTheDocument();
  });

  it("отметка одного уменьшает счётчик и убирает «новое» у него", async () => {
    listMyNotifications.mockResolvedValue({ ok: true, data: { items, unread: 1 } });
    render(<NotificationsCenter />);
    fireEvent.click(await screen.findByRole("button", { name: "Отметить прочитанным" }));
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith("n-1"));
    expect((screen.getByTestId("notifications-unread")).textContent).toContain("Непрочитанных: 0");
    expect(screen.queryByText("новое")).toBeNull();
  });

  it("«Прочитать все» вызывает ручку без id и обнуляет счётчик", async () => {
    listMyNotifications.mockResolvedValue({ ok: true, data: { items, unread: 1 } });
    render(<NotificationsCenter />);
    fireEvent.click(await screen.findByRole("button", { name: /Прочитать все/ }));
    await waitFor(() => expect(markNotificationsRead).toHaveBeenCalledWith());
    expect((screen.getByTestId("notifications-unread")).textContent).toContain("Непрочитанных: 0");
  });

  it("пустой список — честное сообщение", async () => {
    listMyNotifications.mockResolvedValue({ ok: true, data: { items: [], unread: 0 } });
    render(<NotificationsCenter />);
    expect(await screen.findByText(/Уведомлений пока нет/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Прочитать все/ })).toBeNull();
  });

  it("без входа список не запрашивается", async () => {
    const saved = auth.user;
    auth.user = null as any;
    try {
      render(<NotificationsCenter />);
      expect(await screen.findByText(/Уведомления личные/)).toBeInTheDocument();
      expect(listMyNotifications).not.toHaveBeenCalled();
    } finally {
      auth.user = saved;
    }
  });
});
