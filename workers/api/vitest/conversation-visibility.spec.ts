import { describe, expect, it } from "vitest";

/**
 * Список чатов тьютора: пустые беседы не должны засорять историю.
 *
 * «Новый чат» без сообщений — это открытый и брошенный чат. Оставляем только
 * свежий (первый час): человек мог открыть его и печатать первое сообщение.
 */
import { visibleConversations } from "../src/routes/ai/conversations";

const now = Date.parse("2026-12-15T12:00:00Z");
const at = (minutesAgo: number) => new Date(now - minutesAgo * 60000).toISOString();
const withMsgs = (minutesAgo: number, count: number) => ({ updated_at: at(minutesAgo), messages: [{ count }] });

describe("видимость чатов в истории", () => {
  it("чат с сообщениями виден всегда", () => {
    expect(visibleConversations([withMsgs(60 * 24 * 30, 2)], now).length).toBe(1);
  });

  it("старый пустой чат скрыт", () => {
    expect(visibleConversations([withMsgs(60 * 24, 0)], now).length).toBe(0);
  });

  it("свежий пустой чат показывается", () => {
    expect(visibleConversations([withMsgs(5, 0)], now).length).toBe(1);
  });

  it("граница часа: 59 минут видно, 61 минута скрыта", () => {
    expect(visibleConversations([withMsgs(59, 0)], now).length).toBe(1);
    expect(visibleConversations([withMsgs(61, 0)], now).length).toBe(0);
  });

  it("вложенный ответ PostgREST (массив со count) читается", () => {
    expect(visibleConversations([{ updated_at: at(60 * 24), messages: [{ count: 3 }] }], now).length).toBe(1);
  });

  it("пустой список и мусор не ломают фильтр", () => {
    expect(visibleConversations([], now)).toEqual([]);
    expect(visibleConversations([{ updated_at: null } as any], now)).toEqual([]);
  });
});
