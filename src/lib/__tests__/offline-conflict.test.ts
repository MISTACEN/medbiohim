import { describe, expect, it } from "vitest";

import {
  CONFLICT_CHOICES,
  buildKeepBothRecord,
  buildKeepLocalRetry,
  collectionPath,
  conflictCurrentFrom,
  isConflictCode,
  serverBase,
} from "@/lib/offline/conflict";
import type { OutboxItem } from "@/lib/offline/queue";

/**
 * OS-STORAGE-SYNC-2 (OS-114): разрешение конфликта 409 VERSION_CONFLICT.
 * Правила чистые — проверяем, какую запись очередь отправит после выбора
 * пользователя: «сохранить локальную», «оставить серверную», «сохранить обе».
 */

const SERVER_STAMP = "2026-12-21T10:00:00.000Z";

function conflictedItem(overrides: Partial<OutboxItem> = {}): OutboxItem {
  return {
    id: 7,
    path: "/my-lectures/3f2c1a9e-6b1d-4c2a-9f00-123456789abc",
    method: "PATCH",
    body: JSON.stringify({
      title: "Моя правка",
      content: "локальный текст",
      base_updated_at: "2026-12-20T08:00:00.000Z",
      expected_version: 2,
      origin: "user",
      client_id: "11111111-1111-4111-8111-111111111111",
    }),
    created_at: "2026-12-20T09:00:00.000Z",
    attempts: 0,
    conflict: true,
    conflict_current: { id: "3f2c1a9e-6b1d-4c2a-9f00-123456789abc", updated_at: SERVER_STAMP, version_no: 3 },
    conflict_at: "2026-12-21T10:01:00.000Z",
    ...overrides,
  };
}

describe("isConflictCode: какой ответ сервера считать конфликтом", () => {
  it("узнаёт 409 VERSION_CONFLICT в любом регистре", () => {
    expect(isConflictCode("VERSION_CONFLICT")).toBe(true);
    expect(isConflictCode(" version_conflict ")).toBe(true);
    expect(isConflictCode("CONFLICT")).toBe(true);
    expect(isConflictCode("VERSION_MISMATCH")).toBe(true);
  });

  it("не путает с валидацией, сетью и окончательным отказом", () => {
    expect(isConflictCode("VALIDATION_ERROR")).toBe(false);
    expect(isConflictCode("UNAUTHORIZED")).toBe(false);
    expect(isConflictCode("NETWORK")).toBe(false);
    expect(isConflictCode("")).toBe(false);
    expect(isConflictCode(null)).toBe(false);
    expect(isConflictCode(undefined)).toBe(false);
  });
});

describe("conflictCurrentFrom: версия сервера из тела 409", () => {
  it("достаёт id, updated_at и номер версии из error.details.current", () => {
    expect(
      conflictCurrentFrom({ current: { id: "lec-1", updated_at: SERVER_STAMP, version_no: 4 } }),
    ).toEqual({ id: "lec-1", updated_at: SERVER_STAMP, version_no: 4 });
  });

  it("честно возвращает null, если сервер версию не прислал", () => {
    expect(conflictCurrentFrom(null)).toBeNull();
    expect(conflictCurrentFrom(undefined)).toBeNull();
    expect(conflictCurrentFrom({})).toBeNull();
    expect(conflictCurrentFrom({ current: null })).toBeNull();
    expect(conflictCurrentFrom({ current: {} })).toBeNull();
    expect(conflictCurrentFrom({ current: { version_no: "не число" } })).toBeNull();
  });

  it("строковый version_no приводит к числу", () => {
    expect(conflictCurrentFrom({ current: { version_no: "5" } })?.version_no).toBe(5);
  });
});

describe("serverBase: с какой версией продолжать", () => {
  it("updated_at важнее номера версии, номер — запасной вариант", () => {
    expect(serverBase({ updated_at: SERVER_STAMP, version_no: 3 })).toBe(SERVER_STAMP);
    expect(serverBase({ updated_at: null, version_no: 3 })).toBe(3);
    expect(serverBase(null)).toBeNull();
  });
});

describe("«сохранить локальную»: повтор с новой базой", () => {
  it("новый client_id, база = версия сервера, старые ожидания убраны", () => {
    const item = conflictedItem();
    const retry = buildKeepLocalRetry(item, item.conflict_current ?? null, Date.parse(SERVER_STAMP));

    const body = JSON.parse(retry.body);
    expect(body.client_id).not.toBe("11111111-1111-4111-8111-111111111111");
    expect(body.client_id).toMatch(/^[0-9a-f-]{8,}$/i);
    expect(body.base_updated_at).toBe(SERVER_STAMP);
    expect(body.expected_version).toBeUndefined();
    // Содержимое локальной версии не потеряно.
    expect(body.title).toBe("Моя правка");
    expect(body.content).toBe("локальный текст");
    expect(body.origin).toBe("user");
  });

  it("тот же путь, метод и место в очереди (id), но без признаков конфликта", () => {
    const item = conflictedItem();
    const retry = buildKeepLocalRetry(item, item.conflict_current ?? null, Date.parse(SERVER_STAMP));
    expect(retry.path).toBe(item.path);
    expect(retry.method).toBe("PATCH");
    expect(retry.id).toBe(7);
    expect(retry.conflict).toBeUndefined();
    expect(retry.conflict_current).toBeUndefined();
    expect(retry.conflict_at).toBeUndefined();
    expect(retry.attempts).toBe(0);
  });

  it("If-Match несёт новую версию сервера", () => {
    const item = conflictedItem();
    const retry = buildKeepLocalRetry(item, item.conflict_current ?? null);
    expect(retry.if_match).toBe(`W/"${SERVER_STAMP}"`);
  });

  it("если у сервера только номер версии — ожидание уходит в expected_version", () => {
    const retry = buildKeepLocalRetry(conflictedItem(), { id: "lec-1", version_no: 5 });
    const body = JSON.parse(retry.body);
    expect(body.expected_version).toBe(5);
    expect(body.base_updated_at).toBeUndefined();
    expect(retry.if_match).toBe('W/"5"');
  });

  it("если сервер версию не прислал — повтор без ожидания (If-Match пуст)", () => {
    const retry = buildKeepLocalRetry(conflictedItem(), null);
    const body = JSON.parse(retry.body);
    expect(body.base_updated_at).toBeUndefined();
    expect(body.expected_version).toBeUndefined();
    expect(retry.if_match).toBeUndefined();
    expect(body.title).toBe("Моя правка");
  });

  it("тело не JSON — запись не роняется, уходит пустой объект с новым client_id", () => {
    const retry = buildKeepLocalRetry(conflictedItem({ body: "не json" }), null);
    expect(JSON.parse(retry.body).client_id).toMatch(/^[0-9a-f-]{8,}$/i);
  });
});

describe("collectionPath: куда класть новую запись", () => {
  it("срезает id записи (uuid или число) и оставляет коллекцию", () => {
    expect(collectionPath("/my-lectures/3f2c1a9e-6b1d-4c2a-9f00-123456789abc")).toBe("/my-lectures");
    expect(collectionPath("/my-questions/42")).toBe("/my-questions");
  });

  it("путь коллекции и путь без id не меняет", () => {
    expect(collectionPath("/my-lectures")).toBe("/my-lectures");
    expect(collectionPath("/trainers/feed/answer")).toBe("/trainers/feed/answer");
    expect(collectionPath("/srs/review")).toBe("/srs/review");
  });

  it("сохраняет query-строку", () => {
    expect(collectionPath("/my-lectures/42?draft=1")).toBe("/my-lectures?draft=1");
  });
});

describe("«сохранить обе версии»: локальная становится новой записью", () => {
  it("POST в коллекцию без id и ожидания версии, с новым client_id", () => {
    const record = buildKeepBothRecord(conflictedItem(), Date.parse(SERVER_STAMP));
    const body = JSON.parse(record.body);

    expect(record.method).toBe("POST");
    expect(record.path).toBe("/my-lectures");
    expect(body.id).toBeUndefined();
    expect(body.base_updated_at).toBeUndefined();
    expect(body.expected_version).toBeUndefined();
    expect(body.client_id).not.toBe("11111111-1111-4111-8111-111111111111");
    // Локальный текст сохраняется целиком — сервер создаст вторую запись.
    expect(body.title).toBe("Моя правка");
    expect(body.content).toBe("локальный текст");
    expect(body.origin).toBe("user");
  });

  it("новая запись не наследует id и признаки конфликта старой", () => {
    const record = buildKeepBothRecord(conflictedItem(), Date.parse(SERVER_STAMP));
    expect(record.id).toBeUndefined();
    expect(record.conflict).toBeUndefined();
    expect(record.conflict_current).toBeUndefined();
    expect(record.created_at).toBe(new Date(Date.parse(SERVER_STAMP)).toISOString());
  });

  it("две новые записи из одного конфликта получают разные client_id", () => {
    const first = JSON.parse(buildKeepBothRecord(conflictedItem()).body).client_id;
    const second = JSON.parse(buildKeepBothRecord(conflictedItem()).body).client_id;
    expect(first).not.toBe(second);
  });

  it("в UI три выбора, включая «сохранить обе версии»", () => {
    expect(CONFLICT_CHOICES.map((choice) => choice.id)).toEqual(["keep_local", "keep_server", "keep_both"]);
    expect(CONFLICT_CHOICES.find((choice) => choice.id === "keep_both")?.label).toBe("Сохранить обе версии");
  });
});
