import { describe, expect, it } from "vitest";
import { buildAttemptHtml, type AttemptReviewLike } from "@/lib/tests/exportAttempt";

const payload: AttemptReviewLike = {
  attempt: { id: "a-1", percent: 75, score: 3, max_score: 4, finished_at: "2026-12-16T05:00:00.000Z" },
  total: 4,
  wrong: 1,
  questions: [
    {
      id: "q-1",
      text: "Кровь — это <script>alert(1)</script> ткань?",
      options: [
        { key: "1", label: "Соединительная", correct: true },
        { key: "2", label: "Эпителиальная" },
      ],
      user_answer: "Соединительная",
      answer_display: "Соединительная",
      is_correct: true,
      explanation: "Жидкая соединительная ткань.",
      confidence_label: "воспроизвожу",
    },
    {
      id: "q-2",
      text: "Открытый вопрос про гемостаз",
      options: [],
      user_answer: null,
      answer: "Сосудисто-тромбоцитарный и коагуляционный",
      is_correct: false,
    },
  ],
};

describe("buildAttemptHtml — экспорт попытки в PDF", () => {
  it("шапка: процент, счёт, ошибки и дата", () => {
    const html = buildAttemptHtml(payload);
    expect(html).toContain("75% · верно 3 из 4 · ошибок 1 из 4");
    expect(html).toContain("16.12.2026");
  });

  it("варианты помечены «выбран» и «верный», пропуск виден явно", () => {
    const html = buildAttemptHtml(payload);
    expect(html).toContain('class="correct picked"');
    expect(html).toContain("Соединительная <em>(верный, выбран)</em>");
    expect(html).toContain("Ответа нет — вопрос пропущен.");
    expect(html).toContain("Верный ответ:</strong> Сосудисто-тромбоцитарный и коагуляционный");
  });

  it("разбор и уверенность попадают в файл", () => {
    const html = buildAttemptHtml(payload);
    expect(html).toContain("Жидкая соединительная ткань.");
    expect(html).toContain("Уверенность: воспроизвожу");
  });

  it("текст из базы экранируется — тег не оживает", () => {
    const html = buildAttemptHtml(payload);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("экспортирует все вопросы, а не только ошибки", () => {
    const html = buildAttemptHtml(payload);
    expect(html).toContain("1. Кровь");
    expect(html).toContain("2. Открытый вопрос про гемостаз");
  });
});
