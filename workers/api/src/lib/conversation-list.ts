/**
 * Список чатов тьютора: какие беседы показывать.
 *
 * Пустая беседа — это открытый и брошенный чат: в базе он есть, а в истории
 * студенту не нужен. Оставляем только свежий пустой (первый час).
 *
 * Живёт отдельно от маршрута: страница и тесты не должны тянуть `hono` ради
 * одной функции, а CI-прогон фронтенда этого импорта не переваривает.
 */
export type ConversationRow = { id?: string | null; updated_at?: string | null };

export function visibleConversations<T extends ConversationRow>(
  rows: T[],
  counts: Map<string, number>,
  now = Date.now(),
  keepEmptyMs = 3600000,
): T[] {
  return (rows || []).filter((row) => {
    const count = counts.get(String(row?.id ?? "")) ?? 0;
    if (count > 0) return true;
    const at = Date.parse(String(row?.updated_at || ""));
    return Number.isFinite(at) ? now - at <= keepEmptyMs : false;
  });
}
