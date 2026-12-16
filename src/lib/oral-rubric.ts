/**
 * У-802: рубрика устного ответа.
 *
 * Развёрнутый (устный) ответ нельзя оценивать построчным сравнением с эталоном,
 * поэтому студенту показывается разбор по тезисам: что из обязательных тезисов
 * эталона прозвучало, что пропущено, сколько причинно-следственных связей
 * названо и уточняющий вопрос по первому пропуску.
 *
 * Здесь только чистая логика без сети и React: сопоставление идёт по
 * нормализованным значимым словам (нижний регистр, ё→е, без пунктуации,
 * с отбрасыванием окончаний и служебных слов). Тезис считается названным,
 * если в ответе есть не меньше 0.6 его значимых слов.
 */

export type OralLink = { from: string; to: string };

export type OralRubricOptions = {
  /** Обязательные тезисы эталона — по строке на тезис. */
  requiredPoints: string[];
  /** Причинно-следственные связи между тезисами (from → to). */
  links?: OralLink[];
  /** Тема/вопрос для уточняющего вопроса. */
  topic?: string;
};

export type OralRubricResult = {
  /** Тезисы, прозвучавшие в ответе (в порядке эталона). */
  hit: string[];
  /** Пропущенные тезисы (в порядке эталона). */
  miss: string[];
  /** Доля названных тезисов, 0..1. */
  coverage: number;
  /** Сколько причинно-следственных связей названо (оба конца связи в ответе). */
  linksHit: number;
  /** Уточняющий вопрос по первому пропуску или null, если тезисы все названы. */
  followUp: string | null;
};

/** Порог доли значимых слов тезиса, при которой тезис считается названным. */
export const ORAL_POINT_MATCH_THRESHOLD = 0.6;

const STOP_WORDS = new Set([
  "это", "этот", "эта", "эти", "тот", "та", "те", "как", "так", "там", "тут", "где", "когда",
  "если", "чтобы", "или", "либо", "тоже", "также", "еще", "уже", "только", "очень", "более",
  "менее", "между", "через", "после", "перед", "около", "почти", "затем", "потом", "при",
  "для", "без", "над", "под", "про", "чем", "тем", "что", "кто", "весь", "вся", "все", "свой",
  "своя", "свои", "свое", "который", "которая", "которые", "которое", "быть", "был", "была",
  "было", "были", "есть", "иметь", "имеет", "имеют", "может", "могут", "можно", "должен",
  "должна", "должны", "является", "являются", "происходит", "происходят", "называется",
  "называют", "например", "однако", "поэтому", "потому", "кроме", "среди", "внутри", "снаружи",
  "него", "нее", "них", "ним", "ними", "себя", "собой", "друг", "друга", "другой", "другая",
  "другие", "каждый", "любой", "она", "они", "оно", "его", "ее", "их", "нас", "вас", "ваш",
  "наша", "наши", "наш", "этом", "этого", "этому", "этим", "этой", "этих",
]);

/** Окончания, которые отбрасываются при грубом стемминге (от длинных к коротким). */
const ENDINGS = [
  "иями", "ями", "ами", "ого", "его", "ому", "ему", "ыми", "ими", "ией", "иям", "иях", "ость",
  "ение", "ание", "ация", "изм", "цией", "цией", "ов", "ев", "ей", "ой", "ий", "ый", "ая",
  "яя", "ое", "ее", "ые", "ие", "ую", "юю", "ам", "ям", "ах", "ях", "ом", "ем", "у", "ю",
  "а", "я", "о", "е", "ы", "и", "ь", "й",
];

/** Признаки причинно-следственной связи в тезисе. */
const CAUSAL_MARKER =
  /(поэтому|потому что|так как|следовательно|вследствие|в результате|приводит|приводят|за сч[её]т|благодаря|вслед за|затем|после этого|из-за|вед[её]т к|вызывает|обусловл)/i;

/** Нормализация текста: NFKC, нижний регистр, ё→е, без пунктуации. */
export function normalizeOralText(value: string): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Грубый стем: отбрасываем окончание, но оставляем не меньше трёх букв. */
function stemWord(word: string): string {
  if (word.length <= 4) return word;
  for (const ending of ENDINGS) {
    if (word.length - ending.length >= 3 && word.endsWith(ending)) {
      return word.slice(0, word.length - ending.length);
    }
  }
  return word;
}

/** Ключ сравнения словоформы: стем, срезанный до 5 букв (реполяризация/реполяризацией совпадут). */
function wordKey(word: string): string {
  const stem = stemWord(word);
  return stem.length >= 5 ? stem.slice(0, 5) : stem;
}

/** Значимые ключи текста: без служебных слов и цифр. */
function significantKeys(text: string): string[] {
  const normalized = normalizeOralText(text);
  if (!normalized) return [];
  const keys: string[] = [];
  for (const raw of normalized.split(" ")) {
    if (raw.length < 2) continue;
    if (STOP_WORDS.has(raw)) continue;
    if (/^\d+$/.test(raw)) continue;
    keys.push(wordKey(raw));
  }
  return keys;
}

/** Доля значимых слов тезиса, найденных в ответе. 0..1. */
function pointShare(point: string, answerKeySet: Set<string>): number {
  const keys = significantKeys(point);
  if (!keys.length) return 0;
  const matched = keys.filter((key) => answerKeySet.has(key)).length;
  return matched / keys.length;
}

function pointMatched(point: string, answerKeySet: Set<string>): boolean {
  if (!significantKeys(point).length) return false;
  return pointShare(point, answerKeySet) >= ORAL_POINT_MATCH_THRESHOLD;
}

function cleanPoint(point: string): string {
  return String(point ?? "").replace(/^[\s\-–—•*]+/, "").replace(/\s+/g, " ").trim();
}

function trimEndPunctuation(text: string): string {
  return text.replace(/[.;:!?]+$/u, "").trim();
}

/**
 * Разбивает эталон на обязательные тезисы: строки, предложения и части через «;».
 * Маркеры списков и markdown-разметка срезаются; пустые обрывки отбрасываются.
 */
export function pointsFromReference(reference: string, limit = 12): string[] {
  const raw = String(reference ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[*_`>#]+/g, " ")
    .replace(/^\s*\d+[).]\s*/gm, "");
  if (!raw.trim()) return [];
  const chunks = raw
    .split(/\n+|(?<=[.!?])\s+(?=[A-ZА-ЯЁ0-9])|;+/u)
    .map((part) => cleanPoint(part).replace(/[.;]+$/u, "").trim())
    .filter((part) => part.length >= 3);
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const part of chunks) {
    const key = normalizeOralText(part);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(part);
    if (unique.length >= limit) break;
  }
  return unique;
}

/**
 * Причинно-следственные связи эталона: соседний тезис с причинным маркером
 * («поэтому», «приводит», «вследствие»…) связывается с предыдущим.
 */
export function linksFromReference(points: string[]): OralLink[] {
  const links: OralLink[] = [];
  for (let index = 1; index < points.length; index += 1) {
    if (CAUSAL_MARKER.test(points[index])) {
      links.push({ from: points[index - 1], to: points[index] });
    }
  }
  return links;
}

/**
 * Оценка устного/свободного ответа по рубрике.
 *
 * @param answer — ответ студента (текст или расшифровка речи)
 * @param options.requiredPoints — обязательные тезисы эталона
 * @param options.links — причинно-следственные связи «откуда → куда»
 * @param options.topic — тема вопроса для уточняющего вопроса
 */
export function evaluateOralAnswer(answer: string, options: OralRubricOptions): OralRubricResult {
  const points = (Array.isArray(options?.requiredPoints) ? options.requiredPoints : [])
    .map(cleanPoint)
    .filter(Boolean);
  const links = Array.isArray(options?.links) ? options.links.filter((link) => link?.from && link?.to) : [];
  const answerText = String(answer ?? "");
  const answerKeys = new Set(significantKeys(answerText));

  const hit: string[] = [];
  const miss: string[] = [];
  for (const point of points) {
    if (pointMatched(point, answerKeys)) hit.push(point);
    else miss.push(point);
  }

  const coverage = points.length ? hit.length / points.length : 0;

  // Связь названа, если в ответе есть оба её конца: сначала ищем конец среди
  // тезисов эталона (сверяя по нормализованному тексту), иначе проверяем сам текст.
  const hitSet = new Set(hit.map((point) => normalizeOralText(point)));
  const satisfied = (fragment: string): boolean => {
    const normalized = normalizeOralText(fragment);
    if (hitSet.has(normalized)) return true;
    return pointMatched(fragment, answerKeys);
  };
  const linksHit = links.filter((link) => satisfied(link.from) && satisfied(link.to)).length;

  const topic = String(options?.topic ?? "").trim();
  const firstMiss = miss[0] ? trimEndPunctuation(miss[0]) : "";
  const followUp = firstMiss
    ? `Вы не упомянули: ${firstMiss}. Как это связано с ${topic || "остальным ответом"}?`
    : null;

  return { hit, miss, coverage, linksHit, followUp };
}
