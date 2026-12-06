import { describe, expect, it } from "vitest";
import {
  isDiagnosticumMode,
  recallMode,
  rememberMode,
  withModeInUrl,
  type ModeSnapshot,
} from "@/components/trainers/diagnosticum-mode-switch";

/**
 * B-257: переключение режима не теряет ответ. Проверяем чистую часть: режим
 * пишется в адрес, состояние запоминается и возвращается без мутации исходных
 * объектов, а неизвестный `?mode=` не ломает страницу.
 */

const snapshot: ModeSnapshot = {
  attempt: { attempt_id: "a1", question: { parts: [] } } as unknown as ModeSnapshot["attempt"],
  result: { correct: true } as unknown as ModeSnapshot["result"],
  selected: { p1: ["o1", "o2"] },
  textValues: { p2: "ацинус" },
};

describe("diagnosticum-mode-switch", () => {
  it("режим попадает в адрес и не теряет другие параметры", () => {
    expect(withModeInUrl("/trainers/feed/histology?section=digest#top", "exam")).toBe(
      "/trainers/feed/histology?section=digest&mode=exam#top",
    );
    expect(withModeInUrl("/trainers/feed/histology?mode=complex", "exam")).toBe("/trainers/feed/histology?mode=exam");
  });

  it("состояние одного режима возвращается, другого — пустое", () => {
    const store = rememberMode({}, "complex", snapshot);
    const back = recallMode(store, "complex");
    expect(back?.attempt).toEqual(snapshot.attempt);
    expect(back?.selected).toEqual({ p1: ["o1", "o2"] });
    expect(recallMode(store, "exam")).toBeNull();
  });

  it("восстановление не мутирует сохранённый снимок", () => {
    const store = rememberMode({}, "complex", snapshot);
    const back = recallMode(store, "complex")!;
    back.selected.p1.push("o3");
    expect(store.complex?.selected.p1).toEqual(["o1", "o2"]);
  });

  it("неизвестный режим в адресе отклоняется", () => {
    expect(isDiagnosticumMode("exam")).toBe(true);
    expect(isDiagnosticumMode("hack")).toBe(false);
    expect(isDiagnosticumMode(null)).toBe(false);
    expect(isDiagnosticumMode("")).toBe(false);
  });
});
