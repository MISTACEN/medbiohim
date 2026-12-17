import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  NOTIFICATIONS_MODULE_PARTS,
  getNotificationsModulePart,
  notificationsModuleCoverage,
} from "../skeleton";

/**
 * У-514 — каркас модуля `notifications`: восемь частей, существующие пути
 * существуют, два пробела (e-mail, outbox) честно помечены planned, манифест
 * совпадает с реальностью.
 */
const ROOT = process.cwd();
const MODULE_DIR = path.join(ROOT, "src/modules/notifications");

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
  features: Record<string, boolean>;
  health: { route: string; expect: number };
  data: string[];
};

describe("notifications module skeleton (У-514)", () => {
  it("восемь частей: in-app, telegram, админка, настройки, шаблоны, outbox, e-mail, API-клиент", () => {
    expect(NOTIFICATIONS_MODULE_PARTS.map((part) => part.id)).toEqual([
      "in-app",
      "telegram",
      "admin-telegram",
      "settings",
      "templates",
      "outbox",
      "email",
      "api-client",
    ]);
    for (const part of NOTIFICATIONS_MODULE_PARTS) {
      expect(part.title.trim().length).toBeGreaterThan(0);
      expect(part.summary.trim().length).toBeGreaterThan(0);
      expect(
        part.target.startsWith("src/modules/notifications/") ||
          part.target.startsWith("workers/api/src/modules/notifications/"),
      ).toBe(true);
      if (!part.planned) expect(part.paths.length).toBeGreaterThan(0);
    }
  });

  it("все указанные пути существуют в репозитории", () => {
    const missing: string[] = [];
    for (const part of NOTIFICATIONS_MODULE_PARTS) {
      for (const rel of part.paths) {
        if (!existsSync(path.join(ROOT, rel))) missing.push(`${part.id}: ${rel}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("пробелы названы честно: e-mail и outbox — planned, без файлов", () => {
    const coverage = notificationsModuleCoverage();
    expect(coverage.total).toBe(8);
    expect(coverage.migrated).toBe(0);
    expect(coverage.planned).toEqual(["outbox", "email"]);
    expect(coverage.pending).toEqual([
      "in-app",
      "telegram",
      "admin-telegram",
      "settings",
      "templates",
      "outbox",
      "email",
      "api-client",
    ]);
    expect(getNotificationsModulePart("outbox")?.planned).toBe(true);
    expect(getNotificationsModulePart("outbox")?.paths).toEqual([]);
    expect(getNotificationsModulePart("email")?.paths).toEqual([]);
    expect(getNotificationsModulePart("in-app")?.planned).toBeUndefined();
    expect(getNotificationsModulePart("nope" as never)).toBeUndefined();
  });

  it("манифест: маршруты имеют page.tsx, apiPrefixes есть в endpoints.ts, фичи отражают пробелы", () => {
    expect(manifest.id).toBe("notifications");
    expect(manifest.title.trim().length).toBeGreaterThan(0);
    expect(manifest.version).toBe(1);
    expect(manifest.health.route.startsWith("/api/v1/")).toBe(true);
    expect(manifest.features.inApp).toBe(true);
    expect(manifest.features.telegram).toBe(true);
    expect(manifest.features.email).toBe(false);
    expect(manifest.features.outbox).toBe(false);

    const missingPages = manifest.routes.filter((route) => !existsSync(path.join(ROOT, routeToPage(route))));
    expect(missingPages).toEqual([]);

    const endpoints = readFileSync(path.join(ROOT, "src/lib/endpoints.ts"), "utf8");
    expect(manifest.apiPrefixes.filter((prefix) => !endpoints.includes(prefix))).toEqual([]);
  });
});
