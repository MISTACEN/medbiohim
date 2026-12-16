import { describe, expect, it } from "vitest";
import {
  UNDO_WINDOW_SECONDS,
  confirmTitle,
  mutationPolicy,
  objectWithName,
  undoSeconds,
} from "../confirmPolicy";

/**
 * У-201: правило подтверждения и отмены. Обратимое — сразу + 10 секунд на
 * отмену; чужое — диалог + отмена; необратимое — только после подтверждения.
 */
describe("mutationPolicy (У-201)", () => {
  it("по умолчанию окно отмены — ровно 10 секунд", () => {
    expect(UNDO_WINDOW_SECONDS).toBe(10);
  });

  it("обратимое: без диалога, с отменой на 10 секунд", () => {
    expect(mutationPolicy("reversible")).toEqual({ confirm: false, undoSeconds: 10 });
  });

  it("чужое: диалог + отмена на 10 секунд (инвариант 6)", () => {
    expect(mutationPolicy("foreign")).toEqual({ confirm: true, undoSeconds: 10 });
  });

  it("необратимое: диалог, отмены нет", () => {
    expect(mutationPolicy("irreversible")).toEqual({ confirm: true, undoSeconds: null });
  });
});

describe("undoSeconds", () => {
  it("без запроса — 10 секунд", () => {
    expect(undoSeconds()).toBe(10);
    expect(undoSeconds(null)).toBe(10);
    expect(undoSeconds(Number.NaN)).toBe(10);
  });

  it("меньше можно, больше 10 — нельзя", () => {
    expect(undoSeconds(5)).toBe(5);
    expect(undoSeconds(0)).toBe(0);
    expect(undoSeconds(30)).toBe(10);
    expect(undoSeconds(-3)).toBe(0);
    expect(undoSeconds(7.6)).toBe(8);
  });
});

describe("заголовок подтверждения с именем объекта (У-200)", () => {
  it("подставляет имя в кавычках-ёлочках", () => {
    expect(confirmTitle("Удалить", "лекцию", "Нервная система")).toBe("Удалить лекцию «Нервная система»?");
    expect(objectWithName("задание", "  Лабораторная 3  ")).toBe("задание «Лабораторная 3»");
  });

  it("без имени — просто название объекта, без пустых кавычек", () => {
    expect(confirmTitle("Удалить", "лекцию", "")).toBe("Удалить лекцию?");
    expect(confirmTitle("Удалить", "лекцию", "   ")).toBe("Удалить лекцию?");
    expect(confirmTitle("Удалить", "лекцию")).toBe("Удалить лекцию?");
  });
});
