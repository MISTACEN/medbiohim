import { VOICE_STYLE_SUFFIX } from "./voice-style";
import { stripMaterialsPrompt } from "./knowledge";

/** Суффикс стиля нужен только модели — в истории переписки его не показываем. */
export function stripVoiceStyle(content: string): string {
  return content.endsWith(VOICE_STYLE_SUFFIX)
    ? content.slice(0, -VOICE_STYLE_SUFFIX.length)
    : content;
}

/** Служебные суффиксы (стиль звонка, блок материалов) в ленте не показываем. */
export function cleanUserMessage<T extends { role: string; content: string }>(message: T): T {
  if (message.role !== "user") return message;
  return { ...message, content: stripMaterialsPrompt(stripVoiceStyle(message.content)) };
}
