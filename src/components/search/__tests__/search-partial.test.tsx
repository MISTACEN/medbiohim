import { describe, expect, it } from "vitest";
import { parsePartial } from "@/components/search/model";

describe("parsePartial", () => {
  it("returns null for missing or empty partial", () => {
    expect(parsePartial(undefined)).toBeNull();
    expect(parsePartial(null)).toBeNull();
    expect(parsePartial({})).toBeNull();
    expect(parsePartial("билеты")).toBeNull();
    expect(parsePartial({ failed: [], total: 8 })).toBeNull();
    expect(parsePartial({ failed: ["  ", ""], total: 8 })).toBeNull();
  });

  it("normalizes failed names and total", () => {
    expect(parsePartial({ failed: [" билеты ", "лекции"], total: 8 })).toEqual({
      failed: ["билеты", "лекции"],
      total: 8,
    });
  });

  it("falls back to failed.length when total is unusable", () => {
    expect(parsePartial({ failed: ["тесты"], total: 1 })).toEqual({ failed: ["тесты"], total: 1 });
    expect(parsePartial({ failed: ["тесты", "вопросы"], total: 1 })).toEqual({
      failed: ["тесты", "вопросы"],
      total: 2,
    });
    expect(parsePartial({ failed: ["тесты"], total: "8" })).toEqual({ failed: ["тесты"], total: 1 });
  });
});
