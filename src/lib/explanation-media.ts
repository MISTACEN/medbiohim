/**
 * Рисунок внутри разбора (`questions.explanation`).
 *
 * Зачем: у части заданий «нарисуйте …» эталона текстом нет — ключ методички
 * напечатан рисунком (3.1:48–50, проекции Ньюмена, стр. 115). Прикрепить такой
 * рисунок полем `media` нельзя: `media` показывается вместе с условием и сразу
 * раскрывает ответ. Место такого рисунка — в разборе, а разбор хранится одной
 * текстовой колонкой, поэтому картинка задаётся прямо в тексте:
 *
 *     В ключе ответ дан рисунком: проекции Ньюмена для 48–50.
 *     ![Ответы к заданиям 48–50](library/chem-methodichka/m1-p115-otv48.webp)
 *
 * Это единственная разметка, которую добавляет движок разбора: остальной текст
 * по-прежнему идёт через `RichChemText` (чипы эффектов, формулы, ```chem-схемы).
 * Разбирает её `ExplanationBody` (`src/components/test-prep/ExplanationBlocks.tsx`),
 * он же стоит в разборе вердикта, в разборе попытки и в итогах попытки.
 *
 * Безопасность: колонку `explanation` пишут импортёры и админка, поэтому URL
 * проверяется, а не подставляется. Разрешены только относительные адреса
 * (`/library/…`) и ключи публичного бакета (`library/…`): чужая схема
 * (`javascript:`, `data:`, `blob:`), внешний хост и протокол-относительный
 * `//host` отбрасываются — такой фрагмент остаётся обычным текстом, и картинки
 * не появляется. Путь с `..` тоже отбрасывается: разбор не должен тянуть файлы
 * вне публичной библиотеки.
 */

/** `![подпись](адрес)` — одна картинка в строке текста. */
const IMAGE_MARKDOWN = /!\[([^\]]{0,200})\]\(\s*([^()\s]{1,400})\s*\)/g;

export type ExplanationSegment =
  | { kind: "text"; value: string }
  | { kind: "image"; src: string; alt: string };

/** Символы, которых в пути быть не может: кавычки, пробелы, обратный слэш. */
const UNSAFE_PATH = /[\s"'`<>\\]/;

/** Относительный адрес: `/library/x.webp`, `/content/chem/q-17.webp`. */
const ROOT_RELATIVE = /^\/[A-Za-z0-9\-._~/]+$/;

/** Ключ публичного бакета: `library/x.webp`, `content/chem/q-17.webp`. */
const BUCKET_KEY = /^[A-Za-z0-9][A-Za-z0-9\-._~/]*$/;

/**
 * Можно ли показывать картинку по этому адресу.
 * Схема, внешний хост и выход из публичной библиотеки — нельзя.
 */
export function isSafeExplanationImageSrc(value: unknown): boolean {
  const src = String(value ?? "").trim();
  if (!src || src.length > 400) return false;
  // Схема (`javascript:`, `data:`, `blob:`, `http:`), `//host` и `?`/`#`-хвосты.
  if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(src) || src.startsWith("//")) return false;
  if (UNSAFE_PATH.test(src)) return false;
  if (src.includes("..")) return false;
  return ROOT_RELATIVE.test(src) || BUCKET_KEY.test(src);
}

/**
 * Текст разбора → куски «текст / картинка». Без разметки картинок возвращает
 * ровно один текстовый кусок, то есть прежний рендер не меняется.
 */
export function splitExplanation(text: string | null | undefined): ExplanationSegment[] {
  const source = String(text ?? "");
  if (!source) return [];

  const segments: ExplanationSegment[] = [];
  let last = 0;
  for (const match of source.matchAll(IMAGE_MARKDOWN)) {
    const index = match.index ?? 0;
    const [raw, alt, src] = match;
    // Недопустимый адрес не вырезаем: пусть остаётся видимым текстом, чем
    // исчезнет вместе с куском разбора.
    if (!isSafeExplanationImageSrc(src)) continue;
    if (index > last) segments.push({ kind: "text", value: source.slice(last, index) });
    segments.push({ kind: "image", src: src.trim(), alt: alt.trim() });
    last = index + raw.length;
  }
  if (last < source.length) segments.push({ kind: "text", value: source.slice(last) });
  return segments;
}
