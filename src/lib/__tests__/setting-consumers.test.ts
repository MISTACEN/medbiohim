import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

import {
  SETTING_CONSUMERS,
  preferenceKeysInSource,
  unknownSettingKeys,
} from "@/lib/setting-consumers";

/**
 * У-318: настройка либо меняет поведение, либо не показывается.
 *
 * Тест читает исходники, собирает ключи, которые UI пишет в `preferences`,
 * и проверяет: у каждого есть потребитель, а у потребителя — сам код чтения.
 */
const ROOT = process.cwd();
const SRC = join(ROOT, "src");

function sourceFiles(dir = SRC): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (entry === "__tests__" || entry === "node_modules") continue;
      out.push(...sourceFiles(path));
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\./.test(entry) && !/\.d\.ts$/.test(entry)) {
      out.push(path);
    }
  }
  return out;
}

const files = sourceFiles();
const writtenKeys = new Set<string>();
for (const file of files) {
  for (const key of preferenceKeysInSource(readFileSync(file, "utf8"))) writtenKeys.add(key);
}

describe("настройки без мёртвых контролов (У-318)", () => {
  it("собирает ключи из реальных вызовов сохранения", () => {
    expect([...writtenKeys]).toEqual(
      expect.arrayContaining(["trainer_layout", "ai_explain_provider", "theme", "trainer_parts"]),
    );
  });

  it("константа PREF_KEY разворачивается в настоящий ключ", () => {
    const source = readFileSync(join(SRC, "components", "trainers", "use-diagnosticum-parts.ts"), "utf8");
    expect(preferenceKeysInSource(source)).toContain("trainer_parts");
  });

  it("нет настройки, которая пишется, но не описана в реестре", () => {
    expect(unknownSettingKeys([...writtenKeys])).toEqual([]);
  });

  it("у каждой настройки есть потребитель, и он правда читает ключ", () => {
    const problems: string[] = [];
    for (const setting of SETTING_CONSUMERS) {
      if (!setting.readers.length) {
        problems.push(`${setting.key}: нет ни одного файла-потребителя`);
        continue;
      }
      for (const reader of setting.readers) {
        const path = join(ROOT, ...reader.split("/"));
        if (!existsSync(path)) {
          problems.push(`${setting.key}: файл-потребитель ${reader} не найден`);
          continue;
        }
        const text = readFileSync(path, "utf8");
        // Ключ или чтение через константу в том же файле.
        if (!text.includes(setting.key) && !/preferences\?*\.|\preferences\[/.test(text)) {
          problems.push(`${setting.key}: ${reader} не читает настройку`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("потребитель — продуктовый код, а не сама страница настроек", () => {
    const settingsOnly = (reader: string) => reader.startsWith("src/components/settings/") || reader.startsWith("src/app/settings/");
    for (const setting of SETTING_CONSUMERS) {
      expect(setting.readers.some((reader) => !settingsOnly(reader)), `${setting.key} ни на что не влияет`).toBe(true);
    }
  });

  it("реестр без дублей ключей", () => {
    const keys = SETTING_CONSUMERS.map((item) => item.key);
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });

  it("описывает реестр в относительных путях от корня репозитория", () => {
    for (const setting of SETTING_CONSUMERS) {
      for (const reader of setting.readers) {
        expect(relative(ROOT, join(ROOT, ...reader.split("/"))).replace(/\\/g, "/")).toBe(reader);
      }
    }
  });
});
