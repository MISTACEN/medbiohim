/**
 * Ф3-02: подписи к снимкам препаратов из учебного архива.
 *
 * Источник — имена файлов кафедрального архива (`01_Гистология/Фотографии
 * препаратов/*`): в них записаны препарат, увеличение и иногда окраска
 * («окр.гем.эоз», «окр.OsO4», «импрегнация AgNO3»). Строки не додумываются:
 * название берётся из имени файла дословно, увеличение и окраска — только по
 * явным обозначениям, окраска без обозначения — из методички
 * (`src/data/histology-preparations.json`), и только если препарат там назван.
 *
 * Сомнительные имена (сокращения, склейки, опечатки, обрезанный хвост) не
 * выдаются за проверенные: у них `status: "needs_review"` и список причин.
 *
 * Чистые функции без файловой системы: проверяются юнит-тестами
 * (`src/lib/__tests__/image-caption.test.ts`).
 */
// Относительный импорт: модуль читает и генератор под node, где алиаса `@/` нет.
import { preparationContains, preparationKey, preparationNames } from "../histology/preparation-match.ts";

export type PhotoCaptionStatus = "verified" | "needs_review";

export type PhotoCaption = {
  /** Имя файла в архиве (basename). */
  file: string;
  /** Папка архива: стоматологическая, цитология-эмбриология, частная. */
  folder: string;
  /** Препарат — из имени файла, без увеличения и окраски. */
  name: string;
  /** «малое увеличение» / «большое увеличение», если обозначено в имени. */
  magnification: string | null;
  /** Окраска: из имени файла, иначе из методички. */
  stain: string | null;
  /** Готовая подпись под снимком. */
  caption: string;
  /** Путь в архиве — происхождение снимка (спека §12). */
  sourcePath: string;
  status: PhotoCaptionStatus;
  /** Почему подпись требует ручной сверки. */
  reasons: string[];
};

/** Явные обозначения увеличения в именах файлов. */
const MAGNIFICATION_RULES: Array<[RegExp, string]> = [
  [/(?:^|[\s,.;])(?:м\.?\s*ув\.?|мал\.?\s*ув\.?)(?=$|[\s,.;])/iu, "малое увеличение"],
  [/(?:^|[\s,.;])(?:б\.?\s*ув\.?|бол\.?\s*ув\.?)(?=$|[\s,.;])/iu, "большое увеличение"],
];

/** Явные обозначения окраски в именах файлов. */
const STAIN_RULES: Array<[RegExp, string]> = [
  // «г-э» и «окр.гем.эоз» — обозначение гематоксилин-эозина. «жел.гем» не
  // расшифровываем: авторское сокращение, за которым может стоять другая
  // окраска; остаётся в имени файла и уходит в «требует сверки».
  [/(?:окр\.?\s*)?гем\.?\s*[-–]?\s*эоз|(?:^|[\s,.])г-э(?=$|[\s,.])/iu, "гематоксилин-эозин"],
  [/os\s*o\s*4|осмиев/iu, "осмиевая кислота (OsO₄)"],
  [/agno|импрегнац/iu, "импрегнация серебром"],
];

/** Причины сомнения, которые видны прямо в имени файла. */
function uncertaintyReasons(raw: string, name: string): string[] {
  const reasons: string[] = [];
  // «Соед.тк», «неорог.эпит»: точка внутри слова и дальше строчная — сокращение.
  if (/[а-яёa-z]\.[а-яёa-z]/iu.test(name)) reasons.push("сокращения в имени файла");
  // «и ее пр.», «кл.», «тк.»: короткий обрубок с точкой — тоже сокращение.
  if (/(?:^|[\s(])[а-яёa-z]{1,4}\.(?=\s|$)/iu.test(name)) reasons.push("сокращения в имени файла");
  // Склейка без пробела: «ложноуниполярныенейр», «межклет.вещ».
  if ((name.match(/[а-яё]{18,}/iu) || []).length > 0) reasons.push("слова записаны без пробела");
  if (name.split(/\s+/).filter(Boolean).length < 2) reasons.push("в имени файла одно слово");
  if (/\bмозгов\b|\bполулун\b|\bауэрб\b|\bлуч\b/i.test(name)) reasons.push("имя файла обрезано");
  if (/\(\d\)\s*$/.test(raw)) reasons.push("копия файла с номером");
  return reasons;
}

/** Убирает обозначения увеличения и окраски, оставляя название препарата. */
function cleanStem(stem: string): string {
  let value = stem;
  for (const [pattern] of MAGNIFICATION_RULES) value = value.replace(pattern, " ");
  for (const [pattern] of STAIN_RULES) value = value.replace(pattern, " ");
  // «окр.» — обозначение окраски, а не часть названия препарата. Без `\b`:
  // для кириллицы граница слова в JS считается по ASCII и не срабатывает.
  value = value.replace(/(?:^|[\s,])окр\.?\s*/giu, " ");
  return value
    .replace(/^(\d{1,3})\s*[.)]\s*/u, "")
    .replace(/^(\d{1,3})\s+(?=[А-ЯЁA-Z])/u, "")
    .replace(/\(\d\)\s*$/u, "")
    .replace(/\s*,\s*,/g, ",")
    .replace(/\s+/g, " ")
    .replace(/\s*\.\s*\./g, ".")
    .replace(/[\s.,;:]+$/u, "")
    .trim();
}

function detect(rules: Array<[RegExp, string]>, value: string): string | null {
  for (const [pattern, label] of rules) if (pattern.test(value)) return label;
  return null;
}

/**
 * Разбирает имя файла архива. `folder` — папка внутри «Фотографии препаратов»,
 * `sourcePath` — путь относительно папки гистологии.
 */
export function parsePhotoName(file: string, folder: string): PhotoCaption {
  const stem = file.replace(/\.[a-z0-9]+$/iu, "").replace(/\s+/g, " ").trim();
  const magnification = detect(MAGNIFICATION_RULES, stem);
  const stain = detect(STAIN_RULES, stem);
  const name = cleanStem(stem) || stem;
  const reasons = uncertaintyReasons(stem, name);
  return {
    file,
    folder,
    name,
    magnification,
    stain,
    caption: "",
    sourcePath: `${folder}/${file}`.replace(/^\/+/, ""),
    status: reasons.length ? "needs_review" : "verified",
    reasons,
  };
}

/** Собирает подпись: «Название · увеличение · окраска». */
export function buildCaption(photo: PhotoCaption): string {
  return [photo.name, photo.magnification, photo.stain && `окраска: ${photo.stain}`]
    .filter(Boolean)
    .join(" · ");
}

/** Подставляет окраску из методички, если в имени файла её нет. */
export function withGuideStain(
  photo: PhotoCaption,
  guide: { name?: unknown; stain?: unknown } | null | undefined,
): PhotoCaption {
  if (photo.stain) return { ...photo, caption: buildCaption(photo) };
  const stain = String(guide?.stain ?? "").split(/[\/,]/)[0].trim();
  const next: PhotoCaption = {
    ...photo,
    stain: guide && stain ? stain : null,
  };
  return { ...next, caption: buildCaption(next) };
}

/**
 * Методичка для препарата: то же правило, что в атласе и воркере —
 * ключ, название и алиасы из `PREPARATION_ALIASES` (там уже записаны имена
 * вида «Хрящ.тк. Эласт. хрящ», как в архиве). `id` — потому что сид
 * `histology-preparations.json` называет ключ препарата `id`.
 */
export function guideForPhoto<T extends { key?: unknown; id?: unknown; name?: unknown }>(
  photo: PhotoCaption,
  guides: T[],
): T | null {
  const key = preparationKey(photo.name);
  if (!key) return null;
  const names = guides.map((guide) => ({
    guide,
    names: preparationNames({ key: guide.key ?? guide.id, name: guide.name }),
  }));
  const exact = names.find((entry) => entry.names.includes(key));
  if (exact) return exact.guide;
  return (
    names.find((entry) => entry.names.some((name) => preparationContains(photo.name, name)))?.guide ??
    null
  );
}

/**
 * Порог «короткого обрубка»: имя, оканчивающееся на «в», «и», в архиве
 * встречается только у обрезанных файлов. Держим правило рядом с причинами,
 * чтобы отчёт и статус считались по одному набору.
 */
export const SHORT_TAIL = /(?:^|[\s,])[а-яёa-z]{1,2}$/iu;

/**
 * Имя файла обрезано в самом архиве: последнее слово — короткий обрубок
 * («…мозговое в») или обрывок, продолжающийся в других именах («желу» →
 * «желудка»). Подпись при этом остаётся дословной; меняется только статус.
 */
export function looksTruncated(photo: PhotoCaption, corpus: string[]): boolean {
  const tokens = (value: string) =>
    value
      .split(/[\s,.;:()]+/u)
      .filter(Boolean)
      .map((word) => word.toLowerCase());
  const last = tokens(photo.name).pop() || "";
  if (!last) return false;
  if (SHORT_TAIL.test(` ${photo.name}`)) return true;
  if (last.length < 5) return false;
  // Слово, которое встречается в архиве как целое, — не обрывок:
  // «Костный мозг» и «Остеон» есть в других именах полностью.
  const occurrences = corpus.filter((name) => tokens(name).includes(last)).length;
  if (occurrences > 1) return false;
  return corpus.some(
    (name) =>
      name !== photo.name &&
      tokens(name).some(
        // Продолжение должно быть заметным (≥3 буквы): «орган» → «органы» — это
        // полное слово, а не обрывок.
        (word) => word.startsWith(last) && word.length - last.length >= 3,
      ),
  );
}

/** Экранирование строки для SQL-литерала: `'` → `''`. */
export function sqlLiteral(value: string): string {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Идемпотентный UPDATE подписи для карточки с этим `imagePath`.
 *
 * `right(...)` вместо `LIKE`: в именах файлов есть `_` и `%`, и LIKE считал бы
 * их шаблоном. Запись не перетирает ручную правку: подпись ставится только
 * если её ещё нет.
 */
export function captionUpdateSql(photo: PhotoCaption): string {
  const file = sqlLiteral(photo.file);
  return [
    "update public.trainer_feed_cards",
    "   set preparation = preparation || jsonb_build_object(",
    `         'imageCaption', ${sqlLiteral(photo.caption)}::text,`,
    `         'imageCaptionStatus', ${sqlLiteral(photo.status)}::text,`,
    `         'imageSource', ${sqlLiteral(photo.sourcePath)}::text)`,
    " where preparation->>'imagePath' is not null",
    `   and (preparation->>'imagePath' = ${file}`,
    `        or right(preparation->>'imagePath', ${photo.file.length}) = ${file})`,
    "   and coalesce(preparation->>'imageCaption', '') = '';",
  ].join("\n");
}
