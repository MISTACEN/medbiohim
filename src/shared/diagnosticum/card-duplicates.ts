/**
 * Дубли карточек препаратов (п. 33 кампании: «Устранить дубли карточек»).
 *
 * Карточка диагностикума — это снимок + принадлежность препарату. Дубль здесь
 * значит: два разных id показывают один и тот же файл. На прод-базе 2026-12-16
 * таких групп пять: карточки `feed-admin-*`, заведённые 29.11 через новый
 * редактор, повторяют бонус-карточки `feed-prep-bonus-*` (тот же файл
 * `library/lectures/gistologiya/preparaty-bonus/…/shot-01.jpg`, только у одних
 * он в `preparation.imageStatic`, а у других — в `preparation.imageUrl` с
 * доменом). Плюс у каждой из пяти внутри `trainer_card_images` лежит строка с
 * тем же файлом, что и основной снимок, — снимок дублирует сам себя.
 *
 * Сравнение идёт по нормализованному пути файла (без протокола, домена, слэшей,
 * query и регистра), а не по id: id у них разные, и правило «id совпадает»
 * такие дубли пропускает.
 *
 * Модуль без импортов, только стираемый TS: читается скриптом `node` напрямую.
 */

export type CardLike = {
  id: string;
  name?: string | null;
  /** Ссылка на основной снимок: imageStatic, imageUrl, imagePath или media_path. */
  image?: string | null;
  /** Ссылки на дополнительные снимки (строки trainer_card_images). */
  extraImages?: ReadonlyArray<string | null | undefined>;
  /** Вопрос карточки как есть (jsonb). */
  question?: unknown;
  createdAt?: string | null;
};

export type DuplicateGroup = {
  /** Нормализованный путь файла — он у дублей один. */
  image: string;
  canonicalId: string;
  duplicateIds: string[];
  cardIds: string[];
};

/**
 * Нормализованный ключ файла: без протокола и домена, без ведущих и двойных
 * слэшей, без `./`, без query/fragment, в нижнем регистре, `%20` и пробелы
 * считаются одним и тем же.
 */
export function normalizeImageKey(value: unknown): string {
  let key = String(value ?? "").trim();
  if (!key) return "";
  key = key.replace(/^https?:\/\/[^/]+/i, "");
  key = key.replace(/[?#].*$/, "");
  key = key.replace(/\\/g, "/");
  key = key.replace(/^\.\//, "");
  key = key.replace(/\/{2,}/g, "/");
  key = key.replace(/^\/+/, "");
  key = key.replace(/%20/gi, " ");
  return key.toLowerCase();
}

/** Короткий id файла для отчёта: путь, но без общих длинных префиксов. */
export function shortImageKey(key: string): string {
  return key
    .replace(/^library\/lectures\/gistologiya\/preparaty-bonus\//, "bonus/")
    .replace(/^library\/lectures\/gistologiya\//, "library/")
    .replace(/^content\/histology\//, "content/");
}

/**
 * Канон группы: обычная карточка важнее заведённой через редактор
 * (`feed-admin-*`), при прочих равных — более ранняя, затем по id. Правило
 * детерминированное: повторный прогон даёт того же канона.
 */
export function pickCanonical(cards: ReadonlyArray<Pick<CardLike, "id" | "createdAt">>): string {
  const ranked = [...cards].sort((a, b) => {
    const adminA = a.id.startsWith("feed-admin-") ? 1 : 0;
    const adminB = b.id.startsWith("feed-admin-") ? 1 : 0;
    if (adminA !== adminB) return adminA - adminB;
    const timeA = Date.parse(String(a.createdAt ?? "")) || Number.MAX_SAFE_INTEGER;
    const timeB = Date.parse(String(b.createdAt ?? "")) || Number.MAX_SAFE_INTEGER;
    if (timeA !== timeB) return timeA - timeB;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return ranked[0]?.id ?? "";
}

/**
 * Группы карточек с одним и тем же основным снимком. Карточки без снимка
 * (электронограммы с пустым превью, битые записи) в группы не попадают:
 * пустой ключ — это «неизвестно», а не «одинаково».
 */
export function findDuplicateCards(cards: ReadonlyArray<CardLike>): DuplicateGroup[] {
  const byImage = new Map<string, CardLike[]>();
  for (const card of cards) {
    const key = normalizeImageKey(card.image);
    if (!key || !card.id) continue;
    const bucket = byImage.get(key);
    if (bucket) bucket.push(card);
    else byImage.set(key, [card]);
  }
  const groups: DuplicateGroup[] = [];
  for (const [image, list] of byImage) {
    if (list.length < 2) continue;
    const canonicalId = pickCanonical(list);
    groups.push({
      image,
      canonicalId,
      duplicateIds: list.filter((card) => card.id !== canonicalId).map((card) => card.id).sort(),
      cardIds: list.map((card) => card.id).sort(),
    });
  }
  return groups.sort((a, b) => (a.image < b.image ? -1 : a.image > b.image ? 1 : 0));
}

/**
 * Дополнительные снимки, которые повторяют основной, — карточка показывает
 * один и тот же кадр дважды («основной» и в галерее). Такие строки — мусор
 * импорта, их надо снимать, а не лечить.
 */
export function findSelfDuplicateImages(card: CardLike): string[] {
  const main = normalizeImageKey(card.image);
  if (!main) return [];
  const seen = new Set<string>();
  const dupes: string[] = [];
  for (const raw of card.extraImages ?? []) {
    const key = normalizeImageKey(raw);
    if (key && key === main && !seen.has(key)) {
      seen.add(key);
      dupes.push(key);
    }
  }
  return dupes;
}

/**
 * Стабильная запись вопроса: ключи объектов по алфавиту, поэтому одинаковый
 * вопрос из PostgREST приходит одной строкой независимо от порядка ключей.
 */
export function questionSignature(question: unknown): string {
  const sortValue = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sortValue);
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(record).sort()) out[key] = sortValue(record[key]);
      return out;
    }
    return value;
  };
  try {
    return JSON.stringify(sortValue(question ?? null));
  } catch {
    return "";
  }
}

/**
 * Карточки с одинаковым вопросом (текст и варианты вместе с верным ответом).
 * Это не всегда дубль: у каждого снимка свой вопрос «какой препарат на фото»
 * с тем же набором вариантов. Но когда сигнатура совпала, а снимки разные,
 * студент видит один и тот же вопрос с разной картинкой — группу стоит
 * показать в отчёте отдельно, а не путать с дублем снимка.
 */
export function findSameQuestionGroups(cards: ReadonlyArray<CardLike>): Array<{
  signature: string;
  cardIds: string[];
  images: string[];
  sameImage: boolean;
}> {
  const bySignature = new Map<string, CardLike[]>();
  for (const card of cards) {
    const signature = questionSignature(card.question);
    if (!signature || signature === "null") continue;
    const bucket = bySignature.get(signature);
    if (bucket) bucket.push(card);
    else bySignature.set(signature, [card]);
  }
  const groups: Array<{ signature: string; cardIds: string[]; images: string[]; sameImage: boolean }> = [];
  for (const [signature, list] of bySignature) {
    if (list.length < 2) continue;
    const images = list.map((card) => normalizeImageKey(card.image));
    groups.push({
      signature,
      cardIds: list.map((card) => card.id).sort(),
      images,
      sameImage: new Set(images).size === 1,
    });
  }
  return groups.sort((a, b) => b.cardIds.length - a.cardIds.length);
}
