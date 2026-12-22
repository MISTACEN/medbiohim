import { describe, expect, it } from "vitest";

import {
  OUTBOX_LIMIT,
  createOutbox,
  newClientId,
  type OutboxItem,
  type OutboxStore,
} from "@/lib/offline/queue";

function memoryStore(): OutboxStore & { items: OutboxItem[] } {
  let nextId = 1;
  const items: OutboxItem[] = [];
  return {
    items,
    async add(item) {
      const id = nextId++;
      items.push({ ...item, id });
      return id;
    },
    async all() {
      return [...items];
    },
    async remove(id) {
      const index = items.findIndex((item) => item.id === id);
      if (index >= 0) items.splice(index, 1);
    },
    async update(item) {
      const index = items.findIndex((row) => row.id === item.id);
      if (index >= 0) items[index] = { ...item };
    },
  };
}

describe("офлайн-очередь", () => {
  it("помечает запись origin=user и даёт client_id", async () => {
    const outbox = createOutbox(memoryStore());
    const item = await outbox.enqueue("/trainers/feed/answer", { card_id: "card-1", option_id: "a" });

    const body = JSON.parse(item.body);
    expect(body.origin).toBe("user");
    expect(body.card_id).toBe("card-1");
    expect(body.client_id).toMatch(/^[0-9a-f-]{8,}$/i);
    expect(newClientId()).not.toBe(newClientId());
  });

  it("не перезаписывает client_id, если он уже передан", async () => {
    const outbox = createOutbox(memoryStore());
    const item = await outbox.enqueue("/x", { client_id: "cid-42" });
    expect(JSON.parse(item.body).client_id).toBe("cid-42");
  });

  it("отправляет по порядку и очищает успешные", async () => {
    const store = memoryStore();
    const outbox = createOutbox(store);
    await outbox.enqueue("/a", { n: 1 });
    await outbox.enqueue("/b", { n: 2 });

    const order: string[] = [];
    const report = await outbox.flush(async (item) => {
      order.push(item.path);
      return { ok: true };
    });

    expect(order).toEqual(["/a", "/b"]);
    expect(report).toEqual({ sent: 2, dropped: 0, pending: 0, conflicts: 0 });
    expect(store.items).toHaveLength(0);
  });

  it("при сетевой ошибке останавливается и сохраняет остаток", async () => {
    const store = memoryStore();
    const outbox = createOutbox(store);
    await outbox.enqueue("/a", { n: 1 });
    await outbox.enqueue("/b", { n: 2 });

    const tried: string[] = [];
    const report = await outbox.flush(async (item) => {
      tried.push(item.path);
      return { ok: false, retryable: true };
    });

    expect(tried).toEqual(["/a"]);
    expect(report).toEqual({ sent: 0, dropped: 0, pending: 2, conflicts: 0 });
  });

  it("окончательный отказ сервера снимает запись, а не копит её", async () => {
    const store = memoryStore();
    const outbox = createOutbox(store);
    await outbox.enqueue("/bad", {});
    await outbox.enqueue("/good", {});

    const report = await outbox.flush(async (item) =>
      item.path === "/bad" ? { ok: false, retryable: false } : { ok: true },
    );

    expect(report).toEqual({ sent: 1, dropped: 1, pending: 0, conflicts: 0 });
    expect(store.items).toHaveLength(0);
  });

  it("409 оставляет запись в очереди, помечает конфликт и не блокирует остальные", async () => {
    const store = memoryStore();
    const outbox = createOutbox(store);
    await outbox.enqueue("/my-lectures/lec-1", { title: "моя" }, "PATCH");
    await outbox.enqueue("/srs/review", { card_id: "card-1", rating: 3 });

    const current = { id: "lec-1", updated_at: "2026-12-21T10:00:00.000Z", version_no: 4 };
    const order: string[] = [];
    const report = await outbox.flush(async (item) => {
      order.push(item.path);
      if (item.path === "/my-lectures/lec-1") {
        return { ok: false, retryable: false, conflict: true, current };
      }
      return { ok: true };
    });

    // Порядок сохранён, а вторая запись ушла — конфликт не останавливает очередь.
    expect(order).toEqual(["/my-lectures/lec-1", "/srs/review"]);
    expect(report).toEqual({ sent: 1, dropped: 0, pending: 1, conflicts: 1 });
    expect(store.items).toHaveLength(1);

    const [kept] = store.items;
    expect(kept.path).toBe("/my-lectures/lec-1");
    expect(kept.conflict).toBe(true);
    expect(kept.conflict_current).toEqual(current);
    expect(typeof kept.conflict_at).toBe("string");
    // Тело записи не потеряно: локальная версия лежит в очереди как была.
    expect(JSON.parse(kept.body).title).toBe("моя");
    expect(await outbox.conflicts()).toHaveLength(1);
  });

  it("запись с конфликтом не повторяется сама, пока пользователь не решил", async () => {
    const store = memoryStore();
    const outbox = createOutbox(store);
    const pendingItem = await outbox.enqueue("/my-lectures/lec-1", { title: "моя" }, "PATCH");

    let calls = 0;
    const conflict = async () => {
      calls += 1;
      return { ok: false as const, retryable: false, conflict: true, current: null };
    };
    await outbox.flush(conflict);
    expect(calls).toBe(1);

    // Повторная отправка очереди: конфликтная запись пропущена, а не отправлена снова.
    const report = await outbox.flush(conflict);
    expect(calls).toBe(1);
    expect(report).toEqual({ sent: 0, dropped: 0, pending: 1, conflicts: 1 });
    expect(store.items[0].id).toBe(pendingItem.id);
    expect(store.items[0].conflict).toBe(true);
  });

  it("сетевая ошибка после конфликта останавливает только остаток", async () => {
    const store = memoryStore();
    const outbox = createOutbox(store);
    await outbox.enqueue("/edit/1", {}, "PATCH");
    await outbox.enqueue("/a", {});
    await outbox.enqueue("/b", {});

    const tried: string[] = [];
    const report = await outbox.flush(async (item) => {
      tried.push(item.path);
      if (item.path === "/edit/1") return { ok: false, retryable: false, conflict: true, current: null };
      if (item.path === "/a") return { ok: false, retryable: true };
      return { ok: true };
    });

    expect(tried).toEqual(["/edit/1", "/a"]);
    expect(report).toEqual({ sent: 0, dropped: 0, pending: 3, conflicts: 1 });
  });

  it("discard снимает запись, replace сохраняет её место и id", async () => {
    const store = memoryStore();
    const outbox = createOutbox(store);
    await outbox.enqueue("/a", {});
    const second = await outbox.enqueue("/edit/1", { title: "моя" }, "PATCH");
    await outbox.enqueue("/c", {});
    await outbox.flush(async (item) =>
      item.path === "/edit/1" ? { ok: false, retryable: false, conflict: true, current: null } : { ok: true },
    );

    const [conflict] = await outbox.conflicts();
    await outbox.replace({ ...conflict, conflict: undefined, body: conflict.body });
    const replaced = await outbox.get(second.id as number);
    expect(replaced?.id).toBe(second.id);
    expect(replaced?.conflict).toBeUndefined();

    const dropped = await outbox.discard(second.id as number);
    expect(dropped?.path).toBe("/edit/1");
    expect(await outbox.get(second.id as number)).toBeNull();
    expect(await outbox.discard(999)).toBeNull();
  });

  it("не растёт бесконечно: старые записи вытесняются", async () => {
    const store = memoryStore();
    const outbox = createOutbox(store);
    for (let index = 0; index < OUTBOX_LIMIT + 5; index += 1) {
      await outbox.enqueue(`/item-${index}`, { index });
    }
    expect(store.items).toHaveLength(OUTBOX_LIMIT);
    expect(JSON.parse(store.items[0].body).index).toBe(5);
  });

  it("pending считает текущее содержимое очереди", async () => {
    const outbox = createOutbox(memoryStore());
    expect(await outbox.pending()).toBe(0);
    await outbox.enqueue("/a", {});
    expect(await outbox.pending()).toBe(1);
  });
});
