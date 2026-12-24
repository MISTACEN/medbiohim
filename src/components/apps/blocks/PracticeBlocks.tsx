"use client";

/**
 * Блоки-тренажёры мини-приложений: тест-драйв по личным вопросам, подбор пар
 * «термин ↔ определение» и пак карточек SRS. Прогресс каждого блока пишется
 * в `state` приложения и сохраняется в `os_app_runs`.
 */
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Loader2, RotateCcw, XCircle } from "lucide-react";
import { srsReview } from "@/lib/features-api";
import { loadDrillQuestions, loadRefPairs, loadSrsCards, type DrillQuestion, type RefPair } from "../data";
import { intParam, listParam, seededOrder, type BlockProps } from "../types";

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function matchesTopics(haystack: string, topics: string[]): boolean {
  if (!topics.length) return true;
  const text = haystack.toLowerCase();
  return topics.some((topic) => text.includes(topic.toLowerCase()));
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-[var(--muted)]">{children}</p>;
}

/* ------------------------------ question_drill ------------------------------ */

function answerMatches(question: DrillQuestion, selected: string[]): boolean {
  const expected = question.answer.split(";").map((part) => part.trim()).filter(Boolean);
  if (question.kind === "open") {
    const want = normalizeText(question.answer);
    const got = normalizeText(selected.join(" "));
    return Boolean(want) && (want === got || got.includes(want) || want.includes(got));
  }
  const want = expected.map(normalizeText).sort();
  const got = selected.map(normalizeText).sort();
  return want.length === got.length && want.every((value, index) => value === got[index]);
}

export function QuestionDrillBlock({ block, state, update }: BlockProps) {
  const [all, setAll] = useState<DrillQuestion[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [verdict, setVerdict] = useState<boolean | null>(null);

  useEffect(() => {
    void loadDrillQuestions().then(setAll);
  }, []);

  const topics = listParam(block.params?.topics);
  const count = intParam(block.params?.count, 10);
  const questions = useMemo(() => {
    if (!all) return [];
    const filtered = all.filter((q) => matchesTopics(`${q.topic} ${q.subject_slug} ${q.text}`, topics));
    const ordered = block.params?.shuffle === false ? filtered : seededOrder(filtered, `${block.id || block.type}-${topics.join(",")}`);
    return ordered.slice(0, count);
  }, [all, topics.join(","), count, block.params?.shuffle, block.id, block.type]);

  const index = Math.max(0, Number(state.index) || 0);
  const answered = Number(state.answered) || 0;
  const correct = Number(state.correct) || 0;

  if (all === null) return <p className="inline-flex items-center gap-2 text-sm text-[var(--muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Загружаем вопросы…</p>;
  if (!questions.length) return <EmptyNote>В личном банке вопросов пока нет подходящих вопросов — добавьте их в разделе «Мои вопросы».</EmptyNote>;

  if (index >= questions.length) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[var(--text)]">Раунд завершён: верно {correct} из {answered}.</p>
        <button
          type="button"
          onClick={() => { update({ index: 0, answered: 0, correct: 0, results: {} }); setSelected([]); setVerdict(null); }}
          className="btn-secondary inline-flex items-center gap-1.5 text-xs"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Начать заново
        </button>
      </div>
    );
  }

  const question = questions[index];
  const isOpen = question.kind === "open";
  const multi = question.kind === "multiple";

  function check() {
    if (!selected.length || verdict !== null) return;
    const ok = answerMatches(question, selected);
    setVerdict(ok);
    update({
      answered: answered + 1,
      correct: correct + (ok ? 1 : 0),
      results: { ...(state.results || {}), [question.id]: ok },
    });
  }

  function next() {
    update({ index: index + 1 });
    setSelected([]);
    setVerdict(null);
  }

  function toggleOption(option: string) {
    if (verdict !== null) return;
    if (multi) setSelected((prev) => (prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]));
    else setSelected([option]);
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--muted)]">Вопрос {index + 1} из {questions.length} · верно {correct} из {answered}</p>
      <p className="text-sm font-semibold leading-6 text-[var(--text)]">{question.text}</p>
      {isOpen ? (
        <textarea
          value={selected[0] || ""}
          onChange={(event) => setSelected([event.target.value])}
          rows={3}
          disabled={verdict !== null}
          placeholder="Ваш ответ…"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm"
        />
      ) : (
        <ul className="space-y-1.5">
          {question.options.map((option) => {
            const active = selected.includes(option);
            return (
              <li key={option}>
                <button
                  type="button"
                  onClick={() => toggleOption(option)}
                  aria-pressed={active}
                  className={
                    "flex w-full items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm transition " +
                    (active ? "border-[var(--primary)] bg-[var(--primary-soft)]" : "border-[var(--border)] hover:border-[var(--primary)]/50")
                  }
                >
                  <span className="mt-0.5">{multi ? (active ? "☑" : "☐") : active ? "◉" : "○"}</span>
                  <span>{option}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {verdict !== null ? (
        <div className={"rounded-xl border px-3 py-2 text-sm " + (verdict ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]" : "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]")}>
          <p className="inline-flex items-center gap-1.5 font-semibold">
            {verdict ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
            {verdict ? "Верно" : "Неверно"}
          </p>
          {!verdict ? <p className="mt-1 text-xs">Правильный ответ: {question.answer}</p> : null}
          {question.explanation ? <p className="mt-1 text-xs text-[var(--muted)]">{question.explanation}</p> : null}
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {verdict === null ? (
          <button type="button" onClick={check} disabled={!selected.length} className="btn-primary min-h-9 text-xs disabled:opacity-50">
            Проверить ответ
          </button>
        ) : (
          <button type="button" onClick={next} className="btn-primary min-h-9 text-xs">
            {index + 1 < questions.length ? "Следующий вопрос" : "Итоги раунда"}
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ match_trainer ------------------------------ */

export function MatchTrainerBlock({ block, state, update }: BlockProps) {
  const [all, setAll] = useState<RefPair[] | null>(null);
  const [pickedTerm, setPickedTerm] = useState<string | null>(null);
  const [miss, setMiss] = useState<string | null>(null);

  useEffect(() => {
    void loadRefPairs().then(setAll);
  }, []);

  const topics = listParam(block.params?.topics);
  const pairsCount = intParam(block.params?.pairs, 6);
  const round = Number(state.round) || 0;
  const matched: string[] = Array.isArray(state.matched) ? state.matched.map(String) : [];

  const pairs = useMemo(() => {
    if (!all) return [];
    const filtered = all.filter((pair) => matchesTopics(`${pair.term} ${pair.definition}`, topics));
    const ordered = seededOrder(filtered, `${block.id || block.type}-${topics.join(",")}`);
    const pool = ordered.length > pairsCount ? ordered : ordered;
    return pool.slice(0, Math.min(pairsCount, pool.length));
  }, [all, topics.join(","), pairsCount, block.id, block.type]);

  const definitions = useMemo(
    () => seededOrder(pairs.map((pair) => pair.definition), `defs-${block.id || block.type}-${round}`),
    [pairs, round, block.id, block.type],
  );

  if (all === null) return <p className="inline-flex items-center gap-2 text-sm text-[var(--muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Загружаем термины…</p>;
  if (pairs.length < 2) return <EmptyNote>Справочник терминов пока пуст — пары появятся после наполнения материалов.</EmptyNote>;

  const done = matched.filter((term) => pairs.some((pair) => pair.term === term));
  const complete = done.length >= pairs.length;

  function chooseDefinition(definition: string) {
    if (!pickedTerm) return;
    const pair = pairs.find((item) => item.term === pickedTerm);
    if (pair && pair.definition === definition) {
      const nextMatched = [...matched, pickedTerm];
      update({ matched: nextMatched, round });
      setPickedTerm(null);
      setMiss(null);
    } else {
      setMiss(definition);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--muted)]">Собрано пар: {done.length} из {pairs.length}{round > 0 ? ` · раунд ${round + 1}` : ""}</p>
      {complete ? (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-[var(--status-ok-fg)]">Раунд собран!</p>
          <button type="button" onClick={() => { update({ round: round + 1, matched: [] }); setPickedTerm(null); setMiss(null); }} className="btn-secondary inline-flex items-center gap-1.5 text-xs">
            <RotateCcw className="h-3.5 w-3.5" /> Новый раунд
          </button>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <ul className="space-y-1.5">
            {pairs.map((pair) => {
              const isDone = matched.includes(pair.term);
              return (
                <li key={pair.term}>
                  <button
                    type="button"
                    disabled={isDone}
                    onClick={() => { setPickedTerm(pair.term); setMiss(null); }}
                    aria-pressed={pickedTerm === pair.term}
                    className={
                      "w-full rounded-xl border px-3 py-2 text-left text-sm transition " +
                      (isDone
                        ? "border-transparent bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                        : pickedTerm === pair.term
                          ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                          : "border-[var(--border)] hover:border-[var(--primary)]/50")
                    }
                  >
                    {pair.term}
                  </button>
                </li>
              );
            })}
          </ul>
          <ul className="space-y-1.5">
            {definitions.map((definition) => {
              const isDone = pairs.some((pair) => pair.definition === definition && matched.includes(pair.term));
              return (
                <li key={definition}>
                  <button
                    type="button"
                    disabled={isDone || !pickedTerm}
                    onClick={() => chooseDefinition(definition)}
                    className={
                      "w-full rounded-xl border px-3 py-2 text-left text-xs leading-5 transition " +
                      (isDone
                        ? "border-transparent bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                        : miss === definition
                          ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]"
                          : "border-[var(--border)] hover:border-[var(--primary)]/50 disabled:opacity-60")
                    }
                  >
                    {definition}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {miss ? <p className="text-xs text-[var(--status-critical-fg)]">Не та пара — попробуйте другое определение.</p> : null}
    </div>
  );
}

/* -------------------------------- srs_deck -------------------------------- */

export function SrsDeckBlock({ block, state, update }: BlockProps) {
  const [cards, setCards] = useState<Awaited<ReturnType<typeof loadSrsCards>> | null>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    void loadSrsCards().then(setCards);
  }, []);

  const mode = String(block.params?.mode || "due");
  const limit = intParam(block.params?.count, 20);
  const tags = listParam(block.params?.tags);
  const deck = useMemo(() => {
    if (!cards) return [];
    return cards
      .filter((card) => (mode === "new" ? (card.reps || 0) === 0 : mode === "due" ? (card.due_in_hours ?? 0) <= 0 : true))
      .filter((card) => matchesTopics(`${card.topic} ${card.subject} ${card.front}`, tags))
      .slice(0, limit);
  }, [cards, mode, limit, tags.join(",")]);

  const index = Math.max(0, Number(state.index) || 0);
  const known = Number(state.known) || 0;
  const again = Number(state.again) || 0;

  if (cards === null) return <p className="inline-flex items-center gap-2 text-sm text-[var(--muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Загружаем карточки…</p>;
  if (!deck.length) return <EmptyNote>Подходящих карточек пока нет — добавьте их в разделе «Карточки» или смените режим блока.</EmptyNote>;

  if (index >= deck.length) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[var(--text)]">Колода пройдена: знаю {known}, повторить ещё {again}.</p>
        <button type="button" onClick={() => { update({ index: 0, known: 0, again: 0, reviewed: [] }); setRevealed(false); }} className="btn-secondary inline-flex items-center gap-1.5 text-xs">
          <RotateCcw className="h-3.5 w-3.5" /> Пройти заново
        </button>
      </div>
    );
  }

  const card = deck[index];

  async function rate(rating: 2 | 3) {
    try {
      await srsReview(card.id, rating);
    } catch {
      /* оценка карточки — best-effort: прогресс мини-приложения важнее */
    }
    update({
      index: index + 1,
      known: known + (rating === 3 ? 1 : 0),
      again: again + (rating === 3 ? 0 : 1),
      reviewed: [...(Array.isArray(state.reviewed) ? state.reviewed : []), card.id],
    });
    setRevealed(false);
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-[var(--muted)]">Карточка {index + 1} из {deck.length} · знаю {known} · ещё {again}</p>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 py-3">
        <p className="text-sm font-semibold leading-6 text-[var(--text)]">{card.front}</p>
        {revealed ? <p className="mt-2 border-t border-[var(--border)] pt-2 text-sm leading-6 text-[var(--muted)]">{card.back}</p> : null}
      </div>
      {!revealed ? (
        <button type="button" onClick={() => setRevealed(true)} className="btn-primary min-h-9 text-xs">Показать ответ</button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void rate(2)} className="btn-secondary min-h-9 text-xs">Повторить ещё</button>
          <button type="button" onClick={() => void rate(3)} className="btn-primary min-h-9 text-xs">Знаю</button>
        </div>
      )}
    </div>
  );
}
