"use client";

/**
 * Разбор с рисунком (У-080).
 *
 * Эталон разбора хранится одной текстовой колонкой `questions.explanation`,
 * поэтому рисунок задаётся прямо в тексте строкой `![подпись](адрес)` — см.
 * `src/lib/explanation-media.ts`. Здесь эта разметка превращается в картинку,
 * а весь остальной текст идёт прежним путём: `RichChemText` (чипы эффектов
 * `{{eff:…}}`) → `ChemRichText` (формулы и ```chem-схемы).
 *
 * Без картинок в тексте `ExplanationBody` рендерит ровно то же, что и раньше:
 * один кусок текста тем же `RichChemText` с тем же классом.
 */
import Image from "next/image";

import { RichChemText } from "@/components/chemistry/RichChemText";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { splitExplanation } from "@/lib/explanation-media";
import { mediaUrl } from "@/lib/media-url";

/**
 * Кусок текста между чипами эффектов. Обычный текст остаётся строкой, чтобы
 * чип не уезжал на отдельную строку; `chem`-схемы — блоком, как раньше.
 */
function chunkClass(chunk: string): string {
  return /```chem|\[chem[: ]/i.test(chunk) ? "space-y-1" : "inline whitespace-pre-wrap";
}

/**
 * Рисунок-эталон в разборе. Адрес уже проверен `splitExplanation` (только
 * относительный путь или ключ публичной библиотеки), здесь он лишь доводится
 * до базы медиа — как у `media` вопроса (`mediaUrl`).
 *
 * Ширина/высота — только соотношение сторон рамки (`h-auto w-full`): у
 * `next/image` без них картинка плывёт при загрузке. 900×789 — размер
 * рисунка ключа 3.1:48–50 (`m1-p115-otv48.webp`); для других рисунков
 * библиотеки это запас «почти квадрат», пропорции сохраняет `h-auto`.
 */
export function ExplanationImage({ src, alt }: { src: string; alt: string }) {
  const label = alt.trim();
  return (
    <figure
      data-testid="explanation-figure"
      className="my-2 overflow-hidden rounded-xl border border-[var(--border)] bg-white"
    >
      <Image
        src={mediaUrl(src)}
        alt={label || "Рисунок к разбору"}
        width={900}
        height={789}
        loading="lazy"
        sizes="(max-width: 768px) 100vw, 720px"
        className="h-auto w-full"
      />
      {label ? (
        <figcaption className="border-t px-3 py-1.5 text-xs text-[var(--muted)]">{label}</figcaption>
      ) : null}
    </figure>
  );
}

/**
 * Текст разбора: куски текста — через `RichChemText`/`ChemRichText`, картинки —
 * через `ExplanationImage`. `className` — класс текстового куска (как раньше
 * у `RichChemText` в этом месте).
 */
export function ExplanationBody({
  text,
  className = "mt-1 block whitespace-pre-wrap",
}: {
  text: string;
  className?: string;
}) {
  return (
    <>
      {splitExplanation(text).map((segment, index) =>
        segment.kind === "image" ? (
          <ExplanationImage key={index} src={segment.src} alt={segment.alt} />
        ) : (
          <RichChemText
            key={index}
            text={segment.value}
            className={className}
            renderText={(chunk, key) => <ChemRichText key={key} text={chunk} className={chunkClass(chunk)} />}
          />
        ),
      )}
    </>
  );
}
