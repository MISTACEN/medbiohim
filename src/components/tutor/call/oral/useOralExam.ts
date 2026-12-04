"use client";

/**
 * Устный экзаменатор поверх движка звонка: читает вопрос через TTS,
 * слушает ответ (stream — пауза 1,2 с, record — кнопка), проверяет его
 * через `onCheck`, читает вердикт и ждёт команды. Сеть и авторизация —
 * снаружи, как `onTranscribe`/`onUtterance` в `useVoiceCall`.
 *
 * Экран получает состояние, текущий вопрос и историю вердиктов; потроха
 * (SpeechRecognition, MediaRecorder, speechSynthesis) остаются здесь.
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { isMobilePointer } from "../engine/device";
import { requestMicPermission } from "../engine/permission";
import { createRecordTurn } from "../engine/recordTurn";
import type { RecordTurn } from "../engine/recordTurn";
import { clean, synthScope } from "../engine/speech";
import { createStreamRecognition } from "../engine/streamRecognition";
import type { StreamRecognition } from "../engine/streamRecognition";
import { createSpeaker } from "../engine/tts";
import type { Speaker } from "../engine/tts";
import type { MicPermission } from "../engine/types";
import { acquireWakeLock, releaseWakeLock } from "../engine/wakeLock";
import type { WakeLockSentinelLike } from "../engine/wakeLock";

import {
  RETRY_PHRASE,
  firstKeyTerm,
  normalizeVerdict,
  questionSpeech,
  resultSpeech,
} from "./phrases";
import { ORAL_SILENCE_MS, initialIndex, resolveMode } from "./mode";
import { progressVerdict, recordOralProgress } from "./progress";
import type {
  OralCheckInput,
  OralCheckResult,
  OralExam,
  OralExamMode,
  OralExamOptions,
  OralExamState,
  OralQuestion,
  OralVerdictEntry,
} from "./types";

export type { OralExam, OralExamOptions, OralExamState, OralQuestion } from "./types";
export { ORAL_SILENCE_MS } from "./mode";

type SpeechPurpose = "question" | "verdict" | "hint" | "retry";

export function useOralExam({
  questions,
  startId,
  subject,
  kind = "colloquium",
  onCheck,
  onTranscribe,
  onGrade,
  onFinish,
  lang = "ru-RU",
  silenceMs = ORAL_SILENCE_MS,
}: OralExamOptions): OralExam {
  const [mode, setMode] = useState<OralExamMode>(
    () => resolveMode(Boolean(onTranscribe)) ?? "stream",
  );
  const [supported, setSupported] = useState(
    () => resolveMode(Boolean(onTranscribe)) !== null,
  );
  const [state, setState] = useState<OralExamState>(() =>
    questions.length > 0 ? "reading" : "done",
  );
  const [index, setIndex] = useState(() => initialIndex(questions, startId));
  const [history, setHistory] = useState<OralVerdictEntry[]>([]);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  // Свежие пропсы и состояние доступны колбекам движка без пересоздания.
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  const onCheckRef = useRef(onCheck);
  onCheckRef.current = onCheck;
  const onTranscribeRef = useRef(onTranscribe);
  onTranscribeRef.current = onTranscribe;
  const onGradeRef = useRef(onGrade);
  onGradeRef.current = onGrade;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const subjectRef = useRef(subject);
  subjectRef.current = subject;
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const langRef = useRef(lang);
  langRef.current = lang;
  const silenceRef = useRef(silenceMs);
  silenceRef.current = silenceMs;

  const mountedRef = useRef(true);
  const activeRef = useRef(false);
  const deniedRef = useRef(false);
  const finishedRef = useRef(false);
  const mobileRef = useRef(false);
  const stateRef = useRef<OralExamState>(state);
  const indexRef = useRef(index);
  const seqRef = useRef(0);
  const permissionRef = useRef<MicPermission>("unknown");
  const recordingRef = useRef(false);
  const modeRef = useRef<OralExamMode>(mode);

  const speakerRef = useRef<Speaker | null>(null);
  const streamRef = useRef<StreamRecognition | null>(null);
  const recordTurnRef = useRef<RecordTurn | null>(null);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);
  const purposeRef = useRef<SpeechPurpose | null>(null);
  const hintReturnRef = useRef<"listening" | "feedback">("listening");
  const retryWaitRef = useRef<(() => void) | null>(null);
  const checkRef = useRef<(text: string) => void>(() => {});
  const finishRef = useRef<() => void>(() => {});

  const applyState = useCallback((next: OralExamState) => {
    stateRef.current = next;
    if (mountedRef.current) setState(next);
  }, []);

  const applyInterim = useCallback((next: string) => {
    if (mountedRef.current) setInterim(next);
  }, []);

  const settleRetry = useCallback(() => {
    const resolve = retryWaitRef.current;
    retryWaitRef.current = null;
    resolve?.();
  }, []);

  /** Отменить чтение: очередь чистится, ожидание повтора не зависает. */
  const cancelSpeech = useCallback(() => {
    purposeRef.current = null;
    settleRetry();
    const speaker = speakerRef.current;
    if (speaker) {
      speaker.cancel();
      return;
    }
    try {
      synthScope()?.cancel();
    } catch {
      /* старый браузер */
    }
  }, [settleRetry]);

  const ensureStream = useCallback((): StreamRecognition => {
    if (streamRef.current) return streamRef.current;
    streamRef.current = createStreamRecognition({
      getLang: () => langRef.current,
      getSilenceMs: () => silenceRef.current,
      isActive: () =>
        activeRef.current &&
        (stateRef.current === "reading" || stateRef.current === "listening"),
      isMuted: () => false,
      isDenied: () => deniedRef.current,
      isMobile: () => mobileRef.current,
      getStatus: () => {
        const current = stateRef.current;
        if (current === "checking") return "thinking";
        if (current === "reading" || current === "feedback") return "speaking";
        if (current === "listening") return "listening";
        return "idle";
      },
      setStatus: (next) => {
        // "thinking" здесь — barge-in: студент заговорил во время вопроса.
        if (next === "thinking") {
          applyState("listening");
          return;
        }
        if (next === "listening" && stateRef.current === "reading") {
          applyState("listening");
        }
      },
      setInterim: applyInterim,
      setError: (message) => {
        if (mountedRef.current) setError(message);
      },
      submit: (text) => checkRef.current(text),
      cancelSpeech,
      onFatal: (message) => {
        deniedRef.current = true;
        activeRef.current = false;
        seqRef.current += 1;
        streamRef.current?.stop();
        recordTurnRef.current?.cancel();
        cancelSpeech();
        applyInterim("");
        setError(message);
        applyState("paused");
      },
      onUnsupported: () => {
        setSupported(false);
        applyState("paused");
      },
    });
    return streamRef.current;
  }, [applyInterim, applyState, cancelSpeech]);

  const beginListening = useCallback(() => {
    if (!activeRef.current) return;
    applyState("listening");
    if (modeRef.current !== "stream") return;
    const stream = ensureStream();
    if (stream.isPaused()) stream.resume();
    else stream.start();
  }, [applyState, ensureStream]);

  const beginListeningRef = useRef(beginListening);
  beginListeningRef.current = beginListening;

  const ensureSpeaker = useCallback((): Speaker => {
    if (speakerRef.current) return speakerRef.current;
    speakerRef.current = createSpeaker({
      synth: synthScope(),
      lang: () => langRef.current,
      createUtterance: (text) => {
        try {
          return new SpeechSynthesisUtterance(text);
        } catch {
          return null;
        }
      },
      onSpeakingChange: (speaking) => {
        if (!mountedRef.current) return;
        if (speaking) {
          // Телефон: микрофон и динамик делят устройство — на чтении не слушаем.
          if (mobileRef.current && modeRef.current === "stream") ensureStream().pause();
          return;
        }
        const purpose = purposeRef.current;
        purposeRef.current = null;
        if (!activeRef.current) return;
        if (purpose === "question") {
          beginListeningRef.current();
          return;
        }
        if (purpose === "hint") {
          if (hintReturnRef.current === "listening") beginListeningRef.current();
          return;
        }
        if (purpose === "retry") settleRetry();
        // "verdict": остаёмся в feedback и ждём команды.
      },
    });
    return speakerRef.current;
  }, [ensureStream, settleRetry]);

  const speakAndWait = useCallback(
    (text: string): Promise<void> =>
      new Promise((resolve) => {
        purposeRef.current = "retry";
        retryWaitRef.current = resolve;
        const accepted = ensureSpeaker().speak(text);
        if (!accepted) {
          purposeRef.current = null;
          retryWaitRef.current = null;
          resolve();
        }
      }),
    [ensureSpeaker],
  );

  const readCurrent = useCallback(() => {
    if (!activeRef.current) return;
    const question = questionsRef.current[indexRef.current];
    if (!question) {
      finishRef.current();
      return;
    }
    cancelSpeech();
    setError(null);
    applyState("reading");
    purposeRef.current = "question";
    const accepted = ensureSpeaker().speak(questionSpeech(question.text, indexRef.current));
    if (!accepted) {
      purposeRef.current = null;
      beginListening();
      return;
    }
    if (modeRef.current === "stream") {
      const stream = ensureStream();
      if (mobileRef.current) stream.pause();
      else stream.start();
    }
  }, [applyState, beginListening, cancelSpeech, ensureSpeaker, ensureStream]);

  const speakResult = useCallback(
    (question: OralQuestion, result: OralCheckResult) => {
      applyState("feedback");
      purposeRef.current = "verdict";
      const accepted = ensureSpeaker().speak(resultSpeech(result, question.reference));
      if (!accepted) purposeRef.current = null;
    },
    [applyState, ensureSpeaker],
  );

  const commitResult = useCallback(
    (question: OralQuestion, raw: OralCheckResult) => {
      const verdict = normalizeVerdict(raw.verdict);
      const feedback = String(raw.feedback ?? "").trim();
      const at = Date.now();
      const entry: OralVerdictEntry = { id: question.id, verdict, feedback, at };
      if (typeof raw.score === "number" && Number.isFinite(raw.score)) {
        entry.score = raw.score;
      }
      setHistory((previous) => [...previous, entry]);
      if (mountedRef.current) setError(null);
      const saved = progressVerdict(verdict);
      if (saved) recordOralProgress(subjectRef.current, question.id, saved, at);
      onGradeRef.current?.(question.id, verdict);
      speakResult(question, { ...raw, verdict, feedback });
    },
    [speakResult],
  );

  const checkAnswer = useCallback(
    (rawAnswer: string) => {
      const answer = clean(rawAnswer);
      if (!answer || !activeRef.current) return;
      if (stateRef.current !== "listening" && stateRef.current !== "reading") return;
      const question = questionsRef.current[indexRef.current];
      if (!question) return;

      streamRef.current?.stop();
      recordTurnRef.current?.cancel();
      seqRef.current += 1;
      const seq = seqRef.current;
      applyInterim("");
      applyState("checking");

      const payload: OralCheckInput = {
        question: question.text,
        reference: question.reference,
        answer,
        subject: subjectRef.current,
        mode: kindRef.current,
      };
      const stillCurrent = () =>
        mountedRef.current && activeRef.current && seqRef.current === seq;

      void (async () => {
        let result: OralCheckResult;
        try {
          result = await onCheckRef.current(payload);
        } catch {
          if (!stillCurrent()) return;
          // Сеть моргнула: одна фраза и ровно один повтор запроса.
          await speakAndWait(RETRY_PHRASE);
          if (!stillCurrent()) return;
          try {
            result = await onCheckRef.current(payload);
          } catch {
            if (!stillCurrent()) return;
            setError(RETRY_PHRASE);
            beginListening();
            return;
          }
        }
        if (!stillCurrent()) return;
        commitResult(question, result);
      })();
    },
    [applyInterim, applyState, beginListening, commitResult, speakAndWait],
  );
  checkRef.current = checkAnswer;

  const ensureRecordTurn = useCallback((): RecordTurn => {
    if (recordTurnRef.current) return recordTurnRef.current;
    recordTurnRef.current = createRecordTurn({
      isActive: () =>
        activeRef.current &&
        (stateRef.current === "listening" || stateRef.current === "reading"),
      isMuted: () => false,
      getPermission: () => permissionRef.current,
      requestPermission: async () => {
        const result = await requestMicPermission();
        permissionRef.current = result;
        return result;
      },
      getOnTranscribe: () => onTranscribeRef.current,
      setStatus: (next) => {
        if (next === "listening" && stateRef.current === "reading") {
          applyState("listening");
        }
      },
      setError: (message) => {
        if (mountedRef.current) setError(message);
      },
      setRecording: (value) => {
        recordingRef.current = value;
        if (mountedRef.current) setRecording(value);
      },
      submit: (text) => checkRef.current(text),
      cancelSpeech,
    });
    return recordTurnRef.current;
  }, [applyState, cancelSpeech]);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    activeRef.current = false;
    seqRef.current += 1;
    cancelSpeech();
    streamRef.current?.stop();
    recordTurnRef.current?.cancel();
    applyInterim("");
    applyState("done");
    const wake = wakeRef.current;
    wakeRef.current = null;
    void releaseWakeLock(wake);
    onFinishRef.current?.();
  }, [applyInterim, applyState, cancelSpeech]);
  finishRef.current = finish;

  const start = useCallback(() => {
    if (activeRef.current || finishedRef.current) return;
    if (!questionsRef.current.length) {
      applyState("done");
      return;
    }
    activeRef.current = true;
    deniedRef.current = false;
    setError(null);
    void acquireWakeLock().then((sentinel) => {
      if (!sentinel) return;
      if (!activeRef.current) {
        void releaseWakeLock(sentinel);
        return;
      }
      wakeRef.current = sentinel;
    });
    readCurrent();
  }, [applyState, readCurrent]);

  const next = useCallback(() => {
    if (stateRef.current === "done") return;
    if (!activeRef.current && stateRef.current !== "paused") return;
    const list = questionsRef.current;
    if (indexRef.current >= list.length - 1) {
      finish();
      return;
    }
    seqRef.current += 1;
    cancelSpeech();
    streamRef.current?.stop();
    recordTurnRef.current?.cancel();
    const target = indexRef.current + 1;
    indexRef.current = target;
    if (mountedRef.current) setIndex(target);
    activeRef.current = true;
    readCurrent();
  }, [cancelSpeech, finish, readCurrent]);

  const repeat = useCallback(() => {
    if (stateRef.current === "done") return;
    if (!activeRef.current && stateRef.current !== "paused") return;
    seqRef.current += 1;
    cancelSpeech();
    streamRef.current?.stop();
    recordTurnRef.current?.cancel();
    activeRef.current = true;
    readCurrent();
  }, [cancelSpeech, readCurrent]);

  const hint = useCallback(() => {
    if (!activeRef.current) return;
    const current = stateRef.current;
    if (current !== "listening" && current !== "feedback") return;
    const question = questionsRef.current[indexRef.current];
    if (!question) return;
    const term = firstKeyTerm(question.reference);
    if (!term) return;

    const previous = current === "feedback" ? "feedback" : "listening";
    hintReturnRef.current = previous;
    cancelSpeech();
    // Пока читаем подсказку, не слушаем: иначе TTS попадёт в распознавание.
    const stream = modeRef.current === "stream" ? ensureStream() : null;
    stream?.pause();
    purposeRef.current = "hint";
    const accepted = ensureSpeaker().speak(`Подсказка: ${term}.`);
    if (!accepted) {
      purposeRef.current = null;
      if (stream) stream.resume();
      return;
    }
    if (previous === "feedback") {
      applyState("feedback");
      return;
    }
    applyState("listening");
  }, [applyState, cancelSpeech, ensureSpeaker, ensureStream]);

  const stop = useCallback(() => {
    activeRef.current = false;
    seqRef.current += 1;
    cancelSpeech();
    streamRef.current?.stop();
    recordTurnRef.current?.cancel();
    applyInterim("");
    applyState("paused");
    const wake = wakeRef.current;
    wakeRef.current = null;
    void releaseWakeLock(wake);
  }, [applyInterim, applyState, cancelSpeech]);

  const startTurn = useCallback(async () => {
    if (modeRef.current !== "record" || !activeRef.current) return;
    if (stateRef.current !== "listening") return;
    await ensureRecordTurn().start();
  }, [ensureRecordTurn]);

  const stopTurn = useCallback(() => {
    if (modeRef.current !== "record") return;
    recordTurnRef.current?.stop();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    mobileRef.current = isMobilePointer();
    const available = resolveMode(Boolean(onTranscribeRef.current));
    modeRef.current = available ?? "stream";
    setMode(available ?? "stream");
    setSupported(available !== null);

    if (!available) {
      applyState("paused");
    } else if (questionsRef.current.length > 0 && !activeRef.current && !finishedRef.current) {
      activeRef.current = true;
      void acquireWakeLock().then((sentinel) => {
        if (!sentinel) return;
        if (!activeRef.current) {
          void releaseWakeLock(sentinel);
          return;
        }
        wakeRef.current = sentinel;
      });
      readCurrent();
    }

    return () => {
      mountedRef.current = false;
      activeRef.current = false;
      seqRef.current += 1;
      cancelSpeech();
      streamRef.current?.stop();
      recordTurnRef.current?.cancel();
      const wake = wakeRef.current;
      wakeRef.current = null;
      void releaseWakeLock(wake);
    };
    // Запуск один на монтирование: список вопросов приходит уже загруженным.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    state,
    current: questions[index] ?? null,
    index,
    total: questions.length,
    history,
    interim,
    error,
    mode,
    supported,
    recording,
    start,
    next,
    repeat,
    hint,
    stop,
    startTurn,
    stopTurn,
  };
}
