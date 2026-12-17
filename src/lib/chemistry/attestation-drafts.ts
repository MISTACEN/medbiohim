/**
 * Пак 22 / У-074…У-076: проверка черновиков карточек аттестаций химии.
 *
 * Модуль без импортов из React/Next: чистая валидация JSON-черновиков
 * (`data/chemistry/drafts/kr-*.json`) перед вставкой в
 * `public/content/chem/attestations/kr-*.json`. Проверяет форму карточки,
 * код умения O1–O11 и что все токены `{{eff:…}}` указывают на существующие
 * эффекты — чтобы черновик нельзя было вставить с битой разметкой.
 */
import { effectByKey, splitEffectTokens } from "./effects";

export type AttestationDraftItem = {
  id: string;
  kind: "task" | "test";
  title: string;
  answer?: string;
  options?: Array<string | { id?: string; label?: string; correct?: boolean }>;
  correct?: number[];
  explanation?: string;
};

export type AttestationDraft = {
  schema: string;
  registry_id: string;
  coverage: string[];
  target_file: string;
  stage_id: string;
  insert_after?: string;
  apply?: boolean;
  item: AttestationDraftItem;
  description_before?: string;
  description_after?: string;
  note?: string;
};

export type DraftValidation = {
  ok: boolean;
  errors: string[];
};

export const ATTESTATION_DRAFT_SCHEMA = "chem-attestation-draft/v1";
export const SKILL_CODES = [
  "O1",
  "O2",
  "O3",
  "O4",
  "O5",
  "O6",
  "O7",
  "O8",
  "O9",
  "O10",
  "O11",
] as const;

/** Все ключи эффектов, встречающиеся в тексте в разметке `{{eff:key}}`. */
export function effectKeysIn(text: unknown): string[] {
  if (typeof text !== "string" || !text) return [];
  return splitEffectTokens(text)
    .filter((chunk): chunk is Extract<typeof chunk, { kind: "effect" }> => chunk.kind === "effect")
    .map((chunk) => chunk.key);
}

export function validateAttestationDraft(raw: unknown): DraftValidation {
  const errors: string[] = [];
  const draft = raw as Partial<AttestationDraft> | null;
  if (!draft || typeof draft !== "object") return { ok: false, errors: ["черновик не объект"] };

  if (draft.schema !== ATTESTATION_DRAFT_SCHEMA) {
    errors.push(`schema: ожидалось «${ATTESTATION_DRAFT_SCHEMA}»`);
  }
  if (!draft.registry_id || !/^У-\d{3}$/.test(String(draft.registry_id))) {
    errors.push("registry_id: ожидается формат У-000");
  }
  if (!Array.isArray(draft.coverage) || draft.coverage.length === 0) {
    errors.push("coverage: нужен хотя бы один код умения");
  } else {
    for (const code of draft.coverage) {
      if (!(SKILL_CODES as readonly string[]).includes(String(code))) {
        errors.push(`coverage: неизвестный код «${code}» (ожидается O1–O11)`);
      }
    }
  }
  if (!draft.target_file || !/^public\/content\/chem\/attestations\/kr-[234]\.json$/.test(String(draft.target_file))) {
    errors.push("target_file: ожидается public/content/chem/attestations/kr-2|3|4.json");
  }
  if (!draft.stage_id || !/^kr[234]-(?:theory|tasks|check)$/.test(String(draft.stage_id))) {
    errors.push("stage_id: ожидается kr2|3|4-tasks|check|theory");
  }

  const item = draft.item;
  if (!item || typeof item !== "object") {
    errors.push("item: отсутствует");
    return { ok: false, errors };
  }
  if (!item.id || !/^kr[234]-(?:task\d+|q\d+)$/.test(String(item.id))) {
    errors.push("item.id: ожидается kr3-task5 или kr2-q6");
  }
  if (item.kind !== "task" && item.kind !== "test") {
    errors.push("item.kind: ожидается task или test");
  } else if (String(item.id).includes("-task") !== (item.kind === "task")) {
    errors.push("item.kind: не совпадает с префиксом id (task↔q)");
  }
  if (typeof item.title !== "string" || item.title.trim().length < 12) {
    errors.push("item.title: слишком короткий или отсутствует");
  }

  const texts: string[] = [item.title];
  if (item.kind === "task") {
    if (typeof item.answer !== "string" || item.answer.trim().length < 40) {
      errors.push("item.answer: у письменной задачи нужен развёрнутый эталон");
    } else {
      texts.push(item.answer);
    }
  }
  if (item.kind === "test") {
    if (!Array.isArray(item.options) || item.options.length < 2) {
      errors.push("item.options: нужно минимум 2 варианта");
    }
    if (!Array.isArray(item.correct) || item.correct.length === 0) {
      errors.push("item.correct: нужен хотя бы один правильный индекс");
    } else if (Array.isArray(item.options)) {
      for (const index of item.correct) {
        if (!Number.isInteger(index) || index < 0 || index >= item.options.length) {
          errors.push(`item.correct: индекс ${index} вне списка вариантов`);
        }
      }
    }
    if (typeof item.explanation !== "string" || item.explanation.trim().length < 20) {
      errors.push("item.explanation: у теста нужно объяснение");
    } else {
      texts.push(item.explanation);
    }
  }

  const keys = new Set(texts.flatMap((text) => effectKeysIn(text)));
  for (const key of keys) {
    if (!effectByKey(key)) errors.push(`{{eff:${key}}}: эффект не найден в справочнике`);
  }
  return { ok: errors.length === 0, errors };
}
