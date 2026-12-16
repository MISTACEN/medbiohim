/**
 * Покрытие препаратов снимками (п. 32 кампании: «Увеличить количество разных
 * изображений каждого препарата»).
 *
 * Факт прод-базы 2026-12-16: 241 карточка, из них 213 препаратов; у 236
 * карточек ровно один снимок, «дополнительных» строк в `trainer_card_images`
 * всего 5 (и все пять — дубли основного снимка, см. `card-duplicates.ts`).
 * Свободных снимков «в воздухе» нет: 178 фотографий архива уже разошлись по
 * 211 карточкам, у каждой свой файл.
 *
 * Зато один и тот же препарат назван в нескольких карточках (97 названий на 213
 * карточек, в 41 группе больше одной). Снимки этих карточек — разные кадры
 * одного препарата. Поэтому честный инкремент такой: показать в галерее
 * карточки-канона все снимки её группы. Строки-кандидаты (`draft`) ничего не
 * удаляют и не переписывают: это новые `trainer_card_images` для канона.
 *
 * Модуль читается скриптом `node` напрямую: импорты только относительные и с
 * расширением `.ts` (так разрешено в tsconfig).
 */
import { pickCanonical } from "./card-duplicates.ts";
import { preparationKey } from "../histology/preparation-match.ts";

export type CoverageCard = {
  id: string;
  name?: string | null;
  /** Нормализованный ключ основного снимка (может быть пустым). */
  image?: string | null;
  /** Нормализованные ключи дополнительных снимков. */
  extraImages?: ReadonlyArray<string>;
  createdAt?: string | null;
};

export type ExtraImageDraft = {
  card_id: string;
  /** Ключ файла (нормализованный путь). */
  image: string;
  caption: string;
  sort_order: number;
  /** Из какой карточки взят снимок — для трассировки черновика. */
  from_card_id: string;
};

export type PreparationCoverage = {
  key: string;
  name: string;
  cardIds: string[];
  canonicalId: string;
  /** Разные снимки группы: основной и дополнительные у всех карточек. */
  images: string[];
  draft: ExtraImageDraft[];
};

export type CoverageSummary = {
  cards: number;
  preparations: number;
  /** Карточки, у которых нет ни одного дополнительного снимка. */
  singleImageCards: number;
  /** Карточки, у которых дополнительные снимки уже есть. */
  cardsWithExtra: number;
  /** Разных снимков по всем группам. */
  distinctImages: number;
  /** Групп, в которых есть что добавить канону. */
  groupsWithDraft: number;
  /** Строк-кандидатов в trainer_card_images. */
  draftRows: number;
};

export type ImageCoverage = {
  preparations: PreparationCoverage[];
  summary: CoverageSummary;
};

/**
 * Собирает покрытие «препарат → снимки» и черновик дополнительных снимков.
 * Группа — препараты с одинаковым нормализованным названием (`preparationKey`,
 * то же правило, что у связки карточки с методичкой). Канон — обычная
 * карточка, а не заведённая редактором, среди равных — более ранняя.
 */
export function buildImageCoverage(cards: ReadonlyArray<CoverageCard>): ImageCoverage {
  const groups = new Map<string, CoverageCard[]>();
  for (const card of cards) {
    if (!card?.id) continue;
    const key = preparationKey(card.name) || "без-названия";
    const bucket = groups.get(key);
    if (bucket) bucket.push(card);
    else groups.set(key, [card]);
  }

  const preparations: PreparationCoverage[] = [];
  let singleImageCards = 0;
  let cardsWithExtra = 0;
  let draftRows = 0;
  let groupsWithDraft = 0;

  for (const [key, list] of groups) {
    const sorted = [...list].sort((a, b) => {
      const adminA = a.id.startsWith("feed-admin-") ? 1 : 0;
      const adminB = b.id.startsWith("feed-admin-") ? 1 : 0;
      if (adminA !== adminB) return adminA - adminB;
      const timeA = Date.parse(String(a.createdAt ?? "")) || Number.MAX_SAFE_INTEGER;
      const timeB = Date.parse(String(b.createdAt ?? "")) || Number.MAX_SAFE_INTEGER;
      if (timeA !== timeB) return timeA - timeB;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    for (const card of sorted) {
      if ((card.extraImages ?? []).length) cardsWithExtra += 1;
      else singleImageCards += 1;
    }

    const canonical = sorted.find((card) => card.id === pickCanonical(sorted)) ?? sorted[0];
    const known = new Set<string>();
    for (const card of sorted) {
      if (card.image) known.add(card.image);
      for (const extra of card.extraImages ?? []) if (extra) known.add(extra);
    }

    const draft: ExtraImageDraft[] = [];
    if (sorted.length > 1) {
      const own = new Set<string>();
      if (canonical.image) own.add(canonical.image);
      for (const extra of canonical.extraImages ?? []) if (extra) own.add(extra);
      let sortOrder = own.size;
      for (const card of sorted) {
        if (card.id === canonical.id || !card.image) continue;
        if (own.has(card.image)) continue;
        own.add(card.image);
        draft.push({
          card_id: canonical.id,
          image: card.image,
          caption: String(card.name ?? "").trim() || String(canonical.name ?? "").trim(),
          sort_order: sortOrder,
          from_card_id: card.id,
        });
        sortOrder += 1;
      }
    }
    if (draft.length) groupsWithDraft += 1;
    draftRows += draft.length;

    preparations.push({
      key,
      name: String(canonical.name ?? "").trim(),
      cardIds: sorted.map((card) => card.id),
      canonicalId: canonical.id,
      images: [...known].sort(),
      draft,
    });
  }

  preparations.sort((a, b) => a.key.localeCompare(b.key, "ru"));
  return {
    preparations,
    summary: {
      cards: cards.length,
      preparations: preparations.length,
      singleImageCards,
      cardsWithExtra,
      distinctImages: preparations.reduce((sum, item) => sum + item.images.length, 0),
      groupsWithDraft,
      draftRows,
    },
  };
}

/** Строки черновика без служебных полей — ровно то, что нужно INSERT. */
export function draftInsertRows(coverage: ImageCoverage): Array<{
  card_id: string;
  sort_order: number;
  caption: string;
  source_image: string;
}> {
  return coverage.preparations.flatMap((item) =>
    item.draft.map((row) => ({
      card_id: row.card_id,
      sort_order: row.sort_order,
      caption: row.caption,
      source_image: row.image,
    })),
  );
}
