import { describe, expect, it } from "vitest";
import { makeQuestions, pickTheses, splitLecture } from "@/lib/lecture-abstract";

/** У-790: детерминированный конспект лекции — 10 тезисов и 5 вопросов. */

const SENTENCES = [
  "Митохондрии обеспечивают клетку энергией в форме аденозинтрифосфата при клеточном дыхании.",
  "Внутренняя мембрана митохондрий образует складки-кристы и содержит ферменты дыхательной цепи.",
  "Гликолиз протекает в цитоплазме и превращает глюкозу в две молекулы пирувата.",
  "Цикл Кребса происходит в матриксе митохондрий и завершает окисление ацетилкоэнзима А.",
  "Окислительное фосфорилирование создаёт на мембране протонный градиент из тридцати восьми молекул.",
  "Рибосомы синтезируют белки по матрице информационной рибонуклеиновой кислоты.",
  "Трансляция требует транспортных рибонуклеиновых кислот и факторов инициации.",
  "Эндоплазматическая сеть делится на шероховатую и гладкую разновидности.",
  "Аппарат Гольджи сортирует белки и упаковывает их в секреторные везикулы.",
  "Лизосомы содержат кислые гидролазы для расщепления макромолекул.",
  "Пероксисомы обезвреживают перекись водорода с помощью каталазы.",
  "Клеточное ядро хранит хроматин и контролирует транскрипцию генов.",
  "Ядерная оболочка состоит из двух мембран с ядерными порами.",
  "Цитоскелет включает микротрубочки, актиновые филаменты и промежуточные нити.",
  "Микротрубочки строятся из тубулина и участвуют в делении клетки веретеном.",
  "Клеточная мембрана является фосфолипидным бислоем с интегральными белками.",
  "Пассивный транспорт идёт по градиенту концентрации без затраты энергии.",
  "Активный транспорт перекачивает ионы натрия и калия против градиента через насос.",
  "Клеточный цикл делится на интерфазу и митотическое деление.",
  "Апоптоз является программируемой гибелью клетки с участием каспаз.",
];

const TEXT = SENTENCES.join(" ");

describe("splitLecture", () => {
  it("делит текст на абзацы и предложения", () => {
    const split = splitLecture(`${SENTENCES[0]} ${SENTENCES[1]}\n\n${SENTENCES[2]}`);
    expect(split.paragraphs).toHaveLength(2);
    expect(split.sentences).toHaveLength(3);
    expect(split.sentences[0]).toBe(SENTENCES[0]);
  });

  it("снимает markdown-разметку и код", () => {
    const split = splitLecture("## Заголовок\n\n- Пункт списка один.\n```\nкод\n```\nОбычное предложение.");
    expect(split.sentences.join(" ")).not.toContain("##");
    expect(split.sentences.join(" ")).not.toContain("```");
    expect(split.sentences.join(" ")).toContain("Заголовок");
  });
});

describe("pickTheses", () => {
  it("из 20 предложений выбирает 10 тезисов без дублей", () => {
    const theses = pickTheses(TEXT, 10);
    expect(theses).toHaveLength(10);
    expect(new Set(theses).size).toBe(10);
    for (const thesis of theses) expect(SENTENCES).toContain(thesis);
  });

  it("выбрасывает точные и почти точные дубли", () => {
    const duplicate = "Митохондрии обеспечивают клетку энергией в форме аденозинтрифосфата при клеточном дыхании.";
    const near = "Митохондрии обеспечивают клетку энергией в форме аденозинтрифосфата при клеточном дыхании клетки.";
    const theses = pickTheses([duplicate, duplicate, near, SENTENCES[2], SENTENCES[3]].join(" "), 5);
    expect(theses.length).toBeLessThanOrEqual(4);
    expect(new Set(theses).size).toBe(theses.length);
  });

  it("детерминированно: два вызова дают один результат", () => {
    expect(pickTheses(TEXT, 10)).toEqual(pickTheses(TEXT, 10));
  });

  it("короткий текст — без падения", () => {
    expect(pickTheses("", 10)).toEqual([]);
    expect(pickTheses("Коротко.", 10)).toEqual([]);
    expect(pickTheses("Одно короткое предложение.", 10)).toEqual(["Одно короткое предложение."]);
  });
});

describe("makeQuestions", () => {
  it("даёт 5 вопросов, в каждом 3 варианта и ровно один верный", () => {
    const theses = new Set(pickTheses(TEXT, 10));
    const questions = makeQuestions(TEXT, 5);
    expect(questions).toHaveLength(5);

    for (const question of questions) {
      expect(question.options).toHaveLength(3);
      expect(new Set(question.options).size).toBe(3);
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(3);
      const correct = question.options[question.correctIndex];
      expect(SENTENCES).toContain(correct);
      expect(theses.has(correct)).toBe(true);
      const wrong = question.options.filter((_, index) => index !== question.correctIndex);
      for (const option of wrong) {
        expect(SENTENCES).not.toContain(option);
        expect(theses.has(option)).toBe(false);
      }
    }
  });

  it("детерминированно: два вызова совпадают", () => {
    expect(makeQuestions(TEXT, 5)).toEqual(makeQuestions(TEXT, 5));
  });

  it("на пустом тексте вопросов нет", () => {
    expect(makeQuestions("", 5)).toEqual([]);
  });
});
