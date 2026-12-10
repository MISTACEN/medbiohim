"use client";

/**
 * Рендер «Полного разбора» — ответа ИИ в режиме `full`.
 *
 * Разбор варианта контрольной состоит из семи разделов, внутри которых есть
 * таблицы, списки, формулы и чипы электронных эффектов. LaTeX сайт не
 * понимает, поэтому формулы приходят юникодом, структуры — токенами
 * `[chem:SMILES|Название]`, эффекты — `{{eff:key}}` (ключи из
 * `src/lib/chemistry/effects.ts`).
 *
 * Рендерер один на два режима: обычный разбор ошибки и полный разбор идут
 * сюда же, иначе разметка в двух местах начинает расходиться — в одном
 * таблицы читаются, в другом торчат палки.
 */
import { useMemo } from "react";

import { mdToHtml } from "@/lib/lectures/markdown";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { EffectChip } from "@/components/chemistry/EffectChips";
import { AiStructureCards } from "@/components/ai/AiStructureCards";
import { effectByKey, effectSigns, splitEffectTokens } from "@/lib/chemistry/effects";
import { looksLikeSmiles, findBareSmiles, type AiStructureToken } from "@/lib/chemistry/aiStructures";
import { latexToText } from "@/lib/chemistry/aiLatex";

/** Разделы, которые обязана содержать системная инструкция режима `full`. */
export const BREAKDOWN_SECTIONS = [
  "Что требует задание",
  "Что нужно знать",
  "Решение по шагам",
  "Почему не другие варианты",
  "Типичная ошибка",
  "Проверь себя",
  "Источник",
] as const;

/** Каких разделов не хватает в ответе модели — для честной пометки в панели. */
export function missingBreakdownSections(content: string): string[] {
  const lower = String(content || "").toLowerCase();
  return BREAKDOWN_SECTIONS.filter((title) => !lower.includes(title.toLowerCase()));
}

/** Чип структуры: `[chem:SMILES|Название]` или `[smiles:SMILES|Название]`. */
const STRUCTURE_TOKEN = /\[\s*(?:chem|smiles)\s*:\s*([^\]|\n]+?)\s*(?:\|\s*([^\]\n]+?)\s*)?\]/gi;

/**
 * Вытаскивает структуры из ответа и убирает токены из текста.
 *
 * `[chem:…]` в банке вопросов означает ещё и спеку фигуры
 * (`[chem:smiles=CC(=O)O size=compact]`), поэтому чипом считаем только то,
 * что действительно похоже на SMILES: иначе на месте формулы была бы пустота.
 */
export function splitBreakdownStructures(content: string): { text: string; tokens: AiStructureToken[] } {
  const tokens: AiStructureToken[] = [];
  const seen = new Set<string>();
  const text = String(content || "").replace(STRUCTURE_TOKEN, (match, rawSmiles: string, rawLabel?: string) => {
    const smiles = String(rawSmiles).trim().replace(/^smiles\s*=\s*/i, "");
    if (!looksLikeSmiles(smiles)) return match;
    if (!seen.has(smiles)) {
      seen.add(smiles);
      tokens.push({ smiles, label: rawLabel ? String(rawLabel).trim() : undefined });
    }
    return "";
  });
  return { text: text.replace(/\n{3,}/g, "\n\n").replace(/[ \t]+\n/g, "\n").trim(), tokens: tokens.slice(0, 3) };
}

/** Разметка markdown-фрагмента — та же, что у обычного разбора. */
const MD_CLASS =
  "prose prose-sm min-w-0 max-w-none break-words dark:prose-invert [&_.lec-table-wrap]:my-2 "
  + "[&_.lec-table-wrap]:w-full [&_.lec-table-wrap]:max-w-full [&_.lec-table-wrap]:overflow-x-auto "
  + "[&_table]:my-2 [&_table]:w-max [&_table]:min-w-full [&_th]:border [&_th]:px-2 [&_th]:py-1 "
  + "[&_td]:border [&_td]:px-2 [&_td]:py-1";

/** HTML одного markdown-фрагмента без внешних `<div>`/`<p>`: нужен инлайн. */
function inlineHtml(md: string): string {
  let html = mdToHtml(md);
  html = html.replace(/^<div>/, "").replace(/<\/div>\s*$/, "");
  html = html.replace(/^<p>/, "").replace(/<\/p>\s*$/, "");
  return html;
}

/** В таблице чип не вставить (таблица собирается строкой) — пишем текстом. */
function plainEffects(md: string): string {
  return md.replace(/\{\{\s*eff\s*:\s*([A-Za-z0-9+\-()₀-₉=]+)\s*\}\}/g, (_match, key: string) => {
    const entry = effectByKey(key);
    return entry ? `${entry.group} (${effectSigns(entry)})` : key;
  });
}

function hasEffects(block: string): boolean {
  return splitEffectTokens(block).some((chunk) => chunk.kind === "effect");
}

/** Фрагмент с чипами: текст — через markdown, эффекты — живым чипом. */
function InlineWithChips({ text }: { text: string }) {
  const chunks = splitEffectTokens(text);
  return (
    <>
      {chunks.map((chunk, index) =>
        chunk.kind === "effect" ? (
          <EffectChip key={`e-${index}`} effectKey={chunk.key} />
        ) : chunk.value.trim() ? (
          <span key={`t-${index}`} dangerouslySetInnerHTML={{ __html: inlineHtml(chunk.value) }} />
        ) : null,
      )}
    </>
  );
}

function ChipBlock({ block }: { block: string }) {
  const lines = block.split("\n").filter((line) => line.trim());
  const isList = lines.length > 0 && lines.every((line) => /^\s*(?:[-*•]|\d+\.)\s+/.test(line));
  if (isList) {
    return (
      <ul className="list-disc space-y-1 pl-5 text-sm leading-relaxed">
        {lines.map((line, index) => (
          <li key={index}>
            <InlineWithChips text={line.replace(/^\s*(?:[-*•]|\d+\.)\s+/, "")} />
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p className="text-sm leading-relaxed">
      <InlineWithChips text={lines.join(" ")} />
    </p>
  );
}

function Block({ block }: { block: string }) {
  // ```chem-схема — единственное, что собирается не markdown-ом.
  if (/^\s*```chem/i.test(block)) return <ChemRichText text={block} className="space-y-2" />;
  if (/^\s*\|/.test(block)) {
    return <div className={MD_CLASS} dangerouslySetInnerHTML={{ __html: mdToHtml(plainEffects(block)) }} />;
  }
  if (hasEffects(block)) return <ChipBlock block={block} />;
  return <div className={MD_CLASS} dangerouslySetInnerHTML={{ __html: mdToHtml(block) }} />;
}

/**
 * Тело разбора: markdown (таблицы, списки, жирный) + структуры RDKit.
 * Одинаково работает и для обычного разбора ошибки, и для полного.
 */
export function BreakdownBody({ content, className }: { content: string; className?: string }) {
  const { text, tokens } = useMemo(() => {
    // Модель иногда всё же отвечает LaTeX-ом; без KaTeX он выглядел бы как
    // «\[ \text{Ar–C≡N} \rightleftharpoons … \]». Переводим в Unicode.
    const parsed = splitBreakdownStructures(latexToText(String(content || "")));
    // Вещества без разметки: «Phenol: c1ccc(cc1)O» — тоже структура.
    const bare = findBareSmiles(parsed.text);
    const seen = new Set(parsed.tokens.map((token) => token.smiles));
    return {
      text: bare.text,
      tokens: [...parsed.tokens, ...bare.tokens.filter((token) => !seen.has(token.smiles))].slice(0, 3),
    };
  }, [content]);

  const blocks = useMemo(
    () =>
      text
        .replace(/\r\n?/g, "\n")
        // mdToHtml понимает только маркеры в начале строки, а модели любят
        // вложенные списки с отступом и «•» — иначе вместо списка абзац с дефисами.
        .replace(/^[ \t]*[•·]\s+/gm, "- ")
        .replace(/^[ \t]+(-\s+|\d+\.\s+)/gm, "$1")
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean),
    [text],
  );

  // Пометку показываем только у полного разбора: обычный разбор ошибки
  // разделы называет жирным текстом, а не заголовками `##`.
  const missing = /(^|\n)#{1,4}\s/.test(text) ? missingBreakdownSections(text) : [];

  return (
    <div className={"min-w-0 space-y-2 " + (className ?? "")}>
      {blocks.map((block, index) => (
        <Block key={index} block={block} />
      ))}
      <AiStructureCards tokens={tokens} />
      {missing.length > 0 ? (
        <p className="text-[11px] text-[var(--muted)]">
          В ответе нет разделов: {missing.join(", ")}. Спросите ИИ ещё раз — структура разбора задана промптом.
        </p>
      ) : null}
    </div>
  );
}
