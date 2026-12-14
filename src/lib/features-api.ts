/** Feature API: tutor, calculators, search, SRS — extends core client. */
import { api } from "./api";
import { endpoints } from "./endpoints";
import { describeApiError } from "./errors";
import { downloadBlob } from "./download";

/* —— Tutor (RAG) —— */
export type TutorSource = {
  id: string;
  subject: string;
  topic: string;
  title: string;
  source: string;
  score: number;
  excerpt: string;
};
export type TutorAnswer = {
  answer: string;
  mode: string;
  sources: TutorSource[];
  subject_filter?: string | null;
  model?: string | null;
  retrieved: number;
};
/* —— Calculators —— */
export type CalcField = {
  key: string;
  label: string;
  type: "number" | "select";
  min?: number;
  max?: number;
  step?: number;
  default?: string | number;
  optional?: boolean;
  /** Подсказка под полем: единицы измерения, референс или допущение. */
  hint?: string;
  options?: Array<{ value: string; label: string }>;
};
/** Один шаг пошагового решения: формула → подстановка → результат. */
export type CalcStep = { label: string; formula: string; value: string };
export type CalculatorDef = {
  id: string;
  name: string;
  category: string;
  description: string;
  fields: CalcField[];
  /** Итог опирается на приближённую формулу/коэффициент. */
  approximate?: boolean;
};
export async function listCalculators() {
  return api<{
    items: CalculatorDef[];
    categories: Record<string, Array<{ id: string; name: string; category: string; description: string }>>;
    count: number;
  }>("/calculators");
}
export async function computeCalculator(id: string, input: Record<string, string | number>) {
  return api<{
    id: string;
    result: Record<string, unknown>;
    interpretation: string;
    warnings: string[];
    steps: CalcStep[];
    approximate: boolean;
    notes: string[];
  }>(`/calculators/${encodeURIComponent(id)}/compute`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/* —— Global search —— */
export type SearchHit = {
  id: string;
  title: string;
  snippet: string;
  subject: string;
  subject_slug: string | null;
  topic: string;
  type: string;
  type_label?: string;
  hint?: string;
  count?: number;
  score: number;
  has_answer: boolean;
  answer?: string;
  href: string;
};

/** Подсказка в поле поиска: препарат, учебник/материал или предмет. */
export type SearchSuggestion = {
  id: string;
  type: string;
  type_label: string;
  title: string;
  subject: string;
  hint: string;
  href: string;
  count: number;
};
export async function globalSearch(q: string, opts?: { limit?: number; subject_slug?: string; type?: string }) {
  const p = new URLSearchParams();
  p.set("q", q);
  if (opts?.limit) p.set("limit", String(opts.limit));
  if (opts?.subject_slug) p.set("subject_slug", opts.subject_slug);
  if (opts?.type) p.set("type", opts.type);
  return api<{
    query: string;
    original?: string;
    total: number;
    items: SearchHit[];
    intent?: { kind: string | null; hint: string };
    examples?: string[];
    facets: { subjects: Array<{ subject: string; subject_slug: string; count: number }>; types: Record<string, number> };
    /** Источники, которые не ответили (человекочитаемые имена, по-русски). */
    partial?: { failed: string[]; total: number };
  }>(`/search?${p.toString()}`);
}

/** Живые подсказки для поля поиска (предметы, препараты, материалы). */
export async function suggestSearch(q: string, limit = 8) {
  const p = new URLSearchParams();
  p.set("q", q);
  p.set("limit", String(limit));
  return api<{
    items: SearchSuggestion[];
    query: string;
    hint: string;
    examples: string[];
  }>(`/search/suggest?${p.toString()}`);
}

/* —— SRS cards —— */
export type SrsCard = {
  id: string;
  front: string;
  back: string;
  subject: string;
  subject_slug: string;
  topic: string;
  source: string;
  ease: number;
  interval: number;
  reps: number;
  due_at: number;
  due_in_hours: number;
  reviewed_at?: string | null;
  /** Ф3-03: изображение микропрепарата; null у карточек без медиа. */
  image_url?: string | null;
};
export type SrsSummary = {
  due: number;
  learning: number;
  total: number;
  new_available: number;
  subjects: Array<{ subject: string; subject_slug: string; count: number }>;
};
export async function srsSummary() {
  return api<SrsSummary>("/srs/summary");
}
export async function srsEnsure(
  count = 20,
  subject_id?: string,
  subject_slug?: string,
  /** Конкретные вопросы: карточки ровно по ним (например, по промахам тренировки). */
  question_ids?: string[],
) {
  return api<{ added: number; total: number }>("/srs/ensure", {
    method: "POST",
    body: JSON.stringify({ count, subject_id, subject_slug, question_ids }),
  });
}
export type SrsHardStats = { count: number; total: number };
export type SrsDueResult = {
  items: SrsCard[];
  count: number;
  /** `hard` — очередь «трудных» карточек, `regular` — обычная по сроку. */
  mode?: "regular" | "hard";
  /** «Трудных N из M» в выбранном срезе; приходит и в обычном режиме. */
  hard?: SrsHardStats;
};
export async function srsDue(
  limit = 20,
  subject_id?: string,
  subject_slug?: string,
  scope?: "shared" | "personal",
  mode?: "hard",
) {
  const p = new URLSearchParams();
  p.set("limit", String(limit));
  if (subject_id) p.set("subject_id", subject_id);
  else if (subject_slug) p.set("subject_slug", subject_slug);
  if (scope) p.set("scope", scope);
  if (mode) p.set("mode", mode);
  return api<SrsDueResult>(`/srs/due?${p}`);
}
export async function srsReview(card_id: string, rating: 1 | 2 | 3 | 4) {
  // B-120: сводка пересчитывается best-effort — ответ без неё всё равно успешен.
  return api<{ card: SrsCard; summary: SrsSummary | null }>("/srs/review", {
    method: "POST",
    body: JSON.stringify({ card_id, rating }),
  });
}

export async function srsListCards(limit = 100, subject_id?: string, subject_slug?: string, scope?: "shared" | "personal") {
  const p = new URLSearchParams();
  p.set("limit", String(limit));
  if (subject_id) p.set("subject_id", subject_id);
  else if (subject_slug) p.set("subject_slug", subject_slug);
  if (scope) p.set("scope", scope);
  return api<{ items: SrsCard[]; count: number }>(`/srs/cards?${p}`);
}
export async function srsAddCard(payload: { front: string; back?: string; subject_id?: string; subject_slug?: string; topic?: string }) {
  return api<{ card: SrsCard }>("/srs/cards", { method: "POST", body: JSON.stringify(payload) });
}
/** Добавить микропрепараты в повторение (карточки строятся из методичек). */
export async function srsAddTrainerCards(count = 10) {
  return api<{ added: number }>("/srs/trainer", { method: "POST", body: JSON.stringify({ count }) });
}
/** Один препарат в повторение — из разбора ошибки в диагностикуме. */
export async function srsAddTrainerCard(guideKey: string) {
  return api<{ added: number; requested?: number }>("/srs/trainer", {
    method: "POST",
    body: JSON.stringify({ keys: [guideKey] }),
  });
}
export async function srsDeleteCard(id: string) {
  return api<{ deleted: boolean }>(`/srs/cards/${encodeURIComponent(id)}`, { method: "DELETE" });
}
/* —— Persistent AI chat —— */
export type AiProvider = "auto" | "openai" | "groq" | "gigachat" | "gemini" | "mistral" | "openrouter" | "custom";
/** Список моделей провайдера с бэкенда (/ai/providers → providers[id].models). */
export type AiProviderMeta = { configured:boolean;available:boolean;model?:string;models?:string[];reason?:string|null;prefer_own?:boolean };
export type AiConversation = { id:string; title:string; provider:AiProvider; model?:string|null; subject_slug?:string|null; created_at:string; updated_at:string };
/** Сноска-источник под ответом тьютора: номер [N] и лекция. */
export type AiSource = { n: number; title: string; lecture_id: string | null; subject_slug?: string | null };
/** Фото курса, приложенное к ответу тьютора: карточка тренажёра + название препарата. */
export type AiAnswerImage = { card_id: string; title: string; kind?: "preparation" | "electronogram" | string };
export type AiMessage = { id:string; role:"system"|"user"|"assistant"; content:string; provider?:string|null; model?:string|null; created_at:string; metadata?:{sources?:AiSource[]|string[]|null; answer_mode?:string|null; mode?:string|null}|null };
export async function aiProviders(){ return api<{region:string;providers:Record<Exclude<AiProvider,"auto">,AiProviderMeta>;default:AiProvider} >("/ai/providers"); }
export async function aiConversations(){ return api<{items:AiConversation[]}>("/ai/conversations"); }
export async function aiCreateConversation(payload?:{title?:string;provider?:AiProvider;model?:string;subject_slug?:string}){ return api<{conversation:AiConversation}>("/ai/conversations",{method:"POST",body:JSON.stringify(payload||{})}); }
export async function aiGetConversation(id:string){ return api<{conversation:AiConversation;messages:AiMessage[]}>(`/ai/conversations/${encodeURIComponent(id)}`); }
export async function aiDeleteConversation(id:string){ return api<{deleted:boolean}>(`/ai/conversations/${encodeURIComponent(id)}`,{method:"DELETE"}); }
export async function aiSendMessage(id:string,content:string,provider?:AiProvider,subject_slug?:string,mode?:AiChatMode,model?:string,images?:string[]){ return api<{conversation:AiConversation;user_message:AiMessage;assistant_message:AiMessage}>(`/ai/conversations/${encodeURIComponent(id)}/messages`,{method:"POST",body:JSON.stringify({content,provider,subject_slug,mode,model,images}),timeoutMs:90000}); }
/** One-shot completion without chat history/RAG — для генерации плана подготовки. */
/** Режим ответа: «точный» — с RAG и сносками, «быстрый» — без контекста. */
export type AiChatMode = "precise" | "fast";
export async function aiChat(messages:Array<{role:"system"|"user"|"assistant";content:string}>,provider?:AiProvider,options?:{contextScope?:string;mode?:AiChatMode;subjectSlug?:string}){ return api<{message:{role:string;content:string};provider:string;model:string;mode?:string;sources?:AiSource[];images?:AiAnswerImage[]}>("/ai/chat",{method:"POST",body:JSON.stringify({messages,provider,context_scope:options?.contextScope,mode:options?.mode,subject_slug:options?.subjectSlug}),timeoutMs:60000}); }

/* —— Устный экзамен: оценка расшифрованного ответа экзаменатором-ИИ (roadmap 2.8) —— */
/* — Второе мнение по тестовому вопросу: арбитр «ключ / студент / оба неверны» — */
export type AiAnswerCheck = { verdict: "key" | "user" | "both"; correct: string; why: string; provider: string; model: string };
export async function aiCheckAnswer(payload:{question:string;key:string;chosen:string;options?:string[]}){ return api<AiAnswerCheck>("/ai/check-answer",{method:"POST",body:JSON.stringify(payload),timeoutMs:45000}); }

/* —— Полный разбор вопроса: сервер хранит один разбор на вопрос (`site_content`) —— */
export type AiBreakdown = {
  question_id: string;
  subject_slug: string | null;
  markdown: string;
  model: string | null;
  generated_at: string;
  schema_version: number;
  cached: boolean;
};
/** Читает готовый разбор. `404` — разбора ещё нет, тогда его создаёт POST. */
export async function aiBreakdownGet(questionId: string) {
  return api<AiBreakdown>(`/ai/breakdown?question_id=${encodeURIComponent(questionId)}`, { timeoutMs: 15000 });
}
/** Создаёт разбор (или отдаёт кэш). `force` — перегенерировать. */
export async function aiBreakdownCreate(questionId: string, force?: boolean) {
  return api<AiBreakdown>("/ai/breakdown", {
    method: "POST",
    body: JSON.stringify({ question_id: questionId, force }),
    timeoutMs: 90000,
  });
}

/* —— «Объяснить с ИИ»: короткое объяснение вопроса, одно на всех (У-772) —— */
export type AiExplain = {
  text: string;
  /** Текст взят из общего кэша вопроса — модель не звали. */
  cached: boolean;
  key: string;
  stored?: boolean;
};

/**
 * Объяснение вопроса под кэшем по вопросу: промпт у всех одинаковый
 * (вопрос + мой ответ + эталон), поэтому второй студент получает готовый текст.
 */
export async function aiExplain(input: { questionId: string; prompt: string; subjectName?: string | null }) {
  return api<AiExplain>("/ai/explain", {
    method: "POST",
    body: JSON.stringify({ question_id: input.questionId, prompt: input.prompt, subject_name: input.subjectName ?? null }),
    timeoutMs: 90000,
  });
}

/* —— Конструктор формул: SMILES/формула → формула, масса, название, синонимы —— */
export type ChemStructure = {
  input: string;
  kind: "smiles" | "formula";
  formula: string;
  mass: number;
  atoms: Record<string, number>;
  pubchem: {
    cid?: number | string | null;
    name?: string | null;
    iupacName?: string | null;
    formula?: string | null;
    molecularWeight?: number | null;
    isomericSmiles?: string | null;
    synonyms?: string[];
    url?: string | null;
  } | null;
};

export async function chemStructure(query: { smiles?: string; formula?: string }) {
  const params = new URLSearchParams();
  if (query.smiles) params.set("smiles", query.smiles);
  if (query.formula) params.set("formula", query.formula);
  return api<ChemStructure>(`/chemistry/structure?${params.toString()}`, { timeoutMs: 20000 });
}

export async function chemResolve(query: string) {
  return api<{ molecule: { name?: string; formula?: string; molecularWeight?: number; isomericSmiles?: string; canonicalSmiles?: string; cid?: number | string; image2dUrl?: string } }>(
    `/chemistry/resolve?${new URLSearchParams({ query }).toString()}`,
    { timeoutMs: 20000 },
  );
}

/* —— Проверка свободного ответа в практикуме: вопрос + эталон → вердикт и «чего не хватает» —— */
export type PracticeGrade = {
  unavailable?: boolean;
  verdict: "correct" | "partial" | "incorrect" | null;
  accepted?: boolean;
  score?: number | null;
  confidence?: number | null;
  missing?: string;
  reason?: string;
};
export async function gradePracticeAnswer(payload: {
  question: string;
  reference: string;
  explanation?: string;
  answer: string;
  subject_slug?: string;
}) {
  return api<PracticeGrade>("/practice/grade-open", {
    method: "POST",
    body: JSON.stringify(payload),
    timeoutMs: 45000,
  });
}

export type OralVerdict = { score: number; verdict: string; missed: string[]; mistakes: string[]; follow_up: string; provider: string; model: string };
export async function aiOralEvaluate(payload:{question:string;reference?:string;answer:string}){ return api<OralVerdict>("/ai/oral-evaluate",{method:"POST",body:JSON.stringify(payload),timeoutMs:60000}); }

/* —— Конспект из файла: фото/PDF/текст → структурный markdown (roadmap 2.5 MVP) —— */
export type NotesFromFileResult = { notes_markdown: string; source_chars: number; provider: string; model: string };
export async function aiNotesFromFile(payload:{content_base64:string;mime:string;filename?:string}){ return api<NotesFromFileResult>("/ai/notes-from-file",{method:"POST",body:JSON.stringify(payload),timeoutMs:90000}); }

/* —— BYOM: своя ИИ-модель пользователя —— */
export type UserAiConfig = {
  provider: "openai_compatible" | "anthropic";
  base_url: string;
  model: string;
  key_hint: string;
  prefer_own: boolean;
  updated_at?: string;
};

export async function getAiConfig() {
  return api<{ config: UserAiConfig | null; encryption_ready: boolean }>("/ai/config", { timeoutMs: 30000 });
}
export async function saveAiConfig(payload: { provider: string; base_url: string; model: string; api_key: string; prefer_own: boolean }) {
  return api<{ config: UserAiConfig }>("/ai/config", { method: "PUT", body: JSON.stringify(payload), timeoutMs: 30000 });
}
export async function deleteAiConfig() {
  return api<{ deleted: boolean }>("/ai/config", { method: "DELETE", timeoutMs: 30000 });
}
export async function testAiConfig(payload: { provider: string; base_url: string; model: string; api_key: string }) {
  return api<{ ok: boolean; status: number; ms: number; error?: string }>("/ai/config/test", { method: "POST", body: JSON.stringify(payload), timeoutMs: 30000 });
}

/* —— Карточки-паки (Quizlet-стиль): свои колоды, мастерская, ИИ-генерация —— */
export type CardPack = {
  id: string;
  title: string;
  description: string;
  subject_slug: string | null;
  source: "user" | "ai";
  is_published: boolean;
  mine: boolean;
  owner_name: string | null;
  card_count: number;
  updated_at?: string;
};
export type CardPackItem = { id: string; front: string; back: string; order_index: number };
export type CardPackAiDraft = { topic: string; subject_slug: string; cards: Array<{ front: string; back: string; source: string }>; provider: string; model: string };

export async function cardPacksMine(subject_slug?: string) {
  const q = subject_slug ? `?subject_slug=${encodeURIComponent(subject_slug)}` : "";
  return api<{ items: CardPack[] }>(`/card-packs${q}`, { timeoutMs: 30000 });
}
export async function cardPacksShared(subject_slug?: string) {
  const q = subject_slug ? `?subject_slug=${encodeURIComponent(subject_slug)}&` : "?";
  return api<{ items: CardPack[] }>(`/card-packs${q}scope=shared`, { timeoutMs: 30000 });
}
export async function cardPack(id: string) {
  return api<{ pack: CardPack & { created_at: string }; items: CardPackItem[] }>(`/card-packs/${encodeURIComponent(id)}`, { timeoutMs: 30000 });
}
export async function cardPackCreate(payload: { title: string; description?: string; subject_slug?: string | null; source?: "user" | "ai"; is_published?: boolean; items: Array<{ front: string; back: string }> }) {
  return api<{ pack: { id: string }; card_count: number }>("/card-packs", { method: "POST", body: JSON.stringify(payload), timeoutMs: 60000 });
}
export async function cardPackPatch(id: string, patch: { title?: string; description?: string; is_published?: boolean }) {
  return api<{ pack: { id: string; is_published: boolean } }>(`/card-packs/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch), timeoutMs: 30000 });
}
export async function cardPackDelete(id: string) {
  return api<{ deleted: boolean }>(`/card-packs/${encodeURIComponent(id)}`, { method: "DELETE", timeoutMs: 30000 });
}
export async function cardPackImport(id: string) {
  return api<{ pack: { id: string; title: string }; card_count: number }>(`/card-packs/${encodeURIComponent(id)}/import`, { method: "POST", body: "{}", timeoutMs: 60000 });
}
/** Шпаргалка на один лист по лекции (markdown, кэшируется на сервере). */
export async function lectureCheatsheet(id: string) {
  return api<{ lecture_id: string; title: string; content: string; cached: boolean }>(
    endpoints.content.lectureCheatsheet(id),
    { method: "POST", body: "{}", timeoutMs: 90000 },
  );
}

/** Аудио-конспект лекции: сценарий + озвучка (WAV в base64). */
export type LecturePodcast = { lecture_id: string; title: string; script: string; mime: string; audio_base64: string; seconds: number };
export async function lecturePodcast(id: string) {
  return api<LecturePodcast>(endpoints.content.lecturePodcast(id), { method: "POST", body: "{}", timeoutMs: 120000 });
}

/** Презентация по лекции (фаза 2.5.3): слайды {title, bullets}, кэш по хэшу текста. */
export type LectureSlide = { title: string; bullets: string[] };
export type LectureSlides = { lecture_id: string; title: string; slides: LectureSlide[]; cached: boolean; provider?: string; model?: string };
export async function lectureSlides(id: string) {
  return api<LectureSlides>(endpoints.content.lectureSlides(id), { method: "POST", body: "{}", timeoutMs: 120000 });
}

/* —— Лиги/рейтинг (2.10): недельный топ по activity_events, очки пишет воркер —— */
export type LeagueData = {
  week_start: string;
  my: { points: number; rank: number | null; league: string; next_league: { name: string; remaining: number } | null; breakdown: Record<string, number> };
  top: Array<{ rank: number; name: string; points: number; league: string; is_me: boolean }>;
  total: number;
};
export async function getLeague() {
  return api<LeagueData>("/league", { timeoutMs: 30000 });
}

export async function cardPackAiGenerate(payload: { topic: string; subject_slug?: string; source_text?: string }) {
  return api<CardPackAiDraft>("/card-packs/ai-generate", { method: "POST", body: JSON.stringify(payload), timeoutMs: 90000 });
}

/* —— SA6: экспорт данных аккаунта и удаление с grace-периодом —— */
/** Раздел выгрузки: строки + честный признак обрезки по лимиту. */
export type AccountExportSection<T = Record<string, unknown>> = {
  count: number;
  limit: number;
  truncated: boolean;
  items: T[];
};
/**
 * Документ выгрузки (`GET /account/export`). Формат версионирован сервером:
 * `schema_version` меняется, если меняется состав разделов.
 */
export type AccountExportDocument = {
  schema: string;
  schema_version: number;
  generated_at: string;
  timezone: string;
  account: {
    user_id: string;
    email: string | null;
    created_at: string | null;
    last_sign_in_at: string | null;
  };
  profile: (Record<string, unknown> & { has_uploaded_avatar?: boolean }) | null;
  data: {
    roles: AccountExportSection;
    groups: AccountExportSection;
    preferences: AccountExportSection;
    progress: { subjects: AccountExportSection; topics: AccountExportSection };
    test_attempts: AccountExportSection;
    srs_cards: AccountExportSection;
    notes: AccountExportSection;
    favorites: AccountExportSection;
    homework_submissions: AccountExportSection;
    assignments: AccountExportSection;
    learning_sessions: AccountExportSection;
    attendance: AccountExportSection;
    ai_conversations: AccountExportSection;
    ai_messages: AccountExportSection;
    calendar_events: AccountExportSection;
    question_comments: AccountExportSection;
  };
  limits: { per_section_limits: Record<string, number>; note: string };
  notes: string[];
};

/** Данные аккаунта одним JSON-документом (без скачивания файла). */
export async function exportMyData() {
  return api<AccountExportDocument>("/account/export");
}

export type DownloadResult =
  | { ok: true; filename: string; bytes: number }
  | { ok: false; message: string; code?: string; requestId?: string };

/** Дата в имени файла берётся из `generated_at`, а не из часов устройства. */
export function exportFileStamp(generatedAt?: string | null): string {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(String(generatedAt || ""));
  return match ? match[1] : "data";
}

/**
 * Скачать архив данных: сервер отдаёт JSON с Content-Disposition, но через
 * `api()` заголовки не видны, поэтому имя файла собираем здесь же, а в файл
 * кладём сам документ (`data`) без транспортной обёртки.
 */
export async function downloadMyData(): Promise<DownloadResult> {
  if (typeof window === "undefined") {
    return { ok: false, message: "Скачивание доступно только в браузере." };
  }
  const result = await exportMyData();
  if (!result.ok) {
    return {
      ok: false,
      message: describeApiError(result.error),
      code: result.error.code,
      requestId: result.requestId,
    };
  }
  const doc = result.data;
  const filename = `medbiohim-export-${exportFileStamp(doc?.generated_at)}.json`;
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json;charset=utf-8" });
  downloadBlob(blob, filename);
  return { ok: true, filename, bytes: blob.size };
}

/** Статусы запроса на удаление; `already_requested` — повторный запрос. */
export type AccountDeletionStatus =
  | "none"
  | "scheduled"
  | "cancelled"
  | "executed"
  | "already_requested";

/**
 * Состояние удаления. `execution: "service_role_only"` — постоянный признак:
 * клиент не удаляет аккаунт, это делает служебный процесс после `scheduled_for`.
 */
export type AccountDeletionState = {
  status: AccountDeletionStatus;
  request_id: string | null;
  requested_at: string | null;
  scheduled_for: string | null;
  cancelled_at: string | null;
  executed_at: string | null;
  grace_days: number | null;
  days_left: number | null;
  execution: "service_role_only";
  /** Настроен ли на сервере служебный ключ: без него запрос сохранится, но не исполнится. */
  execution_configured: boolean;
  deletion_executed: boolean;
  message: string;
};

export async function getAccountDeletion() {
  return api<AccountDeletionState>("/account/deletion");
}

/** Запросить удаление: срок считает сервер (grace-период приходит в `grace_days`). */
export async function requestAccountDeletion(reason?: string) {
  return api<AccountDeletionState>("/account/deletion", {
    method: "POST",
    body: JSON.stringify({ reason: reason ?? "" }),
  });
}

export async function cancelAccountDeletion() {
  return api<AccountDeletionState>("/account/deletion", { method: "DELETE" });
}

/** Дата и время в русском формате; `—`, если значения нет — не выдумываем дату. */
export function formatAccountDate(value?: string | null): string {
  const parsed = Date.parse(String(value || ""));
  if (!Number.isFinite(parsed)) return "—";
  return new Date(parsed).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function srsAdminGetImages() {
  return api<{ items?: any[]; cards?: any[]; preparations: any[] }>("/srs/admin/images");
}

export async function srsUpdateCardImage(id: string, image_url: string) {
  return api<{ updated: boolean; card: any }>(`/srs/cards/${encodeURIComponent(id)}/image`, {
    method: "POST",
    body: JSON.stringify({ image_url }),
  });
}
