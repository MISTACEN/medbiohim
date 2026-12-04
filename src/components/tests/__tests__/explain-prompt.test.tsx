import { describe, expect, it } from "vitest";
import { buildExplainPrompt } from "@/components/tests/ExplainWithAi";

describe("промпт разбора ошибки", () => {
  it("для вопроса с рисунками просит объяснить признаки, а не «посмотреть»", () => {
    const prompt = buildExplainPrompt({
      question: "Наиболее напряжённая конформация ментола. Варианты 1–5 — рисунки",
      chosen: "3",
      correct: "4",
      subjectName: "Органическая химия",
      review: false,
      optionsAreImages: true,
      referenceKind: "option",
    });
    expect(prompt).toContain("рисунки");
    expect(prompt).toContain("не должен делать вид, что видишь");
    expect(prompt).toContain("1,3-диаксиальные");
    expect(prompt).toContain("Что требует вопрос");
    expect(prompt).toContain("Как проверить себя");
    expect(prompt).toContain("Ответ в ключе: 4");
  });

  it("для текстовых вариантов перечисляет их списком", () => {
    const prompt = buildExplainPrompt({
      question: "Какой заместитель ориентирует в мета?",
      chosen: "OH",
      correct: "NO₂",
      review: false,
      options: ["OH", "NO₂", "CH₃"],
    });
    expect(prompt).toContain("1. OH");
    expect(prompt).toContain("3. CH₃");
    expect(prompt).not.toContain("не должен делать вид");
  });

  it("режим «не понял вопрос» не выдаёт готовый ответ", () => {
    const prompt = buildExplainPrompt({
      question: "Число стереоизомеров ментола",
      review: false,
      clarify: true,
      options: ["2", "4", "8"],
    });
    expect(prompt.toLowerCase()).toContain("не называй правильный вариант");
    expect(prompt).not.toContain("Ответ в ключе");
  });

  it("в режиме «не понял вопрос» рисунки называются, а не висят пустыми", () => {
    const prompt = buildExplainPrompt({
      question: "Наиболее напряжённая конформация ментола. Варианты 1–5 — рисунки",
      review: false,
      clarify: true,
      options: ["", "", "", "", ""],
      optionsAreImages: true,
    });
    expect(prompt).toContain("1. рисунок");
    expect(prompt).toContain("5. рисунок");
  });

  it("требует различать π,π и p,π и разбирать задания на соответствие таблицей", () => {
    const prompt = buildExplainPrompt({
      question: "Установите соответствие. Вид сопряжения: p,π-",
      chosen: "А-2, Б-1",
      correct: "А-3",
      review: false,
      options: ["CH₂=CH-OCH₃", "CH₃-CH₂-NH₂", "CH₂=CH-COOH"],
    });
    expect(prompt).toContain("π,π — две π-связи через одну σ-связь");
    expect(prompt).toContain("енольной форме");
    expect(prompt).toContain("задание на соответствие");
    expect(prompt).toContain("буква варианта → номер/тип");
  });

  it("−M объясняет поляризацией π-связи и низкой π*, а не неподелённой парой", () => {
    const prompt = buildExplainPrompt({
      question: "Какой заместитель проявляет −M-эффект сильнее?",
      chosen: "–NH₂",
      correct: "–C≡N",
      review: false,
      options: ["–NH₂", "–C≡N", "–CH₃"],
    });
    expect(prompt).toContain("π*-орбиталь");
    expect(prompt).toContain("поляризац");
    expect(prompt).toContain("sp-орбитали");
    expect(prompt).toContain("Ar⁺=C=N⁻");
    // Запрет на химически неверную формулировку идёт вместе с отрицанием,
    // а не утверждением: «принимает неподелённая пара» — только под «не пиши».
    expect(prompt).toMatch(/Не пиши[\s\S]{0,160}принимает неподелённая пара/);
    // +M оставляем как есть: там пара действительно в p-орбитали кольца.
    expect(prompt).toContain("p-орбитали параллельно π-системе кольца");
    expect(prompt).toContain("p,π — неподелённая пара O/N/S рядом с π-связью");
  });
});

describe("промпт режима «Полный разбор»", () => {
  const full = () =>
    buildExplainPrompt({
      question: "Установите соответствие: тип гибридизации → вещество",
      chosen: "А-2, Б-1",
      correct: "А-3, Б-1",
      subjectName: "Органическая химия",
      review: false,
      options: ["sp²", "sp³", "sp"],
      mode: "full",
    });

  it("требует ровно семь разделов и в этом порядке", () => {
    const prompt = full();
    const sections = [
      "## Что требует задание",
      "## Что нужно знать",
      "## Решение по шагам",
      "## Почему не другие варианты",
      "## Типичная ошибка",
      "## Проверь себя",
      "## Источник",
    ];
    for (const heading of sections) expect(prompt).toContain(heading);
    const positions = sections.map((heading) => prompt.indexOf(heading));
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("запрещает LaTeX и требует юникод-формулы", () => {
    const prompt = full();
    expect(prompt).toContain("Никакого LaTeX");
    expect(prompt).toContain("C₂H₅OH");
    expect(prompt).toContain("H₃O⁺");
  });

  it("задаёт правила разметки: чипы структур, эффекты, markdown-таблицы", () => {
    const prompt = full();
    expect(prompt).toContain("[chem:SMILES|Название]");
    expect(prompt).toContain("не больше трёх на разбор");
    expect(prompt).toContain("[smiles:SMILES|Название]");
    expect(prompt).toContain("{{eff:key}}");
    // Ключи чипов перечислены — иначе модель придумает свой и чип будет пустым.
    expect(prompt).toContain("no2");
    expect(prompt).toContain("nh2");
    expect(prompt).toContain("markdown");
  });

  it("для соответствия требует таблицу «левый → правый» и итоговый ряд", () => {
    const prompt = full();
    expect(prompt).toContain("левый → правый");
    expect(prompt).toContain("А-2, Б-3, В-1");
  });

  it("для упорядочивания требует «позиция → вещество → почему»", () => {
    const prompt = buildExplainPrompt({
      question: "Расположите вещества в порядке увеличения основности",
      chosen: "2, 1, 3",
      correct: "3, 1, 2",
      review: false,
      options: ["анилин", "метиламин", "нитробензол"],
      mode: "full",
    });
    expect(prompt).toContain("позиция → вещество → почему");
    expect(prompt).toContain("1 → …, 2 → …, 3 → …");
    expect(prompt).not.toContain("левый → правый");
  });

  it("для открытого задания не требует разбора вариантов", () => {
    const prompt = buildExplainPrompt({
      question: "Напишите механизм нитрования бензола и обоснуйте ориентацию",
      review: false,
      mode: "full",
    });
    expect(prompt).toContain("## Почему не другие варианты");
    expect(prompt).not.toContain("вариант → почему не подходит");
    expect(prompt).toContain("близкие к верному ответы не засчитываются");
  });

  it("при рисунках запрещает описывать картинку, которую модель не видит", () => {
    const prompt = buildExplainPrompt({
      question: "Наиболее напряжённая конформация ментола. Варианты 1–5 — рисунки",
      chosen: "3",
      correct: "4",
      review: false,
      optionsAreImages: true,
      mode: "full",
    });
    expect(prompt).toContain("не делай вид, что видишь");
    expect(prompt).toContain("номер рисунка → что на нём видно");
    expect(prompt).toContain("Ответ в ключе: 4");
  });

  it("не подменяет обычный разбор ошибки: без mode разделов «Полный разбор» нет", () => {
    const prompt = buildExplainPrompt({
      question: "Какой заместитель ориентирует в мета?",
      chosen: "OH",
      correct: "NO₂",
      review: false,
      options: ["OH", "NO₂", "CH₃"],
    });
    expect(prompt).not.toContain("## Решение по шагам");
    expect(prompt).toContain("Что требует вопрос");
  });

  it("при спорном ключе разбор обязан объяснять ошибку ключа, а не защищать его", () => {
    const prompt = buildExplainPrompt({
      question: "Количество эозинофилов ранним утром по сравнению со среднесуточным",
      chosen: "больше",
      correct: "меньше",
      subjectName: "Физиология",
      review: true,
      options: ["больше", "меньше", "одинаково"],
      mode: "full",
      keyDisputed: true,
    });
    expect(prompt).toContain("признала ответ в ключе ошибочным");
    expect(prompt).toContain("Не защищай ключ");
  });

  it("источник нельзя выдумывать: только пособие из эталона", () => {
    const prompt = buildExplainPrompt({
      question: "Вопрос",
      chosen: "А",
      correct: "Б",
      review: true,
      options: ["А", "Б"],
      mode: "full",
    });
    expect(prompt).toContain("вымышленная ссылка хуже её отсутствия");
    expect(prompt).toContain("Источник не указан в методичке");
  });
});
