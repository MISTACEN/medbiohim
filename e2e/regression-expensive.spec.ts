/**
 * У-642. Регресс-набор трёх самых дорогих сценариев: практика, экзамен, ДЗ.
 *
 * Это каркас, а не полный прогон: без стенда и QA-аккаунта тесты skip,
 * чтобы гейт не зависел от секретов. Когда стенд есть, проверяется главное —
 * сценарий доходит до результата и не падает в error boundary; детальные
 * проверки баллов добавляются точечно, не здесь.
 *
 * Переменные: SMOKE_BASE_URL (или E2E_LOCAL=1), SMOKE_TEST_EMAIL,
 * SMOKE_TEST_PASSWORD.
 */
import { expect, test } from "@playwright/test";

import {
  HAS_STUDENT,
  SKIP_NO_STAND,
  SKIP_NO_STUDENT,
  STAND,
  openApp,
  signIn,
} from "./lib/auth";

test.describe("Дорогие сценарии (практика, экзамен, ДЗ)", () => {
  test.skip(!STAND, SKIP_NO_STAND);
  test.skip(!HAS_STUDENT, SKIP_NO_STUDENT);

  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("практика: свободный ответ принимается и показывает разбор", async ({ page }) => {
    await openApp(page, "/practice");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Первый вопрос базы: открываем и отвечаем свободным текстом.
    const firstQuestion = page.locator("a[href*='/practice/'], button").first();
    await expect(firstQuestion).toBeVisible({ timeout: 15_000 });
    await firstQuestion.click();

    const answer = page.getByRole("textbox").first();
    await expect(answer).toBeVisible({ timeout: 15_000 });
    await answer.fill("Тестовый ответ регресс-набора: проверка формы, не содержания.");
    await page.getByRole("button", { name: /ответить|проверить|отправить/i }).first().click();

    // Разбор/эталон появляются после ответа — это и есть «дорогой» путь.
    await expect(page.getByText(/эталон|разбор|правильный ответ/i).first()).toBeVisible({
      timeout: 20_000,
    });
  });

  test("экзамен: попытка стартует, вопрос виден, ответ фиксируется", async ({ page }) => {
    await openApp(page, "/tests");
    await page.getByRole("link", { name: /экзамен|аттестац|билет/i }).first().click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const start = page.getByRole("button", { name: /начать|старт|приступить/i }).first();
    if (await start.isVisible().catch(() => false)) {
      await start.click();
    }

    // Таймер серии и вопрос — признаки живой попытки.
    await expect(page.getByText(/\d{1,3}:\d{2}/).first()).toBeVisible({ timeout: 20_000 });
    const option = page.getByRole("radio").first();
    await expect(option).toBeVisible({ timeout: 15_000 });
    await option.click();
    await page.getByRole("button", { name: /ответить|подтвердить/i }).first().click();
    await expect(page.getByText(/ответ принят|верно|неверно|балл/i).first()).toBeVisible({
      timeout: 20_000,
    });
  });

  test("ДЗ: список заданий и отправка решения", async ({ page }) => {
    await openApp(page, "/homework");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const assignment = page.locator("article, li").filter({ hasText: /сдать|решение|отправить/i }).first();
    if (await assignment.isVisible().catch(() => false)) {
      await assignment.getByRole("link").or(assignment.getByRole("button")).first().click();
    }
    const solution = page.getByRole("textbox").first();
    if (await solution.isVisible().catch(() => false)) {
      await solution.fill("Регресс-набор: проверка отправки формы ДЗ.");
      await page.getByRole("button", { name: /сдать|отправить/i }).first().click();
      await expect(page.getByText(/отправлено|сдано|принято/i).first()).toBeVisible({
        timeout: 20_000,
      });
    }
  });
});
