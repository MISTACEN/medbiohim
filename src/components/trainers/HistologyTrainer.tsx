"use client";

import { Suspense, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Menu, Microscope } from "lucide-react";
import { getAccountSettings } from "@/lib/settings-api";
import {
  answerTrainingQuestion, cancelTraining, completeTraining, createHistologyTraining,
  getTraining, listPreparationGuides, listTrainerCatalog, listTrainerFeed, listTrainings, type Training, type TrainingContentType,
  type TrainingLabelMode, type TrainingLayout,
} from "@/lib/content-api";
import { compareLessons, isElectronogramCard, lessonKeyOf } from "@/lib/histologyOrder";
import { HistologyQuestionCard } from "@/components/trainers/HistologyQuestionCard";
import { topicLabel, ImageBox, Dots } from "@/components/trainers/HistologyTrainerParts";
import { HistologyAtlas } from "@/components/trainers/HistologyAtlas";
import { TrainerHistory } from "@/components/trainers/TrainerHistory";
import { HistologyTrainerFilters } from "@/components/trainers/HistologyTrainerFilters";
import { DiagnosticumRunner } from "@/components/trainers/DiagnosticumRunner";
import { groupAtlasCards, guideForCard, indexGuides, type PreparationGuide } from "@/lib/histologyAtlas";
import { describeApiError } from "@/lib/errors";
import { SkeletonCard } from "@/components/ui/Skeleton";
import { compareRu } from "@/lib/collation";
import type { AnswerRow } from "@/components/trainers/histologyFormat";

/** Режимы практики: диагностикум и своя серия — один выбор, а не два блока. */
const PRACTICE_MODES = [
  { id: "complex", label: "Разбор" },
  { id: "exam", label: "Экзамен" },
  { id: "electronogram", label: "Электронограммы" },
  { id: "labels", label: "Подписи" },
  { id: "cards", label: "Своя серия" },
  { id: "atlas", label: "Атлас" },
] as const;

type PracticeMode = (typeof PRACTICE_MODES)[number]["id"];

/** Одна строка вместо абзаца: подсказка меняется вместе с выбранным режимом. */
const PRACTICE_HINTS: Record<PracticeMode, string> = {
  complex: "Разбор: препарат, структуры и утверждения в одном задании, с методичкой.",
  exam: "Экзамен: без подсказок и эталонов; длина серии и таймер — до старта.",
  electronogram: "Электронограммы: отдельный банк структур, без подсказок.",
  labels: "Подписи: сопоставьте метку (А, Б, 1…) с настоящей подписью из легенды; эталон — после ответа.",
  cards: "Своя серия: тип, режим ответа, количество и темы.",
  atlas: "Атлас: все препараты курса с карточками и методичками.",
};


/**
 * Клавиатурная навигация по вкладкам режимов: стрелки и Home/End.
 * `role="tab"` без этого не даёт перейти на соседний режим без мыши (B-125).
 */
function handlePracticeKeys(
  event: KeyboardEvent<HTMLDivElement>,
  ids: readonly string[],
  current: string,
  select: (id: string) => void,
) {
  const index = ids.indexOf(current);
  let next = -1;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % ids.length;
  else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + ids.length) % ids.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = ids.length - 1;
  if (next < 0) return;
  event.preventDefault();
  select(ids[next]);
  document.getElementById(`practice-tab-${ids[next]}`)?.focus();
}

function HistologyTrainerInner({ embedded = false }: { embedded?: boolean }) {
  const searchParams = useSearchParams();
  const [topics, setTopics] = useState<string[]>([]);
  const [feedItems, setFeedItems] = useState<any[]>([]);
  // Каталог для атласа: включает и карточки без вариантов ответа (снимки
  // студентов, одобренные в атлас). Серии и тренажёр берут только feedItems.
  const [catalogItems, setCatalogItems] = useState<any[]>([]);
  const [sessions, setSessions] = useState<Training[]>([]);
  const [training, setTraining] = useState<Training | null>(null);
  const [answers, setAnswers] = useState<AnswerRow[]>([]);
  const [active, setActive] = useState(0);
  const [setup, setSetup] = useState(true);
  const [result, setResult] = useState<any>(null);
  const [review, setReview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [mobileList, setMobileList] = useState(false);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [pickMode, setPickMode] = useState(false);
  const [contentType, setContentType] = useState<TrainingContentType>("all");
  const [count, setCount] = useState("20");
  const [custom, setCustom] = useState("");
  const [allQuestions, setAllQuestions] = useState(false);
  const [labelMode, setLabelMode] = useState<TrainingLabelMode>("without");
  const [layout, setLayout] = useState<TrainingLayout>("top");
  // Атлас и тренажёр — два режима одного экрана. Внутри тренажёра больше нет
  // «форматов»: диагностикум и тренировка по карточкам живут на одном экране,
  // разделять их переключателем значит заставлять выбирать до начала работы.
  // Один блок практики: режимы, включая атлас, выбираются в одном месте и на
  // одном экране, без второй навигации и без отдельного входа в атлас.
  // `section` приходит из старых адресов (`/trainers/diagnosticum` →
  // `?section=diagnosticum`, `/trainers/feed/histology?section=atlas`). Режим
  // выбираем явно: иначе редирект «работал» только за счёт дефолта (B-022).
  const [practice, setPractice] = useState<PracticeMode>(() => {
    const section = String(searchParams?.get("section") || "").toLowerCase();
    const bySection: Record<string, PracticeMode> = {
      atlas: "atlas",
      cards: "cards",
      exam: "exam",
      electronogram: "electronogram",
      labels: "labels",
      diagnosticum: "complex",
      complex: "complex",
    };
    return bySection[section] ?? "complex";
  });
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  // Методички препаратов: разбор показывает их прямо в карточке тренажёра,
  // поэтому индекс гидов грузим один раз на всю сессию.
  const [guideIndex, setGuideIndex] = useState<Map<string, PreparationGuide> | null>(null);

  useEffect(() => {
    let alive = true;
    listPreparationGuides()
      .then((result) => {
        if (alive && result.ok) setGuideIndex(indexGuides(result.data.items || []));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listTrainerFeed("histology", "mbh", 500), listTrainings(), getAccountSettings()]).then(([feed, history, account]) => {
      if (cancelled) return;
      if (feed.ok) {
        setFeedItems(feed.data.items || []);
        setTopics(Array.from(new Set(feed.data.items.flatMap((x: any) => Array.isArray(x.tags) ? x.tags : []))).sort(compareRu));
      } else {
        setError(feed.error?.message || "Не удалось загрузить микропрепараты.");
      }
      if (history.ok) setSessions(history.data.items);
      if (account.ok) {
        const saved = String(account.data.preferences?.trainer_layout || "top");
        if (saved === "sidebar" || saved === "list" || saved === "top") setLayout(saved);
      }
      setLoading(false);
    }).catch(() => {
      if (!cancelled) {
        setError("Не удалось загрузить микропрепараты.");
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let alive = true;
    listTrainerCatalog("histology", "mbh", 500)
      .then((result) => { if (alive && result.ok) setCatalogItems(result.data.items || []); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const loadSession = async (id: string, showResult = false) => {
    setWorking(true);
    setError(null);
    const r = await getTraining(id);
    if (!r.ok) { setError(describeApiError(r.error)); setWorking(false); return; }
    const nextAnswers = r.data.answers as AnswerRow[];
    setTraining(r.data.training);
    setAnswers(nextAnswers);
    setActive(Math.min(r.data.training.current_index || 0, Math.max(0, nextAnswers.length - 1)));
    setSetup(false);
    setReview(false);
    if (showResult || r.data.training.status === "completed") {
      const total = nextAnswers.length;
      const correct = nextAnswers.filter((x) => x.is_correct === true).length;
      const wrong = nextAnswers.filter((x) => x.is_correct === false).length;
      const skipped = nextAnswers.filter((x) => x.is_skipped || x.user_answer == null).length;
      const percent = total ? Number(((correct / total) * 100).toFixed(1)) : Number(r.data.training.score || 0);
      setResult({ total, correct, wrong, skipped, percent, grade: percent >= 90 ? 5 : percent >= 75 ? 4 : percent >= 60 ? 3 : 2 });
    } else setResult(null);
    setWorking(false);
  };

  const trainingFromQuery = searchParams?.get("training") || "";
  useEffect(() => {
    if (trainingFromQuery) void loadSession(trainingFromQuery);
  }, [trainingFromQuery]);

  // Прямые ссылки из атласа и поиска:
  //  ?cards=<id,id> — сразу выбранные карточки,  ?topic=<занятие> — тема,
  //  ?all=1 — все карточки,  ?card=<id> — открытый препарат в атласе.
  const cardsParam = searchParams?.get("cards") || "";
  const topicParam = searchParams?.get("topic") || "";
  const allParam = searchParams?.get("all") || "";
  const kindParam = searchParams?.get("kind") || "";
  const cardParam = searchParams?.get("card") || "";
  const deepLinkApplied = useRef(false);
  useEffect(() => {
    if (deepLinkApplied.current || !feedItems.length) return;
    if (!cardsParam && !topicParam && !allParam) return;
    deepLinkApplied.current = true;
    if (topicParam) setSelectedTopics([topicParam]);
    if (cardsParam) setSelectedCardIds(cardsParam.split(",").map((id) => id.trim()).filter(Boolean));
    if (kindParam === "preparation" || kindParam === "electronogram" || kindParam === "all") {
      setContentType(kindParam);
    }
    if (allParam === "1") setAllQuestions(true);
    setPractice("cards");
  }, [feedItems.length, cardsParam, topicParam, allParam, kindParam]);

  const start = async () => {
    setWorking(true);
    setError(null);
    const n = allQuestions ? 500 : Math.max(1, Number(custom || count));
    const r = await createHistologyTraining({
      topics: selectedTopics,
      content_type: contentType,
      question_count: n,
      all_questions: allQuestions || selectedCardIds.length > 0,
      label_mode: labelMode === "with" ? "without" : labelMode,
      layout_mode: layout,
      card_ids: selectedCardIds.length ? selectedCardIds : undefined,
      force: true,
    });
    if (!r.ok) { setError(describeApiError(r.error)); setWorking(false); return; }
    const tid = r.data.training.id;
    // Сессия идёт на этом же экране: раньше встроенный тренажёр уводил на
    // /trainers/feed/histology, и страница практики терялась.
    await loadSession(tid);
  };

  const answer = async (value: string | null, skip = false) => {
    if (!training || !answers[active] || working) return;
    const a = answers[active];
    if (a.user_answer != null || a.is_skipped) return;
    setWorking(true);
    const r = await answerTrainingQuestion(training.id, a.order, value, skip);
    if (!r.ok) { setError(describeApiError(r.error)); setWorking(false); return; }
    const snapshot = a.question_snapshot as any;
    const mode = String(snapshot?.mode_set || snapshot?.modeSet || "").toLowerCase();
    const tags = Array.isArray(snapshot?.tags) ? snapshot.tags.map(String) : [];
    const isElectronogram = training.content_type === "electronogram"
      || mode.includes("electron")
      || tags.some((tag: string) => tag.includes("electron") || tag.includes("электронограм"));
    setAnswers((v) => v.map((x, i) => i === active ? {
      ...x,
      user_answer: value,
      is_correct: r.data.correct,
      is_skipped: skip,
      options: r.data.correct === true && value != null
        ? x.options.map((option) => ({ ...option, correct: option.id === value }))
        : x.options,
    } : x));
    setSessions((v) => v.map((x) => x.id === training.id ? { ...x, answered_count: (x.answered_count || 0) + 1, current_index: a.order } : x));

    // Unanswered snapshots intentionally omit the answer key. Refresh only when
    // the user needs the post-answer review data (wrong/skipped/free-text/EM).
    if (skip || r.data.correct !== true || isElectronogram) {
      const refreshed = await getTraining(training.id);
      if (refreshed.ok) {
        setTraining(refreshed.data.training);
        setAnswers(refreshed.data.answers as AnswerRow[]);
      }
    }
    setWorking(false);
  };

  const finish = async () => {
    if (!training) return;
    setWorking(true);
    const r = await completeTraining(training.id);
    if (!r.ok) { setError(describeApiError(r.error)); setWorking(false); return; }
    setTraining(r.data.training);
    setResult(r.data.stats);
    setSessions((v) => v.map((x) => x.id === training.id ? { ...x, ...r.data.training, answered_count: answers.length } : x));
    setWorking(false);
  };

  const restart = async (id: string) => {
    setWorking(true);
    const r = await cancelTraining(id);
    if (!r.ok) setError(describeApiError(r.error));
    else setSessions((v) => v.map((x) => x.id === id ? { ...x, status: "cancelled" } : x));
    setWorking(false);
  };

  const current = answers[active];
  const answered = answers.filter((x) => x.user_answer != null || x.is_skipped).length;
  // Атлас «под рукой» открывается на теме текущего препарата.
  const currentLesson = current ? lessonKeyOf((current.question_snapshot || {}) as never) : "";

  // Фильтр атласа — по темам занятий (название темы плана; если привязки к
  // плану ещё нет, lessonKeyOf возвращается к первой метке карточки).
  const topicsForSetup = useMemo(() => {
    const filtered = feedItems.filter((x) => {
      if (contentType === "electronogram") return isElectronogramCard(x);
      if (contentType === "preparation") return !isElectronogramCard(x);
      return true;
    });
    if (!filtered.length) return topics.slice().sort(compareLessons);
    const set = new Set<string>();
    for (const x of filtered) set.add(lessonKeyOf(x));
    return Array.from(set).sort(compareLessons);
  }, [topics, feedItems, contentType]);

  // Список для выбора конкретных карточек: тот же порядок, что и в атласе.
  const atlasByTopic = useMemo(
    () =>
      groupAtlasCards(feedItems, { kind: contentType, sort: "plan" }).map(
        (group) => [group.lesson, group.items] as [string, any[]],
      ),
    [feedItems, contentType],
  );

  // Гид для карточки: ключ методички берём из того же индекса, что и атлас.
  const guideKeyFor = (a: AnswerRow): string | null => {
    if (!guideIndex) return null;
    const snapshot = (a.question_snapshot || {}) as { preparation?: unknown; title?: unknown };
    const preparation =
      snapshot.preparation && typeof snapshot.preparation === "object"
        ? (snapshot.preparation as Record<string, unknown>)
        : { name: String(snapshot.title || "") };
    return guideForCard({ preparation } as never, guideIndex)?.key || null;
  };

  const question = (a: AnswerRow, i: number, compact = false) => (
    <HistologyQuestionCard
      key={a.id}
      a={a}
      i={i}
      total={answers.length}
      compact={compact}
      guideKey={guideKeyFor(a)}
      labelMode={training?.label_mode}
      contentType={training?.content_type}
      working={working}
      ImageBox={ImageBox}
      onAnswer={(value, skip) => void answer(value, !!skip)}
    />
  );

  if (loading) return <SkeletonCard height={160} />;

  if (setup && !training) {
    return (
      <div className={embedded ? "space-y-5" : "mx-auto max-w-6xl space-y-5"}>
        {!embedded && (
          <header>
            <Link href="/subjects" className="inline-flex items-center gap-2 text-sm text-indigo-600"><ArrowLeft className="h-4 w-4" />К предметам</Link>
            <h1 className="page-title mt-3">Микропрепараты</h1>
            <p className="page-subtitle">
              Атлас и тренажёр живут на одном экране: схемы, методички, тесты и
              учебники остаются в материалах предмета.
            </p>
          </header>
        )}

        <div className="space-y-5">
            <section className="card space-y-4 p-4 sm:p-5">
              <div>
                <h2 className="font-bold">Практика по препаратам</h2>
                <p className="mt-1 text-sm text-slate-500">{PRACTICE_HINTS[practice]}</p>
              </div>
              <div
                className="flex flex-wrap gap-2"
                role="tablist"
                aria-label="Режим практики"
                aria-orientation="horizontal"
                onKeyDown={(event) =>
                  handlePracticeKeys(event, PRACTICE_MODES.map((item) => item.id), practice, (id) =>
                    setPractice(id as PracticeMode),
                  )
                }
              >
                {PRACTICE_MODES.map((item) => (
                  <button
                    key={item.id}
                    id={`practice-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={practice === item.id}
                    aria-controls={`practice-panel-${item.id}`}
                    tabIndex={practice === item.id ? 0 : -1}
                    onClick={() => setPractice(item.id)}
                    className={
                      "rounded-full border px-3 py-1.5 text-sm font-semibold transition " +
                      (practice === item.id
                        ? "border-indigo-400 bg-indigo-50 text-indigo-800"
                        : "border-[var(--border)] bg-white text-slate-600 hover:border-indigo-200")
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div
                role="tabpanel"
                id={`practice-panel-${practice}`}
                aria-labelledby={`practice-tab-${practice}`}
                tabIndex={0}
                className="focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
              >
              {practice === "cards" ? (
                <HistologyTrainerFilters
                  contentType={contentType}
                  setContentType={setContentType}
                  labelMode={labelMode}
                  setLabelMode={setLabelMode}
                  count={count}
                  setCount={setCount}
                  custom={custom}
                  setCustom={setCustom}
                  allQuestions={allQuestions}
                  setAllQuestions={setAllQuestions}
                  topicsForSetup={topicsForSetup}
                  selectedTopics={selectedTopics}
                  setSelectedTopics={setSelectedTopics}
                  pickMode={pickMode}
                  setPickMode={setPickMode}
                  atlasByTopic={atlasByTopic}
                  selectedCardIds={selectedCardIds}
                  setSelectedCardIds={setSelectedCardIds}
                  error={error}
                  working={working}
                  onStart={start}
                  onExamSelected={() => setPractice("exam")}
                />
              ) : practice === "atlas" ? (
                <p className="text-sm text-slate-500">
                  Атлас всех препаратов курса: откройте карточку, чтобы посмотреть подписи и
                  структуры, или вернитесь в разбор, экзамен или свою серию.
                </p>
              ) : (
                <DiagnosticumRunner
                  mode={practice}
                  showModeChips={false}
                  // Сервер принимает не больше 30 карточек в серии.
                  cardIds={selectedCardIds.slice(0, 30)}
                />
              )}
              </div>
            </section>

            {practice === "atlas" && (
              <HistologyAtlas
                cards={catalogItems.length ? catalogItems : feedItems}
                loading={loading}
                focusCardId={cardParam || undefined}
                onTrain={({ ids, lesson: chosenLesson }) => {
                  setSelectedTopics(chosenLesson ? [chosenLesson] : []);
                  setSelectedCardIds(ids);
                  setPractice("cards");
                }}
              />
            )}

            <TrainerHistory
              sessions={sessions}
              onResume={(id) => void loadSession(id)}
              onReview={(id) => void loadSession(id, true)}
              onCancel={(id) => void restart(id)}
            />
        </div>

      </div>
    );
  }

  if (result && !review) {
    return (
      <div className={embedded ? "space-y-5" : "mx-auto max-w-3xl space-y-5"}>
        <div className="card p-6 text-center">
          <h2 className="text-2xl font-bold">Результат</h2>
          <p className="mt-2 text-4xl font-bold text-indigo-600">{result.percent}%</p>
          <p className="mt-1 text-sm text-slate-500">Оценка: {result.grade} · верно {result.correct} · ошибки {result.wrong} · пропуски {result.skipped}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => setReview(true)} className="btn-primary">Разбор</button>
            <button type="button" onClick={() => { setTraining(null); setAnswers([]); setSetup(true); setResult(null); }} className="rounded-xl border px-4 py-2">К списку</button>
          </div>
        </div>
      </div>
    );
  }

  const finishBar = (
    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
      <button type="button" disabled={working} onClick={() => void finish()} className="btn-primary flex-1 sm:flex-none">Завершить</button>
      {layout === "sidebar" && (
        <button type="button" onClick={() => setMobileList(!mobileList)} className="rounded-xl border px-3 py-2 md:hidden" aria-label="Список вопросов">
          <Menu className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  const statusNav = (
    <div className="mobile-scroll-x overflow-x-auto pb-1">
      <Dots answers={answers} current={active} onSelect={setActive} />
    </div>
  );

  const listMode = layout === "list";
  const sidebarMode = layout === "sidebar";

  return (
    <div className={embedded ? "space-y-4" : "mx-auto max-w-6xl space-y-4"}>
      <div className="sticky top-16 z-20 -mx-1 rounded-2xl border bg-white/95 p-3 shadow-sm backdrop-blur md:static md:border-0 md:bg-transparent md:p-0 md:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-sm text-slate-500">Отвечено {answered} / {answers.length}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAtlasOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-indigo-300"
              title="Атлас препаратов по теме"
            >
              <Microscope className="h-4 w-4" /> Атлас
            </button>
            {finishBar}
          </div>
        </div>
        {error && <p className="mt-2 text-sm text-[var(--status-critical-fg)]">{error}</p>}
        {layout === "top" && <div className="mt-2">{statusNav}</div>}
      </div>

      {sidebarMode ? (
        <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
          <aside className={(mobileList ? "fixed inset-x-3 top-20 z-40 max-h-[70vh] overflow-auto shadow-2xl " : "hidden md:block ") + "rounded-2xl border bg-white p-3"}>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Навигация по вопросам</div>
            <Dots answers={answers} current={active} onSelect={(n) => { setActive(n); setMobileList(false); }} />
            <div className="mt-3 grid grid-cols-2 gap-1 text-[10px] text-slate-500">
              <span>● отвечено</span><span>○ не отвечено</span>
            </div>
          </aside>
          {current && question(current, active)}
        </div>
      ) : listMode ? (
        <div className="space-y-4">
          <div className="rounded-2xl border bg-white px-3 py-2 text-xs text-slate-500">Режим «Списком» · {answers.length} вопросов</div>
          {answers.map((a, i) => question(a, i, true))}
        </div>
      ) : (
        <>
          {current && question(current, active)}
          <div className="flex gap-2">
            <button type="button" disabled={active <= 0} onClick={() => setActive(active - 1)} className="min-h-11 flex-1 rounded-xl border px-4 py-2">
              <ChevronLeft className="inline h-4 w-4" />Назад
            </button>
            <button type="button" disabled={active >= answers.length - 1} onClick={() => setActive(active + 1)} className="min-h-11 flex-1 rounded-xl border px-4 py-2">
              Далее<ChevronRight className="inline h-4 w-4" />
            </button>
          </div>          </>
        )}

      {atlasOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/55"
          role="dialog"
          aria-modal="true"
          aria-label="Атлас препаратов"
        >
          <button type="button" className="hidden flex-1 sm:block" onClick={() => setAtlasOpen(false)} aria-label="Закрыть атлас" />
          <div className="h-full w-full max-w-2xl overflow-y-auto bg-slate-50 p-3 shadow-2xl sm:p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-sm font-bold text-slate-900">
                {currentLesson ? topicLabel(currentLesson) : "Атлас препаратов"}
              </div>
              <Link href="/atlas" className="text-xs font-semibold text-indigo-700 hover:underline">
                Открыть полный атлас →
              </Link>
            </div>
            <HistologyAtlas
              cards={catalogItems.length ? catalogItems : feedItems}
              compact
              initialLesson={currentLesson}
              onClose={() => setAtlasOpen(false)}
              showAtlasLink={false}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export default function HistologyTrainer({ embedded = false }: { embedded?: boolean }) {
  return (
    <Suspense fallback={<SkeletonCard height={160} />}>
      <HistologyTrainerInner embedded={embedded} />
    </Suspense>
  );
}
