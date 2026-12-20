import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  TESTS_MODULE_PARTS,
  getTestsModulePart,
  testsModuleCoverage,
} from "../skeleton";

/**
 * У-513 — каркас модуля `tests`: семь частей (хаб, движок, банк, попытка,
 * подготовка, устный режим, API-клиент), пути существуют, манифест совпадает
 * с реальностью (маршруты → page.tsx, apiPrefixes → endpoints.ts, права →
 * permissions.ts).
 */
const ROOT = process.cwd();
const MODULE_DIR = path.join(ROOT, "src/modules/tests");

function routeToPage(route: string): string {
  const segments = route
    .split("/")
    .filter(Boolean)
    .map((segment) => (segment.startsWith(":") ? `[${segment.slice(1)}]` : segment));
  return path.join("src", "app", ...segments, "page.tsx");
}

const manifest = JSON.parse(readFileSync(path.join(MODULE_DIR, "module.json"), "utf8")) as {
  id: string;
  title: string;
  version: number;
  routes: string[];
  apiPrefixes: string[];
  permissions: string[];
  health: { route: string; expect: number };
  data: string[];
};

describe("tests module skeleton (У-513)", () => {
  it("семь частей: хаб, движок, банк, попытка, подготовка, устный режим, API-клиент", () => {
    expect(TESTS_MODULE_PARTS.map((part) => part.id)).toEqual([
      "hub",
      "engine",
      "bank",
      "attempt",
      "preparation",
      "oral",
      "api-client",
    ]);
    for (const part of TESTS_MODULE_PARTS) {
      expect(part.title.trim().length).toBeGreaterThan(0);
      expect(part.summary.trim().length).toBeGreaterThan(0);
      expect(part.paths.length).toBeGreaterThan(0);
      expect(
        part.target.startsWith("src/modules/tests/") ||
          part.target.startsWith("workers/api/src/modules/tests/"),
      ).toBe(true);
    }
  });

  it("все пути каркаса существуют в репозитории", () => {
    const missing: string[] = [];
    for (const part of TESTS_MODULE_PARTS) {
      for (const rel of part.paths) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${part.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("сводка каркаса: ничего ещё не перенесено", () => {
    const coverage = testsModuleCoverage();
    expect(coverage.total).toBe(7);
    expect(coverage.migrated).toBe(0);
    expect(coverage.pending).toEqual([
      "hub",
      "engine",
      "bank",
      "attempt",
      "preparation",
      "oral",
      "api-client",
    ]);
    expect(getTestsModulePart("oral")?.paths).toContain("src/lib/oral-rubric.ts");
    expect(getTestsModulePart("nope" as never)).toBeUndefined();
  });

  it("манифест: все восемь маршрутов имеют page.tsx, apiPrefixes и права существуют", () => {
    expect(manifest.id).toBe("tests");
    expect(manifest.title.trim().length).toBeGreaterThan(0);
    expect(manifest.version).toBe(1);
    expect(manifest.routes).toHaveLength(8);
    expect(manifest.health.route.startsWith("/api/v1/")).toBe(true);
    expect(manifest.data.length).toBeGreaterThan(0);

    const missingPages = manifest.routes.filter((route) => !existsSync(path.join(ROOT, routeToPage(route))));
    expect(missingPages).toEqual([]);

    const endpoints = readFileSync(path.join(ROOT, "src/lib/endpoints.ts"), "utf8");
    expect(manifest.apiPrefixes.filter((prefix) => !endpoints.includes(prefix))).toEqual([]);

    // У-509: реестр capability — в src/shared/permissions/index.ts; воркер его только реэкспортирует
    // и держит сводку «capability → чем закрыто». Проверяем оба слоя.
    const permissions = [
      readFileSync(path.join(ROOT, "src/shared/permissions/index.ts"), "utf8"),
      readFileSync(path.join(ROOT, "workers/api/src/lib/permissions.ts"), "utf8"),
    ].join("\n");
    expect(manifest.permissions.filter((cap) => !permissions.includes(`"${cap}"`))).toEqual([]);
  });
});
