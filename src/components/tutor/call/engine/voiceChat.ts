"use client";

import { api } from "@/lib/api/client";
import type {
  AiChatMode,
  AiConversation,
  AiMessage,
  AiProvider,
} from "@/lib/features-api";

/**
 * Потолки ожидания в звонке. Распознавание записи обязано вернуть результат не
 * позже 45 с, ответ тьютора — не позже 60 с (аудит звонка 09.12). Оба значения
 * держим НИЖЕ таймаута Next-прокси, чтобы студент получал понятный русский
 * текст ошибки, а не 502 прокси.
 */
export const AUDIO_TRANSCRIBE_TIMEOUT_MS = 40000;
export const CALL_CHAT_TIMEOUT_MS = 55000;

export type CallMessageResult = {
  conversation: AiConversation;
  user_message: AiMessage;
  assistant_message: AiMessage;
};

export type CallMessageInput = {
  provider: AiProvider;
  subjectSlug: string;
  mode: AiChatMode;
  model: string;
};

/**
 * Реплика звонка: тот же маршрут, что у `aiSendMessage`, но с потолком звонка —
 * ответ здесь читают вслух, и держать интерфейс без ответа дольше 60 с нельзя.
 * Живёт в движке звонка, чтобы контроллер чата не разрастался таймаутами.
 */
export function sendCallMessage(
  conversationId: string,
  content: string,
  ctx: CallMessageInput,
) {
  return api<CallMessageResult>(
    `/ai/conversations/${encodeURIComponent(conversationId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify({
        content,
        provider: ctx.provider,
        subject_slug: ctx.subjectSlug || undefined,
        mode: ctx.mode,
        model:
          ctx.provider !== "auto" && ctx.provider !== "custom" && ctx.model
            ? ctx.model
            : undefined,
      }),
      timeoutMs: CALL_CHAT_TIMEOUT_MS,
    },
  );
}
