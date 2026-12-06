import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  isResumable,
  isSessionExpired,
  remainingLabel,
  resumeTimerSec,
} from "@/components/trainers/diagnosticum-session-clock";
import {
  EXAM_STORAGE_KEY,
  clearExamStorage,
  saveExamSessionId,
} from "@/components/trainers/diagnosticum-exam-storage";

const NOW = Date.parse("2026-12-06T10:00:00Z");

beforeEach(() => {
  window.sessionStorage.clear();
});

afterEach(() => {
  window.sessionStorage.clear();
});

describe("Ф3-04: остаток восстановленной серии", () => {
  it("берёт серверный remaining_sec, а не полный timer_sec", () => {
    // Серия на 90 с идёт 30 с: после reload на экране 60, а не 90.
    const session = {
      timer_sec: 90,
      remaining_sec: 58,
      started_at: "2026-12-06T09:59:30Z",
      status: "in_progress" as const,
    };
    expect(resumeTimerSec(session, NOW)).toBe(58);
  });

  it("remaining_sec = 0 означает «время вышло», а не новый отсчёт", () => {
    expect(resumeTimerSec({ timer_sec: 90, remaining_sec: 0, status: "in_progress" }, NOW)).toBe(0);
    expect(isSessionExpired({ timer_sec: 90, remaining_sec: 0, status: "in_progress" }, NOW)).toBe(true);
  });

  it("без remaining_sec считает остаток от started_at по часам клиента", () => {
    const session = {
      timer_sec: 90,
      started_at: new Date(NOW - 30_000).toISOString(),
      status: "in_progress" as const,
    };
    expect(resumeTimerSec(session, NOW)).toBe(60);
  });

  it("часы клиента впереди не дают отрицательного или лишнего времени", () => {
    const future = {
      timer_sec: 90,
      started_at: new Date(NOW + 60_000).toISOString(),
      status: "in_progress" as const,
    };
    expect(resumeTimerSec(future, NOW)).toBe(90);
    const longPast = {
      timer_sec: 90,
      started_at: new Date(NOW - 600_000).toISOString(),
      status: "in_progress" as const,
    };
    expect(resumeTimerSec(longPast, NOW)).toBe(0);
  });

  it("серия без таймера остаётся без таймера", () => {
    const session = { timer_sec: null, remaining_sec: null, status: "in_progress" as const };
    expect(resumeTimerSec(session, NOW)).toBe(0);
    expect(isSessionExpired(session, NOW)).toBe(false);
  });

  it("завершённая серия не считается истёкшей", () => {
    expect(
      isSessionExpired({ timer_sec: 90, remaining_sec: 0, status: "finished" }, NOW),
    ).toBe(false);
  });
});

describe("Ф3-04: подписи и кнопки истории", () => {
  it("«Продолжить» показывается только для незавершённой серии", () => {
    expect(isResumable({ status: "in_progress" })).toBe(true);
    expect(isResumable({ status: "finished" })).toBe(false);
    expect(isResumable({ status: "abandoned" })).toBe(false);
  });

  it("остаток читается человеком: секунды, минуты, истечение", () => {
    expect(remainingLabel({ remaining_sec: null })).toBeNull();
    expect(remainingLabel({ remaining_sec: 0 })).toBe("время истекло");
    expect(remainingLabel({ remaining_sec: 45 })).toBe("ещё 45 с");
    expect(remainingLabel({ remaining_sec: 90 })).toBe("ещё 2 мин");
  });
});

describe("Ф3-04: указатель на серию в хранилище", () => {
  it("«Продолжить» кладёт только номер серии — остальное придёт с сервера", () => {
    const sessionId = "5b0b4a54-3a4b-4c62-9d64-0a0f2f2f0d21";
    expect(saveExamSessionId(sessionId)).toBe(true);
    const raw = window.sessionStorage.getItem(EXAM_STORAGE_KEY);
    expect(raw).toBeTruthy();
    expect(JSON.parse(String(raw))).toEqual({ sessionId });
  });

  it("пустой номер не затирает сохранённую серию", () => {
    const sessionId = "5b0b4a54-3a4b-4c62-9d64-0a0f2f2f0d21";
    saveExamSessionId(sessionId);
    expect(saveExamSessionId("")).toBe(false);
    expect(JSON.parse(String(window.sessionStorage.getItem(EXAM_STORAGE_KEY)))).toEqual({ sessionId });
  });

  it("после завершения серии хранилище очищается", () => {
    saveExamSessionId("5b0b4a54-3a4b-4c62-9d64-0a0f2f2f0d21");
    clearExamStorage();
    expect(window.sessionStorage.getItem(EXAM_STORAGE_KEY)).toBeNull();
  });
});
