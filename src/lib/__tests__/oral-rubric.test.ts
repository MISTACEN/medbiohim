import { describe, expect, it } from "vitest";
import {
  evaluateOralAnswer,
  linksFromReference,
  normalizeOralText,
  pointsFromReference,
} from "@/lib/oral-rubric";

const POINTS = ["деполяризация мембраны", "калиевые каналы", "реполяризация мембраны"];

describe("рубрика устного ответа: оценка по тезисам", () => {
  it("полный ответ: все тезисы названы, полнота 1, уточняющего вопроса нет", () => {
    const answer =
      "Сначала деполяризация мембраны: внутрь входит натрий. Потом открываются калиевые каналы, калий выходит, и наступает реполяризация мембраны.";
    const result = evaluateOralAnswer(answer, { requiredPoints: POINTS });
    expect(result.hit).toEqual(POINTS);
    expect(result.miss).toEqual([]);
    expect(result.coverage).toBe(1);
    expect(result.followUp).toBeNull();
  });

  it("частичный ответ: пропуск не засчитывается даже при части слов тезиса", () => {
    const answer = "Деполяризация мембраны и открытие калиевых каналов.";
    const result = evaluateOralAnswer(answer, { requiredPoints: POINTS, topic: "потенциалом действия" });
    expect(result.hit).toEqual(["деполяризация мембраны", "калиевые каналы"]);
    expect(result.miss).toEqual(["реполяризация мембраны"]);
    expect(result.coverage).toBeCloseTo(2 / 3, 5);
    // «мембраны» в ответе есть, но одного слова из двух мало: порог 0.6 не набран.
    expect(result.followUp).toBe(
      "Вы не упомянули: реполяризация мембраны. Как это связано с потенциалом действия?",
    );
  });

  it("пустой ответ: полнота 0, все тезисы в пропусках, вопрос по первому", () => {
    const result = evaluateOralAnswer("", { requiredPoints: POINTS, topic: "потенциалом действия" });
    expect(result.hit).toEqual([]);
    expect(result.miss).toEqual(POINTS);
    expect(result.coverage).toBe(0);
    expect(result.followUp).toBe(
      "Вы не упомянули: деполяризация мембраны. Как это связано с потенциалом действия?",
    );
  });

  it("порог совпадения: 2 из 3 значимых слов — тезис назван, 1 из 3 — нет", () => {
    const point = "натриевые каналы открываются";
    const enough = evaluateOralAnswer("натриевые каналы", { requiredPoints: [point] });
    const notEnough = evaluateOralAnswer("натриевые только", { requiredPoints: [point] });
    expect(enough.hit).toEqual([point]);
    expect(notEnough.hit).toEqual([]);
    expect(notEnough.miss).toEqual([point]);
  });

  it("нормализация: регистр, ё→е, пунктуация и словоформы не мешают", () => {
    const result = evaluateOralAnswer("ЩЁЛОЧНОЙ резерв крови! Потенциала действия.", {
      requiredPoints: ["щелочной резерв", "потенциал действия"],
    });
    expect(result.hit).toEqual(["щелочной резерв", "потенциал действия"]);
    expect(result.miss).toEqual([]);
  });

  it("пустой список тезисов: не падает и не задаёт вопрос", () => {
    const result = evaluateOralAnswer("любой ответ", { requiredPoints: [] });
    expect(result).toEqual({ hit: [], miss: [], coverage: 0, linksHit: 0, followUp: null });
  });

  it("без темы в опциях вопрос опирается на «остальным ответом»", () => {
    const result = evaluateOralAnswer("деполяризация мембраны", { requiredPoints: POINTS });
    expect(result.followUp).toBe("Вы не упомянули: калиевые каналы. Как это связано с остальным ответом?");
  });

  it("причинно-следственные связи: связь названа, когда прозвучали оба тезиса", () => {
    const links = [{ from: POINTS[0], to: POINTS[2] }];
    const both = evaluateOralAnswer("Деполяризация мембраны, затем реполяризация мембраны.", {
      requiredPoints: POINTS,
      links,
    });
    const onlyFrom = evaluateOralAnswer("Деполяризация мембраны.", { requiredPoints: POINTS, links });
    expect(both.linksHit).toBe(1);
    expect(onlyFrom.linksHit).toBe(0);
  });
});

describe("рубрика устного ответа: разбор эталона", () => {
  it("нормализация текста убирает пунктуацию и приводит к нижнему регистру", () => {
    expect(normalizeOralText("  Потенциал действия — Na+/K+-насос!  ")).toBe("потенциал действия na k насос");
  });

  it("эталон делится на тезисы по предложениям, строкам и «;»", () => {
    const reference =
      "- Потенциал действия начинается с деполяризации мембраны.\n" +
      "- Натриевые каналы открываются; ионы натрия входят в клетку.\n" +
      "**Затем** калий выходит из клетки, и происходит реполяризация мембраны.";
    const points = pointsFromReference(reference);
    expect(points.length).toBeGreaterThanOrEqual(4);
    expect(points[0]).toContain("Потенциал действия начинается с деполяризации мембраны");
    expect(points.some((point) => point.includes("Натриевые каналы открываются"))).toBe(true);
    expect(points.some((point) => point.includes("реполяризация мембраны"))).toBe(true);
    // Маркеры списка и markdown-разметка срезаны.
    expect(points.every((point) => !point.startsWith("-") && !point.includes("**"))).toBe(true);
  });

  it("связи эталона: тезис с причинным маркером связывается с предыдущим", () => {
    const points = [
      "Деполяризация мембраны запускает вход натрия",
      "Поэтому открываются калиевые каналы",
      "Реполяризация мембраны завершает цикл",
    ];
    expect(linksFromReference(points)).toEqual([
      { from: "Деполяризация мембраны запускает вход натрия", to: "Поэтому открываются калиевые каналы" },
    ]);
  });

  it("сквозной сценарий: эталон → тезисы → связи → оценка ответа", () => {
    const reference =
      "Потенциал действия начинается с деполяризации мембраны: натриевые каналы открываются, натрий входит в клетку. " +
      "Поэтому затем открываются калиевые каналы, и калий выходит из клетки. " +
      "В конце восстанавливается мембранный потенциал покоя насосом.";
    const points = pointsFromReference(reference);
    const links = linksFromReference(points);
    expect(points).toHaveLength(3);
    expect(links).toHaveLength(1);

    const full = evaluateOralAnswer(
      "Так, сначала деполяризация мембраны: натриевые каналы открываются, натрий входит. Поэтому затем калиевые каналы открываются, калий выходит. " +
        "В конце восстанавливается мембранный потенциал покоя насосом.",
      { requiredPoints: points, links, topic: "потенциалом действия" },
    );
    expect(full.coverage).toBe(1);
    expect(full.linksHit).toBe(1);
    expect(full.followUp).toBeNull();

    const partial = evaluateOralAnswer("Деполяризация мембраны: натриевые каналы открываются, натрий входит.", {
      requiredPoints: points,
      links,
      topic: "потенциалом действия",
    });
    expect(partial.coverage).toBeCloseTo(1 / 3, 5);
    expect(partial.linksHit).toBe(0);
    expect(partial.followUp).toContain("Вы не упомянули:");
    expect(partial.followUp).toContain("Как это связано с потенциалом действия?");
  });
});
