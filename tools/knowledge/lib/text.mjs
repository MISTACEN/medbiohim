/**
 * Текст лекции -> нормализованный текст -> чанки.
 *
 * Правила (docs/KNOWLEDGE-INDEX.md):
 *  - чанк 600-1200 знаков, границы — абзацы и заголовки;
 *  - резка ничего не выбрасывает: склейка чанков через пустую строку даёт
 *    исходник с точностью до пробельных символов;
 *  - ссылочные блоки (```quiz, ```image) знанием не являются: quiz состоит из
 *    UUID тестов, image — из пути к картинке. Вместо image остаётся подпись,
 *    quiz пропускается. Всё остальное (включая ```base и ```mermaid)
 *    сохраняется.
 */

export const MIN_CHUNK = 600;
export const MAX_CHUNK = 1200;

/** BOM, переводы строк — к одному виду. */
export function normalizeText(raw) {
  let text = String(raw ?? "");
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  return text.replace(/\r\n?/g, "\n");
}

/**
 * Frontmatter лекции: `id`, `title`, `topic`, `status`.
 * Парсим только плоские `key: value` — вложенных нет.
 */
export function splitFrontmatter(text) {
  const normalized = normalizeText(text);
  const match = /^---\n([\s\S]*?)\n---\n?/.exec(normalized);
  if (!match) return { meta: {}, body: normalized };
  const meta = {};
  for (const line of match[1].split("\n")) {
    const pair = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (pair) meta[pair[1]] = pair[2].trim();
  }
  return { meta, body: normalized.slice(match[0].length) };
}

function imageCaption(json) {
  try {
    const value = JSON.parse(json);
    if (value && typeof value === "object") {
      const caption = typeof value.caption === "string" ? value.caption.trim() : "";
      const alt = typeof value.alt === "string" ? value.alt.trim() : "";
      return caption || alt;
    }
  } catch {
    // Битый JSON у картинки — не повод терять лекцию.
  }
  return "";
}

/**
 * Тело лекции -> индексируемый текст.
 * Возвращает `{ text, dropped }`, где `dropped` — счётчики пропущенных блоков.
 */
export function prepareBody(body) {
  const lines = normalizeText(body).split("\n");
  const out = [];
  const dropped = { image: 0, quiz: 0, keptBlocks: 0 };
  let fence = null;
  let buffer = [];

  const flushFence = () => {
    const language = fence.language;
    const inner = buffer.join("\n").trim();
    if (language === "image") {
      dropped.image += 1;
      const caption = imageCaption(inner);
      if (caption) out.push(`[Илл.: ${caption}]`);
    } else if (language === "quiz") {
      dropped.quiz += 1;
    } else if (language === "base") {
      // Глоссарий: определения — это знание, маркеры ```base — нет.
      dropped.keptBlocks += 1;
      if (inner) out.push(inner);
    } else {
      dropped.keptBlocks += 1;
      if (inner) out.push("```" + language + "\n" + inner + "\n```");
    }
    buffer = [];
    fence = null;
  };

  for (const line of lines) {
    if (fence) {
      if (/^```\s*$/.test(line)) flushFence();
      else buffer.push(line);
      continue;
    }
    const open = /^```([a-z0-9-]*)\s*$/i.exec(line);
    if (open) {
      fence = { language: (open[1] || "").toLowerCase() };
      buffer = [];
      continue;
    }
    out.push(line);
  }
  // Незакрытый блок (обрезанный файл) не выбрасываем.
  if (fence) flushFence();

  const text = out
    .join("\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return { text, dropped };
}

/** Абзацы и заголовки. Блоки разделены пустой строкой. */
export function splitBlocks(text) {
  return text
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
}

function isHeadingBlock(block) {
  return /^#{1,6}\s/.test(block);
}

export function headingLabel(block) {
  return block.replace(/^#{1,6}\s+/, "").trim().slice(0, 160);
}

/**
 * Блок длиннее лимита: режем по строкам, затем по границам предложений,
 * в последний момент — по символу. Ни один символ не теряется.
 */
export function splitLongBlock(block, max = MAX_CHUNK) {
  if (block.length <= max) return [block];
  const pieces = [];
  let rest = block;
  while (rest.length > max) {
    let cut = -1;
    const newline = rest.lastIndexOf("\n", max);
    if (newline > max * 0.5) cut = newline;
    if (cut === -1) {
      const window = rest.slice(0, max);
      const sentence = Math.max(
        window.lastIndexOf(". "),
        window.lastIndexOf("! "),
        window.lastIndexOf("? "),
        window.lastIndexOf("; "),
        window.lastIndexOf(": ")
      );
      cut = sentence > max * 0.5 ? sentence + 1 : max;
    }
    const piece = rest.slice(0, cut).trim();
    if (piece) pieces.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) pieces.push(rest);
  return pieces;
}

/**
 * Текст -> чанки. `heading` — заголовок, с которого начался чанк (для отладки;
 * в сам чанк он уже входит текстом).
 */
export function chunkText(text, { min = MIN_CHUNK, max = MAX_CHUNK } = {}) {
  const blocks = splitBlocks(text);
  const chunks = [];
  let current = [];
  let size = 0;
  let heading = "";
  let currentHeading = "";

  const flush = () => {
    if (!current.length) return;
    chunks.push({ text: current.join("\n\n"), heading: currentHeading });
    current = [];
    size = 0;
    currentHeading = "";
  };

  for (const block of blocks) {
    const blockIsHeading = isHeadingBlock(block);
    if (blockIsHeading) heading = headingLabel(block);
    const pieces = splitLongBlock(block, max);
    pieces.forEach((piece, index) => {
      const startsHeading = blockIsHeading && index === 0;
      const extra = current.length ? 2 + piece.length : piece.length;
      if (current.length && (size + extra > max || (startsHeading && size >= min))) flush();
      if (!current.length) currentHeading = heading;
      current.push(piece);
      size += current.length > 1 ? 2 + piece.length : piece.length;
    });
  }
  flush();

  // Недобор до min склеиваем с соседом, если получается в пределах max.
  const merged = [];
  for (const chunk of chunks) {
    const previous = merged[merged.length - 1];
    if (previous && previous.text.length < min && previous.text.length + 2 + chunk.text.length <= max) {
      merged[merged.length - 1] = {
        text: previous.text + "\n\n" + chunk.text,
        heading: previous.heading,
      };
    } else {
      merged.push(chunk);
    }
  }
  for (let i = merged.length - 1; i > 0; i -= 1) {
    const chunk = merged[i];
    const previous = merged[i - 1];
    if (chunk.text.length < min && previous.text.length + 2 + chunk.text.length <= max) {
      merged[i - 1] = {
        text: previous.text + "\n\n" + chunk.text,
        heading: previous.heading,
      };
      merged.splice(i, 1);
    }
  }

  // Остаток («хвост» перед блоком ровно в лимит) добираем из следующего чанка:
  // иначе первый чанк лекции мог быть в 40 знаков и выпадал из поиска.
  for (let i = 0; i < merged.length - 1; i += 1) {
    const chunk = merged[i];
    if (chunk.text.length >= min) continue;
    const next = merged[i + 1];
    // Последний чанк источника коротким быть вправе — из него можно добрать
    // недостающие знаки без риска сделать коротким ещё один «средний» чанк.
    const nextIsLast = i + 1 === merged.length - 1;
    // Одна граница может отдать на пару знаков меньше нужного (trim) —
    // добираем вторым куском, пока чанк не дорастёт до min.
    for (let attempt = 0; attempt < 4 && chunk.text.length < min; attempt += 1) {
      const need = min - chunk.text.length + 12;
      // Сосед может отдать кусок и опуститься ниже min: он добирается на
      // следующем шаге, а хвост вправе остаться коротким (это последний чанк).
      if (need <= 0) break;
      if (!nextIsLast && next.text.length - need < 200) break;
      const boundary = boundaryAt(next.text, need);
      // Границы нет (слово длиннее зазора) — режем по символу, как в splitLongBlock.
      const cut = boundary > 0 ? boundary : Math.min(need, next.text.length);
      if (cut <= 0) break;
      chunk.text = `${chunk.text}\n\n${next.text.slice(0, cut).trim()}`;
      next.text = next.text.slice(cut).trim();
    }
  }

  return merged;
}

/** Ближайшая к `limit` граница абзаца/предложения/слова внутри текста. */
function boundaryAt(text, limit) {
  const window = text.slice(0, Math.min(limit, text.length));
  const tiers = [
    () => lastMatchEnd(window, /\n\n/g, 2),
    () => lastMatchEnd(window, /[.!?…]\s/g, 1),
    () => lastMatchEnd(window, /\n/g, 1),
    () => lastMatchEnd(window, /\s/g, 1),
  ];
  for (const tier of tiers) {
    const cut = tier();
    if (cut > limit * 0.3) return cut;
  }
  return -1;
}

function lastMatchEnd(text, pattern, tail) {
  let cut = -1;
  let match;
  while ((match = pattern.exec(text))) cut = match.index + tail;
  return cut;
}

/** Для тестов и отчёта: текст без пробелов — сравнение «ничего не потеряно». */
export function squeeze(text) {
  return String(text ?? "").replace(/\s+/g, "");
}
