"use client";

/**
 * Рабочее пространство AI-тьютора: список чатов, переписка, выбор модели и
 * предмета. Один и тот же экран используется вкладкой «ИИ-тьютор» хаба
 * /tools — отдельной страницы /tutor больше нет, адрес редиректит сюда.
 *
 * Высота рассчитана на MobileNav: на телефоне и планшете внизу висит меню
 * (~4.5rem), без вычета поле ввода уезжало под него.
 */
import { useEffect, useRef } from "react";
import { Bot, ChevronLeft, Loader2 } from "lucide-react";

import { useTutorChat, type TutorChatView } from "@/components/tutor/useTutorChat";
import { TutorChatList } from "@/components/tutor/TutorChatList";
import { TutorComposer } from "@/components/tutor/TutorComposer";
import { TutorMessages } from "@/components/tutor/TutorMessages";
import { TutorModelPicker } from "@/components/tutor/TutorModelPicker";
import { PROVIDER_LABEL, PROVIDER_ORDER } from "@/components/tutor/model";
import { useVoiceCall } from "@/components/tutor/call/engine/useVoiceCall";
import { CallScreen } from "@/components/tutor/call/ui/CallScreen";
import { ExamScreen } from "@/components/tutor/call/ui/ExamScreen";
import { useOralExam } from "@/components/tutor/call/oral/useOralExam";
import {
  toOralQuestions,
  useSiteFocus,
  useSiteFocusContext,
  type SiteFocusQuestion,
} from "@/components/site-focus";

/**
 * Голосовой звонок поверх чата. Движок слушает микрофон и сам отправляет
 * распознанные реплики в `askVoice` — поэтому сказанное голосом остаётся
 * в той же переписке, что и напечатанное, а экран только показывает состояние.
 */
function TutorCall({ chat }: { chat: TutorChatView }) {
  /**
   * `onTranscribe` нужен record-режиму: движок сам сеть не трогает, записанную
   * реплику распознаёт страница — `chat.transcribeTurn` ходит в
   * `POST /api/v1/ai/transcribe` (`docs/VOICE-CALL-MOBILE.md`).
   */
  // Функция пересоздаётся на рендер, но движок держит её в ref — слушание
  // от этого не перезапускается.
  const onTranscribe = (input: { audioBase64: string; mime: string; durationMs: number }) =>
    chat.transcribeTurn(input.audioBase64, input.mime, input.durationMs);
  const call = useVoiceCall({ onUtterance: chat.askVoice, onTranscribe, lang: "ru-RU" });

  // Звонок живёт ровно столько, сколько открыт экран: остановку движка на
  // размонтировании он делает сам.
  useEffect(() => {
    call.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- запуск один раз при открытии экрана
  }, []);

  return (
    <CallScreen
      call={call}
      title="Звонок с тьютором"
      hint="Говорите — перебить можно в любой момент"
      onClose={chat.closeCall}
    />
  );
}

/**
 * Устный экзаменатор поверх того же движка: читает вопрос, слушает ответ,
 * сверяет с эталоном через `chat.checkOral` и озвучивает вердикт. Открывается
 * по ссылке «Отвечать голосом» с коллоквиума или теста (`?oral=1`), вопросы
 * приходят из `SiteFocusProvider` — см. `docs/ORAL-EXAM.md`.
 */
function TutorExam({
  chat,
  questions,
  subject,
  section,
  onClose,
}: {
  chat: TutorChatView;
  questions: SiteFocusQuestion[];
  subject?: string;
  section?: string;
  onClose: () => void;
}) {
  const onTranscribe = (input: { audioBase64: string; mime: string; durationMs: number }) =>
    chat.transcribeTurn(input.audioBase64, input.mime, input.durationMs);
  const exam = useOralExam({
    questions: toOralQuestions(questions),
    subject: subject ?? "physiology",
    kind: "colloquium",
    onCheck: chat.checkOral,
    onTranscribe,
  });
  const hint = [subject, section].filter(Boolean).join(" · ") || undefined;
  return <ExamScreen exam={exam} onClose={onClose} hint={hint} />;
}

export function TutorWorkspace({ initialPrompt }: { initialPrompt?: string } = {}) {
  const chat = useTutorChat();
  const focusState = useSiteFocusContext();
  const focus = useSiteFocus();
  // Экзаменатор важнее обычного звонка: если пришёл список вопросов, открываем его.
  const oralQuestions = focusState.questions;
  const examOpen = focusState.callRequested && !!oralQuestions?.length;

  useEffect(() => {
    if (examOpen && !chat.callOpen) chat.openCall();
  }, [examOpen, chat]);

  // «Спросить ИИ по теме» из лекции или задания: вопрос подставлен в поле, но
  // не отправлен — студент может дописать своё, прежде чем отправить.
  const prefilled = useRef(false);
  useEffect(() => {
    if (prefilled.current || !initialPrompt || !chat.conversation) return;
    prefilled.current = true;
    if (!chat.input.trim()) chat.setInput(initialPrompt);
  }, [initialPrompt, chat]);

  if (chat.booting)
    return (
      <div className="flex h-[calc(100dvh-6rem)] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" />
      </div>
    );

  return (
    <div
      className="flex h-[calc(100dvh-14rem)] flex-col gap-3 lg:h-[calc(100dvh-11rem)]"
      style={chat.keyboardInset ? { height: `calc(100dvh - 14rem - ${chat.keyboardInset}px)` } : undefined}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-bold">
            <Bot className="h-6 w-6 text-[var(--primary)]" />
            AI-тьютор
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            История сохраняется и восстанавливается после перезагрузки страницы.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          {PROVIDER_ORDER.filter((p) => p !== "auto" && p !== "custom").map((p) => {
            const m = chat.meta[p];
            const on = !!m?.available;
            return (
              <span
                key={p}
                title={m?.reason || undefined}
                className={
                  on
                    ? "rounded-full bg-[var(--status-ok-bg)] px-2.5 py-1 font-semibold text-[var(--status-ok-fg)]"
                    : "rounded-full bg-[var(--muted)]/20 px-2.5 py-1 text-[var(--muted)]"
                }
              >
                {PROVIDER_LABEL[p].split(" ")[0]} {on ? "●" : "○"}
              </span>
            );
          })}
        </div>
      </div>
      {/* grid-rows-[minmax(0,1fr)]: без явного трека auto-строка растёт по контенту
          (таблица ответа), и поле ввода уезжает за нижнюю границу карточки. */}
      {/* Двухколонка только с lg: на планшете (768–1023) список чатов
          раскрывается кнопкой, иначе переписке остаётся <450 px. */}
      <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] shadow-sm lg:grid-cols-[280px_1fr]">
        <TutorChatList chat={chat} />
        <section className={"min-h-0 min-w-0 " + (chat.mobileList ? "hidden lg:flex" : "flex")}>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] p-3">
              <button
                type="button"
                onClick={() => chat.setMobileList(true)}
                className="rounded-xl p-2 hover:bg-[var(--background)] lg:hidden"
                aria-label="К списку чатов"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <TutorModelPicker chat={chat} />

              <div
                className="flex items-center gap-1 rounded-xl border border-[var(--border)] p-0.5 text-xs"
                role="group"
                aria-label="Режим ответа"
              >
                {(
                  [
                    ["precise", "Точный"],
                    ["fast", "Быстрый"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => chat.setMode(value)}
                    aria-pressed={chat.mode === value}
                    title={
                      value === "precise"
                        ? "Ответ по лекциям предмета и материалам ЦНС, со сносками [N]"
                        : "Быстрее, без поиска по лекциям"
                    }
                    className={
                      "rounded-xl px-2.5 py-1.5 font-semibold transition " +
                      (chat.mode === value ? "bg-[var(--primary)] text-white" : "text-[var(--muted)] hover:text-[var(--primary)]")
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              {!chat.anyPlatformAvailable && (
                <span className="text-xs text-[var(--muted)]">
                  Доступен только режим «Авто»: остальные модели не настроены на сервере.
                </span>
              )}
              <select
                value={chat.subjectSlug}
                onChange={(e) => chat.setSubjectSlug(e.target.value)}
                className="min-w-[170px] rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
                aria-label="Предмет"
              >
                <option value="">Все предметы</option>
                {chat.subjects.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </select>
              <span className="ml-auto truncate text-xs text-[var(--muted)]">{chat.conversation?.title}</span>
            </div>
            <TutorMessages chat={chat} />
            <TutorComposer chat={chat} />
          </div>
        </section>
      </div>
      {examOpen && oralQuestions ? (
        <TutorExam
          chat={chat}
          questions={oralQuestions}
          subject={focus?.subjectSlug}
          section={focus?.sectionId}
          onClose={() => {
            focusState.closeCall();
            chat.closeCall();
          }}
        />
      ) : (
        chat.callOpen && <TutorCall chat={chat} />
      )}
    </div>
  );
}
