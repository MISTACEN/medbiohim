/**
 * B-219: вкладка «Система» показывала /health как сырой JSON с ключами
 * `supabaseConfigured` и `storageProvider`. Теперь — человеческие статусы,
 * технические ключи остаются только в title/«технических деталях».
 */
import { describe, expect, it } from "vitest";

import { healthStatusRows } from "@/components/admin/panels/healthStatus";

const health = {
  status: "ok",
  env: "production",
  revision: "2026-11-26-split",
  supabaseConfigured: true,
  redisConfigured: false,
  storageProvider: "b2",
  openaiConfigured: false,
  cloudflareAiConfigured: true,
  cloudflareAiModel: "@cf/meta/llama",
  gigachatConfigured: false,
  gigachatTransport: "none",
  telegramIngestConfigured: true,
  telegramIngestVerifier: "local",
};

describe("здоровье backend: статусы вместо сырых ключей (B-219)", () => {
  it("подписи по-русски, без camelCase-ключей", () => {
    const rows = healthStatusRows(health);
    const labels = rows.map((row) => row.label).join(" | ");
    expect(labels).toContain("Supabase (база)");
    expect(labels).toContain("Хранилище файлов");
    expect(labels).not.toMatch(/supabaseConfigured|storageProvider|cloudflareAiConfigured/);
  });

  it("значения объясняют состояние, а не повторяют true/false", () => {
    const rows = healthStatusRows(health);
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));

    expect(byKey.supabaseConfigured.value).toBe("подключён");
    expect(byKey.supabaseConfigured.tone).toBe("ok");
    expect(byKey.redisConfigured.value).toContain("без кэша");
    expect(byKey.redisConfigured.tone).toBe("warn");
    expect(byKey.storageProvider.value).toBe("Backblaze B2");
    expect(byKey.telegramIngestConfigured.value).toContain("локальный секрет");
    expect(rows.map((row) => row.value)).not.toContain("true");
    expect(rows.map((row) => row.value)).not.toContain("false");
  });

  it("недоступная база — это сбой, а не «внимание»", () => {
    const rows = healthStatusRows({ status: "ok", supabaseConfigured: false, storageProvider: "none" });
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
    expect(byKey.supabaseConfigured.tone).toBe("fail");
    expect(byKey.supabaseConfigured.value).toBe("не настроен");
    expect(byKey.storageProvider.value).toBe("не настроено");
  });

  it("показывает статусы модулей", () => {
    const healthWithModules = {
      ...health,
      modules: {
        lectures: { status: "ok", data: "ok" },
        tests: { status: "degraded", data: "unavailable" },
        homework: { status: "missing", data: "missing" },
      },
    };
    const rows = healthStatusRows(healthWithModules);
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));

    expect(byKey.module_lectures.label).toBe("Модуль: Лекции");
    expect(byKey.module_lectures.tone).toBe("ok");
    expect(byKey.module_tests.tone).toBe("warn");
    expect(byKey.module_homework.tone).toBe("fail");
  });
});
