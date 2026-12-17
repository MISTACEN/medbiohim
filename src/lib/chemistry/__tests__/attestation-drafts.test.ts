import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  ATTESTATION_DRAFT_SCHEMA,
  effectKeysIn,
  validateAttestationDraft,
  type AttestationDraft,
} from "@/lib/chemistry/attestation-drafts";

const ROOT = process.cwd();
const DRAFTS_DIR = path.join(ROOT, "data", "chemistry", "drafts");

function readJson<T>(file: string): T {
  return JSON.parse(readFileSync(path.join(DRAFTS_DIR, file), "utf8")) as T;
}

const drafts: Array<{ file: string; code: string; stage: string; target: string }> = [
  { file: "kr-2-o7-edit.json", code: "O7", stage: "kr2-check", target: "public/content/chem/attestations/kr-2.json" },
  { file: "kr-3-o11-task.json", code: "O11", stage: "kr3-tasks", target: "public/content/chem/attestations/kr-3.json" },
  { file: "kr-4-o8-task.json", code: "O8", stage: "kr4-tasks", target: "public/content/chem/attestations/kr-4.json" },
];

describe("черновики аттестаций пака 22", () => {
  for (const meta of drafts) {
    it(`${meta.file}: валиден и закрывает ${meta.code} в ${meta.stage}`, () => {
      const draft = readJson<AttestationDraft>(meta.file);
      const result = validateAttestationDraft(draft);
      expect(result.errors).toEqual([]);
      expect(draft.schema).toBe(ATTESTATION_DRAFT_SCHEMA);
      expect(draft.coverage).toContain(meta.code);
      expect(draft.stage_id).toBe(meta.stage);
      expect(draft.target_file).toBe(meta.target);
      expect(draft.apply).toBe(false);
    });

    it(`${meta.file}: id свободен и место вставки есть в текущем JSON`, () => {
      const draft = readJson<AttestationDraft>(meta.file);
      const attestation = JSON.parse(readFileSync(path.join(ROOT, draft.target_file), "utf8")) as {
        stages: Array<{ id: string; description?: string; items: Array<{ id: string }> }>;
      };
      const stage = attestation.stages.find((entry) => entry.id === draft.stage_id);
      expect(stage).toBeTruthy();
      expect(stage!.items.some((item) => item.id === draft.item.id)).toBe(false);
      if (draft.insert_after) {
        expect(stage!.items.some((item) => item.id === draft.insert_after)).toBe(true);
      }
      if (draft.description_before) {
        expect(stage!.description).toContain(draft.description_before);
        expect(draft.description_after).toBeTruthy();
        expect(draft.description_after).not.toBe(draft.description_before);
      }
    });
  }

  it("все токены эффектов в черновиках существуют", () => {
    for (const meta of drafts) {
      const draft = readJson<AttestationDraft>(meta.file);
      const text = [draft.item.title, draft.item.answer, draft.item.explanation].filter(Boolean).join("\n");
      expect(effectKeysIn(text).length).toBeGreaterThan(0);
    }
  });
});

describe("черновик 12 пар темы 1.3 (У-072)", () => {
  const draft = readJson<{
    cards: Array<{
      card: string;
      nums: number[];
      rows: Array<{
        source_key: string;
        type: string;
        answer: string | null;
        answer_status: string;
        options?: Array<{ side?: string; label?: string; correct?: boolean }>;
      }>;
    }>;
  }>("chem-1.3-missing-pairs.json");
  const rows = draft.cards.flatMap((card) => card.rows);

  it("6 карточек и 12 строк с ожидаемыми source_key", () => {
    expect(draft.cards).toHaveLength(6);
    expect(rows).toHaveLength(12);
    expect(rows.map((row) => row.source_key).sort()).toEqual(
      ["18", "19", "20", "21", "22", "23", "26", "27", "28", "29", "30", "31"]
        .map((n) => `dvgmu-2016-p1-1.3:${n}`)
        .sort(),
    );
  });

  it("у matching-строк есть левая и правая колонки, у mcq — один верный вариант", () => {
    for (const row of rows) {
      if (row.type === "matching") {
        expect(row.options!.filter((o) => o.side === "left")).toHaveLength(2);
        expect(row.options!.filter((o) => o.side === "right")).toHaveLength(5);
        if (row.answer == null) {
          expect(row.answer_status).toBe("missing_in_key");
          expect(row.source_key).toBe("dvgmu-2016-p1-1.3:22");
        } else {
          expect(row.answer.split("|").map((p) => p.trim())).toHaveLength(2);
        }
      } else {
        expect(row.options!.filter((o) => o.correct)).toHaveLength(1);
        expect(row.answer).toBeTruthy();
      }
    }
  });

  it("эталоны совпадают с ключом сборника (стр. 114), кроме пустого №22", () => {
    const expected: Record<string, string> = {
      "18": "В",
      "19": "Г",
      "20": "Б",
      "21": "Д",
      "23": "Б",
      "27": "Б",
      "28": "Г",
      "29": "В",
      "30": "А",
      "31": "Б",
    };
    for (const [num, letter] of Object.entries(expected)) {
      const row = rows.find((entry) => entry.source_key === `dvgmu-2016-p1-1.3:${num}`);
      expect(row).toBeTruthy();
      if (row!.type === "matching") expect(row!.answer).toContain(letter);
      else expect(row!.answer).toBe(letter);
    }
    expect(rows.find((entry) => entry.source_key === "dvgmu-2016-p1-1.3:26")!.answer).toBe("Д | Б");
  });
});
