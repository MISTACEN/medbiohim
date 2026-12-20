import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * OS-STORAGE-SYNC (§20.2): индикатор синхронизации в шапке.
 * Проверяем шесть состояний по событиям online/offline/очередь и aria-label.
 */

const offline = vi.hoisted(() => ({
  online: true,
  pending: 0,
  flushing: false,
  lastResult: null as "ok" | "conflict" | "error" | null,
  listeners: new Set<() => void>(),
  flushCalls: 0,
}));

vi.mock("@/lib/offline/index", () => ({
  outboxAvailable: true,
  pendingWrites: async () => offline.pending,
  flushOutbox: async () => {
    offline.flushCalls += 1;
    return { sent: 0, dropped: 0, pending: offline.pending };
  },
  isFlushing: () => offline.flushing,
  lastSyncResult: () => offline.lastResult,
  subscribeOutbox: (listener: () => void) => {
    offline.listeners.add(listener);
    return () => {
      offline.listeners.delete(listener);
    };
  },
}));

import { SyncIndicator } from "@/components/layout/SyncIndicator";

function setOnline(value: boolean) {
  offline.online = value;
  Object.defineProperty(window.navigator, "onLine", {
    configurable: true,
    get: () => value,
  });
}

function indicator() {
  return screen.getByTestId("sync-indicator");
}

beforeEach(() => {
  offline.pending = 0;
  offline.flushing = false;
  offline.lastResult = null;
  offline.flushCalls = 0;
  offline.listeners.clear();
  setOnline(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SyncIndicator: шесть состояний по событиям", () => {
  it("synced: онлайн и очередь пуста", async () => {
    render(<SyncIndicator />);
    await waitFor(() =>
      expect(indicator()).toHaveAttribute("aria-label", "Синхронизация: Синхронизировано"),
    );
    expect(indicator()).toHaveAttribute("data-sync-state", "synced");
    expect(indicator().getAttribute("title")).toBe("Синхронизация: Синхронизировано");
    expect(screen.queryByTestId("sync-pending-count")).toBeNull();
  });

  it("saved_local: онлайн, но в очереди есть записи — счётчик «не отправлено: N»", async () => {
    offline.pending = 2;
    render(<SyncIndicator />);
    await waitFor(() =>
      expect(indicator()).toHaveAttribute(
        "aria-label",
        "Синхронизация: Сохранено на устройстве, не отправлено: 2",
      ),
    );
    expect(indicator()).toHaveAttribute("data-sync-state", "saved_local");
    expect(screen.getByTestId("sync-pending-count")).toHaveTextContent("2");
  });

  it("waiting_network: событие offline при непустой очереди", async () => {
    offline.pending = 3;
    render(<SyncIndicator />);
    await waitFor(() => expect(indicator()).toHaveAttribute("data-sync-state", "saved_local"));

    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event("offline"));
    });

    await waitFor(() =>
      expect(indicator()).toHaveAttribute(
        "aria-label",
        "Синхронизация: Ждёт подключения к сети, не отправлено: 3",
      ),
    );
    expect(indicator()).toHaveAttribute("data-sync-state", "waiting_network");
  });

  it("saved_local без сети и с пустой очередью: всё сохранено на устройстве", async () => {
    render(<SyncIndicator />);
    await waitFor(() => expect(indicator()).toHaveAttribute("data-sync-state", "synced"));

    act(() => {
      setOnline(false);
      window.dispatchEvent(new Event("offline"));
    });

    await waitFor(() =>
      expect(indicator()).toHaveAttribute(
        "aria-label",
        "Синхронизация: Сохранено на устройстве",
      ),
    );
  });

  it("sending: идёт отправка очереди", async () => {
    offline.pending = 1;
    offline.flushing = true;
    render(<SyncIndicator />);
    await waitFor(() => expect(indicator()).toHaveAttribute("data-sync-state", "sending"));
    expect(indicator()).toHaveAttribute(
      "aria-label",
      "Синхронизация: Отправляется…, не отправлено: 1",
    );
  });

  it("событие online запускает отправку очереди и приводит к synced", async () => {
    offline.pending = 2;
    render(<SyncIndicator />);
    await waitFor(() => expect(indicator()).toHaveAttribute("data-sync-state", "saved_local"));

    act(() => {
      offline.pending = 0;
      offline.lastResult = "ok";
      setOnline(true);
      window.dispatchEvent(new Event("online"));
    });

    await waitFor(() =>
      expect(indicator()).toHaveAttribute("data-sync-state", "synced"),
    );
    expect(offline.flushCalls).toBeGreaterThan(0);
  });

  it("error: сервер окончательно отклонил запись", async () => {
    offline.lastResult = "error";
    offline.pending = 0;
    render(<SyncIndicator />);
    await waitFor(() =>
      expect(indicator()).toHaveAttribute("aria-label", "Синхронизация: Ошибка синхронизации"),
    );
    expect(indicator()).toHaveAttribute("data-sync-state", "error");
  });

  it("conflict: сервер сообщил о конфликте версий", async () => {
    offline.lastResult = "conflict";
    render(<SyncIndicator />);
    await waitFor(() =>
      expect(indicator()).toHaveAttribute("aria-label", "Синхронизация: Конфликт версий"),
    );
    expect(indicator()).toHaveAttribute("data-sync-state", "conflict");
  });

  it("клик открывает панель «что не отправлено» и закрывается повторно", async () => {
    offline.pending = 4;
    render(<SyncIndicator />);
    await waitFor(() => expect(indicator()).toHaveAttribute("data-sync-state", "saved_local"));

    fireEvent.click(indicator());
    expect(await screen.findByRole("status")).toHaveTextContent("Не отправлено: 4");

    fireEvent.click(indicator());
    expect(screen.queryByRole("status")).toBeNull();
  });
});
