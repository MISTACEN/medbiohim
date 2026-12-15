import { describe, expect, it } from "vitest";

/**
 * Разбор ответа арбитра обязан сохранять цитату.
 *
 * Регрессия, найденная на проде: `parseAnswerCheck` собирал объект из трёх
 * полей и молча выбрасывал `quote`, поэтому проверка цитаты получала пустоту и
 * вердикт приходил без ссылки на эталон — при том что модель цитату прислала.
 */
import { parseAnswerCheck } from "../src/routes/ai/helpers/text";

describe("parseAnswerCheck: цитата", () => {
  it("цитата доживает до результата", () => {
    const raw = '{"correct":"альдостерон, кортизол","verdict":"key","why":"ключ верен","quote":"Все стероиды — производные холестерина."}';
    expect(parseAnswerCheck(raw)?.quote).toBe("Все стероиды — производные холестерина.");
  });

  it("проза вокруг JSON не мешает", () => {
    const raw = 'Вот вердикт:\n{"correct":"A","verdict":"user","why":"ключ ошибается","quote":"Показатель СОЭ повышается при воспалении."}\nКонец.';
    const parsed = parseAnswerCheck(raw);
    expect(parsed).toMatchObject({ verdict: "user", quote: "Показатель СОЭ повышается при воспалении." });
  });

  it("без цитаты — пустая строка, а не undefined", () => {
    expect(parseAnswerCheck('{"correct":"A","verdict":"key","why":"ок"}')?.quote).toBe("");
  });

  it("длинная цитата обрезается до 600 знаков", () => {
    const long = "а".repeat(900);
    const parsed = parseAnswerCheck(`{"correct":"A","verdict":"key","why":"ок","quote":"${long}"}`);
    expect(parsed?.quote.length).toBe(600);
  });

  it("невалидный вердикт по-прежнему отбрасывается целиком", () => {
    expect(parseAnswerCheck('{"correct":"A","verdict":"непонятно","why":"ок","quote":"текст"}')).toBeNull();
  });
});
