import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  SCHEDULE_MODULE_PARTS,
  getScheduleModulePart,
  scheduleModuleCoverage,
} from "../skeleton";

/**
 * У-511 — каркас модуля `schedule`: семь частей, их пути существуют,
 * манифест module.json совпадает с реальностью (маршруты → page.tsx,
 * apiPrefixes → endpoints.ts).
 */
const ROOT = process.cwd();
const MODULE_DIR = path.join(ROOT, "src/modules/schedule");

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
  health: { route: string; expect: number };
  data: string[];
};

describe("schedule module skeleton (У-511)", () => {
  it("семь частей: представления, состояние, iCal, посещаемость, planner, админка, API-клиент", () => {
    expect(SCHEDULE_MODULE_PARTS.map((part) => part.id)).toEqual([
      "views",
      "state",
      "ical",
      "attendance",
      "planner",
      "admin",
      "api-client",
    ]);
    for (const part of SCHEDULE_MODULE_PARTS) {
      expect(part.title.trim().length).toBeGreaterThan(0);
      expect(part.summary.trim().length).toBeGreaterThan(0);
      expect(part.paths.length).toBeGreaterThan(0);
      expect(
        part.target.startsWith("src/modules/schedule/") ||
          part.target.startsWith("workers/api/src/modules/schedule/"),
      ).toBe(true);
    }
  });

  it("все пути каркаса существуют в репозитории", () => {
    const missing: string[] = [];
    for (const part of SCHEDULE_MODULE_PARTS) {
      for (const rel of part.paths) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${part.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("сводка каркаса: ничего ещё не перенесено, все семь частей впереди", () => {
    const coverage = scheduleModuleCoverage();
    expect(coverage.total).toBe(7);
    expect(coverage.migrated).toBe(0);
    expect(coverage.pending).toEqual([
      "views",
      "state",
      "ical",
      "attendance",
      "planner",
      "admin",
      "api-client",
    ]);
    expect(getScheduleModulePart("state")?.summary).toContain("useSchedulePage");
    expect(getScheduleModulePart("nope" as never)).toBeUndefined();
  });

  it("манифест: маршруты имеют page.tsx, apiPrefixes есть в endpoints.ts", () => {
    expect(manifest.id).toBe("schedule");
    expect(manifest.title.trim().length).toBeGreaterThan(0);
    expect(manifest.version).toBe(1);
    expect(manifest.data.length).toBeGreaterThan(0);
    expect(manifest.health.route.startsWith("/api/v1/")).toBe(true);

    const missingPages = manifest.routes.filter((route) => !existsSync(path.join(ROOT, routeToPage(route))));
    expect(missingPages).toEqual([]);

    const endpoints = readFileSync(path.join(ROOT, "src/lib/endpoints.ts"), "utf8");
    const missingPrefixes = manifest.apiPrefixes.filter((prefix) => !endpoints.includes(prefix));
    expect(missingPrefixes).toEqual([]);
  });
});
