import { describe, expect, it } from "vitest";
import {
  BLOCK_HINTS,
  checkColloquiumOralAnswer,
  ORAL_PASS_RATIO,
  ORAL_PARTIAL_RATIO,
  parseReferenceBlocks,
} from "@/lib/colloquium-oral-check";

const REFERENCE = `## Коротко
Потенциал действия — быстрое колебание мембранного потенциала клетки.

## Что это
Потенциал действия возникает, когда деполяризация достигает критического уровня.

## Как устроено
- натриевые каналы — быстрый вход ионов натрия
- калиевые каналы — выход калия и реполяризация

## Механизм
1) Потенциал-зависимые натриевые каналы открываются, натрий входит в клетку.
2) Натриевые каналы инактивируются, открываются калиевые каналы, калий выходит из клетки.
3) Натрий-калиевый насос восстанавливает ионные градиенты.

## Цифры
- Потенциал покоя минус 90 мВ, пик потенциала действия плюс 30 мВ.`;

const FULL_ANSWER = [
  "Потенциал действия — быстрое колебание мембранного потенциала клетки.",
  "Потенциал действия возникает, когда деполяризация достигает критического уровня.",
  "Натриевые каналы обеспечивают быстрый вход ионов натрия, калиевые каналы — выход калия и реполяризацию.",
  "Потенциал-зависимые натриевые каналы открываются, натрий входит в клетку.",
  "Натриевые каналы инактивируются, открываются калиевые каналы, калий выходит из клетки.",
  "Натрий-калиевый насос восстанавливает ионные градиенты.",
  "Потенциал покоя минус 90 мВ, пик потенциала действия плюс 30 мВ.",
].join(" ");

describe("развёрнутый устный ответ: разбор эталона на блоки", () => {
  it("эталон по шаблону разбирается на заголовки, тезисы и шаги механизма", () => {
    const blocks = parseReferenceBlocks(REFERENCE);
    expect(blocks.map((block) => block.title)).toEqual([
      "Коротко",
      "Что это",
      "Как устроено",
      "Механизм",
      "Цифры",
    ]);
    const mechanism = blocks.find((block) => block.title === "Механизм");
    expect(mechanism?.steps).toHaveLength(3);
    expect(mechanism?.steps[0]).toContain("натрий входит в клетку");
    expect(blocks[0].points).toHaveLength(1);
  });

  it("эталон без заголовков — один блок «Ответ», а не падение", () => {
    const blocks = parseReferenceBlocks("Мембрана состоит из липидного бислоя и белков.");
    expect(blocks).toHaveLength(1);
    expect(blocks[0].title).toBe("Ответ");
    expect(parseReferenceBlocks("")).toEqual([]);
  });
});

describe("развёрнутый устный ответ: проверка", () => {
  it("полный ответ по всем блокам — зачёт, пропусков нет", () => {
    const result = checkColloquiumOralAnswer({ reference: REFERENCE, answer: FULL_ANSWER, topic: "потенциалом действия" });
    expect(result.verdict).toBe("pass");
    expect(result.missingBlocks).toEqual([]);
    expect(result.steps).toMatchObject({ total: 3, named: 3, inOrder: true });
    expect(result.steps.missing).toEqual([]);
    expect(result.coverage).toBeGreaterThanOrEqual(ORAL_PASS_RATIO);
    expect(result.followUp).toBeNull();
    expect(result.feedback.join(" ")).toContain("раскрыты");
  });

  it("пропущенные блоки названы, уточняющий вопрос — про первый пропуск", () => {
    const answer =
      "Потенциал действия — быстрое колебание мембранного потенциала клетки. " +
      "Потенциал действия возникает, когда деполяризация достигает критического уровня. " +
      "Натриевые каналы обеспечивают быстрый вход ионов натрия, калиевые каналы — выход калия и реполяризацию.";
    const result = checkColloquiumOralAnswer({ reference: REFERENCE, answer, topic: "потенциалом действия" });
    expect(result.verdict).toBe("partial");
    expect(result.missingBlocks).toContain("Механизм");
    expect(result.missingBlocks).toContain("Цифры");
    expect(result.feedback.some((line) => line.includes("Не прозвучал блок «Механизм»"))).toBe(true);
    expect(result.followUp).toContain("В ответе нет блока «Механизм»");
    expect(result.followUp).toContain(BLOCK_HINTS["Механизм"]);
  });

  it("пустой ответ — не зачтено, перечислены все блоки", () => {
    const result = checkColloquiumOralAnswer({ reference: REFERENCE, answer: "" });
    expect(result.verdict).toBe("fail");
    expect(result.coverage).toBe(0);
    expect(result.missingBlocks).toContain("Коротко");
    expect(result.steps.named).toBe(0);
    expect(result.followUp).not.toBeNull();
  });

  it("обратный порядок шагов механизма виден в разборе", () => {
    const answer = [
      "Натриевые каналы инактивируются, открываются калиевые каналы, калий выходит из клетки.",
      "Потенциал-зависимые натриевые каналы открываются, натрий входит в клетку.",
      "Натрий-калиевый насос восстанавливает ионные градиенты.",
    ].join(" ");
    const result = checkColloquiumOralAnswer({ reference: REFERENCE, answer });
    expect(result.steps.inOrder).toBe(false);
    expect(result.feedback.some((line) => line.includes("не по порядку"))).toBe(true);
    expect(ORAL_PARTIAL_RATIO).toBeLessThan(ORAL_PASS_RATIO);
  });
});
