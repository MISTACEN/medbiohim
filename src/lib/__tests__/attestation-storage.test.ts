import { describe, expect, it } from "vitest";

/**
 * Прогресс аттестации в localStorage (У-811): ключ обязан различать людей, а
 * битые или старые данные не должны ронять экран.
 */
import {
  EMPTY_ATTESTATION_PROGRESS,
  attestationStorageKey,
  parseAttestationProgress,
  serializeAttestationProgress,
} from "@/lib/attestation-storage";

describe("хранилище прогресса аттестации", () => {
  it("ключ включает пользователя: двое в одном браузере не видят чужое", () => {
    const a = attestationStorageKey("physiology", "colloquium-1", "user-a");
    const b = attestationStorageKey("physiology", "colloquium-1", "user-b");
    expect(a).not.toBe(b);
    expect(a).toContain("user-a");
  });

  it("без входа — гостевая полка, а не полка последнего вошедшего", () => {
    expect(attestationStorageKey("physiology", "c1", null)).toBe("attestation-progress:guest:physiology:c1");
    expect(attestationStorageKey("physiology", "c1", undefined)).toBe("attestation-progress:guest:physiology:c1");
  });

  it("старый формат без ответов и черновиков читается", () => {
    const parsed = parseAttestationProgress(JSON.stringify({ read: ["a"], correct: ["b"], tasks: [] }));
    expect(parsed.read).toEqual(["a"]);
    expect(parsed.correct).toEqual(["b"]);
    expect(parsed.answers).toEqual({});
    expect(parsed.drafts).toEqual({});
  });

  it("мусор и битый JSON — пустой прогресс, без падения", () => {
    expect(parseAttestationProgress("не json")).toEqual(EMPTY_ATTESTATION_PROGRESS);
    expect(parseAttestationProgress(null)).toEqual(EMPTY_ATTESTATION_PROGRESS);
    expect(parseAttestationProgress("[1,2,3]")).toEqual(EMPTY_ATTESTATION_PROGRESS);
  });

  it("ответы и черновики сохраняются и восстанавливаются", () => {
    const saved = serializeAttestationProgress({
      read: ["t1"],
      correct: ["t2"],
      tasks: [],
      checked: ["t2"],
      answers: { "test-1": [1, 2], "test-2": [0] },
      drafts: { "task-1": "Ответ студента" },
    });
    const parsed = parseAttestationProgress(saved);
    expect(parsed.answers).toEqual({ "test-1": [1, 2], "test-2": [0] });
    expect(parsed.drafts).toEqual({ "task-1": "Ответ студента" });
  });

  it("посторонние значения в ответах и черновиках отбрасываются", () => {
    const parsed = parseAttestationProgress(JSON.stringify({ answers: { q1: ["x", 2, null] }, drafts: { q1: 42 } }));
    expect(parsed.answers).toEqual({ q1: [2, 0] });
    expect(parsed.drafts).toEqual({});
  });
});
