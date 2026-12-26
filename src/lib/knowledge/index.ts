/**
 * Клиентский поиск по индексу знаний MEDBIOHIM.
 *
 *   const results = await searchKnowledge({ subject: "physiology", query });
 *   const block = buildContextBlock(results);   // в system-prompt
 *   const chips = citationsOf(results);         // под ответом
 *
 * Индекс пишется отдельным инструментом в `seeds/content/knowledge/**`;
 * этот модуль только читает его и никогда не бросает исключений наружу.
 */

export {
  loadManifest,
  loadShard,
  loadSectionShards,
  loadSubjectShards,
  loadAllShards,
  resetKnowledgeCache,
} from "./client";
export { canonicalKnowledgeSubject, KNOWLEDGE_SUBJECT_ALIASES } from "./subjects";
export {
  searchKnowledge,
  DEFAULT_LIMIT,
  DEFAULT_MIN_SCORE_RATIO,
  type KnowledgeHit,
  type KnowledgeQueryOptions,
} from "./search";
export {
  buildContextBlock,
  citationsOf,
  kindLabel,
  CONTEXT_LIMIT,
  CONTEXT_ENTRY_LIMIT,
} from "./context";
export { tokenize, stemToken, uniqueTokens } from "./tokenize";
export type {
  KnowledgeChunk,
  KnowledgeCitation,
  KnowledgeManifest,
  KnowledgeResult,
  KnowledgeShard,
  KnowledgeShardRef,
  KnowledgeSource,
  KnowledgeSubjectIndex,
  SearchKnowledgeOptions,
} from "./types";
