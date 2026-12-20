/**
 * Группа `features` эндпоинтов (утилиты/поиск/SRS/AI/аккаунт), вынесена из
 * `src/lib/endpoints.ts` — файл там ограничен бюджетом 600 строк
 * (`architecture-fitness`). Клиент — `src/lib/features-api.ts`.
 */
const enc = encodeURIComponent;
const withQuery = (path: string, query?: string): string => (query ? `${path}?${query}` : path);

export const featuresEndpoints = {

    search: (query?: string): string => withQuery("/search", query),
    searchSuggest: (query?: string): string => withQuery("/search/suggest", query),
    ownQuizList: (): string => "/own-quiz",
    ownQuizCreate: (): string => "/own-quiz",
    ownQuiz: (id: string): string => `/own-quiz/${enc(id)}`,
    references: (query?: string): string => withQuery("/references", query),
    reference: (id: string): string => `/references/${enc(id)}`,
    calculators: (): string => "/calculators",
    calculatorCompute: (id: string): string => `/calculators/${enc(id)}/compute`,
    srsSummary: (): string => "/srs/summary",
    srsEnsure: (): string => "/srs/ensure",
    srsDue: (query: string): string => `/srs/due?${query}`,
    srsReview: (): string => "/srs/review",
    srsCards: (query?: string): string => withQuery("/srs/cards", query),
    srsCard: (id: string): string => `/srs/cards/${enc(id)}`,
    srsExamPlan: (query?: string): string => withQuery("/srs/exam-plan", query),
    aiProviders: (): string => "/ai/providers",
    aiConversations: (): string => "/ai/conversations",
    aiConversation: (id: string): string => `/ai/conversations/${enc(id)}`,
    aiConversationMessages: (id: string): string => `/ai/conversations/${enc(id)}/messages`,
    /** Распознавание записанной реплики звонка — record-режим (docs/VOICE-CALL-MOBILE.md). */
    aiTranscribe: (): string => "/ai/transcribe",
    /** Вердикт устного экзаменатора по эталону — docs/ORAL-EXAM.md. */
    aiOralCheck: (): string => "/ai/oral-check",
    accountExport: (): string => "/account/export",
    accountDeletion: (): string => "/account/deletion",
} as const;
