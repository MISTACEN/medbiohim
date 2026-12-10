import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";

import type { CallTurn, VoiceCall } from "@/components/tutor/call/engine/types";
import { useVoiceCall } from "@/components/tutor/call/engine/useVoiceCall";

import { CallScreen } from "../CallScreen";
import { formatDuration, isLongTurn, statusView } from "../status";

/**
 * Страж контракта на этапе компиляции: `useVoiceCall` объявляет свои типы сам,
 * а экран импортирует общий `engine/types.ts`. Если определения разойдутся,
 * `npm run typecheck` упадёт здесь — а не в рантайме звонка на телефоне.
 */
type EngineResult = ReturnType<typeof useVoiceCall>;
const engineToScreen: EngineResult extends VoiceCall ? true : never = true;
const screenToEngine: VoiceCall extends EngineResult ? true : never = true;

function makeCall(overrides: Partial<VoiceCall> = {}): VoiceCall {
  return {
    supported: true,
    // Новые поля мобильного контракта: по умолчанию — десктопный stream.
    mode: "stream",
    recording: false,
    permission: "granted",
    status: "listening",
    turns: [],
    interim: "",
    muted: false,
    seconds: 0,
    error: null,
    start: vi.fn(),
    stop: vi.fn(),
    toggleMute: vi.fn(),
    interrupt: vi.fn(),
    startTurn: vi.fn(async () => {}),
    stopTurn: vi.fn(),
    retry: vi.fn(),
    requestPermission: vi.fn(async () => "granted" as const),
    ...overrides,
  };
}

function turn(id: string, role: CallTurn["role"], text: string, at = 0): CallTurn {
  return { id, role, text, at };
}

function renderScreen(call: VoiceCall, onClose = vi.fn()) {
  return { call, onClose, ...render(<CallScreen call={call} title="AI-тьютор" hint="Патологическая физиология" onClose={onClose} />) };
}

describe("CallScreen: статусы", () => {
  it("показывает «Слушаю» и пульсирующую точку в listening", () => {
    renderScreen(makeCall({ status: "listening" }));
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Слушаю");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(screen.getByTestId("call-status-dot").className).toContain("animate-pulse");
    // prefers-reduced-motion обязан отключать пульсацию.
    expect(screen.getByTestId("call-status-dot").className).toContain("motion-reduce:animate-none");
  });

  it.each([
    ["thinking", "Думаю"],
    ["speaking", "Говорю"],
    ["connecting", "Подключаюсь…"],
    ["idle", "Готов"],
  ] as const)("статус %s подписан словами", (status, label) => {
    renderScreen(makeCall({ status }));
    expect(screen.getByRole("status")).toHaveTextContent(label);
  });

  it("выключенный микрофон важнее пассивного статуса", () => {
    renderScreen(makeCall({ status: "listening", muted: true }));
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Микрофон выключен");
    expect(status.querySelector("[data-tone]")).toHaveAttribute("data-tone", "warn");
  });

  it("в thinking заглушка микрофона не прячет прогресс", () => {
    renderScreen(makeCall({ status: "thinking", muted: true }));
    expect(screen.getByRole("status")).toHaveTextContent("Думаю");
  });

  it("ошибка окрашена критически", () => {
    renderScreen(makeCall({ status: "error", error: "Доступ к микрофону запрещён" }));
    expect(screen.getByRole("status").querySelector("[data-tone]")).toHaveAttribute("data-tone", "critical");
  });

  it("показывает промежуточное распознавание под статусом", () => {
    renderScreen(makeCall({ status: "listening", interim: "миокард содр" }));
    expect(screen.getByTestId("call-interim")).toHaveTextContent("миокард содр");
  });

  it("таймер в MM:SS", () => {
    renderScreen(makeCall({ seconds: 125 }));
    expect(screen.getByTestId("call-timer")).toHaveTextContent("02:05");
  });
});

describe("CallScreen: кнопки", () => {
  it("микрофон вызывает toggleMute и объявляет состояние через aria-pressed", () => {
    const call = makeCall();
    renderScreen(call);
    const mic = screen.getByRole("button", { name: "Выключить микрофон" });
    expect(mic).toHaveAttribute("aria-pressed", "true");
    expect(mic.className).toContain("min-h-[64px]");
    fireEvent.click(mic);
    expect(call.toggleMute).toHaveBeenCalledTimes(1);
  });

  it("при выключенном микрофоне кнопка называется «Включить микрофон»", () => {
    renderScreen(makeCall({ muted: true }));
    expect(screen.getByRole("button", { name: "Включить микрофон" })).toHaveAttribute("aria-pressed", "false");
  });

  it("«Прервать чтение» есть только в speaking и зовёт interrupt", () => {
    const speaking = makeCall({ status: "speaking" });
    const { unmount } = render(<CallScreen call={speaking} title="AI-тьютор" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Прервать чтение" }));
    expect(speaking.interrupt).toHaveBeenCalledTimes(1);
    unmount();

    renderScreen(makeCall({ status: "listening" }));
    expect(screen.queryByRole("button", { name: "Прервать чтение" })).toBeNull();
  });

  it("«Завершить» останавливает звонок и закрывает экран", () => {
    const call = makeCall();
    const onClose = vi.fn();
    renderScreen(call, onClose);
    const finish = screen.getByRole("button", { name: "Завершить" });
    expect(finish.className).toContain("min-h-[44px]");
    fireEvent.click(finish);
    expect(call.stop).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("«Свернуть в чат» закрывает без остановки звонка", () => {
    const call = makeCall();
    const onClose = vi.fn();
    renderScreen(call, onClose);
    fireEvent.click(screen.getByRole("button", { name: "Свернуть в чат" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(call.stop).not.toHaveBeenCalled();
  });
});

describe("CallScreen: неподдерживаемый браузер", () => {
  it("вместо экрана звонка показывает плашку и кнопку текста", () => {
    const onClose = vi.fn();
    renderScreen(makeCall({ supported: false, status: "unsupported" }), onClose);

    expect(screen.getByText(/Браузер не поддерживает голосовой звонок/)).toBeInTheDocument();
    // У плашки есть имя: `aria-labelledby` ссылается на видимый заголовок.
    expect(screen.getByRole("dialog")).toHaveAccessibleName("Голосовой звонок недоступен");
    expect(screen.queryByRole("button", { name: /микрофон/i })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Продолжить текстом" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("supported=false достаточно, даже если статус не unsupported", () => {
    renderScreen(makeCall({ supported: false, status: "idle" }));
    expect(screen.getByText(/Браузер не поддерживает голосовой звонок/)).toBeInTheDocument();
  });
});

describe("CallScreen: ошибка", () => {
  it("показывает текст ошибки, «Повторить» и «Завершить»", () => {
    const call = makeCall({ status: "error", error: "Микрофон занят другим приложением" });
    const onClose = vi.fn();
    renderScreen(call, onClose);

    expect(screen.getByRole("alert")).toHaveTextContent("Микрофон занят другим приложением");
    expect(screen.queryByRole("button", { name: /микрофон/i })).toBeNull();

    // «Повторить» — движковый retry: он перезапускает звонок без перезагрузки.
    fireEvent.click(screen.getByRole("button", { name: "Повторить" }));
    expect(call.retry).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Завершить" }));
    expect(call.stop).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("без текста движка показывает понятную ошибку по умолчанию", () => {
    renderScreen(makeCall({ status: "error", error: null }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Не удалось получить доступ к микрофону/);
  });
});

describe("CallScreen: лента реплик", () => {
  it("подписывает роли «Вы» и «Тьютор»", () => {
    renderScreen(makeCall({
      turns: [turn("1", "user", "Что такое гипертрофия?"), turn("2", "assistant", "Увеличение объёма органа.")],
    }));
    expect(screen.getByText("Вы")).toBeInTheDocument();
    expect(screen.getByText("Тьютор")).toBeInTheDocument();
    expect(screen.getByText("Что такое гипертрофия?")).toBeInTheDocument();
  });

  it("оставляет только последние 6 реплик", () => {
    const turns = Array.from({ length: 9 }, (_, index) => turn(String(index), "user", "реплика " + index));
    renderScreen(makeCall({ turns }));
    expect(screen.queryByText("реплика 2")).toBeNull();
    expect(screen.getByText("реплика 3")).toBeInTheDocument();
    expect(screen.getByText("реплика 8")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(6);
  });

  it("помечает длинный ответ тьютора", () => {
    const long = "а".repeat(701);
    renderScreen(makeCall({ turns: [turn("1", "assistant", long)] }));
    expect(screen.getByText("длинный ответ — открой в чате")).toBeInTheDocument();
  });

  it("короткий ответ и длинная реплика студента не помечаются", () => {
    renderScreen(makeCall({
      turns: [
        turn("1", "assistant", "Коротко."),
        turn("2", "user", "а".repeat(900)),
      ],
    }));
    expect(screen.queryByText("длинный ответ — открой в чате")).toBeNull();
  });

  it("пустая лента подсказывает, как начать", () => {
    renderScreen(makeCall({ turns: [] }));
    expect(screen.getByText(/Скажите первое слово/)).toBeInTheDocument();
  });
});

describe("CallScreen: доступность", () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Позвонить</button>
        {open ? <CallScreen call={makeCall()} title="AI-тьютор" onClose={() => setOpen(false)} /> : null}
      </>
    );
  }

  it("диалог модальный, назван заголовком и держит фокус внутри", () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Позвонить" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("AI-тьютор");
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("Escape закрывает и возвращает фокус на кнопку-триггер", () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Позвонить" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("плашка unsupported тоже диалог и закрывается Escape", () => {
    function UnsupportedHarness() {
      const [open, setOpen] = useState(true);
      return open
        ? <CallScreen call={makeCall({ supported: false, status: "unsupported" })} title="AI-тьютор" onClose={() => setOpen(false)} />
        : null;
    }
    render(<UnsupportedHarness />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("контракт движка и экрана", () => {
  it("типы `useVoiceCall` и `engine/types` совпадают", () => {
    expect(engineToScreen && screenToEngine).toBe(true);
  });
});

describe("status-хелперы", () => {
  afterEach(() => vi.clearAllMocks());

  it("formatDuration дополняет до MM:SS", () => {
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(9)).toBe("00:09");
    expect(formatDuration(61)).toBe("01:01");
    expect(formatDuration(600)).toBe("10:00");
    expect(formatDuration(-5)).toBe("00:00");
    expect(formatDuration(Number.NaN)).toBe("00:00");
  });

  it("isLongTurn считает только ответы тьютора", () => {
    expect(isLongTurn({ role: "assistant", text: "а".repeat(700) })).toBe(false);
    expect(isLongTurn({ role: "assistant", text: "а".repeat(701) })).toBe(true);
    expect(isLongTurn({ role: "user", text: "а".repeat(900) })).toBe(false);
  });

  it("statusView отдаёт тон для каждого состояния", () => {
    expect(statusView("listening", false)).toEqual({ label: "Слушаю", tone: "ok" });
    expect(statusView("thinking", false)).toEqual({ label: "Думаю", tone: "warn" });
    expect(statusView("speaking", false)).toEqual({ label: "Говорю", tone: "info" });
    expect(statusView("error", false)).toEqual({ label: "Ошибка", tone: "critical" });
    expect(statusView("listening", true)).toEqual({ label: "Микрофон выключен", tone: "warn" });
    expect(statusView("speaking", true)).toEqual({ label: "Говорю", tone: "info" });
  });
});

describe("CallScreen: отказ чата не молчит", () => {
  // Аудит звонка 09.12: ошибка отправки в чат раньше жила только в состоянии
  // хука — движок озвучивал «Не получилось ответить…» как ответ тьютора, а на
  // экране было тихо. Теперь движок отклоняет promise (askVoice throw), и та же
  // ошибка показывается плашкой, не обрывая звонок.
  it("показывает плашку с текстом ошибки и оставляет ленту и кнопку разговора", () => {
    renderScreen(makeCall({ status: "listening", error: "Лимит на сегодня" }));
    const notice = screen.getByTestId("call-notice");
    expect(notice).toHaveTextContent("Лимит на сегодня");
    expect(notice).toHaveAttribute("role", "alert");
    expect(screen.getByTestId("call-feed")).toBeTruthy();
    // Звонок продолжается: панель «Звонок прервался» не показывается.
    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("в состоянии «звонок прервался» плашка не дублируется", () => {
    renderScreen(makeCall({ status: "error", error: "Звонок прервался" }));
    expect(screen.queryByTestId("call-notice")).toBeNull();
  });
});

describe("CallScreen: озвучка недоступна", () => {
  // Аудит звонка 10.12: без синтеза ответ виден текстом в ленте, но экран
  // обязан назвать причину тишины — иначе студент ждёт голос, которого нет.
  it("показывает ответ тьютора текстом и плашку про озвучку", () => {
    const turns = [turn("1", "assistant", "ЦНС — это головной и спинной мозг.")];
    renderScreen(makeCall({
      status: "listening",
      error: "Озвучка недоступна — ответ показан текстом.",
      turns,
    }));

    expect(screen.getByText("ЦНС — это головной и спинной мозг.")).toBeInTheDocument();
    expect(screen.getByTestId("call-notice")).toHaveTextContent(/озвучк/i);
    // Плашка не подменяет ленту и кнопки звонка.
    expect(screen.getByTestId("call-feed")).toBeTruthy();
  });
});
