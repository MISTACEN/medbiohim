/**
 * Поиск по индексу знаний: BM25 по шарду предмета (или открытого раздела).
 *
 * Задача — не «найти всё похожее», а принести 3–5 фрагментов, по которым
 * тьютор может ответить. Поэтому после ранжирования остаётся только то, что
 * набрало не меньше 35% от лучшего score: хвост с одним общим словом
 * («сердце», «кровь») в промпте вреден, он провоцирует ответ не по теме.
 *
 * Модуль — точка входа для тьютора, поэтому у `searchKnowledge` два вида
 * вызова: объект (как в спецификации индекса) и позиционный `(query, opts)`,
 * которым пользуется `components/tutor/knowledge.ts`.
 */

import { scoreDocuments, type Bm25Document } from "./bm25";
import { loadAllShards, loadSectionShards, loadSubjectShards } from "./client";
import { uniqueTokens } from "./tokenize";
import type {
  KnowledgeChunk,
  KnowledgeResult,
  KnowledgeShard,
  SearchKnowledgeOptions,
} from "./types";

export { buildContextBlock, citationsOf } from "./context";
export type { KnowledgeCitation } from "./types";
/** Имя из потребителя тьютора; по смыслу — тот же результат поиска. */
export type KnowledgeHit = KnowledgeResult;

export const DEFAULT_LIMIT = 5;
/** Доля от лучшего score, ниже которой фрагмент считается мусором. */
export const DEFAULT_MIN_SCORE_RATIO = 0.35;

/** Слишком короткие фрагменты (оглавления, подписи) бесполезны в промпте. */
const MIN_CHUNK_CHARS = 40;

export type KnowledgeQueryOptions = {
  subject?: string;
  /** Открытый раздел: `?section=cns`. */
  section?: string;
  limit?: number;
  minScoreRatio?: number;
};

function usefulChunk(chunk: KnowledgeChunk): boolean {
  return typeof chunk.text === "string" && chunk.text.trim().length >= MIN_CHUNK_CHARS;
}

function toDocument(chunk: KnowledgeChunk): Bm25Document {
  return {
    id: chunk.id,
    tokens: uniqueTokens(chunk.text),
    titleTokens: uniqueTokens(chunk.source?.title ?? ""),
  };
}

function roundScore(score: number): number {
  return Math.round(score * 10000) / 10000;
}

function normalizeOptions(
  input: SearchKnowledgeOptions | string,
  extra: KnowledgeQueryOptions = {}
): SearchKnowledgeOptions {
  if (typeof input === "string") {
    return {
      subject: extra.subject ?? "",
      sectionId: extra.section,
      query: input,
      limit: extra.limit,
      minScoreRatio: extra.minScoreRatio,
    };
  }
  return input;
}

/**
 * Ищет фрагменты по предмету. Если передан `sectionId` — во всех частях этого
 * раздела (`cns` + `cns-2` + …), иначе по всем шардам предмета; без предмета —
 * по всему индексу. Каждый шард грузится лениво и кэшируется.
 *
 * BM25/IDF считаются по объединённому корпусу выбранного набора: большие
 * разделы, нарезанные на части, ранжируются так же, как один большой шард.
 *
 * Никогда не бросает: нет индекса, нет шарда, битый JSON → пустой массив.
 */
export function searchKnowledge(
  options: SearchKnowledgeOptions
): Promise<KnowledgeResult[]>;
export function searchKnowledge(
  query: string,
  options?: KnowledgeQueryOptions
): Promise<KnowledgeResult[]>;
export async function searchKnowledge(
  input: SearchKnowledgeOptions | string,
  extra: KnowledgeQueryOptions = {}
): Promise<KnowledgeResult[]> {
  const options = normalizeOptions(input, extra);
  const {
    subject,
    sectionId,
    section,
    query,
    limit = DEFAULT_LIMIT,
    minScoreRatio = DEFAULT_MIN_SCORE_RATIO,
  } = options;

  if (!query || limit <= 0) return [];

  const queryTokens = uniqueTokens(query);
  if (!queryTokens.length) return [];

  const activeSection = sectionId ?? section;
  let shards: KnowledgeShard[];
  if (activeSection) {
    shards = subject ? await loadSectionShards(subject, activeSection) : [];
  } else if (subject) {
    shards = await loadSubjectShards(subject);
  } else {
    shards = await loadAllShards();
  }

  const chunks = shards.flatMap((shard) => (shard.chunks ?? []) as KnowledgeChunk[]).filter(usefulChunk);
  if (!chunks.length) return [];

  const documents = chunks.map(toDocument);
  const scores = scoreDocuments(documents, queryTokens);
  const best = scores.reduce((max, item) => Math.max(max, item.score), 0);
  if (best <= 0) return [];

  const threshold = best * Math.max(0, minScoreRatio);
  const byId = new Map(chunks.map((chunk) => [chunk.id, chunk]));

  return scores
    .filter((item) => item.score > 0 && item.score >= threshold)
    .sort((left, right) => {
      if (right.score !== left.score) return right.score - left.score;
      // При равном score порядок должен быть стабильным между вызовами.
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    })
    .slice(0, limit)
    .flatMap((item) => {
      const chunk = byId.get(item.id);
      if (!chunk) return [];
      return [
        {
          id: chunk.id,
          text: chunk.text,
          source: chunk.source,
          score: roundScore(item.score),
        } satisfies KnowledgeResult,
      ];
    });
}
