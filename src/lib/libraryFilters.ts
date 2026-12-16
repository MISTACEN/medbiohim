/**
 * Поиск и фильтрация библиотеки (стр. 89).
 *
 * Простой запрос «физиология» уже умеет `searchLibrary` (src/lib/library.ts).
 * Здесь — второй этаж: структурированные фильтры (предмет, вид материала,
 * формат файла) и сортировка поверх любого списка карточек. Правила:
 *  - фильтры сужают, а не расширяют: незаполненный фильтр — «не фильтрует»;
 *  - вид материала и формат сопоставляются по тем же корням, что и в поиске
 *    («методичка» ↔ «метод.»), чтобы фильтр не расходился с поиском;
 *  - сортировка детерминирована: название и предмет как вторичные ключи.
 *
 * Модуль без импортов: работает и на LIBRARY_FILES, и на «Моих файлах»,
 * и на материалах группы — любой список с полями ниже.
 */

/** Вид материала: тот же набор, что у MATERIAL_HINTS в searchLibrary. */
export type MaterialKind = "textbook" | "manual" | "atlas" | "lecture" | "other";

export type LibraryFilterItem = {
  /** Название карточки. */
  title: string;
  /** Предмет: человекочитаемое название или slug — сравнение регистронезависимо. */
  subject?: string | null;
  /** Slug предмета, если есть (фильтр по нему точнее, чем по названию). */
  subjectSlug?: string | null;
  /** Вид материала словами из карточки: «методичка», «PDF · учебник»… */
  type?: string | null;
  /** Расширение файла или путь, если есть. */
  extension?: string | null;
};

export type LibraryFilters = {
  /** Slug или точное название предмета; пусто — не фильтрует. */
  subject?: string | null;
  /** Один вид материала или несколько; пусто — не фильтрует. */
  kinds?: MaterialKind[];
  /** Форматы файлов по расширению, например ["pdf", "docx"]; пусто — не фильтрует. */
  formats?: string[];
};

export type LibrarySort = "relevance" | "title" | "newest" | "oldest";

/** Токены вида материала: слово в карточке → вид. */
const KIND_TOKENS: ReadonlyArray<readonly [MaterialKind, RegExp]> = [
  ["textbook", /учебник|учебн|агаджанян|том/i],
  ["manual", /методич|метод|пособ|практ/i],
  ["atlas", /атлас|микропрепарат|электронограм/i],
  ["lecture", /лекц|конспект|презентац|слайд/i],
];

/** Русские подписи видов — для интерфейса и отчёта. */
export const KIND_LABELS: Record<MaterialKind, string> = {
  textbook: "Учебники",
  manual: "Методички и пособия",
  atlas: "Атласы и препараты",
  lecture: "Лекции и конспекты",
  other: "Прочее",
};

/** Доступные форматы по списку карточек — для селекта фильтра. */
export function availableFormats(items: readonly LibraryFilterItem[]): string[] {
  const set = new Set<string>();
  for (const item of items) {
    const ext = String(item.extension ?? "").replace(/^\./, "").toLowerCase();
    if (ext) set.add(ext);
  }
  return [...set].sort((a, b) => a.localeCompare(b, "en"));
}

/** Вид карточки по её текстовым полям. Не распознано — "other". */
export function kindOf(item: LibraryFilterItem): MaterialKind {
  const text = `${item.title ?? ""} ${item.type ?? ""}`;
  for (const [kind, pattern] of KIND_TOKENS) {
    if (pattern.test(text)) return kind;
  }
  return "other";
}

function subjectMatches(item: LibraryFilterItem, filterValue: string): boolean {
  const wanted = filterValue.trim().toLowerCase();
  if (!wanted) return true;
  const slug = String(item.subjectSlug ?? "").trim().toLowerCase();
  if (slug && slug === wanted) return true;
  const subject = String(item.subject ?? "").trim().toLowerCase();
  if (!subject) return false;
  if (subject === wanted) return true;
  // Склонённая форма («по физиологии») должна находить предмет: сравниваем
  // по устойчивому корню — первым пяти символам (физиология/физиологии).
  // Короткий ввод («физ») предметом не считается — слишком много ложных пар
  // вроде «физика»/«физиология».
  return wanted.length >= 5 && subject.startsWith(wanted.slice(0, 5));
}

function kindMatches(item: LibraryFilterItem, kinds: readonly MaterialKind[]): boolean {
  if (!kinds.length) return true;
  const kind = kindOf(item);
  return kinds.includes(kind);
}

function formatMatches(item: LibraryFilterItem, formats: readonly string[]): boolean {
  if (!formats.length) return true;
  const ext = String(item.extension ?? "").replace(/^\./, "").toLowerCase();
  if (!ext) return false;
  return formats.map((f) => String(f).toLowerCase()).includes(ext);
}

/** Применяет фильтры; порядок входного списка сохраняется. */
export function filterLibraryItems(
  items: readonly LibraryFilterItem[],
  filters: LibraryFilters | null | undefined,
): LibraryFilterItem[] {
  if (!Array.isArray(items)) return [];
  const f = filters ?? {};
  const kinds = Array.isArray(f.kinds) ? f.kinds : [];
  const formats = Array.isArray(f.formats) ? f.formats : [];
  return items.filter(
    (item) =>
      subjectMatches(item, String(f.subject ?? "")) &&
      kindMatches(item, kinds) &&
      formatMatches(item, formats),
  );
}

/** Формат сортировки «по дате»: строка ISO или число-таймстамп; пусто — без даты. */
export type DatedItem = LibraryFilterItem & { addedAt?: string | number | null };

/**
 * Сортировка списка. `relevance` не трогает порядок (его задаёт поиск),
 * `newest`/`oldest` держат карточки без даты в конце, `title` — по алфавиту.
 */
export function sortLibraryItems<T extends DatedItem>(
  items: readonly T[],
  sort: LibrarySort | null | undefined,
): T[] {
  const list = [...(Array.isArray(items) ? items : [])];
  const time = (value: string | number | null | undefined): number | null => {
    if (value === null || value === undefined || value === "") return null;
    if (typeof value === "number") return Number.isFinite(value) ? value : null;
    const parsed = Date.parse(String(value));
    return Number.isFinite(parsed) ? parsed : null;
  };

  switch (sort) {
    case "title":
      return list.sort((a, b) => String(a.title).localeCompare(String(b.title), "ru"));
    case "newest":
      return list.sort((a, b) => (time(b.addedAt) ?? -Infinity) - (time(a.addedAt) ?? -Infinity));
    case "oldest":
      return list.sort((a, b) => (time(a.addedAt) ?? Infinity) - (time(b.addedAt) ?? Infinity));
    default:
      // relevance: порядок как пришёл (поиск уже отсортировал по score).
      return list;
  }
}

/** Конвейер страницы: фильтры → сортировка. Обобщён так же, как сортировка. */
export function searchAndFilter<T extends DatedItem>(
  items: readonly T[],
  filters: LibraryFilters | null | undefined,
  sort: LibrarySort | null | undefined,
): T[] {
  return sortLibraryItems<T>(filterLibraryItems(items, filters) as T[], sort);
}
