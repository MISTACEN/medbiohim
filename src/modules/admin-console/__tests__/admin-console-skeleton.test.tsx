import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ADMIN_CONSOLE_MODULE_PARTS, adminConsoleCoverage, getAdminConsolePart } from "../skeleton";
import { ADMIN_CONSOLE_WAVE4, adminConsoleWave4Summary } from "../wave4";

/**
 * У-457 / У-458 — каркас модуля `admin-console` (навигация, панели, таблицы,
 * права, аудит) и план волны 4: пути существуют, план не ссылается в пустоту.
 */
const ROOT = process.cwd();

describe("admin-console module skeleton (У-457)", () => {
  it("пять частей модуля: nav, panels, tables, rights, audit", () => {
    expect(ADMIN_CONSOLE_MODULE_PARTS.map((part) => part.id)).toEqual([
      "nav",
      "panels",
      "tables",
      "rights",
      "audit",
    ]);
    for (const part of ADMIN_CONSOLE_MODULE_PARTS) {
      expect(part.title.trim().length).toBeGreaterThan(0);
      expect(part.summary.trim().length).toBeGreaterThan(0);
      expect(part.paths.length).toBeGreaterThan(0);
      expect(part.target.startsWith("src/modules/admin-console/")).toBe(true);
      expect(part.migrated).toBe(false);
    }
  });

  it("все пути каркаса существуют в репозитории", () => {
    const missing: string[] = [];
    for (const part of ADMIN_CONSOLE_MODULE_PARTS) {
      for (const rel of part.paths) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${part.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("сводка каркаса: пять частей, все ждут переноса", () => {
    const coverage = adminConsoleCoverage();
    expect(coverage.total).toBe(5);
    expect(coverage.migrated).toBe(0);
    expect(coverage.pending).toEqual(["nav", "panels", "tables", "rights", "audit"]);
    expect(getAdminConsolePart("nav")?.title).toBe("Навигация");
    expect(getAdminConsolePart("files" as never)).toBeUndefined();
  });
});

describe("admin-console wave 4 plan (У-458)", () => {
  it("шаги идут по порядку 1..5 без повторов id", () => {
    expect(ADMIN_CONSOLE_WAVE4.map((step) => step.order)).toEqual([1, 2, 3, 4, 5]);
    const ids = ADMIN_CONSOLE_WAVE4.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const step of ADMIN_CONSOLE_WAVE4) {
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.summary.trim().length).toBeGreaterThan(0);
      expect(step.acceptance.trim().length).toBeGreaterThan(0);
      expect(["done", "planned"]).toContain(step.status);
      expect(step.evidence.length).toBeGreaterThan(0);
    }
  });

  it("доказательства шагов существуют в репозитории", () => {
    const missing: string[] = [];
    for (const step of ADMIN_CONSOLE_WAVE4) {
      for (const rel of step.evidence) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${step.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("части шагов — из каркасов admin-console и admin", () => {
    const parts = new Set<string>(ADMIN_CONSOLE_MODULE_PARTS.map((part) => part.id));
    parts.add("health"); // часть модуля admin (У-454), health-экран волны 4
    expect(ADMIN_CONSOLE_WAVE4.map((step) => step.part).filter((part) => !parts.has(part))).toEqual([]);
  });

  it("сводка волны: сделаны nav-'manifest' и монтаж панели, остальные впереди", () => {
    expect(adminConsoleWave4Summary()).toEqual({
      total: 5,
      done: ["nav-manifest", "moderation-mount"],
      planned: ["tables-pagination", "rights-single-rule", "health-screen"],
    });
  });
});
