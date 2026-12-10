/**
 * Общий вход для e2e-скелетов (У-642/656/657/659).
 *
 * Учётные данные — только из env, никогда не в коде:
 *   SMOKE_TEST_EMAIL / SMOKE_TEST_PASSWORD      — студент (см. e2e/authorized.spec.ts);
 *   E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD        — администратор (e2e/roles.spec.ts);
 *   SMOKE_BASE_URL или E2E_LOCAL=1              — признак поднятого стенда.
 *
 * Без стенда/кредов скелеты skip: обычный `npx playwright test` не требует
 * ни сборки, ни прода.
 */
import { expect, type Page } from "@playwright/test";

export const CREDS = {
  email: process.env.SMOKE_TEST_EMAIL ?? "",
  password: process.env.SMOKE_TEST_PASSWORD ?? "",
};

export const ADMIN_CREDS = {
  email: process.env.E2E_ADMIN_EMAIL ?? "",
  password: process.env.E2E_ADMIN_PASSWORD ?? "",
};

/** Стенд задан явно: либо внешний BASE_URL, либо локальный `E2E_LOCAL=1`. */
export const STAND = Boolean(process.env.SMOKE_BASE_URL || process.env.E2E_LOCAL);

export const HAS_STUDENT = Boolean(CREDS.email && CREDS.password);
export const HAS_ADMIN = Boolean(ADMIN_CREDS.email && ADMIN_CREDS.password);

export const SKIP_NO_STAND = "нет стенда: задайте SMOKE_BASE_URL (или E2E_LOCAL=1) — скелет пропущен";
export const SKIP_NO_STUDENT = "нет SMOKE_TEST_EMAIL/SMOKE_TEST_PASSWORD — сценарий пропущен";
export const SKIP_NO_ADMIN = "нет E2E_ADMIN_EMAIL/E2E_ADMIN_PASSWORD — сценарий пропущен";

/** Текст error boundary: его появление — провал любого сценария. */
export const ERROR_BOUNDARY = "Не удалось показать страницу";

export async function signIn(page: Page, creds = CREDS): Promise<void> {
  await page.goto("/login");
  const email = page.getByRole("textbox", { name: "Email" }).first();
  await expect(email).toBeVisible({ timeout: 15_000 });
  await email.fill(creds.email);
  await page.getByRole("textbox", { name: "Пароль" }).first().fill(creds.password);
  await page.getByRole("button", { name: /войти с паролем/i }).first().click();
  await expect(page.locator("aside.app-sidebar")).toBeVisible({ timeout: 20_000 });
}

/** Переход с ожиданием шелла и проверкой, что boundary не появился. */
export async function openApp(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator("aside.app-sidebar")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(ERROR_BOUNDARY)).toHaveCount(0);
}

/** Тема ставится через localStorage до первой отрисовки (layout.tsx, inline script). */
export async function setTheme(page: Page, theme: "classic-light" | "classic-dark"): Promise<void> {
  await page.addInitScript((value) => {
    try {
      localStorage.setItem("mb_app_theme", value);
    } catch {
      // приватный режим — тема останется по умолчанию
    }
  }, theme);
}
