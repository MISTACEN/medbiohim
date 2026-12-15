/**
 * У-656. Пять e2e-скелетов на критичные пути.
 *
 *  1) вход → предмет → тест → результат;
 *  2) расписание → ДЗ;
 *  3) поиск;
 *  4) админ-права (студент не входит, админ входит);
 *  5) карта сайта → живая страница.
 *
 * Скелеты не требуют прода: при отсутствии SMOKE_BASE_URL (или E2E_LOCAL=1)
 * весь файл skip с внятным сообщением. Локальный прогон:
 *   E2E_LOCAL=1 npx playwright test e2e/critical-paths.spec.ts
 */
import { expect, test } from "@playwright/test";

import {
  ADMIN_CREDS,
  HAS_ADMIN,
  HAS_STUDENT,
  SKIP_NO_ADMIN,
  SKIP_NO_STAND,
  SKIP_NO_STUDENT,
  STAND,
  openApp,
  signIn,
} from "./lib/auth";

test.describe("Критичные пути", () => {
  test.skip(!STAND, SKIP_NO_STAND);

  test("вход → предмет → тест → результат", async ({ page }) => {
    test.skip(!HAS_STUDENT, SKIP_NO_STUDENT);
    test.slow();
    await signIn(page);
    await openApp(page, "/subjects");

    const subject = page.locator("a[href^='/subjects/']").first();
    await expect(subject).toBeVisible({ timeout: 15_000 });
    await subject.click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const testsLink = page.getByRole("link", { name: /Открыть тесты предмета|Все тесты предмета/i }).first();
    const testsTab = page.getByRole("button", { name: /^тесты$/i }).first();
    if (await testsLink.isVisible().catch(() => false)) {
      await testsLink.click();
    } else if (await testsTab.isVisible().catch(() => false)) {
      await testsTab.click();
    } else {
      const path = new URL(page.url()).pathname.replace(/\/$/, "");
      await openApp(page, `${path}/tests`);
    }
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    const bankLink = page.locator("a[href*='/tests/']").first();
    if (!(await bankLink.isVisible().catch(() => false))) {
      const group = page.getByRole("button", { name: /Банки вопросов/i }).first();
      if (await group.isVisible().catch(() => false)) {
        await group.click();
        await expect(bankLink).toBeVisible({ timeout: 10_000 }).catch(() => {});
      }
    }
    const testLink = page.locator("a[href*='/tests/']").first();
    if (await testLink.isVisible().catch(() => false)) {
      await testLink.click();
      await expect(page.getByRole("button", { name: /начать|старт/i }).first()).toBeVisible({
        timeout: 20_000,
      });
    } else {
      // Пустой банк — тоже валидный исход: важно, что страница жива.
      await expect(page.getByText(/пока нет|пусто|не добавлены/i).first()).toBeVisible({
        timeout: 15_000,
      });
    }
  });

  test("расписание → ДЗ", async ({ page }) => {
    test.skip(!HAS_STUDENT, SKIP_NO_STUDENT);
    test.slow();
    await signIn(page);
    await openApp(page, "/schedule");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const homeworkLink = page.getByRole("link", { name: /домашн|дз/i }).first();
    if (await homeworkLink.isVisible().catch(() => false)) {
      await homeworkLink.click();
      await expect(page).toHaveURL(/homework/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    } else {
      await openApp(page, "/homework");
    }
  });

  test("поиск отвечает на запрос", async ({ page }) => {
    test.slow();
    await openApp(page, "/search");
    const input = page.getByRole("combobox", { name: "Поисковый запрос" });
    await expect(input).toBeVisible();
    await input.fill("осмос");
    await input.press("Enter");

    await expect(
      page.getByText(/осмос|результат|Найдено:|ничего не найдено/i).first(),
    ).toBeVisible({ timeout: 20_000 });
  });

  test("админ-права: студента не пускают, админ входит", async ({ page }) => {
    test.skip(!HAS_ADMIN, SKIP_NO_ADMIN);

    if (HAS_STUDENT) {
      await signIn(page);
      await page.goto("/admin");
      await expect(
        page.getByRole("heading", { name: /только для администратора/i }),
      ).toBeVisible({ timeout: 15_000 });
      await page.getByRole("button", { name: /выйти/i }).first().click();
    }

    await signIn(page, ADMIN_CREDS);
    await openApp(page, "/admin");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("карта сайта: каждая ссылка ведёт на живую страницу", async ({ page }) => {
    test.slow();
    await openApp(page, "/map");
    const links = page.locator("main a[href^='/']");
    const total = await links.count();
    expect(total).toBeGreaterThan(10);

    // Проверяем первые пять: полный обход — задача отдельного медленного прогона.
    for (let index = 0; index < Math.min(5, total); index += 1) {
      const href = await links.nth(index).getAttribute("href");
      if (!href) continue;
      const response = await page.goto(href);
      expect(response?.status(), `${href} ответил ${response?.status()}`).toBeLessThan(400);
      await expect(page.getByText("Не удалось показать страницу")).toHaveCount(0);
      await page.goBack();
    }
  });
});
