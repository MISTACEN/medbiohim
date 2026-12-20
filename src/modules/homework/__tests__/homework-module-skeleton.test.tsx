import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  HOMEWORK_MODULE_PARTS,
  getHomeworkModulePart,
  homeworkModuleCoverage,
} from "../skeleton";

/**
 * У-512 — каркас модуля `homework`: шесть частей, их пути существуют,
 * манифест module.json совпадает с реальностью.
 */
const ROOT = process.cwd();
const MODULE_DIR = path.join(ROOT, "src/modules/homework");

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

describe("homework module skeleton (У-512)", () => {
  it("шесть частей: экран, задания, ДЗ в расписании, сдача/проверка, синхронизация, API-клиент", () => {
    expect(HOMEWORK_MODULE_PARTS.map((part) => part.id)).toEqual([
      "screen",
      "assignments",
      "schedule-embed",
      "submit-grade",
      "sync",
      "api-client",
    ]);
    for (const part of HOMEWORK_MODULE_PARTS) {
      expect(part.title.trim().length).toBeGreaterThan(0);
      expect(part.summary.trim().length).toBeGreaterThan(0);
      expect(part.paths.length).toBeGreaterThan(0);
      expect(
        part.target.startsWith("src/modules/homework/") ||
          part.target.startsWith("workers/api/src/modules/homework/"),
      ).toBe(true);
    }
  });

  it("все пути каркаса существуют в репозитории", () => {
    const missing: string[] = [];
    for (const part of HOMEWORK_MODULE_PARTS) {
      for (const rel of part.paths) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${part.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("сводка каркаса: ничего ещё не перенесено", () => {
    const coverage = homeworkModuleCoverage();
    expect(coverage.total).toBe(6);
    expect(coverage.migrated).toBe(0);
    expect(coverage.pending).toEqual([
      "screen",
      "assignments",
      "schedule-embed",
      "submit-grade",
      "sync",
      "api-client",
    ]);
    expect(getHomeworkModulePart("schedule-embed")?.summary).toContain("второе место");
    expect(getHomeworkModulePart("nope" as never)).toBeUndefined();
  });

  it("манифест: маршруты имеют page.tsx, apiPrefixes есть в endpoints.ts, права есть в permissions.ts", () => {
    expect(manifest.id).toBe("homework");
    expect(manifest.title.trim().length).toBeGreaterThan(0);
    expect(manifest.version).toBe(1);
    expect(manifest.health.route.startsWith("/api/v1/")).toBe(true);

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
