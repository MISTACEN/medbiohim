import { beforeEach, describe, expect, it } from "vitest";

import {
  DRAFT_KEY_PREFIX,
  DRAFT_VERSION,
  clearDraft,
  draftKey,
  hasDraftContent,
  parseDraft,
  readDraft,
  writeDraft,
} from "@/components/test-prep/answer-draft";

describe("answer-draft — черновик ответа test-prep", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("сохраняет ответ по id вопроса и читает его обратно", () => {
    writeDraft("q-1", { answer: "Транспортная, защитная", savedAt: 1700000000000 });
    expect(localStorage.getItem(draftKey("q-1"))).toContain('"version":1');
    expect(draftKey("q-1")).toBe(`${DRAFT_KEY_PREFIX}q-1`);

    const draft = readDraft("q-1");
    expect(draft).toEqual({
      version: DRAFT_VERSION,
      answer: "Транспортная, защитная",
      savedAt: 1700000000000,
    });
    expect(hasDraftContent(draft)).toBe(true);
  });

  it("у каждого вопроса свой черновик и отдельная очистка", () => {
    writeDraft("q-1", { answer: "А;Б", savedAt: 1 });
    writeDraft("q-2", { answer: "В", savedAt: 2 });

    clearDraft("q-1");
    expect(readDraft("q-1")).toBeNull();
    expect(readDraft("q-2")?.answer).toBe("В");
  });

  it("битый JSON и чужая версия считаются отсутствием черновика", () => {
    expect(parseDraft(null)).toBeNull();
    expect(parseDraft("{не json")).toBeNull();
    expect(parseDraft(JSON.stringify({ version: 99, answer: "x", savedAt: 1 }))).toBeNull();
    expect(parseDraft(JSON.stringify({ version: DRAFT_VERSION, answer: 42 }))).toEqual({
      version: DRAFT_VERSION,
      answer: "",
      savedAt: 0,
    });
  });

  it("пробельный ответ — не содержимое черновика", () => {
    writeDraft("q-1", { answer: "   ", savedAt: 1 });
    expect(hasDraftContent(readDraft("q-1"))).toBe(false);
    expect(hasDraftContent(null)).toBe(false);
  });
});
