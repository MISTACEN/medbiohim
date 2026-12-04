import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FakeMediaRecorder,
  FakeRecognition,
  FakeUtterance,
  advance,
  flush,
  installMatchMedia,
  installMediaDevices,
  installSpeech,
  removeMediaDevices,
  removeWakeLock,
} from "../../engine/__tests__/fakes";
import { PROGRESS_KEY, readProgress } from "../../../../physiology/colloquium/storage";
import { RETRY_PHRASE, firstKeyTerm } from "../phrases";
import { oralProgressKey } from "../progress";
import type { OralCheck, OralCheckResult, OralQuestion } from "../types";
import { useOralExam } from "../useOralExam";

/**
 * Устный прогон: вопрос читается, ответ приходит из stream-распознавания,
 * проверка — через `onCheck`, вердикт читается словами, подсказка не
 * раскрывает эталон, а сетевой сбой повторяется ровно один раз.
 */

const QUESTIONS: OralQuestion[] = [
  {
    id: "1",
    text: "Что такое реверберация возбуждения?",
    reference:
      "Реверберация возбуждения — это циркуляция сигнала по кольцу нейронов, которая поддерживает возбуждение после прекращения стимула.",
    section: "ЦНС",
  },
  {
    id: "2",
    text: "Чем отличается ПП от ПД?",
    reference:
      "Потенциал покоя — устойчивая разность потенциалов в покое, а потенциал действия — кратковременный ответ мембраны на раздражитель.",
  },
  {
    id: "3",
    text: "Что такое лабильность?",
    reference:
      "Лабильность — максимальная частота импульсов, которую ткань способна воспроизвести без искажения ритма.",
  },
];

const CORRECT: OralCheckResult = {
  verdict: "correct",
  score: 0.9,
  feedback: "Верно, главный механизм назван.",
};

const PARTIAL: OralCheckResult = {
  verdict: "partial",
  score: 0.5,
  feedback: "Не хватает упоминания кольца нейронов.",
};

const lastUtterance = () => FakeUtterance.instances.at(-1);
const lastRecognition = () => FakeRecognition.instances.at(-1);

function setup(options?: {
  result?: OralCheckResult;
  onCheck?: OralCheck;
}) {
  const onCheck =
    options?.onCheck ?? vi.fn(async () => options?.result ?? CORRECT);
  const onGrade = vi.fn();
  const onFinish = vi.fn();
  const view = renderHook(() =>
    useOralExam({
      questions: QUESTIONS,
      subject: "physiology",
      onCheck,
      onGrade,
      onFinish,
    }),
  );
  return { ...view, onCheck, onGrade, onFinish };
}

/**
 * Прокрутить всю очередь TTS: длинный текст движок читает кусками, и только
 * после последнего `onend` он переходит к слушанию.
 */
async function finishSpeech() {
  for (let guard = 0; guard < 10; guard += 1) {
    const before = FakeUtterance.instances.length;
    act(() => lastUtterance()?.onend?.());
    await flush();
    if (FakeUtterance.instances.length === before) return;
  }
}

async function answer(text: string) {
  act(() => lastRecognition()?.emit([{ text, final: true }]));
  await flush();
}

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  FakeRecognition.instances = [];
  FakeUtterance.instances = [];
  vi.stubGlobal("SpeechRecognition", FakeRecognition);
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  installSpeech();
  installMatchMedia(false);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  removeMediaDevices();
  removeWakeLock();
});

describe("useOralExam: полный проход", () => {
  it("читает вопрос, слушает ответ, читает вердикт и доходит до done", async () => {
    const { result, onCheck, onGrade, onFinish } = setup();

    // Экзаменатор сам начинает с первого вопроса и ждёт окончания чтения.
    expect(result.current.state).toBe("reading");
    expect(result.current.current?.id).toBe("1");
    expect(lastUtterance()?.text).toBe("Вопрос 1: Что такое реверберация возбуждения?");

    await finishSpeech();
    expect(result.current.state).toBe("listening");
    expect(FakeRecognition.instances).toHaveLength(1);

    for (let step = 0; step < QUESTIONS.length; step += 1) {
      if (step > 0) {
        act(() => result.current.next());
        expect(result.current.state).toBe("reading");
        expect(lastUtterance()?.text).toContain(`Вопрос ${step + 1}:`);
        await finishSpeech();
      }

      const spokenBefore = FakeUtterance.instances.length;
      await answer(`Ответ на вопрос ${step + 1}`);
      await finishSpeech();
      const spoken = FakeUtterance.instances
        .slice(spokenBefore)
        .map((utterance) => utterance.text)
        .join(" ");

      expect(result.current.state).toBe("feedback");
      expect(onCheck).toHaveBeenLastCalledWith(
        expect.objectContaining({
          question: QUESTIONS[step].text,
          reference: QUESTIONS[step].reference,
          answer: `Ответ на вопрос ${step + 1}`,
          subject: "physiology",
          mode: "colloquium",
        }),
      );
      // Вердикт экзаменатор произносит словами, а не кодом.
      expect(spoken).toContain("Верно");
      expect(spoken).toContain("главный механизм назван");
      expect(result.current.history).toHaveLength(step + 1);
      expect(result.current.history.at(-1)).toMatchObject({
        id: QUESTIONS[step].id,
        verdict: "correct",
      });
    }

    act(() => result.current.next());

    expect(result.current.state).toBe("done");
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onGrade).toHaveBeenCalledTimes(3);

    // Тот же ключ и та же карта, что у галочек UI коллоквиума.
    expect(oralProgressKey("physiology")).toBe(PROGRESS_KEY);
    const stored = JSON.parse(localStorage.getItem(oralProgressKey("physiology")) ?? "{}");
    for (const question of QUESTIONS) {
      expect(stored[`question:${question.id}`]).toMatchObject({ verdict: "pass", attempts: 1 });
      expect(readProgress()[`question:${question.id}`]?.verdict).toBe("pass");
    }
  });

  it("частичный вердикт звучит как «почти», а не как «верно»", async () => {
    const onCheck = vi.fn(async () => PARTIAL);
    const { result } = setup({ onCheck });
    await finishSpeech();
    const spokenBefore = FakeUtterance.instances.length;
    await answer("Неполный ответ");
    await finishSpeech();
    const spoken = FakeUtterance.instances
      .slice(spokenBefore)
      .map((utterance) => utterance.text)
      .join(" ");

    expect(result.current.state).toBe("feedback");
    expect(spoken).toContain("Почти верно");
    expect(result.current.history.at(-1)?.verdict).toBe("partial");
    const stored = JSON.parse(localStorage.getItem(oralProgressKey("physiology")) ?? "{}");
    expect(stored["question:1"]?.verdict).toBe("partial");
  });

  it("startId начинает с указанного вопроса", () => {
    const onCheck = vi.fn(async () => CORRECT);
    const { result } = renderHook(() =>
      useOralExam({
        questions: QUESTIONS,
        startId: "2",
        subject: "physiology",
        onCheck,
      }),
    );
    expect(result.current.index).toBe(1);
    expect(result.current.current?.id).toBe("2");
    expect(lastUtterance()?.text).toContain("Вопрос 2:");
  });
});

describe("useOralExam: команды", () => {
  it("hint читает первый термин эталона и не раскрывает весь абзац", async () => {
    const { result } = setup();
    await finishSpeech();

    act(() => result.current.hint());

    const spoken = lastUtterance()?.text ?? "";
    expect(spoken).toBe(`Подсказка: ${firstKeyTerm(QUESTIONS[0].reference)}.`);
    expect(spoken).toContain("Реверберация возбуждения");
    expect(spoken).not.toContain("циркуляция сигнала");
    expect(spoken).not.toBe(`Подсказка: ${QUESTIONS[0].reference}.`);
    // После подсказки продолжаем слушать ответ.
    expect(result.current.state).toBe("listening");
  });

  it("repeat перечитывает тот же вопрос, не двигая список", async () => {
    const { result } = setup();
    await finishSpeech();
    const before = lastUtterance()?.text;

    act(() => result.current.repeat());

    expect(result.current.index).toBe(0);
    expect(result.current.state).toBe("reading");
    expect(lastUtterance()?.text).toBe(before);
  });

  it("stop останавливает слушание и уходит в paused, start продолжает", async () => {
    const { result } = setup();
    await finishSpeech();

    act(() => result.current.stop());

    expect(result.current.state).toBe("paused");
    expect(FakeRecognition.instances.at(-1)?.abort).toHaveBeenCalled();

    act(() => result.current.start());

    expect(result.current.state).toBe("reading");
    expect(lastUtterance()?.text).toContain("Вопрос 1:");
  });
});

describe("useOralExam: сбой проверки", () => {
  it("на ошибке сети говорит фразу и повторяет запрос один раз", async () => {
    const onCheck = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(CORRECT);
    const { result } = setup({ onCheck });
    await finishSpeech();

    await answer("Ответ");

    expect(onCheck).toHaveBeenCalledTimes(1);
    expect(result.current.state).toBe("checking");
    expect(result.current.error).toBeNull();
    expect(lastUtterance()?.text).toBe(RETRY_PHRASE);

    // Фраза закончилась — ровно один повтор запроса.
    await finishSpeech();

    expect(onCheck).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe("feedback");
    expect(result.current.history).toHaveLength(1);
    expect(onCheck).toHaveBeenLastCalledWith(
      expect.objectContaining({ answer: "Ответ", subject: "physiology" }),
    );
  });

  it("если и повтор упал — возвращается к слушанию с понятной ошибкой", async () => {
    const onCheck = vi.fn(async () => {
      throw new Error("network");
    });
    const { result } = setup({ onCheck });
    await finishSpeech();

    await answer("Ответ");
    await finishSpeech();
    await flush();

    expect(onCheck).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe("listening");
    expect(result.current.error).toBe(RETRY_PHRASE);
    expect(result.current.history).toHaveLength(0);
  });
});

describe("useOralExam: record-режим", () => {
  it("ответ по кнопке распознаётся и уходит в onCheck", async () => {
    vi.stubGlobal("SpeechRecognition", undefined);
    vi.stubGlobal("webkitSpeechRecognition", undefined);
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
    FakeMediaRecorder.instances = [];
    installMediaDevices();

    const onCheck = vi.fn(async () => CORRECT);
    const onTranscribe = vi.fn(async () => "ответ голосом");
    const onGrade = vi.fn();
    const { result } = renderHook(() =>
      useOralExam({
        questions: QUESTIONS,
        subject: "physiology",
        onCheck,
        onTranscribe,
        onGrade,
      }),
    );

    expect(result.current.mode).toBe("record");
    await finishSpeech();
    expect(result.current.state).toBe("listening");

    await act(async () => {
      await result.current.startTurn();
    });
    expect(result.current.recording).toBe(true);

    await advance(2000);
    act(() => result.current.stopTurn());
    await advance(50);
    await flush();

    expect(onTranscribe).toHaveBeenCalledTimes(1);
    expect(onCheck).toHaveBeenCalledWith(
      expect.objectContaining({ answer: "ответ голосом", subject: "physiology" }),
    );
    expect(result.current.state).toBe("feedback");
    expect(onGrade).toHaveBeenCalledWith("1", "correct");
  });
});
