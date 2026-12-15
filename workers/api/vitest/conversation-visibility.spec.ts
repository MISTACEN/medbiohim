import { describe, expect, it } from "vitest";

/**
 * Список чатов тьютора: пустые беседы не должны засорять историю.
 *
 * «Новый чат» без сообщений — это открытый и брошенный чат. Оставляем только
 * свежий (первый час): человек мог открыть его и печатать первое сообщение.
 * Счётчики приходят отдельным запросом, поэтому тест задаёт их явно.
 */
import { visibleConversations } from "../src/lib/conversation-list";

const now = Date.parse("2026-12-15T12:00:00Z");
const at = (minutesAgo: number) => new Date(now - minutesAgo * 60000).toISOString();
const counts = (pairs: Array<[string, number]>) => new Map<string, number>(pairs);

describe("видимость чатов в истории", () => {
  it("чат с сообщениями виден всегда", () => {
    const rows = [{ id: "a", updated_at: at(60 * 24 * 30) }];
    expect(visibleConversations(rows, counts([["a", 2]]), now).length).toBe(1);
  });

  it("старый пустой чат скрыт", () => {
    const rows = [{ id: "a", updated_at: at(60 * 24) }];
    expect(visibleConversations(rows, counts([]), now).length).toBe(0);
  });

  it("свежий пустой чат показывается", () => {
    const rows = [{ id: "a", updated_at: at(5) }];
    expect(visibleConversations(rows, counts([]), now).length).toBe(1);
  });

  it("граница часа: 59 минут видно, 61 минута скрыта", () => {
    expect(visibleConversations([{ id: "a", updated_at: at(59) }], counts([]), now).length).toBe(1);
    expect(visibleConversations([{ id: "a", updated_at: at(61) }], counts([]), now).length).toBe(0);
  });

  it("счётчик относится к своему чату, а не к соседнему", () => {
    const rows = [{ id: "a", updated_at: at(60 * 24) }, { id: "b", updated_at: at(60 * 24) }];
    const shown = visibleConversations(rows, counts([["b", 3]]), now);
    expect(shown.map((row) => row.id)).toEqual(["b"]);
  });

  it("пустой список и мусор не ломают фильтр", () => {
    expect(visibleConversations([], counts([]), now)).toEqual([]);
    expect(visibleConversations([{ id: null, updated_at: null }], counts([]), now)).toEqual([]);
  });
});
