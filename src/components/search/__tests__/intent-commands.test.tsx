import { describe, expect, it } from "vitest";

/**
 * Команды-намерения палитры (Том V, OS-02).
 *
 * Проверяем две вещи: правильный разбор фразы и то, что команда не подменяет
 * обычный поиск. Второе важнее: «ошибки адаптации» — это запрос, а не переход
 * на историю попыток.
 */
import { intentCommand } from "@/components/search/model";

describe("команды-намерения палитры", () => {
  it("«повторение» ведёт в карточки", () => {
    expect(intentCommand("повторение")).toMatchObject({ href: "/cards", label: "Повторение карточек" });
  });

  it("аргумент повторения не уходит в URL, а попадает в подсказку", () => {
    const got = intentCommand("повторить кровь");
    expect(got?.href).toBe("/cards");
    expect(got?.hint).toContain("кровь");
  });

  it("«материалы гемостаз» ставит фильтр в материалах", () => {
    const got = intentCommand("материалы гемостаз");
    expect(got?.href).toBe("/materials?q=%D0%B3%D0%B5%D0%BC%D0%BE%D1%81%D1%82%D0%B0%D0%B7");
    expect(got?.label).toBe("Материалы: гемостаз");
  });

  it("«учебник …» и «методичка …» — тот же экран материалов", () => {
    expect(intentCommand("учебник гистология")?.href.startsWith("/materials?q=")).toBe(true);
    expect(intentCommand("методичка биохимия")?.href.startsWith("/materials?q=")).toBe(true);
  });

  it("«история» и «разбор ошибок» ведут к попыткам", () => {
    expect(intentCommand("история")?.href).toBe("/tests?view=history");
    expect(intentCommand("разбор ошибок")?.href).toBe("/tests?view=history");
  });

  it("«банк» и «тренировка» ведут к вопросам", () => {
    expect(intentCommand("банк")?.href).toBe("/tests?view=questions");
    expect(intentCommand("тренировка")?.href).toBe("/tests?view=questions");
  });

  it("обычный запрос командой не считается", () => {
    expect(intentCommand("ошибки адаптации")).toBeNull();
    expect(intentCommand("гемостаз")).toBeNull();
    expect(intentCommand("")).toBeNull();
    expect(intentCommand("   ")).toBeNull();
  });

  it("регистр и лишние пробелы не мешают", () => {
    expect(intentCommand("  МАТЕРИАЛЫ   кровь ")?.label).toBe("Материалы: кровь");
  });

  it("«материалы» без аргумента — не команда: фильтр пустой бессмыслен", () => {
    expect(intentCommand("материалы")).toBeNull();
  });
});
