/**
 * Ф4-01: проверка трёхчастного ответа по химии.
 *
 * Задание — одно, но ответ в нём состоит из трёх частей: формула вещества,
 * структурная формула (рисунок на решётке) и числовой расчёт. Проверяются
 * они по-разному и независимо: расчёт — с допуском (`checkPracticeAnswer`),
 * а формула и структура — сравнением состава, а не строки. Поэтому «C2H6O»
 * и «C₂H₆O», «C2H6O» и «H6C2O» считаются одним ответом, а «C2H5OH» как
 * брутто-формула — другим (это запись состава, а не порядок атомов).
 */

import { chemicalFormulaPlain } from "@/lib/chemistry/formula";
import { parseFormula } from "@/lib/chemistry/practice";

export type PartStatus = "empty" | "correct" | "incorrect" | "invalid";

export type PartCheck = {
  status: PartStatus;
  /** Что сказать студенту: подсказка или причина «не разобрать». */
  message?: string;
};

const PART_EMPTY: PartCheck = { status: "empty" };

/**
 * Состав формулы: `{ C: 2, H: 6, O: 1 }`. `null` — строку не удалось
 * разобрать как формулу (кириллица, слова, мусор): тогда сравниваем текст.
 */
export function formulaComposition(raw: string): Record<string, number> | null {
  const plain = chemicalFormulaPlain(String(raw ?? ""))
    .replace(/\s+/g, "")
    .replace(/[·*]/g, "");
  if (!plain) return null;
  try {
    const parsed = parseFormula(plain);
    return Object.keys(parsed).length ? parsed : null;
  } catch {
    return null;
  }
}

function sameComposition(a: Record<string, number>, b: Record<string, number>): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const key of keys) {
    if ((a[key] || 0) !== (b[key] || 0)) return false;
  }
  return true;
}

/**
 * Формула: пусто — `empty`, неразборчиво с двух сторон — сравнение текста,
 * одинаковый состав — `correct`, иначе `incorrect` с указанием состава эталона.
 */
export function checkFormulaPart(expected: string, given: string): PartCheck {
  const clean = String(given ?? "").trim();
  if (!clean) return PART_EMPTY;
  const target = formulaComposition(expected);
  const actual = formulaComposition(clean);
  if (target && actual) {
    return sameComposition(target, actual)
      ? { status: "correct" }
      : {
          status: "incorrect",
          message: `Состав не совпадает: в эталоне ${targetFormulaText(target)}.`,
        };
  }
  const normalize = (value: string) => chemicalFormulaPlain(value).replace(/\s+/g, "").toLowerCase();
  if (!target && !actual) {
    return normalize(expected) === normalize(clean)
      ? { status: "correct" }
      : { status: "incorrect", message: "Запись не совпадает с эталоном." };
  }
  return { status: "invalid", message: "Не удалось разобрать формулу: проверьте индексы и скобки." };
}

function targetFormulaText(composition: Record<string, number>): string {
  return Object.entries(composition)
    .map(([symbol, count]) => symbol + (count > 1 ? String(count) : ""))
    .join("");
}

/**
 * Структура: сверяем брутто-формулу, которую посчитал редактор по рисунку.
 * Сравнивать SMILES построчно нельзя — одна и та же молекула имеет несколько
 * валидных записей, а студент рисует на решётке и SMILES вообще не видит.
 */
export function checkStructurePart(expectedFormula: string, drawnFormula: string): PartCheck {
  const drawn = String(drawnFormula ?? "").trim();
  if (!drawn) return PART_EMPTY;
  const expected = formulaComposition(expectedFormula);
  const actual = formulaComposition(drawn);
  if (!expected || !actual) {
    return { status: "invalid", message: "Редактор не смог посчитать формулу по рисунку." };
  }
  return sameComposition(expected, actual)
    ? { status: "correct" }
    : {
        status: "incorrect",
        message: `По рисунку получается ${targetFormulaText(actual)}, а нужен состав ${targetFormulaText(expected)}.`,
      };
}

export const PART_LABEL: Record<PartStatus, string> = {
  empty: "не заполнено",
  correct: "верно",
  incorrect: "неверно",
  invalid: "не разобрать",
};
