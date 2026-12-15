"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, CheckCircle2, Loader2, RotateCcw, X, XCircle } from "lucide-react";
import { answerPracticeQuestion, listTopicConfidence, listTopicPractice } from "@/lib/api/content";
import { srsEnsure } from "@/lib/features-api";
import { QuestionMedia } from "@/components/test-prep/QuestionMedia";
import { CaseStem, type CaseStemData } from "@/components/questions/CaseStem";
import { HookQuestions } from "@/components/questions/HookQuestions";
import { ReferenceSheet } from "@/components/questions/ReferenceSheet";

type PracticeOption = { index: number; label?: string; text?: string; key?: string };
type PracticeQuestion = {
  id: string;
  stem: string;
  type: string;
  is_closed?: boolean;
  allow_multiple?: boolean;
  requires_order?: boolean;
  options?: PracticeOption[];
  /** short — ответ строкой (цифры/слово), choice — варианты. */
  answer_type?: "short" | "long" | "choice";
  /** Серия провалов по вопросу из user_question_hints: 2+ значит «пора повторить». */
  wrong_streak?: number;
};
type Verdict = {
  status?: "completed" | "in_progress";
  is_correct: boolean | null;
  /** Уровень уверенности по вопросу (Том II) — приходит вместе с вердиктом. */
  confidence?: "new" | "recognize" | "reproduce" | "apply";
  confidence_label?: string;
  correct_indexes?: number[];
  correct_keys?: string[];
  answer_display?: string;
  explanation?: string | null;
  answer_hidden?: boolean;
  /** Развёрнутый ответ: балл 1 / 0,5 / 0 и чего не хватило. */
  score?: number | null;
  max_score?: number | null;
  missing_steps?: string[];
  feedback?: string | null;
};

/**
 * Тренировка по теме: вопросы одной темы без эталона в разметке.
 *
 * Зачем отдельно от банка: банк показывает ответ сразу (`include_answer=1`) —
 * по нему удобно готовиться, но нельзя проверить себя. Здесь ответ приходит
 * от сервера только после попытки, а верный ответ закрывает вопрос навсегда
 * (`user_question_states.status='completed'`) — на этом же признаке считается
 * подпись «N заданий · M решено» в оглавлении тем.
 */
export default function TopicPractice({
  subjectId,
  topicId,
  topicTitle,
  mode = "new",
  onClose,
  onProgress,
}: {
  subjectId: string;
  /** Для марафона по слабым темы нет: вопросы берутся из провалов. */
  topicId?: string;
  topicTitle: string;
  mode?: "new" | "weak";
  onClose: () => void;
  onProgress?: () => void;
}) {
  // Режим текущей сессии: «Разобрать ошибки» после тренировки переключает её
  // на марафон по провалам — сервер сам выберет вопросы, где был неверный ответ.
  const [activeMode, setActiveMode] = useState<"new" | "weak">(mode);
  const marathon = activeMode === "weak";
  // Размер сессии: по умолчанию 10, но к зачёту тему нужно прогнать целиком.
  // Выбор помним на устройстве, чтобы не переключать каждый раз.
  const SIZE_KEY = "mbh:practice-size";
  const [size, setSize] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(SIZE_KEY));
      return saved === 20 || saved === 30 ? saved : 10;
    } catch {
      return 10;
    }
  });
  const limit = marathon ? 20 : size;
  const [items, setItems] = useState<PracticeQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number[]>([]);
  // Короткий ответ (цифры/слово): отдельный стейт от выбора вариантов.
  const [shortAnswer, setShortAnswer] = useState("");
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [answered, setAnswered] = useState<Array<"right" | "wrong" | "open">>([]);
  // Журнал: какие именно вопросы закрыты и с каким вердиктом. Нужен, чтобы
  // после серии показать промахи списком, а не только «верно 3 из 10».
  const [log, setLog] = useState<Array<{ id: string; text: string; status: "right" | "wrong" | "open" }>>([]);
  const [cardsBusy, setCardsBusy] = useState(false);
  const [cardsNote, setCardsNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null); setIndex(0); setSelected([]); setShortAnswer(""); setVerdict(null); setAnswered([]); setLog([]);
    try {
      const result = await listTopicPractice({ subject_id: subjectId, topic_id: topicId, limit, mode: activeMode });
      if (!result?.ok) throw new Error(result?.error?.message || "Не удалось загрузить вопросы темы");
      const list = (result.data?.items || []) as PracticeQuestion[];
      setItems(list);
      if (!list.length) {
        setError(marathon
          ? "Провалов нет: все вопросы, где вы ошибались, уже закрыты. Зайдите в тему и пройдите новую тренировку."
          : "В этой теме не осталось новых вопросов — все уже решены. Откройте «все вопросы темы» в банке, чтобы повторить.");
      }
    } catch (err: any) {
      setItems([]);
      setError(err?.message || "Не удалось загрузить вопросы темы");
    } finally {
      setLoading(false);
    }
  }, [subjectId, topicId, limit, activeMode]);

  useEffect(() => { void load(); }, [load]);

  // Запоминаем открытую тренировку (тема + размер), чтобы в банке была кнопка
  // «Продолжить». Марафон не запоминаем: он не про конкретную тему.
  useEffect(() => {
    if (marathon || !topicId) return;
    try {
      localStorage.setItem(
        "mbh:practice-resume",
        JSON.stringify({ topicId, topicTitle, size, at: Date.now() }),
      );
    } catch { /* приватный режим */ }
  }, [marathon, topicId, topicTitle, size]);

  // Уровни уверенности по теме (Том II): три ступени вместо одной оценки.
  // Запрос один на тему, только чтение; на подбор вопросов пока не влияет.
  const [levels, setLevels] = useState<{ recognition: number; reproduction: number; application: number; solved: number } | null>(null);
  useEffect(() => {
    if (!topicId) { setLevels(null); return; }
    let alive = true;
    void (async () => {
      try {
        const result: any = await listTopicConfidence(topicId);
        if (!alive || !result?.ok) return;
        const d = result.data || {};
        setLevels({
          recognition: Number(d.recognition ?? 0),
          reproduction: Number(d.reproduction ?? 0),
          application: Number(d.application ?? 0),
          solved: Number(d.solved ?? 0),
        });
      } catch { /* уровни — необязательный слой */ }
    })();
    return () => { alive = false; };
  }, [topicId]);

  const current = items[index] || null;
  const options = useMemo(() => (current?.options || []).map((option) => ({
    index: Number(option.index),
    label: String(option.label || option.text || option.key || `Вариант ${Number(option.index) + 1}`),
  })), [current]);
  const isMulti = Boolean(current?.allow_multiple);
  const isShort = current?.answer_type === "short";
  // Развёрнутый ответ: textarea, балл по шагам эталона.
  const isLong = current?.answer_type === "long";
  const needsText = isShort || isLong;

  function toggleOption(optionIndex: number) {
    if (verdict) return;
    setSelected((prev) => {
      if (isMulti) return prev.includes(optionIndex) ? prev.filter((v) => v !== optionIndex) : [...prev, optionIndex];
      return [optionIndex];
    });
  }

  async function submit() {
    if (!current || submitting) return;
    setSubmitting(true);
    try {
      const result = await answerPracticeQuestion(
        current.id,
        needsText ? { text: shortAnswer.trim() } : { selected_indexes: selected },
      );
      if (!result?.ok) throw new Error(result?.error?.message || "Не удалось проверить ответ");
      const data = result.data as Verdict;
      setVerdict(data);
      const status: "right" | "wrong" | "open" = data.is_correct === true ? "right" : data.is_correct === false ? "wrong" : "open";
      setAnswered((prev) => [...prev, status]);
      setLog((prev) => [...prev, { id: current.id, text: String(current.stem || "").slice(0, 160), status }]);
      onProgress?.();
    } catch (err: any) {
      setError(err?.message || "Не удалось проверить ответ");
    } finally {
      setSubmitting(false);
    }
  }

  function next() {
    setVerdict(null);
    setSelected([]);
    setShortAnswer("");
    setIndex((prev) => prev + 1);
  }

  const finished = !loading && !error && items.length > 0 && index >= items.length;
  const right = answered.filter((value) => value === "right").length;

  if (loading) {
    return (
      <div className="mt-4 flex items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--background)] px-4 py-6 text-sm text-[var(--muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Собираю тренировку по теме…
      </div>
    );
  }

  if (error) {
    return (
      <div className="mt-4 rounded-2xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-4 text-sm text-[var(--status-warn-fg)]">
        <p>{error}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--primary-solid)] px-4 text-xs font-bold text-white">
            <RotateCcw className="h-4 w-4" /> Попробовать снова
          </button>
          <button type="button" onClick={onClose} className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-4 text-xs font-bold text-[var(--muted)]">
            Вернуться к банку
          </button>
        </div>
      </div>
    );
  }

  if (finished) {
    const wrongLog = log.filter((entry) => entry.status === "wrong");
    const total = answered.length;
    const percent = total ? Math.round((right / total) * 100) : 0;
    return (
      <div className="mt-4 rounded-2xl border border-[var(--border)] bg-white p-5" data-testid="practice-summary">
        <h3 className="text-base font-bold text-[var(--text)]">{marathon ? "Марафон по слабым темам" : `Тренировка по теме «${topicTitle}»`}</h3>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Верно <strong className="text-[var(--text)]">{right}</strong> из {total} · {percent}%.
        </p>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--background)]">
          <div className="h-full rounded-full bg-[var(--primary-solid)]" style={{ width: `${percent}%` }} />
        </div>
        {wrongLog.length > 0 && (
          // Итог серии — не только цифра: сразу видно, где ошибся, и одна
          // кнопка уводит в марафон по этим провалам (сервер их и отбирает).
          <div className="mt-4 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--status-warn-fg)]">
              Где ошибся: {wrongLog.length}
            </p>
            <ul className="mt-2 space-y-1 text-xs text-[var(--status-warn-fg)]">
              {wrongLog.slice(0, 5).map((entry) => (
                <li key={entry.id} className="line-clamp-2">
                  · {entry.text}
                  {entry.text.length >= 160 ? "…" : ""}
                </li>
              ))}
            </ul>
            {wrongLog.length > 5 && (
              <p className="mt-1 text-[11px] text-[var(--status-warn-fg)]">и ещё {wrongLog.length - 5}</p>
            )}
            <button
              type="button"
              onClick={() => setActiveMode("weak")}
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--status-warn-border)] bg-[var(--card)] px-4 text-xs font-bold text-[var(--status-warn-fg)]"
              data-testid="practice-drill-wrong"
            >
              <RotateCcw className="h-4 w-4" /> Разобрать ошибки ({wrongLog.length})
            </button>
            {/* Карточки ровно по промахам: у практики нет попытки, поэтому
                передаём вопросы списком в /srs/ensure. Повторять их потом
                удобнее по SRS, чем заново проходить тему. */}
            <button
              type="button"
              disabled={cardsBusy}
              onClick={async () => {
                if (cardsBusy) return;
                setCardsBusy(true);
                setCardsNote(null);
                const res = await srsEnsure(wrongLog.length, subjectId, undefined, wrongLog.map((entry) => entry.id));
                setCardsBusy(false);
                setCardsNote(
                  res.ok
                    ? `Готово: ${res.data.added} карточек — открыть в /cards`
                    : "Не удалось создать карточки",
                );
              }}
              className="ml-2 mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border)] bg-white px-4 text-xs font-bold text-[var(--muted)]"
              data-testid="practice-cards-from-wrong"
            >
              {cardsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Карточки по ошибкам
            </button>
            {cardsNote && <p className="mt-2 text-xs font-semibold text-[var(--status-ok-fg)]">{cardsNote}</p>}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => void load()} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--primary-solid)] px-4 text-xs font-bold text-white">
            <RotateCcw className="h-4 w-4" /> Ещё раз
          </button>
          <button type="button" onClick={onClose} className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border)] bg-white px-4 text-xs font-bold text-[var(--muted)]">
            Вернуться к банку
          </button>
        </div>
      </div>
    );
  }

  if (!current) return null;

  return (
    <div className="mt-4 rounded-2xl border border-[var(--border)] bg-white p-4 sm:p-5" data-testid="topic-practice">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">{marathon ? "Марафон по провалам" : `Тренировка · ${topicTitle}`}</p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {marathon ? `Осталось ${items.length - index}` : `Вопрос ${index + 1} из ${items.length}`} · верно {right}
          </p>
          {/* Подсказка из очереди событий (Том III): вопрос провален дважды подряд.
              Один провал — случайность, поэтому порог 2 и выше. */}
          {Number(current?.wrong_streak || 0) >= 2 && (
            <p className="mt-1 text-[11px] font-semibold text-[var(--status-warn-fg)]" data-testid="retry-hint">
              Провалил {current?.wrong_streak} раза подряд — разберите разбор и вернитесь к нему
            </p>
          )}
          {/* Три ступени вместо одной оценки (Том II): узнавание → воспроизведение →
              применение. Показываем только когда есть что показывать. */}
          {!marathon && levels && levels.solved > 0 && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)]" data-testid="confidence-levels">
              <span className="chip">узнавание {levels.recognition}</span>
              <span className="chip">воспроизведение {levels.reproduction}</span>
              <span className="chip">применение {levels.application}</span>
              <span>из {levels.solved} решённых</span>
            </p>
          )}
          {/* Размер сессии: 10 — на перемене, 30 — к зачёту. Переключение
              перезапускает набор, потому что вопросы «новые» выдаются сервером. */}
          {!marathon && (
            <div className="mt-2 flex items-center gap-1.5" role="group" aria-label="Сколько вопросов в тренировке">
              <span className="text-[11px] text-[var(--muted)]">Вопросов:</span>
              {[10, 20, 30].map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={size === value}
                  onClick={() => {
                    if (size === value) return;
                    setSize(value);
                    try { localStorage.setItem(SIZE_KEY, String(value)); } catch { /* приватный режим */ }
                  }}
                  className={
                    "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-2.5 text-xs font-bold " +
                    (size === value ? "bg-[var(--primary-solid)] text-white" : "border border-[var(--border)] text-[var(--muted)]")
                  }
                >
                  {value}
                </button>
              ))}
            </div>
          )}
        </div>
        <button type="button" onClick={onClose} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)]" aria-label="Закрыть тренировку">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--background)]">
        <div className="h-full rounded-full bg-[var(--primary-solid)] transition-all" style={{ width: `${(index / items.length) * 100}%` }} />
      </div>

      {/* Крючок есть только у темы: в марафоне по провалам его нет. */}
      <HookQuestions topicId={topicId ?? ""} topicTitle={topicTitle} />

      <CaseStem data={(current as { case?: CaseStemData }).case} />

      <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">{current.stem}</p>

      {/* Структура или электронограмма к вопросу: в химии без рисунка вопрос
          «что изображено» нерешаем, а банк этот рисунок уже показывал. */}
      <QuestionMedia media={(current as { media?: { url?: string }[] }).media} className="mt-3 space-y-2" />

      {/* Справочник рядом: термины предмета без ухода со страницы задания. */}
      <div className="mt-3">
        <ReferenceSheet subjectId={subjectId} />
      </div>

      {isShort && (
        <input
          type="text"
          // Не numeric: короткий ответ бывает словом («пентан», «12,5 %»),
          // а цифровая клавиатура на телефоне не даёт ввести буквы вовсе.
          inputMode="text"
          autoComplete="off"
          autoCapitalize="off"
          value={shortAnswer}
          onChange={(event) => setShortAnswer(event.target.value)}
          placeholder="Ответ: цифры или слово"
          className="mt-3 min-h-[48px] w-full rounded-xl border border-[var(--border)] bg-white px-3 text-base text-[var(--text)] outline-none focus:border-indigo-400"
          data-testid="practice-short-input"
          aria-label={current.stem}
        />
      )}

      {isLong && (
        <textarea
          value={shortAnswer}
          onChange={(event) => setShortAnswer(event.target.value)}
          rows={5}
          placeholder="Ответ своими словами: механизм, звенья, что за чем…"
          className="mt-3 min-h-[120px] w-full resize-y rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-base text-[var(--text)] outline-none focus:border-indigo-400"
          data-testid="practice-long-input"
          aria-label={current.stem}
        />
      )}

      <div className={needsText ? "mt-3 hidden gap-2" : "mt-3 grid gap-2"}>
        {options.map((option) => {
          const isPicked = selected.includes(option.index);
          const isRight = verdict?.correct_indexes?.includes(option.index) ?? false;
          const showRight = Boolean(verdict) && isRight;
          const showWrong = Boolean(verdict) && isPicked && !isRight;
          const className = [
            "flex min-h-[48px] w-full items-start gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition",
            showRight ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
              : showWrong ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]"
                : isPicked ? "border-indigo-600 bg-[var(--primary-soft)] text-indigo-900"
                  : "border-[var(--border)] bg-white text-[var(--text)] hover:bg-[var(--background)]",
          ].join(" ");
          return (
            <button key={option.index} type="button" onClick={() => toggleOption(option.index)} className={className} aria-pressed={isPicked} data-testid={`practice-option-${option.index}`}>
              <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[11px] font-bold">
                {String.fromCharCode(65 + option.index)}
              </span>
              <span className="min-w-0 flex-1">{option.label}</span>
              {showRight && <Check className="mt-0.5 h-4 w-4 shrink-0" />}
            </button>
          );
        })}
      </div>

      {!verdict ? (
        <button
          type="button"
          onClick={() => void submit()}
          disabled={submitting || (needsText ? !shortAnswer.trim() : selected.length === 0)}
          className="mt-4 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary-solid)] px-4 text-sm font-bold text-white disabled:opacity-50 sm:w-auto"
          data-testid="practice-check"
        >
          {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />} Проверить ответ
        </button>
      ) : (
        <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
          <p className={"flex items-center gap-2 text-sm font-bold " + (verdict.is_correct === true ? "text-[var(--status-ok-fg)]" : verdict.is_correct === false ? "text-[var(--status-critical-fg)]" : "text-[var(--muted)]")}>
            {verdict.is_correct === true ? <CheckCircle2 className="h-4 w-4" /> : verdict.is_correct === false ? <XCircle className="h-4 w-4" /> : null}
            {verdict.is_correct === true
              ? "Верно"
              : verdict.is_correct === false
                ? (typeof verdict.score === "number" ? `Частично: ${verdict.score} из ${verdict.max_score ?? 1}` : "Неверно")
                : "Сверьте с эталоном"}
          </p>
          {verdict.feedback && (
            <p className="mt-1 text-sm text-[var(--muted)]" data-testid="practice-feedback">
              <span className="font-bold">Разбор:</span> {verdict.feedback}
            </p>
          )}
          {verdict.answer_display && (
            <p className="mt-1 whitespace-pre-line text-sm text-[var(--muted)]" data-testid="practice-answer">
              <span className="font-bold">Эталон:</span> {verdict.answer_display}
            </p>
          )}
          {/* Том II: уровень уверенности по вопросу — «Верно» и «владею» это
              разные вещи, поэтому подсказка стоит рядом с вердиктом. */}
          {verdict.confidence && verdict.confidence !== "new" ? (
            <p className="mt-1 text-xs text-[var(--muted)]" data-testid="practice-confidence">
              Уверенность: <span className="font-semibold text-[var(--text)]">{verdict.confidence_label ?? verdict.confidence}</span>
              {verdict.confidence === "apply"
                ? " — ошибку разобрали и ответили верно повторно"
                : verdict.confidence === "reproduce"
                  ? " — ответили верно, повторения пока не было"
                  : " — пока только узнаёте вопрос"}
            </p>
          ) : null}
          {verdict.explanation && <p className="mt-1 text-sm text-[var(--muted)]">{verdict.explanation}</p>}
          {verdict.answer_hidden && <p className="mt-1 text-sm text-[var(--muted)]">Эталон скрыт: идёт контрольная по этому вопросу.</p>}
          <button type="button" onClick={next} data-testid="practice-next" className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--primary-solid)] px-4 text-xs font-bold text-white">
            {index + 1 < items.length ? "Следующий вопрос" : "Итоги"} <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}
