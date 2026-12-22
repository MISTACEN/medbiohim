/**
 * Мост «тьютор ↔ материалы сайта»: поиск по вопросу, блок в промпт и чипы
 * источников. Сам индекс и ранжирование живут в `@/lib/knowledge`
 * (спека — `docs/KNOWLEDGE-INDEX.md`); здесь только склейка с чатом и звонком.
 *
 * Главное правило: поиск НИКОГДА не ломает тьютора. Если манифеста нет,
 * запрос упал или превысил таймаут — возвращаем пустые материалы и работаем
 * ровно как раньше.
 */
import {
  buildContextBlock,
  citationsOf,
  searchKnowledge,
  type KnowledgeCitation,
  type KnowledgeResult,
} from "@/lib/knowledge";

/** Чип под ответом: тип материала, название источника и ссылка. */
export type TutorSourceChip = KnowledgeCitation;

export type SiteMaterials = {
  results: KnowledgeResult[];
  citations: TutorSourceChip[];
  /** Готовый блок «Материалы сайта» (пустая строка — материалов нет). */
  prompt: string;
};

/** Сколько фрагментов подмешиваем в текстовый чат и в звонок. */
export const CHAT_MATERIALS_LIMIT = 5;
export const VOICE_MATERIALS_LIMIT = 3;

/**
 * Поиск не должен задерживать отправку: если индекс не ответил за это время,
 * вопрос уходит без материалов.
 */
export const MATERIALS_TIMEOUT_MS = 4000;

/**
 * Служебный блок в тексте реплики: контракт `/ai/conversations/:id/messages`
 * отдельного поля контекста не знает (и мы его не меняем), поэтому материалы
 * едут суффиксом к вопросу. Маркеры нужны, чтобы вырезать блок из истории и
 * из того, что видит студент.
 */
export const MATERIALS_OPEN = "<!--materials-->";
export const MATERIALS_CLOSE = "<!--/materials-->";

/**
 * Требование к модели, которого нет в заголовке блока индекса: если в
 * материалах ответа нет — сказать прямо и пометить общий ответ.
 */
export const ANSWER_RULE =
  "Правило: отвечай по этим материалам; ссылайся названием источника; " +
  "если в них нет ответа — скажи прямо и пометь, что это общие знания.";

function emptyMaterials(): SiteMaterials {
  return { results: [], citations: [], prompt: "" };
}

function withTimeout<T>(task: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve(fallback);
    }, ms);
    task.then(
      (value) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

function paramFromLocation(name: string): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const value = new URLSearchParams(window.location.search).get(name);
    return value?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/** Предмет из адреса: `/tools?tab=tutor&subject=physiology`. */
export function subjectFromLocation(): string | undefined {
  return paramFromLocation("subject");
}

/** Раздел предмета из адреса: `/tools?tab=tutor&section=cns`. */
export function sectionFromLocation(): string | undefined {
  return paramFromLocation("section");
}

/**
 * Предмет для поиска: выбранный в селекторе тьютора (он же `subject_slug`
 * беседы) важнее адреса, адрес — запасной вариант для прямых ссылок.
 */
export function resolveSubject(selected?: string | null): string | undefined {
  return selected?.trim() || subjectFromLocation();
}

/** Сколько знаков отрывка показывать в панели «Что видит ИИ». */
export const CONTEXT_EXCERPT_CHARS = 180;
/** Длинный заголовок источника не должен раздувать панель. */
const CONTEXT_TITLE_LIMIT = 110;

/** Одна строка панели «Что видит ИИ»: заголовок источника и короткий отрывок. */
export type TutorContextFragment = {
  id: string;
  title: string;
  excerpt: string;
};

function flatText(value: unknown): string {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

/** Заголовок источника: название, а без него — файл. */
export function fragmentTitle(source: KnowledgeResult["source"] | undefined): string {
  const title = flatText(source?.title) || flatText(source?.file) || "Материал без названия";
  return title.length > CONTEXT_TITLE_LIMIT ? `${title.slice(0, CONTEXT_TITLE_LIMIT - 1).trimEnd()}…` : title;
}

/** Короткий отрывок текста фрагмента — одна строка, с многоточием при обрезке. */
export function fragmentExcerpt(text: unknown, limit: number = CONTEXT_EXCERPT_CHARS): string {
  const flat = flatText(text);
  if (!flat) return "Без текста";
  const safeLimit = Math.max(20, Math.floor(limit));
  if (flat.length <= safeLimit) return flat;
  return `${flat.slice(0, safeLimit - 1).trimEnd()}…`;
}

/**
 * Идентификатор фрагмента для панели и исключения: тот же id, что отдал
 * индекс, а без него — стабильный `fragment-N` по позиции в выдаче.
 */
export function resultFragmentId(item: KnowledgeResult, index: number): string {
  return String(item?.id || `fragment-${index}`);
}

/**
 * Фрагменты для панели «Что видит ИИ»: только заголовок источника и короткий
 * отрывок. Полный блок «Материалы сайта» и правило ответа сюда не попадают —
 * панель показывает источники, а не системный промпт целиком.
 */
export function contextFragmentsOf(
  results: KnowledgeResult[],
  limit: number = CHAT_MATERIALS_LIMIT,
): TutorContextFragment[] {
  if (!Array.isArray(results)) return [];
  const safeLimit = Math.max(0, Math.floor(limit));
  return results
    .filter((item): item is KnowledgeResult => Boolean(item && item.source))
    .slice(0, safeLimit)
    .map((item, index) => ({
      id: resultFragmentId(item, index),
      title: fragmentTitle(item.source),
      excerpt: fragmentExcerpt(item.text),
    }));
}

/** Обернуть блок в маркеры, чтобы потом вырезать его из истории. */
export function wrapMaterialsPrompt(prompt: string): string {
  if (!prompt.trim()) return "";
  return "\n\n" + MATERIALS_OPEN + "\n" + prompt.trim() + "\n" + MATERIALS_CLOSE;
}

/** Убрать служебный блок из текста реплики (история, лента, озвучка). */
export function stripMaterialsPrompt(text: string): string {
  if (!text || !text.includes(MATERIALS_OPEN)) return text;
  const cleaned = text.replace(/\n*<!--materials-->[\s\S]*?<!--\/materials-->\n*/g, "\n");
  return cleaned.trim();
}

/**
 * Поиск по материалам сайта для вопроса студента. Никогда не бросает:
 * любая ошибка/таймаут → пустые материалы, тьютор отвечает как раньше.
 *
 * Без предмета искать не в чем: индекс разложен по шардам предметов,
 * поэтому пустой `subject` сразу даёт «материалов нет».
 */
export async function lookupSiteMaterials(
  question: string,
  options: { subject?: string; section?: string; limit?: number } = {},
): Promise<SiteMaterials> {
  const query = (question || "").trim();
  const subject = options.subject?.trim();
  if (!query || !subject) return emptyMaterials();

  try {
    const results = await withTimeout(
      searchKnowledge({
        subject,
        sectionId: options.section?.trim() || undefined,
        query,
        limit: options.limit ?? CHAT_MATERIALS_LIMIT,
      }),
      MATERIALS_TIMEOUT_MS,
      [] as KnowledgeResult[],
    );
    if (!Array.isArray(results) || !results.length) return emptyMaterials();

    let prompt = "";
    try {
      prompt = materialsPromptFor(results);
    } catch {
      prompt = "";
    }
    let citations: TutorSourceChip[] = [];
    try {
      citations = citationsOf(results);
    } catch {
      citations = [];
    }
    if (!prompt) return emptyMaterials();
    return { results, citations, prompt };
  } catch {
    return emptyMaterials();
  }
}

/**
 * Блок «Материалы сайта» для промпта из заданных фрагментов (без маркеров —
 * их добавляет `wrapMaterialsPrompt`). Пустой список → пустая строка: если
 * студент исключил все источники, блок не уходит вовсе.
 */
export function materialsPromptFor(results: KnowledgeResult[]): string {
  if (!Array.isArray(results) || !results.length) return "";
  try {
    const block = buildContextBlock(results) || "";
    return block ? block + "\n\n" + ANSWER_RULE : "";
  } catch {
    return "";
  }
}

/**
 * Материалы сайта без исключённых студентом источников: результаты
 * фильтруются по id фрагментов, блок «Материалы сайта» и чипы источников
 * пересобираются из оставшихся. Ничего не исключено — возвращаются те же
 * материалы байт-в-байт (поведение по умолчанию не меняется).
 */
export function filterSiteMaterials(
  materials: SiteMaterials,
  options: { excludedIds?: string[]; excludeAll?: boolean } = {},
): SiteMaterials {
  const results = Array.isArray(materials?.results) ? materials.results : [];
  if (!results.length) return materials;
  const excluded = new Set((options.excludedIds || []).map((id) => String(id)));
  const kept = options.excludeAll
    ? []
    : results.filter((item, index) => !excluded.has(resultFragmentId(item, index)));
  if (kept.length === results.length) return materials;
  if (!kept.length) return emptyMaterials();

  let citations: TutorSourceChip[] = [];
  try {
    citations = citationsOf(kept);
  } catch {
    citations = [];
  }
  return { results: kept, citations, prompt: materialsPromptFor(kept) };
}

/**
 * Что сказать вслух в конце ответа: «По лекции ЦНС». Названия, а не ссылки —
 * ссылку в звонке не открыть.
 */
export function spokenSourcesSuffix(results: KnowledgeResult[]): string {
  const list = (Array.isArray(results) ? results : []).filter((item) => item?.source?.title);
  if (!list.length) return "";

  const source = list[0].source;
  const title = String(source.title).trim().replace(/[«»]/g, "");
  if (!title) return "";

  if (source.kind === "colloquium" || source.kind === "explanation") {
    return ` По эталону коллоквиума «${title}».`;
  }
  if (source.kind === "lecture" || source.kind === "lectures") {
    return ` По лекции «${title}».`;
  }
  return ` По материалам сайта «${title}».`;
}
