import { describe, expect, it } from "vitest";
import { explainMissedElements } from "@/lib/colloquium-error-explain";

const REFERENCE = `## Что это
Потенциал действия — быстрое колебание мембранного потенциала клетки при достижении критического уровня деполяризации.

## Механизм
1) Натриевые каналы открываются, натрий входит в клетку.
2) Калиевые каналы открываются, калий выходит из клетки.

## Цифры
- Потенциал покоя минус 90 мВ, пик потенциала действия плюс 30 мВ.`;

const TRAPS = [
  "Путают реполяризацию с гиперполяризацией: выход калия возвращает заряд, но не ниже потенциала покоя.",
  "Порог деполяризации — это не потенциал действия.",
];

describe("объяснение пропущенных элементов", () => {
  it("пропуск механизма привязан к блоку «Механизм» и к своей фразе эталона", () => {
    const breakdown = explainMissedElements({
      reference: REFERENCE,
      missed: ["Калиевые каналы открываются, калий выходит из клетки"],
      hit: ["Потенциал действия — быстрое колебание мембранного потенциала клетки"],
      traps: TRAPS,
      source: "krov-endokrin-2026-11-28.md · Занятие 1 · Контрольный вопрос 1",
    });
    expect(breakdown.correct).toHaveLength(1);
    expect(breakdown.missing).toHaveLength(1);
    const item = breakdown.missing[0];
    expect(item.block).toBe("Механизм");
    expect(item.explanation).toContain("Калиевые каналы открываются");
    expect(item.advice).toContain("шаги механизма по порядку");
    expect(item.source).toBe("krov-endokrin-2026-11-28.md · Занятие 1 · Контрольный вопрос 1");
    expect(breakdown.nextStep).toContain("Закройте один пропуск");
    expect(breakdown.nextStep).toContain("Механизм");
  });

  it("числовой пропуск ведёт в блок «Цифры» и подсказывает выписать величины", () => {
    const breakdown = explainMissedElements({
      reference: REFERENCE,
      missed: ["Пик потенциала действия плюс 30 мВ"],
    });
    expect(breakdown.missing[0].block).toBe("Цифры");
    expect(breakdown.missing[0].advice).toContain("Выпишите величины");
  });

  it("ловушка подбирается по пересечению значимых слов и не притягивается без совпадения", () => {
    const withTrap = explainMissedElements({
      reference: REFERENCE,
      missed: ["Путают реполяризацию и гиперполяризацию"],
      traps: TRAPS,
    });
    expect(withTrap.missing[0].trap).toContain("реполяризацию");

    const withoutTrap = explainMissedElements({
      reference: REFERENCE,
      missed: ["Толщина мембраны 7–10 нм"],
      traps: TRAPS,
    });
    expect(withoutTrap.missing[0].trap).toBeNull();
  });

  it("тезис вне эталона не привязывается к случайному блоку", () => {
    const breakdown = explainMissedElements({
      reference: REFERENCE,
      missed: ["Абвгдежзий клмнопрст"],
    });
    expect(breakdown.missing[0].block).toBeNull();
    expect(breakdown.missing[0].explanation).toBe("Абвгдежзий клмнопрст");
    expect(breakdown.missing[0].advice).toContain("Перечитайте блок эталона");
    expect(breakdown.missing[0].source).toBeNull();
  });

  it("пропусков нет — ответ полный, разбор пустой, что верно сохраняется", () => {
    const breakdown = explainMissedElements({
      reference: REFERENCE,
      missed: [],
      hit: ["Потенциал действия", "Цифры"],
    });
    expect(breakdown.missing).toEqual([]);
    expect(breakdown.correct).toHaveLength(2);
    expect(breakdown.nextStep).toContain("Пропущенных тезисов нет");
  });

  it("несколько пропусков: следующий шаг указывает на первый и считает остальные", () => {
    const breakdown = explainMissedElements({
      reference: REFERENCE,
      missed: ["Пик потенциала действия плюс 30 мВ", "Калиевые каналы открываются, калий выходит из клетки"],
    });
    expect(breakdown.missing).toHaveLength(2);
    expect(breakdown.nextStep).toContain("Пропусков: 2");
    expect(breakdown.nextStep).toContain("Начните с");
  });
});
