import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  LAYOUT_APPLIES,
  LAYOUT_IGNORES,
  LEGACY_LAYOUT_PROMISE,
  readsTrainerLayout,
} from "@/lib/trainer-layout-scope";

/**
 * У-516 (B-171): подпись «Формат отображения тестов» = реальная область действия.
 *
 * Если формат начнут применять в новом экране — тест потребует добавить его в
 * LAYOUT_APPLIES и назвать в подписи; если перестанут читать где-то из
 * списка — тест упадёт и подпись придётся поправить.
 */
const ROOT = process.cwd();
const read = (file: string) => readFileSync(join(ROOT, ...file.split("/")), "utf8");

describe("формат тестов: подпись не обещает лишнего (У-516)", () => {
  it("все экраны из списка «применяется» реально читают настройку", () => {
    for (const entry of LAYOUT_APPLIES) {
      expect(existsSync(join(ROOT, ...entry.file.split("/"))), `${entry.file} не найден`).toBe(true);
      expect(readsTrainerLayout(read(entry.file)), `${entry.label}: ${entry.file} не читает trainer_layout`).toBe(true);
    }
  });

  it("экраны из списка «не применяется» действительно её игнорируют", () => {
    for (const entry of LAYOUT_IGNORES) {
      expect(existsSync(join(ROOT, ...entry.file.split("/"))), `${entry.file} не найден`).toBe(true);
      expect(readsTrainerLayout(read(entry.file)), `${entry.label}: ${entry.file} вдруг читает trainer_layout — обнови подпись и реестр`).toBe(false);
    }
  });

  it("подпись в настройках называет каждый экран, где формат работает", () => {
    const caption = read("src/components/settings/TestLayoutCard.tsx");
    for (const entry of LAYOUT_APPLIES) {
      expect(caption.toLowerCase()).toContain(entry.captionAnchor.toLowerCase());
    }
  });

  it("подпись называет исключение — «Диагностикум»", () => {
    const caption = read("src/components/settings/TestLayoutCard.tsx");
    const ignores = LAYOUT_IGNORES.filter((entry) => entry.captionAnchor);
    expect(ignores.length).toBeGreaterThan(0);
    for (const entry of ignores) expect(caption).toContain(entry.captionAnchor);
  });

  it("старое обещание «для всех тестов и тренировок» в подписи не вернулось", () => {
    const caption = read("src/components/settings/TestLayoutCard.tsx");
    expect(caption).not.toContain(LEGACY_LAYOUT_PROMISE);
  });

  it("распознаёт чтение настройки по коду", () => {
    expect(readsTrainerLayout('import { useTestLayout } from "@/components/test-prep/useTestLayout";')).toBe(true);
    expect(readsTrainerLayout("const saved = account.data.preferences?.trainer_layout;")).toBe(true);
    expect(readsTrainerLayout("export function practice() { return null; }")).toBe(false);
  });
});
