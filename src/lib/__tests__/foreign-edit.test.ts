import { describe, expect, it } from "vitest";
import { foreignEditPrompt, foreignEditVerdict, isForeignRecord } from "../foreignEdit";

/**
 * У-202 / инвариант 6: чужое меняется только через диалог с именем объекта
 * и с отменой; студенту чужое менять нельзя.
 */
describe("isForeignRecord", () => {
  it("своя запись — не чужая", () => {
    expect(isForeignRecord("u1", { ownerId: "u1" })).toBe(false);
  });

  it("запись другого владельца — чужая", () => {
    expect(isForeignRecord("u1", { ownerId: "u2" })).toBe(true);
  });

  it("общая запись без владельца и отсутствие пользователя — не чужая", () => {
    expect(isForeignRecord("u1", {})).toBe(false);
    expect(isForeignRecord("u1", { ownerId: null })).toBe(false);
    expect(isForeignRecord(null, { ownerId: "u2" })).toBe(false);
  });
});

describe("foreignEditVerdict", () => {
  it("своё — обычные правила", () => {
    expect(foreignEditVerdict({ id: "u1", role: "student" }, { ownerId: "u1" })).toBe("own");
  });

  it("студент чужое не меняет — запрет", () => {
    expect(foreignEditVerdict({ id: "u1", role: "student" }, { ownerId: "u2" })).toBe("deny");
    expect(foreignEditVerdict({ id: "u1" }, { ownerId: "u2" })).toBe("deny");
  });

  it("преподаватель, админ, модератор — через подтверждение", () => {
    for (const role of ["teacher", "admin", "moderator"]) {
      expect(foreignEditVerdict({ id: "u1", role }, { ownerId: "u2" })).toBe("confirm");
    }
  });
});

describe("foreignEditPrompt: диалог + undo", () => {
  it("заголовок содержит имя объекта", () => {
    const prompt = foreignEditPrompt("задание", "Лабораторная 3");
    expect(prompt.title).toBe("Изменить чужое: задание «Лабораторная 3»?");
    expect(prompt.title).not.toBe("Изменить чужое: задание?");
  });

  it("без имени — без пустых кавычек", () => {
    expect(foreignEditPrompt("задание").title).toBe("Изменить чужое: задание?");
    expect(foreignEditPrompt("задание", "   ").title).toBe("Изменить чужое: задание?");
  });

  it("объясняет, что запись чужая и что есть 10 секунд на отмену", () => {
    const prompt = foreignEditPrompt("задание", "Лабораторная 3");
    expect(prompt.description).toMatch(/другому пользователю/);
    expect(prompt.description).toMatch(/10 секунд/);
    expect(prompt.description).toMatch(/отменить/);
  });

  it("политика: сначала подтверждение, потом отмена на 10 секунд", () => {
    const prompt = foreignEditPrompt("задание", "Лабораторная 3");
    expect(prompt.policy).toEqual({ confirm: true, undoSeconds: 10 });
    expect(prompt.destructive).toBe(false);
    expect(prompt.confirmLabel).toBe("Всё равно изменить");
    expect(prompt.cancelLabel).toBe("Не менять");
  });
});
