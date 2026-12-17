import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { ADMIN_MODULE_PARTS, adminModuleCoverage, getAdminModulePart } from "../skeleton";

/**
 * У-454 — каркас модуля `admin`: пять частей (манифест, оболочка, таблица,
 * форма, здоровье), их пути существуют, перенос ещё впереди.
 */
const ROOT = process.cwd();

describe("admin module skeleton (У-454)", () => {
  it("пять частей модуля: manifest, shell, table, form, health", () => {
    expect(ADMIN_MODULE_PARTS.map((part) => part.id)).toEqual([
      "manifest",
      "shell",
      "table",
      "form",
      "health",
    ]);
    for (const part of ADMIN_MODULE_PARTS) {
      expect(part.title.trim().length).toBeGreaterThan(0);
      expect(part.summary.trim().length).toBeGreaterThan(0);
      expect(part.paths.length).toBeGreaterThan(0);
      expect(part.target.startsWith("src/modules/admin/")).toBe(true);
    }
  });

  it("все пути каркаса существуют в репозитории", () => {
    const missing: string[] = [];
    for (const part of ADMIN_MODULE_PARTS) {
      for (const rel of part.paths) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${part.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("сводка каркаса: пять частей, все ждут переноса", () => {
    const coverage = adminModuleCoverage();
    expect(coverage.total).toBe(5);
    expect(coverage.migrated).toBe(0);
    expect(coverage.pending).toEqual(["manifest", "shell", "table", "form", "health"]);
    expect(getAdminModulePart("health")?.title).toBe("Здоровье");
    expect(getAdminModulePart("cards" as never)).toBeUndefined();
  });
});
