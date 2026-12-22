import { describe, expect, it } from "vitest";

import {
  SYNC_STATES,
  SYNC_STATE_LABELS,
  deriveSyncState,
  syncAriaLabel,
} from "@/lib/offline/status";

/**
 * OS-STORAGE-SYNC (§20.2): шесть состояний индикатора синхронизации.
 * Правило чистое — проверяем таблицей вход → состояние.
 */
describe("deriveSyncState: шесть состояний синхронизации", () => {
  it("synced: сеть есть, очередь пуста", () => {
    expect(deriveSyncState({ online: true, pending: 0 })).toBe("synced");
    expect(deriveSyncState({ online: true, pending: 0, lastSend: "ok" })).toBe("synced");
  });

  it("saved_local: сеть есть, но записи ещё не отправлены", () => {
    expect(deriveSyncState({ online: true, pending: 2 })).toBe("saved_local");
  });

  it("saved_local: сети нет, очередь пуста — всё уже на устройстве", () => {
    expect(deriveSyncState({ online: false, pending: 0 })).toBe("saved_local");
  });

  it("sending: идёт отправка очереди", () => {
    expect(deriveSyncState({ online: true, pending: 2, sending: true })).toBe("sending");
  });

  it("waiting_network: сети нет и в очереди есть записи", () => {
    expect(deriveSyncState({ online: false, pending: 3 })).toBe("waiting_network");
  });

  it("error: последняя отправка получила окончательный отказ сервера", () => {
    expect(deriveSyncState({ online: true, pending: 0, lastSend: "error" })).toBe("error");
    // Отказ важнее «идёт отправка»: не маскируем проблему.
    expect(deriveSyncState({ online: true, pending: 1, sending: true, lastSend: "error" })).toBe("error");
  });

  it("conflict: сервер сообщил о конфликте версий", () => {
    expect(deriveSyncState({ online: true, pending: 1, lastSend: "conflict" })).toBe("conflict");
    // Неразрешённый конфликт важнее «идёт отправка»: запись ждёт решения, а не повтора.
    expect(deriveSyncState({ online: true, pending: 2, sending: true, lastSend: "conflict" })).toBe(
      "conflict",
    );
    // Без сети конфликт всё равно честнее показать, чем «ждёт подключения».
    expect(deriveSyncState({ online: false, pending: 2, lastSend: "conflict" })).toBe("conflict");
    expect(SYNC_STATE_LABELS.conflict).toBe("Конфликт версий");
  });

  it("все шесть состояний достижимы и подписаны по-русски", () => {
    expect([...SYNC_STATES]).toHaveLength(6);
    expect(new Set(SYNC_STATES).size).toBe(6);
    for (const state of SYNC_STATES) {
      expect(SYNC_STATE_LABELS[state].length).toBeGreaterThan(0);
    }
    const reachable = [
      deriveSyncState({ online: true, pending: 0 }),
      deriveSyncState({ online: true, pending: 1 }),
      deriveSyncState({ online: true, pending: 1, sending: true }),
      deriveSyncState({ online: false, pending: 1 }),
      deriveSyncState({ online: true, pending: 0, lastSend: "conflict" }),
      deriveSyncState({ online: true, pending: 0, lastSend: "error" }),
    ];
    expect(new Set(reachable)).toEqual(new Set(SYNC_STATES));
  });
});

describe("syncAriaLabel", () => {
  it("подпись содержит состояние и счётчик «не отправлено: N»", () => {
    expect(syncAriaLabel("waiting_network", 2)).toBe(
      "Синхронизация: Ждёт подключения к сети, не отправлено: 2",
    );
    expect(syncAriaLabel("synced", 0)).toBe("Синхронизация: Синхронизировано");
  });
});
