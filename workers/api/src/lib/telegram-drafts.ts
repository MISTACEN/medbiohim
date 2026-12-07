/**
 * Черновики ДЗ из Telegram (Ф6-05).
 *
 * Цикл: разобранное сообщение бота → черновик `telegram_homework_drafts`
 * со статусом `pending` → подтверждение преподавателем/старостой/админом
 * создаёт задание группы (повторное подтверждение ничего не создаёт) →
 * отклонение помечает черновик `rejected` без следов в ДЗ.
 *
 * Как и в telegram-homework.ts: бот в Supabase не пишет, пишет воркер
 * сервисным ключом после проверки секрета вебхука.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Classification, LevelBuckets } from "./telegram-classify.ts";
import { buildHomeworkDescription, buildHomeworkTitle, parseDueAt } from "./telegram-classify.ts";
import { resolveSubject, publishTelegramHomework } from "./telegram-homework.ts";
import type { TelegramChatRow, TelegramMessageRow } from "./telegram-homework.ts";

export type DraftStatus = "pending" | "confirmed" | "rejected";

export type TelegramHomeworkDraftRow = {
  id: string;
  telegram_message_id: string | null;
  telegram_chat_id: number;
  group_id: string | null;
  status: DraftStatus;
  title: string;
  description: string | null;
  subject_id: string | null;
  subject_name: string | null;
  due_at: string | null;
  tasks: string[];
  levels: LevelBuckets | null;
  classification: Record<string, unknown> | null;
  confidence: number | null;
  missing: string[];
  homework_id: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  rejected_at: string | null;
  created_at?: string;
  updated_at?: string;
};

export type ConfirmResult = {
  homework_id: string | null;
  created: boolean;
  status: DraftStatus;
};

/** Класс подтверждения возвращает понятную ошибку, а не «DB error». */
export class DraftStateError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 409) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const DUE_AT_MAX_LENGTH = 40;

/** Чего не хватило боту: без этого список «что подтвердить» непонятен. */
export function missingFromClassification(
  classification: Classification,
  dueAt: string | null,
  hasSubject: boolean
): string[] {
  const missing: string[] = [];
  if (!hasSubject) missing.push("subject");
  if (!dueAt) missing.push("due");
  if (!classification.tasks.length && (!classification.levels || (
    !classification.levels.base.length &&
    !classification.levels.main.length &&
    !classification.levels.deep.length
  ))) missing.push("tasks");
  return missing;
}

/**
 * Сообщение → черновик. Повторный вебхук не создаёт копий: существующий
 * `pending`-черновик обновляется, подтверждённый/отклонённый не трогается.
 */
export async function createHomeworkDraft(
  db: SupabaseClient,
  message: TelegramMessageRow,
  chat: TelegramChatRow,
  classification: Classification
): Promise<TelegramHomeworkDraftRow> {
  const groupId = String(chat.group_id || "");
  if (!groupId) throw new Error("Chat is not bound to a group");

  const text = String(message.message_text || message.caption || "").trim();
  const dueAt = parseDueAt(`${classification.dueHint || ""} ${text}`);
  const subject = await resolveSubject(db, text, classification.subjectHint, String(chat.telegram_title || ""));
  const missing = missingFromClassification(classification, dueAt, Boolean(subject));
  const title = buildHomeworkTitle(classification, text);
  const description = buildHomeworkDescription(classification, text);
  const fields = {
    telegram_message_id: message.id,
    telegram_chat_id: message.telegram_chat_id,
    group_id: groupId,
    status: "pending" as DraftStatus,
    title,
    description,
    subject_id: subject?.id || null,
    subject_name: subject?.name || null,
    due_at: dueAt,
    tasks: classification.tasks,
    levels: classification.levels || null,
    classification: {
      category: classification.category,
      confidence: classification.confidence,
      reason: classification.reason,
      provider: classification.provider,
      model: classification.model,
      due_hint: classification.dueHint,
    },
    confidence: classification.confidence,
    missing,
    updated_at: new Date().toISOString(),
  };

  const existing = await db
    .from("telegram_homework_drafts")
    .select("id,status")
    .eq("telegram_message_id", message.id)
    .maybeSingle();
  if (existing.data?.id) {
    const current = existing.data as { id: string; status: DraftStatus };
    if (current.status !== "pending") return current as unknown as TelegramHomeworkDraftRow;
    const { data, error } = await db
      .from("telegram_homework_drafts")
      .update(fields)
      .eq("id", current.id)
      .eq("status", "pending")
      .select("*")
      .maybeSingle();
    if (error) throw new Error("Failed to update homework draft");
    if (data) return data as TelegramHomeworkDraftRow;
    return current as unknown as TelegramHomeworkDraftRow;
  }

  const inserted = await db
    .from("telegram_homework_drafts")
    .insert(fields)
    .select("*")
    .maybeSingle();
  if (inserted.error || !inserted.data) throw new Error("Failed to create homework draft");
  return inserted.data as TelegramHomeworkDraftRow;
}

function draftConfidence(draft: TelegramHomeworkDraftRow): number {
  const value = Number(draft.confidence);
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0.8;
}

/**
 * Подтверждение черновика → задание группы. Идемпотентно: атомарно занимаем
 * черновик условным update (status pending → confirmed), поэтому при гонке
 * или повторном нажатии задание создаётся ровно один раз.
 */
export async function confirmHomeworkDraft(
  db: SupabaseClient,
  draftId: string,
  confirmedBy: string
): Promise<ConfirmResult> {
  const { data: initial, error: readError } = await db
    .from("telegram_homework_drafts")
    .select("*")
    .eq("id", draftId)
    .maybeSingle();
  if (readError) throw new Error("Failed to load homework draft");
  const first = initial as TelegramHomeworkDraftRow | null;
  if (!first) throw new DraftStateError("DRAFT_NOT_FOUND", "Черновик не найден", 404);
  if (first.homework_id) {
    return { homework_id: first.homework_id, created: false, status: first.status };
  }

  // Занимаем черновик: проигравший гонку получит пустой ответ и перечитает.
  const claim = await db
    .from("telegram_homework_drafts")
    .update({ status: "confirmed", confirmed_by: confirmedBy, confirmed_at: new Date().toISOString() })
    .eq("id", draftId)
    .eq("status", "pending")
    .select("*")
    .maybeSingle();
  if (claim.error) throw new Error("Failed to confirm homework draft");
  if (!claim.data) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const reread = await db
        .from("telegram_homework_drafts")
        .select("*")
        .eq("id", draftId)
        .maybeSingle();
      const draft = reread.data as TelegramHomeworkDraftRow | null;
      if (!draft) throw new DraftStateError("DRAFT_NOT_FOUND", "Черновик не найден", 404);
      if (draft.status === "rejected") {
        throw new DraftStateError("DRAFT_REJECTED", "Черновик уже отклонён");
      }
      if (draft.homework_id) return { homework_id: draft.homework_id, created: false, status: draft.status };
      if (draft.status !== "confirmed") break;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    // Подтверждение уже зафиксировано другим запросом; задание появится от него.
    return { homework_id: null, created: false, status: "confirmed" };
  }
  const draft = claim.data as TelegramHomeworkDraftRow;

  try {
    const result = await publishDraftAsHomework(db, draft);
    await db
      .from("telegram_homework_drafts")
      .update({ homework_id: result.homework_id })
      .eq("id", draftId);
    return { homework_id: result.homework_id, created: result.created, status: "confirmed" };
  } catch (error) {
    // Возвращаем черновик в очередь: подтверждение можно повторить.
    await db
      .from("telegram_homework_drafts")
      .update({ status: "pending", confirmed_by: null, confirmed_at: null })
      .eq("id", draftId)
      .eq("status", "confirmed");
    throw error;
  }
}

/** Создание задания из черновика через проверенный путь telegram-homework.ts. */
async function publishDraftAsHomework(
  db: SupabaseClient,
  draft: TelegramHomeworkDraftRow
): Promise<{ homework_id: string; created: boolean }> {
  if (!draft.telegram_message_id || !draft.group_id) {
    throw new Error("Draft is not linked to a Telegram message or group");
  }
  const { data: message, error: messageError } = await db
    .from("telegram_messages")
    .select("*")
    .eq("id", draft.telegram_message_id)
    .maybeSingle();
  if (messageError) throw new Error("Failed to load telegram message");
  const { data: chat, error: chatError } = await db
    .from("telegram_bot_chats")
    .select("*")
    .eq("telegram_chat_id", draft.telegram_chat_id)
    .maybeSingle();
  if (chatError) throw new Error("Failed to load telegram chat");
  if (!message || !chat?.group_id) throw new Error("Draft source message or chat is missing");

  const text = String(message.message_text || message.caption || "").trim();
  const stored = (draft.classification || {}) as Record<string, unknown>;
  const classification: Classification = {
    category: "homework",
    confidence: draftConfidence(draft),
    title: draft.title,
    summary: text.slice(0, 400),
    subjectHint: draft.subject_name,
    dueHint: typeof stored.due_hint === "string" ? stored.due_hint.slice(0, DUE_AT_MAX_LENGTH) : null,
    tasks: Array.isArray(draft.tasks) ? draft.tasks.map(String) : [],
    levels: draft.levels || undefined,
    reason: typeof stored.reason === "string" ? stored.reason.slice(0, 200) : "draft_confirm",
    provider: stored.provider === "cloudflare" || stored.provider === "gigachat"
      ? stored.provider
      : "rules",
    model: null,
  };

  const published = await publishTelegramHomework(db, message, chat, classification);
  return { homework_id: published.homework_id, created: published.created };
}

/**
 * Отклонение: черновик помечается `rejected` и в ДЗ группы не попадает.
 * Отклонить можно только ожидающий черновик — подтверждённый не трогаем.
 */
export async function rejectHomeworkDraft(
  db: SupabaseClient,
  draftId: string
): Promise<{ status: DraftStatus }> {
  const rejected = await db
    .from("telegram_homework_drafts")
    .update({ status: "rejected", rejected_at: new Date().toISOString() })
    .eq("id", draftId)
    .eq("status", "pending")
    .select("status")
    .maybeSingle();
  if (rejected.error) throw new Error("Failed to reject homework draft");
  if (rejected.data) return { status: "rejected" };

  const { data, error } = await db
    .from("telegram_homework_drafts")
    .select("status")
    .eq("id", draftId)
    .maybeSingle();
  if (error) throw new Error("Failed to load homework draft");
  if (!data) throw new DraftStateError("DRAFT_NOT_FOUND", "Черновик не найден", 404);
  const status = String((data as { status: string }).status);
  if (status === "pending") throw new DraftStateError("DRAFT_STATE_CONFLICT", "Не удалось отклонить черновик");
  return { status: status as DraftStatus };
}
