/**
 * Вариант теста в Word (механика №6 из матрицы «Решу ЕГЭ»): задания без
 * ответов + лист ответов последней страницей.
 *
 * Почему не отдельный генератор docx: `buildDocxBlob` уже собирает настоящий
 * OOXML из HTML и проверен на лекциях (Word, LibreOffice, Google Docs,
 * кириллица). Здесь только раскладка варианта — конвертация остаётся общей.
 */
import { buildDocxBlob } from "@/lib/lectures/docx";

export type ExportQuestion = {
  id?: string;
  text?: string;
  stem?: string;
  type?: string;
  // Форма вариантов у банка и у попытки отличается (key/label vs text/index),
  // поэтому поля необязательные и любые: приводим к строке на месте.
  options?: readonly unknown[];
  media?: readonly unknown[];
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function optionLabel(raw: unknown, index: number): string {
  const option = (raw ?? {}) as Record<string, unknown>;
  const key = String(option.key ?? "").trim();
  const text = String(option.label ?? option.text ?? "").trim();
  if (key && text) return `${key}) ${text}`;
  return text || `${index + 1})`;
}

/** Тело варианта: нумерованные задания, варианты ответов, место под рисунок. */
export function buildVariantHtml(input: {
  title: string;
  subject?: string | null;
  topic?: string | null;
  questions: ExportQuestion[];
}): string {
  const parts: string[] = [];
  parts.push(`<h2>${escapeHtml(input.title || "Вариант")}</h2>`);
  const meta = [input.subject, input.topic].filter(Boolean).map((value) => escapeHtml(String(value)));
  if (meta.length) parts.push(`<p><em>${meta.join(" · ")}</em></p>`);

  input.questions.forEach((question, index) => {
    const text = String(question?.text ?? question?.stem ?? "").trim();
    parts.push(`<p><strong>${index + 1}.</strong> ${escapeHtml(text)}</p>`);
    const media = (question?.media || []).map((item) => (item ?? {}) as Record<string, unknown>).find((item) => String(item.url ?? "").trim());
    if (media?.url) {
      // Картинку не встраиваем в docx (нет загрузки внешних файлов в zip),
      // но место и подпись нужны: иначе задание «что изображено» печатается пустым.
      parts.push(`<p>[рисунок: ${escapeHtml(String(media.label ?? "к заданию"))}]</p>`);
    }
    const options = (question?.options || []).filter(Boolean);
    if (options.length) {
      parts.push(`<p>${options.map((option, i) => escapeHtml(optionLabel(option, i))).join(" &nbsp;&nbsp; ")}</p>`);
    } else {
      parts.push(`<p>Ответ: ______________________________________________</p>`);
    }
    parts.push(`<p>&nbsp;</p>`);
  });

  // Лист ответов: таблица «номер — ответ», чтобы преподаватель мог проверить
  // работу без самого варианта перед глазами.
  parts.push(`<h2>Лист ответов</h2>`);
  parts.push(`<table>`);
  for (let i = 0; i < input.questions.length; i += 5) {
    const cells = input.questions.slice(i, i + 5).map((_, offset) => `<td>${i + offset + 1}</td>`);
    const blank = input.questions.slice(i, i + 5).map(() => `<td>&nbsp;</td>`);
    parts.push(`<tr>${cells.join("")}</tr><tr>${blank.join("")}</tr>`);
  }
  parts.push(`</table>`);
  return parts.join("");
}

/** Скачивает вариант как .docx. Сборка по клику: jszip подгружается динамически. */
export async function downloadVariantWord(input: {
  title: string;
  subject?: string | null;
  topic?: string | null;
  questions: ExportQuestion[];
}): Promise<void> {
  const html = buildVariantHtml(input);
  const blob = await buildDocxBlob({ title: input.title || "Вариант", html });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${(input.title || "variant").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 80)}.docx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Ссылку освобождаем не сразу: Safari на iOS открывает файл асинхронно.
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
