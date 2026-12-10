/**
 * У-659. Reload / expired / offline для авторизованного пользователя.
 *
 * Регресс 5.14 (Auth, PWA, офлайн): после перезагрузки живой сессии страница
 * не должна показывать «Войдите» и выкидывать в гейт; истёкшая сессия —
 * наоборот, должна вести на вход; офлайн — не белый экран.
 *
 * Требует стенд и QA-аккаунт: SMOKE_BASE_URL (или E2E_LOCAL=1),
 * SMOKE_TEST_EMAIL, SMOKE_TEST_PASSWORD. Иначе skip.
 */
import { expect, test } from "@playwright/test";

import {
  CREDS,
  HAS_STUDENT,
  SKIP_NO_STAND,
  SKIP_NO_STUDENT,
  STAND,
  openApp,
  signIn,
} from "./lib/auth";

test("креды читаются из env, а не из кода", () => {
  // Дешёвая защита от возврата хардкода пароля в спеку. Живёт вне describe:
  // этот тест должен работать даже когда стенд и аккаунт не заданы.
  expect(CREDS.email).toBe(process.env.SMOKE_TEST_EMAIL ?? "");
});

test.describe("Auth: reload / expired / offline", () => {
  test.skip(!STAND, SKIP_NO_STAND);
  test.skip(!HAS_STUDENT, SKIP_NO_STUDENT);

  test("reload авторизованного не показывает «Войдите»", async ({ page }) => {
    await signIn(page);
    for (const path of ["/schedule", "/tests", "/study"]) {
      await openApp(page, path);
      await page.reload();
      await expect(page.locator("aside.app-sidebar")).toBeVisible({ timeout: 20_000 });
      await expect(page.getByText(/Войдите/i)).toHaveCount(0);
      await expect(page.getByRole("button", { name: /выйти/i })).toBeVisible();
    }
  });

  test("истёкшая сессия ведёт на вход, а не в пустой шелл", async ({ page, context }) => {
    await signIn(page);
    // Чистим cookie-транспорт (COOKIES-RFC-E1) — сессия «истекла».
    await context.clearCookies();
    await page.goto("/homework");

    await expect(
      page.getByText(/Войдите|войти заново|сессия истекла/i).first(),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("aside.app-sidebar")).toHaveCount(0);
  });

  test("офлайн: страница остаётся читаемой, без белого экрана", async ({ page, context }) => {
    await signIn(page);
    await openApp(page, "/lectures");
    const heading = await page.getByRole("heading", { level: 1 }).textContent();

    await context.setOffline(true);
    await page.reload({ waitUntil: "domcontentloaded" }).catch(() => null);

    // Либо отдался кэш/офлайн-фолбэк, либо честное сообщение о сети.
    const body = page.locator("body");
    await expect(body).toBeVisible();
    const text = (await body.textContent()) ?? "";
    expect(text.trim().length, "пустой документ в офлайне").toBeGreaterThan(40);
    expect(
      /офлайн|нет сети|нет связи|попробуйте|кэш/i.test(text) || text.includes(heading ?? ""),
      "офлайн-экран не объясняет ситуацию",
    ).toBe(true);
    await context.setOffline(false);
  });
});
