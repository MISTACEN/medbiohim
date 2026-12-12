/**
 * Подбор калькулятора под условие задачи и подстановка чисел (Ф9-16).
 *
 * Чистые функции без React: их проверяет `test/calc-match.test.mjs`, а
 * страница только рисует результат. Ключевые слова берём из названия,
 * описания и id калькулятора, плюс небольшой словарь синонимов — «ИМТ» и
 * «индекс массы тела» должны приводить к одному калькулятору.
 */

export type CalculatorField = { key: string; label: string; type?: string; min?: number; max?: number; step?: number };
export type CalculatorItem = {
  id: string;
  name?: string;
  category?: string;
  description?: string;
  fields?: CalculatorField[];
};

/** Синонимы, которые студент реально пишет в условии. */
const SYNONYMS: Record<string, string[]> = {
  bmi: ["имт", "индекс массы тела", "ожирение", "дефицит массы"],
  bsa: ["площадь поверхности тела", "ппт", "мостеллер"],
  ckd_epi_2021: ["скф", "клиренс креатинина", "почечная фильтрация", "ckd"],
  cockcroft_gault: ["кокрофт", "клиренс креатинина", "клубочковая фильтрация"],
  anion_gap: ["анионный разрыв", "анионная разница", "ацидоз"],
  corrected_calcium: ["корригированный кальций", "альбумин", "гипокальциемия"],
  serum_osmolality: ["осмоляльность", "осмолярность", "натрий сыворотки"],
  infusion_rate: ["скорость инфузии", "капли в минуту", "капельница", "мл/час"],
  abg: ["кислотно-основное", "газы крови", "парциальное давление", "бикарбонат", "ph крови"],
  michaelis_menten: ["михаэлис", "михаэлиса", "km", "vmax", "ферментативная кинетика"],
};

/** Нормализация: нижний регистр, ё→е, всё кроме букв/цифр/пробелов — пробел. */
export function normalize(text: string): string {
  return String(text || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9.,/\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Лучший калькулятор для условия. Побеждает совпадение по синониму (вес 3),
 * затем по словам названия/описания (вес 1). Ничья → первый по порядку
 * каталога; пустой текст → `null`, чтобы UI не подсовывал ИМТ к любой задаче.
 */
export function pickCalculator(text: string, items: CalculatorItem[]): CalculatorItem | null {
  const haystack = normalize(text);
  if (!haystack) return null;
  let best: { item: CalculatorItem; score: number } | null = null;
  for (const item of items) {
    let score = 0;
    for (const word of SYNONYMS[item.id] || []) {
      if (haystack.includes(normalize(word))) score += 3;
    }
    const own = normalize(`${item.name || ""} ${item.description || ""} ${item.id}`);
    for (const word of own.split(" ")) {
      if (word.length >= 4 && haystack.includes(word)) score += 1;
    }
    if (!best || score > best.score) best = { item, score };
  }
  // Порог 3 = совпадение по синониму. Одного общего слова мало: «масса
  // циркулирующей крови» давала КЩС из-за слова «крови» в описании ABG.
  return best && best.score >= 3 ? best.item : null;
}

/** Числа из условия вместе с единицей, если она написана сразу за числом. */
export function extractNumbers(text: string): number[] {
  const clean = String(text || "").replace(/,(\d{3})/g, "$1").replace(/(\d),(\d)/g, "$1.$2");
  const found = clean.match(/(?<![\p{L}\d.-])\d+(?:\.\d+)?/gu) || [];
  return found.map(Number).filter((value) => Number.isFinite(value) && value > 0);
}

/**
 * Раскладка чисел по полям: по порядку, но только если значение попадает в
 * `min..max` поля. Так «рост 170, масса 68» не окажется в «Масса: 170»
 * (у массы max 500 — проходит, поэтому порядок берём из полей калькулятора,
 * а не из текста: вес всегда первый у bmi/bsa).
 */
export function prefillFields(item: CalculatorItem, numbers: number[]): Record<string, string> {
  const result: Record<string, string> = {};
  const fields = item.fields || [];
  let cursor = 0;
  for (const field of fields) {
    if (field.type && field.type !== "number") continue;
    while (cursor < numbers.length) {
      const value = numbers[cursor++];
      const min = typeof field.min === "number" ? field.min : 0;
      const max = typeof field.max === "number" ? field.max : Number.MAX_SAFE_INTEGER;
      if (value >= min && value <= max) { result[field.key] = String(value); break; }
    }
  }
  return result;
}
