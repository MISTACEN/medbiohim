/**
 * B-261: черновик не должен обходить модерацию.
 *
 * Раньше условие было инвертировано: `status: "draft"` давало «published».
 * Теперь решение — чистая функция, и её поведение проверяется напрямую.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

// Остальные тесты воркера тоже включают этот резолвер: соседние модули
// импортируют друг друга без расширения `.ts`.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* обычный резолвер ниже */
      }
    }
    return nextResolve(specifier, context);
  },
});

const { resolvePublishStatus } = await import("../src/routes/workshop/shared.ts");

test("черновик остаётся черновиком в любом режиме модерации", () => {
  assert.equal(resolvePublishStatus("manual", "draft"), "draft");
  assert.equal(resolvePublishStatus("open", "draft"), "draft");
});

test("ручной режим отправляет материал на проверку", () => {
  assert.equal(resolvePublishStatus("manual", undefined), "pending");
  assert.equal(resolvePublishStatus("manual", "published"), "pending");
});

test("открытый режим публикует сразу", () => {
  assert.equal(resolvePublishStatus("open", undefined), "published");
  assert.equal(resolvePublishStatus(null, "published"), "published");
});
