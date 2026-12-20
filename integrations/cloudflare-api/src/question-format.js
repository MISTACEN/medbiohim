/**
 * Единая нормализация тестовых вопросов.
 *
 * В базе исторически соседствуют несколько форматов закрытых вопросов:
 *   - options: ["текст", …], answer: "2"        (0-based индекс, старые банки);
 *   - options: [{label, correct}], answer: "3"  (готовые флаги);
 *   - options: ["1) …", …], answer: "3"         (нумерация внутри варианта, 1-based);
 *   - options: ["…"], answer: "Верный ответ: 2) …" (читаемый эталон физиологии);
 *   - options: ["…"], answer: "ньютон"           (эталон совпадает с текстом варианта);
 *   - options: ["…"], answer: "В"                (буква варианта).
 *
 * Модуль приводит всё это к одному виду: у каждого варианта есть `key`
 * (буква А/Б/В или исходный номер), `label` без служебной нумерации и
 * `correct`; текст эталона превращается в понятную строку
 * «Б) текст варианта» или «1) … → 2) …» для вопросов на последовательность.
 *
 * Модуль намеренно не бросает исключений и не ходит в сеть, чтобы его можно
 * было использовать и в Worker, и в тестах Node.
 */

// Канон типов вопроса: эти три набора — единственный источник правды.
// Воркер и легаси-планировщик импортируют их отсюда, чтобы не держать копий.
export const OPEN_TYPES = new Set([
  "open", "text", "open_text", "short_answer", "short_text", "short-text",
  "short-answer", "theory", "problem", "practical", "case", "clinical_case",
  "clinical-case", "preparation", "ticket", "essay", "task", "main",
  "formula", "structure_formula", "structure-formula",
]);

export const CLOSED_TYPES = new Set([
  "mcq", "mc", "multiple", "multi", "multiple_choice", "multiple-choice",
  "multi_choice", "multi-choice", "single", "single_choice", "single-choice",
  "closed", "choice", "test", "quiz", "ordering", "true_false", "true-false",
  "boolean", "yes_no", "match", "matching", "cloze", "fill_blanks", "fill-blanks",
]);

// Вопросы, где ответ — не выбор ключей, а текст по пропускам.
const CLOZE_TYPES = new Set(["cloze", "fill_blanks", "fill-blanks"]);
// Соответствие: answer — «правая1|правая2|…» в порядке левых вариантов.
export const MATCH_TYPES = new Set(["match", "matching"]);

const LETTER_KEYS = "АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШЩЭЮЯ".split("");

const CYRILLIC_LETTERS = {
  А: 0, Б: 1, В: 2, Г: 3, Д: 4, Е: 5, Ё: 5, Ж: 6, З: 7, И: 8, Й: 9,
  К: 10, Л: 11, М: 12, Н: 13, О: 14, П: 15, Р: 16, С: 17, Т: 18, У: 19,
  Ф: 20, Х: 21, Ц: 22, Ч: 23, Ш: 24, Щ: 25, Э: 26, Ю: 27, Я: 28,
};

const LATIN_LETTERS = {
  A: 0, B: 1, C: 2, D: 3, E: 4, F: 5, G: 6, H: 7, I: 8, J: 9,
  K: 10, L: 11, M: 12, N: 13, O: 14, P: 15, Q: 16, R: 17, S: 18,
  T: 19, U: 20, V: 21, W: 22, X: 23, Y: 24, Z: 25,
};

const HTML_ENTITIES = {
  "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">",
  "&quot;": '"', "&#39;": "'", "&apos;": "'",
};

/** Убирает HTML, чтобы сравнивать смысл, а не разметку. */
export function plainText(value) {
  return String(value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos);/g, (m) => HTML_ENTITIES[m] ?? " ");
}

/** Нормализация для сравнения ответов и вариантов. */
export function normalizedAnswer(value) {
  return plainText(value)
    .normalize("NFKC")
    .toLocaleLowerCase("ru")
    .replace(/ё/g, "е")
    .replace(/[—–−]/g, "-")
    .replace(/[«»„""'’]/g, " ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function letterIndex(token) {
  const value = String(token || "").trim();
  if (value.length !== 1) return -1;
  const upper = value.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(CYRILLIC_LETTERS, upper)) return CYRILLIC_LETTERS[upper];
  if (Object.prototype.hasOwnProperty.call(LATIN_LETTERS, upper)) return LATIN_LETTERS[upper];
  return -1;
}

function isLatinLetter(token) {
  return /^[A-Za-z]$/.test(String(token || ""));
}

function isCyrillicLetter(token) {
  return /^[А-ЯЁа-яё]$/.test(String(token || ""));
}

/**
 * Служебная нумерация варианта: «1) …», «(2) …», «А. …».
 * Не считает нумерацией «60-63 %» или «2,4-ДНФГ».
 */
function optionMarker(label) {
  const raw = String(label ?? "");
  const close = /^\s*\(?([0-9]{1,2}|[А-ЯЁа-яёA-Za-z])\)\s*/.exec(raw);
  if (close) return { key: close[1].toUpperCase(), text: raw.slice(close[0].length).trim() };
  const numericDotted = /^\s*([0-9]{1,2})[.:\-–]\s+/.exec(raw);
  if (numericDotted) return { key: numericDotted[1], text: raw.slice(numericDotted[0].length).trim() };
  // «Г. Галилеем» — это фамилия с инициалом, а не маркер «Г.». Буквенный
  // маркер через точку считаем только перед строчным словом: «А. вариант».
  const letterDotted = /^\s*([А-ЯЁA-Z])\.\s+(?=\p{Ll})/u.exec(raw);
  if (letterDotted) return { key: letterDotted[1].toUpperCase(), text: raw.slice(letterDotted[0].length).trim() };
  return null;
}

/** Разбирает options из JSON/JSONB/массива в плоскую структуру. */
export function parseOptions(raw) {
  let value = raw;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    try {
      value = JSON.parse(trimmed);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  const parsed = [];
  for (const item of value) {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const label = String(
        item.label ?? item.text ?? item.title ?? item.value ?? item.option ?? "",
      ).trim();
      if (!label) continue;
      parsed.push({
        id: item.id != null ? String(item.id) : undefined,
        key: item.key != null ? String(item.key) : undefined,
        label,
        rawLabel: label,
        correct:
          item.correct === true ||
          item.is_correct === true ||
          item.isCorrect === true ||
          item.is_answer === true ||
          item.isAnswer === true,
      });
    } else {
      const label = String(item ?? "").trim();
      if (!label) continue;
      parsed.push({ label, rawLabel: label, correct: false });
    }
  }
  return parsed;
}

function withKeys(options) {
  if (!options.length) return [];
  const markers = options.map((option) => optionMarker(option.rawLabel));
  const numericMarkers = markers.every((marker) => marker && /^[0-9]+$/.test(marker.key));
  const letterMarkers = markers.every((marker) => marker && /^[А-ЯЁA-Z]$/i.test(marker.key));
  return options.map((option, index) => {
    const marker = markers[index];
    let key;
    if (numericMarkers) key = String(index + 1);
    else if (letterMarkers && !marker) key = LETTER_KEYS[index] || String(index + 1);
    else if (letterMarkers) key = marker.key.toUpperCase();
    else if (marker) key = marker.key.toUpperCase();
    else if (option.key) key = String(option.key).toUpperCase();
    else key = LETTER_KEYS[index] || String(index + 1);
    const label = marker ? marker.text : option.label;
    return {
      ...option,
      label: label || option.label,
      key,
      marker: marker ? marker.key : null,
    };
  });
}

function findOptionByText(options, text) {
  const target = normalizedAnswer(text);
  if (!target) return -1;
  const matches = [];
  options.forEach((option, index) => {
    if (normalizedAnswer(option.label) === target) matches.push(index);
  });
  return matches.length === 1 ? matches[0] : -1;
}

function findOptionByMarker(options, number) {
  const token = String(number);
  const matches = [];
  options.forEach((option, index) => {
    const marker = optionMarker(option.rawLabel);
    if (marker && marker.key === token && /^[0-9]+$/.test(marker.key)) matches.push(index);
  });
  return matches.length === 1 ? matches[0] : -1;
}

function splitTokens(value) {
  return String(value || "")
    .split(/[,;/|]|\s+и\s+/i)
    .map((token) => token.trim())
    .filter(Boolean);
}

/** Пары «2) текст» из читаемого эталона. */
function readablePairs(answer) {
  const source = String(answer || "");
  if (!source.includes(")")) return [];
  const pairs = [];
  // Хвостовая «;» и двойная «;;» — обычный формат физиологии; поэтому
  // режем по «;» без lookahead, иначе одиночная пара с «;» не находится.
  const regex = /([0-9]{1,2})\)\s*([^;]+)/g;
  let match;
  while ((match = regex.exec(source))) {
    const text = match[2].trim();
    if (text) pairs.push({ number: Number(match[1]), text });
  }
  return pairs;
}

function stripAnswerPrefix(value) {
  return String(value ?? "")
    .replace(/^\s*(?:верный|правильный|эталонный|correct|reference)\s*ответ\s*[:\-–]\s*/i, "")
    .trim();
}

/**
 * Сопоставляет эталон с вариантами.
 * @returns {{indexes:number[], order:number[]|null, method:string}}
 */
export function resolveCorrectIndexes(options, answer) {
  const list = Array.isArray(options) ? options : [];
  const length = list.length;
  const flagged = [];
  list.forEach((option, index) => {
    if (option && option.correct === true) flagged.push(index);
  });
  if (flagged.length) return { indexes: flagged, order: null, method: "options.correct" };

  const raw = stripAnswerPrefix(answer);
  if (!raw) return { indexes: [], order: null, method: "empty" };

  // 1. Читаемый эталон: «Верный ответ: 2) тормозится».
  const pairs = readablePairs(raw);
  if (pairs.length) {
    const indexes = [];
    for (const pair of pairs) {
      const byText = findOptionByText(list, pair.text);
      if (byText >= 0) indexes.push(byText);
      else if (pair.number >= 1 && pair.number <= length) indexes.push(pair.number - 1);
    }
    if (indexes.length) {
      return { indexes: [...new Set(indexes)].sort((a, b) => a - b), order: null, method: "readable" };
    }
  }

  // 2. Эталон целиком совпадает с текстом варианта: «ньютон», «0», «5».
  const byWholeText = findOptionByText(list, raw);
  if (byWholeText >= 0) return { indexes: [byWholeText], order: null, method: "text" };

  // 3. Буквенный эталон: «В», «Б», «a, c».
  const tokens = splitTokens(raw);
  if (tokens.length && tokens.every((token) => isLatinLetter(token) || isCyrillicLetter(token))) {
    const indexes = tokens.map(letterIndex).filter((index) => index >= 0 && index < length);
    if (indexes.length === tokens.length) {
      return {
        indexes: [...new Set(indexes)].sort((a, b) => a - b),
        order: null,
        method: "letter",
      };
    }
  }

  // 4. Числовой эталон.
  if (/^[0-9]+$/.test(raw)) {
    const number = Number(raw);
    const byMarker = findOptionByMarker(list, number);
    if (byMarker >= 0) return { indexes: [byMarker], order: null, method: "marker" };

    // Исторические банки (legacy_ticks, histology-mbh, local) хранят 0-based индекс.
    if (number >= 0 && number < length) {
      return { indexes: [number], order: null, method: "index-0" };
    }
    // Крайний случай: 1-based номер последнего варианта.
    if (number >= 1 && number <= length) {
      return { indexes: [number - 1], order: null, method: "index-1" };
    }
    // Вопрос на последовательность: «123» = 1 → 2 → 3.
    if (raw.length > 1) {
      const digits = raw.split("").map(Number);
      if (digits.every((digit) => digit >= 1 && digit <= length)) {
        return { indexes: [], order: digits.map((digit) => digit - 1), method: "sequence" };
      }
    }
    return { indexes: [], order: null, method: "unresolved" };
  }

  // 5. Несколько чисел через запятую: «1,3» / «1;3».
  if (tokens.length > 1 && tokens.every((token) => /^[0-9]+$/.test(token))) {
    const indexes = [];
    for (const token of tokens) {
      const number = Number(token);
      const byMarker = findOptionByMarker(list, number);
      if (byMarker >= 0) indexes.push(byMarker);
      else if (number >= 0 && number < length) indexes.push(number);
      else if (number >= 1 && number <= length) indexes.push(number - 1);
    }
    if (indexes.length === tokens.length) {
      return {
        indexes: [...new Set(indexes)].sort((a, b) => a - b),
        order: null,
        method: "multi",
      };
    }
  }

  return { indexes: [], order: null, method: "unresolved" };
}

/** Человекочитаемый эталон по уже нормализованным вариантам. */
export function buildAnswerDisplay(options, resolution, answer) {
  const list = Array.isArray(options) ? options : [];
  if (resolution?.order?.length) {
    return resolution.order
      .map((index) => {
        const option = list[index];
        return option ? `${option.key}) ${option.label}` : "";
      })
      .filter(Boolean)
      .join(" → ");
  }
  if (resolution?.indexes?.length) {
    return resolution.indexes
      .map((index) => {
        const option = list[index];
        return option ? `${option.key}) ${option.label}` : "";
      })
      .filter(Boolean)
      .join("; ");
  }
  return String(answer ?? "").trim();
}

/**
 * Извлекает варианты, записанные прямо в тексте вопроса:
 * «…? 1) … 2) … 3) …» или «…?\nА) …\nБ) …».
 * Возвращает null, если список не похож на варианты ответа.
 */
export function extractOptionsFromText(text) {
  const source = plainText(text).replace(/\r\n/g, "\n").trim();
  if (source.length < 12) return null;

  const attempts = [
    { regex: /(?:^|\n)\s*([0-9]{1,2})[).]\s+/g, kind: "number" },
    { regex: /(?:^|\n)\s*([А-ЯЁA-Z])[).]\s+/g, kind: "letter" },
    { regex: /(?:^|\s)([0-9]{1,2})[).]\s+/g, kind: "number" },
    { regex: /(?:^|\s)([А-ЯЁA-Z])[).]\s+/g, kind: "letter" },
  ];

  for (const attempt of attempts) {
    const matches = [...source.matchAll(attempt.regex)];
    if (matches.length < 2) continue;
    const keys = matches.map((match) => match[1].toUpperCase());
    const valid = attempt.kind === "number"
      ? keys.every((key, index) => key === String(index + 1))
      : keys.every((key, index) => (letterIndex(key) | 0) === index);
    if (!valid) continue;

    const first = matches[0];
    const stem = source.slice(0, first.index).replace(/[\s:;,.\-–—]+$/, "").trim();
    if (stem.length < 8) continue;

    const options = [];
    let broken = false;
    for (let index = 0; index < matches.length; index += 1) {
      const start = matches[index].index + matches[index][0].length;
      const end = index + 1 < matches.length ? matches[index + 1].index : source.length;
      const label = source.slice(start, end).replace(/\s+/g, " ").trim();
      if (label.length < 1 || label.length > 800) {
        broken = true;
        break;
      }
      options.push(label);
    }
    if (broken || options.length < 2) continue;
    return { stem, options, keys };
  }
  return null;
}

/**
 * Полная нормализация вопроса.
 *
 * @param {{type?:string,text?:string,body?:string,answer?:unknown,options?:unknown}} input
 * @param {{extractTextOptions?:boolean}} [settings]
 */
export function normalizeQuestion(input, settings = {}) {
  let type = String(input?.type || "open").toLowerCase();
  const explanation = input?.explanation == null ? null : String(input.explanation);
  let text = String(input?.text ?? input?.body ?? "");
  const answer = input?.answer == null ? "" : String(input.answer);
  let options = withKeys(parseOptions(input?.options));

  // Верно/неверно: два фиксированных варианта, если автор их не заполнил.
  if ((type === "true_false" || type === "true-false" || type === "boolean" || type === "yes_no") && options.length < 2) {
    options = withKeys(parseOptions([
      { label: "Верно", correct: /^(\s*(верно|true|да|1)\s*[,;]?\s*)?$/i.test(answer) || answer.trim().toLowerCase() === "верно" || answer.trim().toLowerCase() === "true" || answer.trim().toLowerCase() === "да" },
      { label: "Неверно", correct: !( /^(\s*(верно|true|да|1)\s*[,;]?\s*)?$/i.test(answer) || answer.trim().toLowerCase() === "верно" || answer.trim().toLowerCase() === "true" || answer.trim().toLowerCase() === "да" ) },
    ]));
    type = "true_false";
  }

  // Закрытый вопрос без массива options, но с вариантами в тексте.
  if (
    settings.extractTextOptions &&
    options.length < 2 &&
    (CLOSED_TYPES.has(type) || options.length >= 2)
  ) {
    const extracted = extractOptionsFromText(text);
    if (extracted) {
      const candidate = withKeys(parseOptions(extracted.options.map((label, index) => ({
        label: `${extracted.keys?.[index] ?? index + 1}) ${label}`,
      }))));
      const candidateResolution = resolveCorrectIndexes(candidate, answer);
      if (candidateResolution.indexes.length || candidateResolution.order) {
        options = candidate;
        text = extracted.stem;
      }
    }
  }

  const resolution = resolveCorrectIndexes(options, answer);
  const correct = new Set(resolution.indexes);
  const normalizedOptions = options.map((option, index) => ({
    key: option.key,
    label: option.label,
    ...(option.id ? { id: option.id } : {}),
    correct: correct.has(index),
  }));

  // Если тип не задан явно (например, exam_questions), вопрос с вариантами — закрытый.
  const explicitlyOpen = OPEN_TYPES.has(type);
  const isClosed = normalizedOptions.length >= 2
    ? !explicitlyOpen || CLOSED_TYPES.has(type)
    : CLOSED_TYPES.has(type);

  const resolved = resolution.indexes.length > 0 || Boolean(resolution.order);
  const correctKeys = resolution.indexes.map((index) => normalizedOptions[index]?.key).filter(Boolean);

  return {
    type,
    text,
    answer,
    explanation: explanation || null,
    is_closed: isClosed,
    options: normalizedOptions,
    correct_keys: correctKeys,
    correct_indexes: resolution.indexes,
    order_indexes: resolution.order || [],
    requires_order: Boolean(resolution.order?.length),
    allow_multiple: resolution.indexes.length > 1,
    resolution: resolution.method,
    resolved,
    answer_display: isClosed
      ? buildAnswerDisplay(normalizedOptions, resolution, answer)
      : answer,
  };
}

/** Варианты без признака правильности (для режима экзамена). */
export function publicOptions(question, reveal = true) {
  const options = Array.isArray(question?.options) ? question.options : [];
  return options.map((option) => {
    const out = { key: option.key, label: option.label };
    // Блок 1: картинка варианта (workshop_item_files.id) едет к клиенту —
    // рендерится через /workshop/items/:source_item_id/files/:image_file_id.
    if (option.image_file_id) out.image_file_id = option.image_file_id;
    if (reveal) out.correct = option.correct === true;
    return out;
  });
}

/**
 * Перемешивает варианты закрытого вопроса (Fisher–Yates) и переназначает
 * ключи по новой позиции — защита от составителей, забывших перемешать
 * варианты вручную. Флаг correct едет вместе с вариантом, поэтому эталон
 * остаётся верным: все пути (выдача и проверка) пересчитывают correct/ключи
 * из одного и того же снимка через parseOptions → options.correct.
 *
 * Вопросы на порядок (requires_order/sequence) не трогаем — там порядок и
 * есть ответ. Вызов должен происходить в момент построения снимка сессии,
 * чтобы порядок был фиксированным на всю попытку.
 * @param {{options?: Array<{key?:string,label:string,correct?:boolean,id?:string}>, is_closed?:boolean, requires_order?:boolean, order_indexes?:number[]}|null} question
 */
export function shuffleQuestionOptions(question) {
  if (!question || !Array.isArray(question.options) || question.options.length < 2) return question;
  if (question.is_closed === false) return question;
  if (question.requires_order || (Array.isArray(question.order_indexes) && question.order_indexes.length)) return question;
  const shuffled = [...question.options];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  // Ключи по новой позиции: цифры, если у автора была цифровая нумерация,
  // иначе буквы (LETTER_KEYS). Так бейджи на экране идут по порядку, а не «В, А, Б».
  const numeric = shuffled.every((option) => /^[0-9]+$/.test(String(option?.key ?? "")));
  return {
    ...question,
    options: shuffled.map((option, index) => ({
      ...option,
      key: numeric ? String(index + 1) : (LETTER_KEYS[index] || String(index + 1)),
    })),
  };
}

function optionIndexForToken(question, token) {
  const options = Array.isArray(question?.options) ? question.options : [];
  const value = String(token ?? "").trim();
  if (!value) return -1;

  const byKey = options.findIndex((option) => String(option.key).toUpperCase() === value.toUpperCase());
  if (byKey >= 0) return byKey;

  const byText = findOptionByText(options, value);
  if (byText >= 0) return byText;

  const letter = letterIndex(value);
  if (letter >= 0 && letter < options.length) return letter;

  if (/^[0-9]+$/.test(value)) {
    const number = Number(value);
    const byMarker = findOptionByMarker(options, number);
    if (byMarker >= 0) return byMarker;
    if (number >= 0 && number < options.length) return number;
    if (number >= 1 && number <= options.length) return number - 1;
  }
  return -1;
}

function parseGiven(given) {
  if (Array.isArray(given)) return given.map(String).filter(Boolean);
  if (typeof given === "string") {
    const trimmed = given.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
      } catch {
        /* обычная строка */
      }
    }
    return splitTokens(trimmed);
  }
  if (given == null) return [];
  return [String(given)];
}

/**
 * Проверка ответа на закрытый вопрос.
 * @returns {{is_correct:boolean|null, selected_keys:string[], correct_keys:string[]}}
 */
export function gradeClosedAnswer(question, given) {
  const options = Array.isArray(question?.options) ? question.options : [];
  const tokens = parseGiven(given);

  // Пропуски: эталон «a|b|c», ответ студента «x; y; z» (или JSON-массив).
  // Сравниваем по пропускам: регистр, ё/е и лишние пробелы не влияют.
  if (CLOZE_TYPES.has(question?.type)) {
    const expected = String(question?.answer || "")
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean);
    if (!expected.length) {
      return { is_correct: null, selected_keys: tokens, correct_keys: [] };
    }
    const givenParts = String(
      Array.isArray(given) ? given.join(";") : given ?? "",
    )
      .split(/[;,|]/)
      .map((part) => part.trim())
      .filter(Boolean);
    const isCorrect =
      givenParts.length === expected.length &&
      expected.every((part, index) => normalizedAnswer(part) === normalizedAnswer(givenParts[index] || ""));
    return {
      is_correct: isCorrect,
      selected_keys: givenParts,
      correct_keys: expected,
    };
  }

  // Соответствие: эталон «правая1|правая2|…» в порядке левых вариантов,
  // ответ — выбранные правые в том же порядке.
  if (MATCH_TYPES.has(question?.type)) {
    const expected = String(question?.answer || "")
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean);
    if (!expected.length) {
      return { is_correct: null, selected_keys: tokens, correct_keys: [] };
    }
    // Клиент присылает выбранные правые части JSON-массивом. Раньше строка
    // разбиралась по ";" и "|", и весь массив оставался одним токеном —
    // поэтому верный ответ на соответствие никогда не засчитывался.
    const rawGiven = (() => {
      if (Array.isArray(given)) return given;
      const text = String(given ?? "").trim();
      if (text.startsWith("[")) {
        try {
          const arr = JSON.parse(text);
          if (Array.isArray(arr)) return arr;
        } catch {}
      }
      return text.split(/[;|]/);
    })();
    const givenParts = rawGiven.map((part) => String(part ?? "").trim()).filter(Boolean);
    const isCorrect =
      givenParts.length === expected.length &&
      expected.every((part, index) => normalizedAnswer(part) === normalizedAnswer(givenParts[index] || ""));
    return {
      is_correct: isCorrect,
      selected_keys: givenParts,
      correct_keys: expected,
    };
  }

  // Последовательность: «132» или «1,3,2».
  if (question?.order_indexes?.length) {
    const sequence = tokens
      .join("")
      .replace(/[^0-9]/g, "")
      .split("")
      .map((digit) => Number(digit) - 1)
      .filter((index) => index >= 0);
    const expected = question.order_indexes;
    const isCorrect =
      sequence.length === expected.length && sequence.every((value, index) => value === expected[index]);
    return {
      is_correct: isCorrect,
      selected_keys: tokens,
      correct_keys: expected.map((index) => options[index]?.key).filter(Boolean),
    };
  }

  const correctIndexes = options
    .map((option, index) => (option.correct === true ? index : -1))
    .filter((index) => index >= 0);
  if (!correctIndexes.length) {
    return { is_correct: null, selected_keys: tokens, correct_keys: [] };
  }

  const selected = new Set();
  for (const token of tokens) {
    const index = optionIndexForToken(question, token);
    if (index >= 0) selected.add(index);
  }
  const expected = new Set(correctIndexes);
  const isCorrect =
    selected.size === expected.size && [...selected].every((index) => expected.has(index));
  return {
    is_correct: isCorrect,
    selected_keys: [...selected].map((index) => options[index]?.key).filter(Boolean),
    correct_keys: correctIndexes.map((index) => options[index]?.key).filter(Boolean),
  };
}

/** Совместимость: открытый ответ сравниваем по нормализованному тексту. */
/** Форма «без пробелов и дефисов»: «цис-транс-изомерия» = «цистрансизомерия». */
function squashed(value) {
  return String(value || "").replace(/\s+/g, "");
}

/**
 * Варианты написания эталона: сам эталон, текст без скобок, содержимое скобок,
 * элементы перечислений через запятую, «;», «/» и «или».
 * Пример: «Цис-транс-изомерия (геометрическая, π-диастереомерия)» даёт
 * «цис-транс-изомерия», «геометрическая», «π-диастереомерия».
 */
export function answerVariants(expected) {
  const text = plainText(expected);
  const variants = new Set([text]);
  const withoutParens = text.replace(/\([^)]*\)/g, " ");
  variants.add(withoutParens);
  const groups = text.match(/\(([^)]*)\)/g) || [];
  for (const group of groups) {
    const inner = group.slice(1, -1);
    variants.add(inner);
    for (const part of inner.split(/[,;]/)) variants.add(part);
  }
  for (const base of [...variants]) {
    for (const part of String(base).split(/[;/]|\s+или\s+/i)) variants.add(part);
  }
  return [...variants].map((value) => String(value).trim()).filter(Boolean);
}

/** Расстояние Левенштейна с ранним выходом — только чтобы прощать опечатки. */
function editDistance(a, b, limit) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      row.push(value);
      if (value < best) best = value;
    }
    if (best > limit) return limit + 1;
    prev = row;
  }
  return prev[b.length];
}

/** Опечатка, а не другой ответ: короткие ответы прощаем на 1 символ, длинные на 2. */
function typoClose(given, reference) {
  if (given.length < 4) return false;
  const limit = given.length >= 12 ? 2 : 1;
  if (given.length >= 8 && reference.includes(given)) return true;
  return editDistance(given, reference, limit) <= limit;
}

/**
 * Проверка открытого ответа: точное совпадение больше не единственный критерий.
 * Студент пишет «цистрансизомерия», эталон — «Цис-транс-изомерия
 * (геометрическая, π-диастереомерия)»: это верный ответ, и он засчитывается.
 */
export function gradeOpenAnswer(expected, given) {
  const target = normalizedAnswer(expected);
  const actual = normalizedAnswer(given);
  if (!target) return null;
  if (!actual) return false;
  if (target === actual) return true;

  const givenSquash = squashed(actual);
  if (givenSquash.length < 3) return false;

  for (const variant of answerVariants(expected)) {
    const reference = normalizedAnswer(variant);
    if (!reference) continue;
    const referenceSquash = squashed(reference);
    if (referenceSquash === givenSquash) return true;
    // Краткая форма названия: «цистрансизомерия» ⊂ «цистрансизомерия…».
    if (givenSquash.length >= 5 && referenceSquash.startsWith(givenSquash)) return true;
    // Студент добавил пояснение к точному термину: «геометрическая изомерия».
    if (referenceSquash.length >= 5 && givenSquash.startsWith(referenceSquash) && givenSquash.length - referenceSquash.length <= 15) return true;
    // Опечатки и слитное написание отдельных слов.
    if (typoClose(givenSquash, referenceSquash)) return true;
  }
  return false;
}

export const questionFormatTypes = {
  open: [...OPEN_TYPES],
  closed: [...CLOSED_TYPES],
};

/**
 * Правые части задания «установите соответствие» для показа ДО проверки.
 *
 * Эталон — «правая1|правая2|…», правые части видны студенту как варианты
 * выбора (это условие задания, а не ответ), поэтому их можно отдавать.
 */
export function matchRightsOf(question) {
  const type = String(question?.type || "").toLowerCase();
  if (!MATCH_TYPES.has(type)) return [];
  return [...new Set(
    String(question?.answer || "")
      .split("|")
      .map((part) => part.trim())
      .filter(Boolean),
  )];
}
