import { describe, expect, it } from "vitest";

import { buildCardSeries } from "../src/routes/diagnosticum/sessions-model.ts";
import { remainingSessionSec, sessionExpired } from "../src/routes/diagnosticum/sessions-clock.ts";
import { sessionRestorePayload } from "../src/routes/diagnosticum/session-restore.ts";

/**
 * Пак 2 (стр.7–10): поведение серверных правил, а не поиск строк в исходнике.
 *
 * - стр.7: «Повторить ошибки → экзамен по выбранным» — выбранные карточки
 *   собираются как есть, недоступные (ЭМ, без снимка/методички) уходят в
 *   `missing`, а не роняют старт.
 * - стр.8: остаток таймера после перезагрузки считается от начала серии.
 * - стр.9/10: форма ответа восстановления и разбора серии.
 */

const guide = (key: string, name: string) => ({
  key,
  name,
  section: "Соединительные ткани",
  system: "Опорные ткани",
  structures: [],
  features: [],
  mistakes: [],
});

const card = (id: string, name: string, extra: Record<string, unknown> = {}) => ({
  id,
  mode_set: "preparation",
  preparation: { name, imagePath: `/content/histology/${id}.jpg` },
  ...extra,
});

describe("Пак 2 · стр.7: серия по выбранным карточкам", () => {
  const bank = {
    guides: [
      guide("g1", "Препарат один"),
      guide("g2", "Препарат два"),
      guide("g3", "Препарат три"),
      guide("g4", "Препарат четыре"),
      guide("g5", "Препарат пять"),
    ],
    cards: [
      card("c1", "Препарат один"),
      card("c2", "Препарат два"),
      card("em", "Электронограмма", { mode_set: "electronogram" }),
      card("noimg", "Препарат три", { preparation: { name: "Препарат три" } }),
      card("noguide", "Неизвестный препарат"),
    ],
    structureTitles: {},
  };

  it("оставляет выбранные карточки в их порядке и не подменяет другими", () => {
    const built = buildCardSeries(bank as never, ["c1", "c2"], "exam");
    expect(built.missing).toEqual([]);
    expect(built.items.map((item) => item.guideKey)).toEqual(["g1", "g2"]);
    expect(built.items.map((item) => item.question.image_card_id)).toEqual(["c1", "c2"]);
    expect(built.items.every((item) => item.section === "Своя серия")).toBe(true);
    expect(built.items.every((item) => item.question.parts.length > 0)).toBe(true);
  });

  it("электронограммы, снимки без изображения и карточки без методички уходят в missing, а не в 422", () => {
    const built = buildCardSeries(bank as never, ["c1", "em", "noimg", "noguide", "ghost"], "exam");
    expect(built.items.map((item) => item.guideKey)).toEqual(["g1"]);
    expect(built.missing).toEqual(["em", "noimg", "noguide", "ghost"]);
  });

  it("дубли в выбранных не создают второй вопрос и не попадают в missing", () => {
    const built = buildCardSeries(bank as never, ["c1", "c1", "c2"], "exam");
    expect(built.items).toHaveLength(2);
    expect(built.missing).toEqual([]);
  });

  it("если все выбранные недоступны — items пуст, список missing честный", () => {
    const built = buildCardSeries(bank as never, ["em", "ghost"], "exam");
    expect(built.items).toEqual([]);
    expect(built.missing).toEqual(["em", "ghost"]);
  });
});

describe("Пак 2 · стр.8: остаток таймера после перезагрузки", () => {
  const NOW = Date.parse("2026-12-17T10:00:00Z");
  const at = (offsetSec: number) => new Date(NOW + offsetSec * 1000).toISOString();

  it("сервер отдаёт остаток от начала серии, а не полный timer_sec", () => {
    const session = { created_at: at(-35), timer_sec: 120, status: "in_progress" };
    expect(remainingSessionSec(session, NOW)).toBe(85);
    expect(sessionExpired(session, NOW)).toBe(false);
  });

  it("истёкшая серия даёт нулевой остаток и считается истёкшей", () => {
    const session = { created_at: at(-121), timer_sec: 120, status: "in_progress" };
    expect(remainingSessionSec(session, NOW)).toBe(0);
    expect(sessionExpired(session, NOW)).toBe(true);
  });

  it("серия без таймера не получает выдуманный остаток", () => {
    expect(remainingSessionSec({ created_at: at(-10), timer_sec: null }, NOW)).toBeNull();
    expect(remainingSessionSec({ created_at: at(-10), timer_sec: 90, status: "finished" }, NOW)).toBeNull();
  });
});

describe("Пак 2 · стр.9–10: восстановление серии и единая история", () => {
  const baseSession = {
    id: "s1",
    mode: "exam",
    section: "Соединительные ткани",
    timer_sec: 120,
    status: "in_progress",
    score: null,
    correct_count: null,
    total_count: 2,
    created_at: new Date(Date.now() - 20_000).toISOString(),
    finished_at: null,
  };

  const attempts = [
    {
      id: "a1",
      session_index: 0,
      guide_key: "g1",
      section: "Соединительные ткани",
      question: { prompt: "Вопрос 1", image_card_id: "c1", parts: [] },
      answers: { parts: { preparation: { correct: ["o1"], explanation: "разбор" } } },
      feedback: { parts_correct: { preparation: true } },
      correct: true,
      score: 100,
      answered_at: new Date().toISOString(),
    },
    {
      id: "a2",
      session_index: 1,
      guide_key: "g2",
      section: "Соединительные ткани",
      question: { prompt: "Вопрос 2", image_card_id: "c2", parts: [] },
      answers: { parts: { preparation: { correct: ["o9"], explanation: "разбор" } } },
      feedback: null,
      correct: null,
      score: null,
      answered_at: null,
    },
  ];

  it("незавершённая серия отдаёт остаток, начало и вопросы без эталона и без card_id", () => {
    const payload = sessionRestorePayload(baseSession as never, attempts as never);
    expect(payload.remaining_sec).toBeGreaterThan(90);
    expect(payload.remaining_sec).toBeLessThanOrEqual(100);
    expect(payload.started_at).toBe(baseSession.created_at);
    expect(payload.status).toBe("in_progress");
    expect(payload.score).toBeNull();
    expect(payload.items).toHaveLength(2);
    for (const item of payload.items as Array<Record<string, unknown>>) {
      expect(item).not.toHaveProperty("answers");
      expect(item).not.toHaveProperty("guide_key");
      const question = item.question as Record<string, unknown>;
      expect(question).not.toHaveProperty("image_card_id");
      expect(question.prompt).toMatch(/Вопрос/);
    }
  });

  it("завершённая серия отдаёт разбор с эталоном и баллом", () => {
    const finished = {
      ...baseSession,
      status: "finished",
      score: 50,
      correct_count: 1,
      finished_at: new Date().toISOString(),
    };
    const payload = sessionRestorePayload(finished as never, attempts as never);
    expect(payload.remaining_sec).toBeNull();
    expect(payload.score).toBe(50);
    expect(payload.correct_count).toBe(1);
    const first = payload.items[0] as Record<string, unknown>;
    expect(first.answers).toEqual({ preparation: { correct: ["o1"], explanation: "разбор" } });
    expect(first.guide_key).toBe("g1");
  });
});
