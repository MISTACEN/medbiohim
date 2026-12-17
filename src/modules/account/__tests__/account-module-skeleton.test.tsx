import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ACCOUNT_MODULE_PARTS, accountModuleCoverage, getAccountModulePart } from "../skeleton";

/**
 * У-510 — каркас модуля `account`: вход, регистрация, callback, настройки,
 * данные, сессии, Telegram; пути существуют, перенос ещё впереди.
 */
const ROOT = process.cwd();

describe("account module skeleton (У-510)", () => {
  it("семь частей модуля в порядке прожарки 7.3", () => {
    expect(ACCOUNT_MODULE_PARTS.map((part) => part.id)).toEqual([
      "login",
      "register",
      "callback",
      "settings",
      "data",
      "sessions",
      "telegram",
    ]);
    for (const part of ACCOUNT_MODULE_PARTS) {
      expect(part.title.trim().length).toBeGreaterThan(0);
      expect(part.summary.trim().length).toBeGreaterThan(0);
      expect(part.paths.length).toBeGreaterThan(0);
      expect(part.target.startsWith("src/modules/account/")).toBe(true);
      expect(part.migrated).toBe(false);
    }
  });

  it("все пути каркаса существуют в репозитории", () => {
    const missing: string[] = [];
    for (const part of ACCOUNT_MODULE_PARTS) {
      for (const rel of part.paths) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${part.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("сводка каркаса: семь частей, все ждут переноса", () => {
    const coverage = accountModuleCoverage();
    expect(coverage.total).toBe(7);
    expect(coverage.migrated).toBe(0);
    expect(coverage.pending).toEqual([
      "login",
      "register",
      "callback",
      "settings",
      "data",
      "sessions",
      "telegram",
    ]);
    expect(getAccountModulePart("telegram")?.title).toBe("Telegram");
    expect(getAccountModulePart("billing" as never)).toBeUndefined();
  });
});
