/**
 * Список чатов тьютора: какие беседы показывать.
 *
 * Пустая беседа — это открытый и брошенный чат: в базе он есть, а в истории
 * студенту не нужен. Оставляем только свежий пустой (первый час).
 *
 * Живёт отдельно от маршрута: страница и тесты не должны тянуть `hono` ради
 * одной функции, а CI-прогон фронтенда этого импорта не переваривает.
 */
export type ConversationRow = { updated_at?: string | null; messages?: unknown; ai_messages?: unknown };

export function visibleConversations<T extends ConversationRow>(
  rows: T[],
  now = Date.now(),
  keepEmptyMs = 3600000,
): T[] {
  return (rows || []).filter((row) => {
    // PostgREST отдаёт вложенный счётчик как `[{ count: N }]`; если пришёл
    // обычный массив сообщений — считаем его длину.
    const raw = (row as any)?.messages ?? (row as any)?.ai_messages;
    const count = Array.isArray(raw) ? Number(raw[0]?.count ?? raw.length) : Number(raw?.count ?? raw ?? 0);
    if (count > 0) return true;
    const at = Date.parse(String(row?.updated_at || ""));
    return Number.isFinite(at) ? now - at <= keepEmptyMs : false;
  });
}
