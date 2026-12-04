/**
 * Экзаменатор в звонке — `docs/ORAL-EXAM.md`.
 *
 * Здесь только производные подписи, цвета и обрезка обратной связи: чистые
 * функции без DOM и без движка. Экран (`./ExamScreen`) получает контроллер
 * `ExamController`, который собирает интегратор поверх того же `useVoiceCall`;
 * поля состояния объявлены опциональными, чтобы экран рендерился и с
 * частичным контроллером (тесты, старый движок).
 *
 * Почему обрезаем по предложениям: Android обрывает реплику TTS длиннее
 * ~180 знаков, и студент слышит половину слова вместо вердикта. Режем по
 * границе предложения, а не по символу, — смысл остаётся целым.
 */

/** Что экзаменатор делает прямо сейчас. */
export type ExamPhase = "asking" | "listening" | "checking" | "speaking";

/** Вердикт `aiGradeOpenAnswer` (`docs/ORAL-EXAM.md`, раздел «Сервер»). */
export type ExamVerdict = "correct" | "partial" | "incorrect" | "unsure";

export type ExamMode = "stream" | "record";

export type ExamTurn = {
  id: string;
  role: "examiner" | "student";
  text: string;
};

export type ExamQuestion = {
  /** Стабильный id вопроса — тот же, что в прогрессе `question:<id>`. */
  id?: string;
  /** Номер с единицы: «Вопрос 3 из 21». */
  number: number;
  total: number;
  text: string;
  /** Раздел коллоквиума для подзаголовка («ЦНС»). */
  section?: string;
};

/** Отметка о пройденном вопросе — из неё считается финальный итог. */
export type ExamAnswerRecord = {
  number: number;
  questionId?: string;
  question: string;
  verdict: ExamVerdict;
};

/**
 * Минимальный контракт контроллера экзамена.
 *
 * Движок живёт в `call/oral/**` и навешивает на него запись и озвучку; экран
 * трогает только действия ниже. Все поля, кроме `question` и `phase`,
 * необязательны: без колбэка кнопка просто ничего не делает, а не падает.
 */
export type ExamController = {
  question: ExamQuestion;
  phase: ExamPhase;
  mode?: ExamMode;
  turns?: ExamTurn[];
  /** `null` — ответа ещё не проверили. */
  verdict?: ExamVerdict | null;
  /** Обратная связь экзаменатора (2–4 предложения). */
  feedback?: string | null;
  /** Текст подсказки, когда студент её запросил. */
  hintText?: string | null;
  /** Промежуточное распознавание текущей реплики. */
  interim?: string;
  recording?: boolean;
  /** Студент уже ответил на текущий вопрос. */
  answered?: boolean;
  results?: ExamAnswerRecord[];
  /** Вопросы кончились — показываем итог. */
  done?: boolean;
  /** Главная кнопка record-режима: начать запись / отправить её. */
  answer?(): void;
  next?(): void;
  repeat?(): void;
  hint?(): void;
  stop?(): void;
  restart?(): void;
};

export type ExamTone = "ok" | "warn" | "critical" | "info" | "neutral" | "pending";

export type ExamVerdictView = {
  label: string;
  tone: ExamTone;
  /** Классы бейджа: фон, рамка и текст из темовых `--status-*`. */
  className: string;
  value: ExamVerdict;
};

/** Сколько последних реплик видно в ленте. */
export const VISIBLE_TURNS = 6;

/** Лимит одной реплики для TTS (Android обрывает длиннее). */
export const FEEDBACK_LIMIT = 180;

/** С этого размера текст вопроса считаем длинным — показываем «показать полностью». */
export const QUESTION_PREVIEW_CHARS = 260;

export const PHASE_LABEL: Record<ExamPhase, string> = {
  asking: "Читаю вопрос",
  listening: "Слушаю",
  checking: "Проверяю",
  speaking: "Говорю",
};

export const PHASE_TONE: Record<ExamPhase, ExamTone> = {
  asking: "info",
  listening: "ok",
  checking: "pending",
  speaking: "info",
};

const OK_BADGE = "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]";
const WARN_BADGE = "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]";
const CRITICAL_BADGE =
  "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]";
const NEUTRAL_BADGE =
  "border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]";

/**
 * Слово и цвет вердикта. Цвет — из `--status-*`, поэтому бейдж читается и в
 * тёмной теме. `unsure` — не оценка студента, а сбой проверки: нейтральный
 * тон, чтобы не пугать словом «неверно».
 */
export const VERDICT_VIEW: Record<ExamVerdict, ExamVerdictView> = {
  correct: { label: "Верно", tone: "ok", className: OK_BADGE, value: "correct" },
  partial: { label: "Почти", tone: "warn", className: WARN_BADGE, value: "partial" },
  incorrect: { label: "Неверно", tone: "critical", className: CRITICAL_BADGE, value: "incorrect" },
  unsure: { label: "Не расслышал", tone: "neutral", className: NEUTRAL_BADGE, value: "unsure" },
};

const VERDICTS: ExamVerdict[] = ["correct", "partial", "incorrect", "unsure"];

/** Сужаем произвольную строку из сети до известного вердикта. */
export function isExamVerdict(value: unknown): value is ExamVerdict {
  return typeof value === "string" && (VERDICTS as string[]).includes(value);
}

/** Бейдж вердикта или `null`, пока проверки не было. */
export function verdictView(verdict: ExamVerdict | null | undefined): ExamVerdictView | null {
  if (!verdict || !isExamVerdict(verdict)) return null;
  return VERDICT_VIEW[verdict];
}

/** Подпись и тон статуса; неизвестная фаза не должна ронять экран. */
export function phaseView(phase: ExamPhase | null | undefined): { label: string; tone: ExamTone } {
  if (phase && phase in PHASE_LABEL) {
    return { label: PHASE_LABEL[phase], tone: PHASE_TONE[phase] };
  }
  return { label: PHASE_LABEL.asking, tone: PHASE_TONE.asking };
}

/** «Вопрос 3 из 21» — номер ограничиваем снизу и сверху, чтобы не было «0 из 0». */
export function questionProgress(question: Pick<ExamQuestion, "number" | "total">): string {
  const total = Number.isFinite(question.total) && question.total > 0 ? Math.floor(question.total) : 0;
  const raw = Number.isFinite(question.number) && question.number > 0 ? Math.floor(question.number) : 1;
  const number = total > 0 ? Math.min(raw, total) : raw;
  return "Вопрос " + number + " из " + (total || number);
}

/** Предложения с сохранённым терминатором; кавычка после точки остаётся внутри. */
function splitSentences(text: string): string[] {
  const matches = text.match(/[^.!?…]+[.!?…]+["»)\]]?|[^.!?…]+$/g);
  return (matches ?? [text]).map((sentence) => sentence.trim()).filter(Boolean);
}

/**
 * Обрезает текст по границе предложения в пределах `limit` знаков.
 * Если даже первое предложение длиннее лимита — режем по слову и ставим
 * многоточие: обрывок посреди слова читать вслух хуже, чем короткую фразу.
 */
export function clampBySentences(text: string, limit: number = FEEDBACK_LIMIT): string {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  const cap = Number.isFinite(limit) && limit > 1 ? Math.floor(limit) : FEEDBACK_LIMIT;
  if (clean.length <= cap) return clean;

  let out = "";
  for (const sentence of splitSentences(clean)) {
    const next = out ? out + " " + sentence : sentence;
    if (next.length > cap) break;
    out = next;
  }
  if (out) return out;

  const cut = clean.slice(0, cap - 1);
  const space = cut.lastIndexOf(" ");
  const head = space > cap * 0.6 ? cut.slice(0, space) : cut;
  return head.trimEnd().replace(/[,;:—-]$/, "") + "…";
}

/**
 * Итог прогона: «Готово: 12 из 15 верно» и список неверных.
 *
 * «Верно» — только `correct`. `partial` и `unsure` попадают в список
 * неверных: на зачёте «почти» — это пересдача, а не зачёт.
 */
export function examSummary(
  results: ExamAnswerRecord[] | null | undefined,
  total: number,
): { correct: number; total: number; wrong: ExamAnswerRecord[]; text: string } {
  const all = Array.isArray(results) ? results : [];
  const correct = all.filter((result) => result.verdict === "correct").length;
  const wrong = all.filter((result) => result.verdict !== "correct");
  const safeTotal = Math.max(Number.isFinite(total) && total > 0 ? Math.floor(total) : 0, all.length);
  return {
    correct,
    total: safeTotal,
    wrong,
    text: "Готово: " + correct + " из " + safeTotal + " верно",
  };
}

/**
 * То, что отдаёт `useOralExam` (`call/oral/types.ts`), описанное структурно.
 *
 * Экран не импортирует чужой модуль: пока его контракт в работе, жёсткий
 * импорт ломал бы сборку на каждой правке движка. Здесь только те поля,
 * которые экран действительно читает; лишние игнорируются.
 */
export type OralExamLike = {
  state?: "reading" | "listening" | "checking" | "feedback" | "paused" | "done";
  current?: { id?: string | number; text: string; section?: string } | null;
  index?: number;
  total?: number;
  history?: { id?: string | number; verdict?: string; feedback?: string }[];
  interim?: string;
  error?: string | null;
  mode?: ExamMode;
  supported?: boolean;
  recording?: boolean;
  start?(): void;
  next?(): void;
  repeat?(): void;
  hint?(): void;
  stop?(): void;
  startTurn?(): void | Promise<void>;
  stopTurn?(): void;
  restart?(): void;
};

/** Экран принимает и свой контроллер, и `useOralExam` без переходника. */
export type ExamSource = ExamController | OralExamLike;

/** Нормализованное состояние: всё обязательное, действия — всегда функции. */
export type ExamView = {
  question: ExamQuestion;
  phase: ExamPhase;
  mode: ExamMode;
  turns: ExamTurn[];
  verdict: ExamVerdict | null;
  feedback: string | null;
  hintText: string | null;
  interim: string;
  recording: boolean;
  done: boolean;
  results: ExamAnswerRecord[];
  answer(): void;
  next(): void;
  repeat(): void;
  hint(): void;
  stop(): void;
  restart(): void;
};

const PHASE_OF_STATE: Record<NonNullable<OralExamLike["state"]>, ExamPhase> = {
  reading: "asking",
  listening: "listening",
  checking: "checking",
  feedback: "speaking",
  paused: "listening",
  done: "asking",
};

function wholeNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.floor(value) : fallback;
}

/**
 * Приводит любой источник к `ExamView`.
 *
 * Канонический контроллер (`ExamController`) важнее: если у него есть
 * `question`, берём оттуда. Иначе читаем `current/index/total/history` из
 * `useOralExam`. Это даёт интегратору выбор — передать движок как есть или
 * собрать свой контроллер, — а экран не падает на неполном объекте.
 */
export function normalizeExam(source: ExamSource): ExamView {
  const canonical = source as Partial<ExamController>;
  const engine = source as OralExamLike;

  const canonicalQuestion = canonical.question;
  const engineQuestion = engine.current ?? null;

  const total = wholeNumber(canonicalQuestion?.total ?? engine.total, 0);
  const index = wholeNumber(engine.index, 0);
  const number = wholeNumber(
    canonicalQuestion?.number,
    total > 0 ? Math.min(index + 1, total) : index + 1,
  );

  const id = canonicalQuestion?.id
    ?? (engineQuestion?.id !== undefined ? String(engineQuestion.id) : undefined);

  const question: ExamQuestion = {
    id,
    number: number > 0 ? number : 1,
    total: Math.max(total, number > 0 ? number : 1),
    text: canonicalQuestion?.text ?? engineQuestion?.text ?? "",
    section: canonicalQuestion?.section ?? engineQuestion?.section,
  };

  const history = Array.isArray(engine.history) ? engine.history : [];
  const latest = id
    ? [...history].reverse().find((entry) => String(entry.id) === id) ?? null
    : history.length > 0 ? history[history.length - 1] : null;

  const verdict = isExamVerdict(canonical.verdict)
    ? canonical.verdict
    : isExamVerdict(latest?.verdict) ? latest.verdict : null;

  const results: ExamAnswerRecord[] = Array.isArray(canonical.results)
    ? canonical.results
    : history.map((entry, position) => ({
        number: position + 1,
        questionId: entry.id !== undefined ? String(entry.id) : undefined,
        question: "",
        verdict: isExamVerdict(entry.verdict) ? entry.verdict : "unsure",
      }));

  const state = engine.state;
  const phase: ExamPhase = canonical.phase && canonical.phase in PHASE_LABEL
    ? canonical.phase
    : state && state in PHASE_OF_STATE ? PHASE_OF_STATE[state] : "asking";

  const action = (primary?: () => unknown, fallback?: () => unknown): (() => void) => {
    const chosen = primary ?? fallback;
    return () => {
      void chosen?.();
    };
  };

  return {
    question,
    phase,
    mode: canonical.mode === "record" || engine.mode === "record" ? "record" : "stream",
    turns: Array.isArray(canonical.turns) ? canonical.turns : [],
    verdict,
    feedback: canonical.feedback ?? latest?.feedback ?? null,
    hintText: canonical.hintText ?? null,
    interim: canonical.interim ?? engine.interim ?? "",
    recording: Boolean(canonical.recording ?? engine.recording),
    done: typeof canonical.done === "boolean" ? canonical.done : state === "done",
    results,
    answer: action(
      canonical.answer,
      engine.recording ? engine.stopTurn : engine.startTurn,
    ),
    next: action(canonical.next, engine.next),
    repeat: action(canonical.repeat, engine.repeat),
    hint: action(canonical.hint, engine.hint),
    stop: action(canonical.stop, engine.stop),
    restart: action(canonical.restart, engine.restart),
  };
}
