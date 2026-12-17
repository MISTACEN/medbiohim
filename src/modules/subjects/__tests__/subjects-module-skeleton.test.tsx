import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { SUBJECTS_MODULE_PARTS, getSubjectModulePart, subjectModuleCoverage } from "../skeleton";
import { getSubmodule, submoduleForSubject } from "../registry";

/**
 * У-272 — каркас модуля `subjects`: пять частей, их пути существуют, химический
 * подмодуль уже в модуле и доступен через реестр.
 */
const ROOT = process.cwd();

describe("subjects module skeleton (У-272)", () => {
  it("пять частей модуля: каталог, карточка, вкладки, манифест, подмодуль химии", () => {
    expect(SUBJECTS_MODULE_PARTS.map((part) => part.id)).toEqual([
      "catalog",
      "card",
      "tabs",
      "manifest",
      "chemistry-submodule",
    ]);
    for (const part of SUBJECTS_MODULE_PARTS) {
      expect(part.title.trim().length).toBeGreaterThan(0);
      expect(part.summary.trim().length).toBeGreaterThan(0);
      expect(part.paths.length).toBeGreaterThan(0);
      expect(part.target.startsWith("src/modules/subjects/")).toBe(true);
    }
  });

  it("все пути каркаса существуют в репозитории", () => {
    const missing: string[] = [];
    for (const part of SUBJECTS_MODULE_PARTS) {
      for (const rel of part.paths) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${part.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("сводка каркаса: химический подмодуль и манифест перенесены, остальные три впереди", () => {
    const coverage = subjectModuleCoverage();
    expect(coverage.total).toBe(5);
    expect(coverage.migrated).toBe(2);
    expect(coverage.pending).toEqual(["catalog", "card", "tabs"]);
    expect(getSubjectModulePart("chemistry-submodule")?.migrated).toBe(true);
    expect(getSubjectModulePart("manifest")?.migrated).toBe(true);
    expect(getSubjectModulePart("catalog")?.migrated).toBe(false);
    expect(getSubjectModulePart("cards" as never)).toBeUndefined();
  });

  it("химический подмодуль доступен через реестр для всех слагов химии", () => {
    const submodule = getSubmodule("chemistry");
    expect(submodule).toBeDefined();
    expect(submoduleForSubject("chemistry_organic_physical")?.slug).toBe("chemistry");
    expect(submodule!.tabs.map((tab) => tab.key)).toEqual([
      "structures",
      "effects",
      "reactions",
      "solutions",
      "lab",
      "practice",
      "elements",
    ]);
  });
});
