/**
 * Канонические ключи предметов индекса знаний.
 *
 * Манифест и таблица `knowledge_shards` называют предмет латиницей
 * (`matematicheskiy_analiz`), а реестр предметов и тьютор передают slug
 * кириллицей (`математический_анализ`). Таблица — один источник правды для
 * клиента; в `workers/api/src/routes/knowledge.ts` такая же таблица
 * продублирована: worker собирается отдельно и не импортирует frontend.
 */
export const KNOWLEDGE_SUBJECT_ALIASES: Record<string, string> = {
  "математический_анализ": "matematicheskiy_analiz",
};

/** slug предмета → ключ манифеста/БД: trim; алиас, если он есть; иначе как есть. */
export function canonicalKnowledgeSubject(subject: string): string {
  const trimmed = subject.trim();
  return KNOWLEDGE_SUBJECT_ALIASES[trimmed] ?? trimmed;
}
