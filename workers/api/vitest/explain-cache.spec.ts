import { describe, expect, it } from "vitest";

/**
 * У-772: кэш объяснений по вопросу.
 *
 * Проверяем именно те правила, из-за которых кэш может навредить: подмену
 * разных объяснений одним текстом, попадание в кэш личных промптов и отдачу
 * устаревшего текста.
 */

import {
  EXPLAIN_TTL_MS,
  explainCacheKey,
  explainSystemPrompt,
  isExplainScope,
  isFreshExplain,
  normalizePrompt,
  promptFingerprint,
} from "../src/lib/explain-cache";

const QID = "0556a114-e018-5fee-b09c-177a40e85919";

describe("explain-cache: ключ и границы", () => {
  it("ключ детерминирован и содержит версию схемы и вопрос", () => {
    const key = explainCacheKey(QID, "Вопрос: что изображено? Эталон: мерцательный эпителий.");
    expect(key).toBe(explainCacheKey(QID, "Вопрос: что изображено? Эталон: мерцательный эпителий."));
    expect(key.startsWith(`explain:v1:${QID}:`)).toBe(true);
  });

  it("разные промпты одного вопроса дают разные записи", () => {
    const a = explainCacheKey(QID, "Разбор ошибки: вопрос про эпителий, мой ответ — переходный.");
    const b = explainCacheKey(QID, "Уточнение: почему в тонкой кишке именно цилиндрический эпителий?");
    expect(a).not.toBe(b);
  });

  it("переносы строк и лишние пробелы не создают новую запись", () => {
    expect(promptFingerprint("а\n\nб   в")).toBe(promptFingerprint("а\nб в"));
    expect(normalizePrompt(" а \r\n\r\n б ")).toBe("а\nб");
  });

  it("кэшируется только вопрос банка и осмысленный промпт", () => {
    expect(isExplainScope(QID, "x".repeat(60))).toBe(true);
    expect(isExplainScope("не-uuid", "x".repeat(60))).toBe(false);
    expect(isExplainScope(QID, "коротко")).toBe(false);
    expect(isExplainScope(QID, "x".repeat(16001))).toBe(false);
  });

  it("свежесть: пусто и старше TTL — не отдаём", () => {
    const now = Date.parse("2026-12-15T10:00:00Z");
    const fresh = { text: "разбор", updated_at: "2026-12-14T10:00:00Z" };
    const stale = { text: "разбор", updated_at: new Date(now - EXPLAIN_TTL_MS - 1000).toISOString() };
    expect(isFreshExplain(fresh, now)).toBe(true);
    expect(isFreshExplain(stale, now)).toBe(false);
    expect(isFreshExplain({ text: "   ", updated_at: "2026-12-14T10:00:00Z" }, now)).toBe(false);
    expect(isFreshExplain(null, now)).toBe(false);
  });

  it("системная инструкция требует «что требует вопрос» и «почему не другие»", () => {
    const prompt = explainSystemPrompt("Гистология, цитология");
    expect(prompt).toContain("Что требует вопрос");
    expect(prompt).toContain("Почему остальные не подходят");
    expect(prompt).toContain("Гистология, цитология");
  });
});
