import { describe, expect, it } from "vitest";

import { questionTextKey } from "../question-key";

/**
 * Ожидания — ровно то, что возвращает SQL-функция
 * public.medbiohim_question_text_key(t) из миграции
 * 20261219230000_question_text_key.sql (сверено запросом к БД, см. отчёт pack-43).
 */
describe("questionTextKey", () => {
  it.each([
    ["Как называется органелла, синтезирующая АТФ?", "какназываетсяорганелласинтезирующаяатф"],
    ["  Ёмкость, МЕМБРАНЫ! ", "емкостьмембраны"],
    ["Лёгкое", "легкое"],
    ["H₂SO₄", "h2so4"],
    ["pH = 7,4", "ph74"],
    ["Клетка — основная единица жизни.", "клеткаосновнаяединицажизни"],
    ["А-Б (внутри) слова", "абвнутрислова"],
    ["«Митохондрии»: 2 АТФ", "митохондрии2атф"],
    ["Ёлка\tи\nель", "елкаиель"],
    ["ＡＢＣ １２３", "abc123"],
  ])("нормализует «%s» → «%s»", (input, expected) => {
    expect(questionTextKey(input)).toBe(expected);
  });

  it("не различает регистр, ё/е, пробелы и пунктуацию", () => {
    expect(questionTextKey("Какой газ — кислород?")).toBe(questionTextKey("КАКОЙ ГАЗ КИСЛОРОД"));
    expect(questionTextKey("Лёгкие")).toBe(questionTextKey("легкие"));
  });

  it("идемпотентен: ключ от ключа — тот же ключ", () => {
    const key = questionTextKey("Транспорт O₂ и CO₂ через мембрану!");
    expect(questionTextKey(key)).toBe(key);
    expect(key).toBe("транспортo2иco2черезмембрану");
  });

  it("пустой текст и null/undefined дают пустой ключ", () => {
    expect(questionTextKey("")).toBe("");
    expect(questionTextKey("   ...  ")).toBe("");
    expect(questionTextKey(null as unknown as string)).toBe("");
    expect(questionTextKey(undefined as unknown as string)).toBe("");
  });
});
