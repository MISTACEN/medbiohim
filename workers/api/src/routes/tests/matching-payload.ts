/** Builds a repeatable, question-specific choice list for matching questions. */
import { isMatchQuestionType, splitMatchParts } from "../../lib/match-grading.ts";

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function nextRandom(state: { value: number }): number {
  state.value ^= state.value << 13;
  state.value ^= state.value >>> 17;
  state.value ^= state.value << 5;
  return (state.value >>> 0) / 0x1_0000_0000;
}

/**
 * Right-hand choices are derived from the reference answer, but are safe to
 * expose before grading because they contain only the available match labels.
 * The seeded shuffle prevents the choices from revealing left-to-right pairing.
 */
export function matchRightChoices(type: unknown, questionId: unknown, answer: unknown): string[] | undefined {
  if (!isMatchQuestionType(type)) return undefined;
  const values = splitMatchParts(answer).map((value) => value.trim()).filter(Boolean);
  const state = { value: hashSeed(String(questionId ?? "")) || 0x9e3779b9 };
  for (let index = values.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(nextRandom(state) * (index + 1));
    [values[index], values[swapIndex]] = [values[swapIndex], values[index]];
  }
  const sourceOrder = splitMatchParts(answer).map((part) => part.trim()).filter(Boolean);
  if (values.length > 1 && values.every((value, index) => value === sourceOrder[index])) {
    values.push(values.shift()!);
  }
  return values;
}
