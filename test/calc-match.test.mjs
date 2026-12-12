import assert from "node:assert/strict";
import test from "node:test";
import { extractNumbers, pickCalculator, prefillFields, normalize } from "../src/lib/calc-match.ts";

const ITEMS = [
  { id: "bmi", name: "Индекс массы тела (ИМТ)", fields: [{ key: "weight_kg", label: "Масса, кг", type: "number", min: 1, max: 500 }, { key: "height_cm", label: "Рост, см", type: "number", min: 40, max: 250 }] },
  { id: "ckd_epi_2021", name: "СКФ (CKD-EPI 2021)", description: "Скорость клубочковой фильтрации по креатинину.", fields: [{ key: "creatinine", label: "Креатинин, мкмоль/л", type: "number", min: 20, max: 1500 }, { key: "age", label: "Возраст", type: "number", min: 18, max: 110 }] },
  { id: "serum_osmolality", name: "Осмоляльность сыворотки", fields: [{ key: "sodium", label: "Натрий, ммоль/л", type: "number", min: 90, max: 200 }, { key: "glucose", label: "Глюкоза, ммоль/л", type: "number", min: 1, max: 60 }] },
];

test("подбор калькулятора по синониму из условия", () => {
  const bmi = pickCalculator("Рассчитайте ИМТ пациента: масса 68 кг, рост 170 см", ITEMS);
  assert.equal(bmi?.id, "bmi");
  const ckd = pickCalculator("Определите СКФ по формуле CKD-EPI у пациента 55 лет", ITEMS);
  assert.equal(ckd?.id, "ckd_epi_2021");
});

test("без подходящих слов калькулятор не подставляется", () => {
  assert.equal(pickCalculator("Назовите механизм секреции соляной кислоты обкладочными клетками", ITEMS), null);
  assert.equal(pickCalculator("", ITEMS), null);
  // Одного общего слова недостаточно: «крови» в описании ABG не повод
  // открывать КЩС к вопросу о массе циркулирующей крови.
  assert.equal(pickCalculator("При увеличении тонуса емкостных сосудов масса циркулирующей крови", ITEMS), null);
});

test("числа из условия: десятичная запятая и мусор", () => {
  assert.deepEqual(extractNumbers("масса 68 кг, рост 170 см"), [68, 170]);
  assert.deepEqual(extractNumbers("креатинин 92,4 мкмоль/л, возраст 55 лет"), [92.4, 55]);
  assert.deepEqual(extractNumbers("pH 7.4 при 37 °C"), [7.4, 37]);
});

test("подстановка по диапазонам полей", () => {
  const filled = prefillFields(ITEMS[0], [68, 170]);
  assert.equal(filled.weight_kg, "68");
  assert.equal(filled.height_cm, "170");
  // 55 не подходит к массе (min 1, max 500) — попадает и уезжает вперёд;
  // возраст берётся из второго поля креатинина-калькулятора
  const ckd = prefillFields(ITEMS[1], [92.4, 55]);
  assert.equal(ckd.creatinine, "92.4");
  assert.equal(ckd.age, "55");
});

test("значение вне диапазона пропускается, а не пишется в первое поле", () => {
  const filled = prefillFields(ITEMS[1], [5, 700, 60]);
  assert.equal(filled.creatinine, "700");
  assert.equal(filled.age, "60");
  assert.ok(!Object.values(filled).includes("5"));
});

test("нормализация убирает ё и лишние знаки", () => {
  assert.equal(normalize("Скорость клубочковой фильтрации, ёмкость!"), "скорость клубочковой фильтрации, емкость");
});
