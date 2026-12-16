import { describe, expect, it } from "vitest";
import {
  buildMistakePrompt,
  MISTAKE_TUTOR_SYSTEM_PROMPT,
  mistakePromptText,
} from "@/lib/mistake-tutor";

/** У-779: промпт «почему я ошибся» — system+user, только факты из попытки. */

const base = {
  question: "Какой фермент расщепляет лактозу?",
  myAnswer: "Амилаза",
  correctAnswer: "Лактаза",
  explanation: "Лактаза гидролизует лактозу до глюкозы и галактозы.",
};

describe("buildMistakePrompt", () => {
  it("возвращает ровно два сообщения: system и user", () => {
    const messages = buildMistakePrompt(base);
    expect(messages).toHaveLength(2);
    expect(messages.map((m) => m.role)).toEqual(["system", "user"]);
    expect(messages[0].content).toBe(MISTAKE_TUTOR_SYSTEM_PROMPT);
  });

  it("в user-сообщении есть вопрос, мой ответ, эталон и пояснение", () => {
    const [, user] = buildMistakePrompt(base);
    expect(user.content).toContain("Какой фермент расщепляет лактозу?");
    expect(user.content).toContain("Мой ответ: Амилаза");
    expect(user.content).toContain("Правильный ответ: Лактаза");
    expect(user.content).toContain("Пояснение кафедры: Лактаза гидролизует лактозу");
    expect(user.content).toContain("ловушка");
  });

  it("system запрещает выдумывать факты и требует опираться только на данные", () => {
    const [system] = buildMistakePrompt(base);
    expect(system.content.toLowerCase()).toContain("не выдумывай факты");
    expect(system.content).toContain("только на");
    expect(system.content).toContain("не хватает");
  });

  it("просит разобрать именно мою ошибку и объяснить правильный ход", () => {
    const [, user] = buildMistakePrompt(base);
    expect(user.content).toContain("почему мой ответ неверен");
    expect(user.content).toContain("как рассуждать");
  });

  it("пустые поля заменяются пометками, а не додумываются", () => {
    const messages = buildMistakePrompt({ question: "Вопрос", myAnswer: "", correctAnswer: "Эталон" });
    const user = messages[1].content;
    expect(user).toContain("Мой ответ: не выбрано");
    expect(user).toContain("Пояснение кафедры: не указано");
    expect(user).not.toContain("undefined");
    expect(user).not.toContain("null");
  });

  it("варианты ответа и предмет попадают в промпт, если переданы", () => {
    const [, user] = buildMistakePrompt({
      ...base,
      options: ["Амилаза", "Лактаза", "Пепсин"],
      subjectName: "Биохимия",
    });
    expect(user.content).toContain("Предмет: Биохимия");
    expect(user.content).toContain("1) Амилаза; 2) Лактаза; 3) Пепсин");
  });

  it("mistakePromptText склеивает оба сообщения в одну строку", () => {
    const text = mistakePromptText(base);
    expect(text).toContain(MISTAKE_TUTOR_SYSTEM_PROMPT);
    expect(text).toContain("Мой ответ: Амилаза");
  });
});
