/**
 * Кэш текста лекции на устройстве (У-112).
 *
 * Лекцию читают в метро и в поезде, где связи нет. Текст уже пришёл один раз —
 * значит его незачем терять: кладём ответ API в `localStorage`, а при обрыве
 * сети показываем копию с датой снимка.
 *
 * Ограничения намеренно простые: храним не больше пяти лекций и не больше
 * 400 КБ на запись — иначе `localStorage` (5 МБ на домен) забивается подкастами
 * и картинками. Кэш только для чтения: правки лекций идут через админку.
 */
const KEY = "mbh:lecture-cache";
const MAX_ENTRIES = 5;
const MAX_BYTES = 400_000;

export type CachedLecture = { lecture: unknown; savedAt: number };

/** Порядок храним явно: у записей, сделанных в одну миллисекунду, savedAt
 *  одинаковый, и сортировка по нему «старейшую» не находит. */
type Store = { order: string[]; items: Record<string, CachedLecture> };

function readStore(): Store {
  if (typeof window === "undefined") return { order: [], items: {} };
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || "null");
    if (raw && typeof raw === "object" && raw.items) {
      return { order: Array.isArray(raw.order) ? raw.order : Object.keys(raw.items), items: raw.items };
    }
  } catch {}
  return { order: [], items: {} };
}

function writeStore(store: Store) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Переполнили квоту — выбрасываем половину старых записей и пробуем ещё раз.
    const keep = store.order.slice(Math.ceil(store.order.length / 2));
    const trimmed: Store = { order: keep, items: {} };
    for (const id of keep) trimmed.items[id] = store.items[id];
    try {
      window.localStorage.setItem(KEY, JSON.stringify(trimmed));
    } catch {}
  }
}

export function saveLecture(id: string, lecture: unknown): void {
  if (!id || !lecture) return;
  const payload = JSON.stringify(lecture);
  if (payload.length > MAX_BYTES) return;
  const store = readStore();
  store.items[id] = { lecture, savedAt: Date.now() };
  // id в конец: он же «самый свежий», старые уходят из начала.
  store.order = [...store.order.filter((entry) => entry !== id), id];
  for (const stale of store.order.slice(0, Math.max(0, store.order.length - MAX_ENTRIES))) {
    delete store.items[stale];
  }
  store.order = store.order.slice(-MAX_ENTRIES);
  writeStore(store);
}

export function readLecture(id: string): CachedLecture | null {
  const entry = readStore().items[id];
  if (!entry || !entry.lecture) return null;
  return entry;
}

/** «13 декабря, 19:40» — для плашки «офлайн-копия». */
export function savedAtLabel(savedAt: number): string {
  try {
    return new Date(savedAt).toLocaleString("ru-RU", {
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return new Date(savedAt).toLocaleDateString("ru-RU");
  }
}

export function cachedLectureIds(): string[] {
  const store = readStore();
  return store.order.filter((id) => Boolean(store.items[id]));
}
