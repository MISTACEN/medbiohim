"use client";

/**
 * Извлечение текста из PDF в браузере — для «Тест по своему конспекту».
 *
 * Почему на клиенте: воркер PDF не разбирает (pdf.js требует DOM/canvas), а
 * гонять файл на сервер ради текста дороже, чем прочитать его локально.
 * Библиотека грузится динамически: пока PDF не выбран, в бандл не попадает.
 *
 * Сканы без текстового слоя вернут пустоту — вызывающий код должен сказать
 * об этом прямо, а не отправлять в генератор мусор.
 */
export async function extractPdfText(
  file: File,
  options: { maxChars?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<{ text: string; pages: number; truncated: boolean }> {
  const maxChars = options.maxChars ?? 12000;
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: string[] = [];
  let collected = "";

  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    options.onProgress?.(pageNumber, doc.numPages);
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const line = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ")
      .replace(/[ \t]+/g, " ")
      .trim();
    if (line) pages.push(line);
    collected = pages.join("\n");
    if (collected.length >= maxChars) break;
  }

  await doc.destroy();
  const text = collected.trim();
  return { text: text.slice(0, maxChars), pages: doc.numPages, truncated: text.length > maxChars };
}
