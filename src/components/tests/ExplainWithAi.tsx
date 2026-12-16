"use client";

/**
 * «Объяснить · ИИ» — разбор ошибки в один клик (Фаза 3 дорожной карты).
 *
 * Шлёт в /ai/chat текст вопроса, выбранный и правильный ответ, режим «точный»
 * (RAG по лекциям предмета) и показывает разбор со сносками [N], ведущими в
 * лекции. Ничего не сохраняет: это разовая подсказка.
 *
 * Разбор — не приговор: ключ теста тоже может ошибаться, поэтому промпт требует
 * сначала проверить и ответ студента, и ключ, а не защищать ключ. Ответ
 * рендерится markdown-ом (таблицы, списки), к нему прикладываются реальные
 * фото препаратов курса и можно задать уточняющий вопрос — одним компонентом,
 * без перехода в чат.
 */
import { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronDown, ChevronUp, Loader2, Send, Sparkles } from "lucide-react";
import { aiBreakdownCreate, aiBreakdownGet, aiChat, aiCheckAnswer, type AiAnswerCheck, type AiAnswerImage, type AiProvider } from "@/lib/features-api";
import { aiExplain } from "@/lib/ai-explain-api";
import { getTrainerImageUrl } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { getAccountSettings } from "@/lib/settings-api";
import { AnswerSources } from "@/components/ai/AnswerSources";
import { stripInlineSourceList } from "@/components/tutor/model";
import { arbiterLine, citationLine, contradictsKeyDispute } from "@/components/tests/arbiter-line";
import { BreakdownBody } from "@/components/tests/FullBreakdown";
import { HintLadder } from "@/components/test-prep/HintLadder";
import { buildExplainPrompt } from "@/components/tests/explainPrompt";

// Промпты живут в отдельном модуле; реэкспорт сохраняет прежний вход для тестов и
// вкладок, которые импортировали их из компонента.
export { buildExplainPrompt, detectQuestionKind } from "@/components/tests/explainPrompt";
export type { ExplainMode, QuestionKind } from "@/components/tests/explainPrompt";

/** Провайдер из настроек аккаунта; один запрос на страницу. */
let explainProviderPromise: Promise<AiProvider> | null = null;
function savedExplainProvider(): Promise<AiProvider> {
  if (!explainProviderPromise) {
    explainProviderPromise = getAccountSettings()
      .then((r) => {
        const value = String((r.ok ? (r.data.preferences as Record<string, unknown>)?.ai_explain_provider : "auto") || "auto");
        return (["gigachat", "groq", "mistral", "openai", "openrouter", "custom"].includes(value)
          ? value
          : "auto") as AiProvider;
      })
      .catch(() => "auto" as AiProvider);
  }
  return explainProviderPromise;
}


type Turn = { role: "user" | "assistant"; content: string };

/**
 * У-797: лимит обращений к ИИ по одному вопросу. Предел живёт на сервере
 * (`countQuestionAiUses` в `workers/api/src/lib/ai-question-limit.ts`), здесь —
 * та же тройка: она нужна, чтобы кнопка знала подпись, если сервер о лимите
 * ничего не сказал (старый воркер, ответ без полей).
 */
const DEFAULT_QUESTION_AI_LIMIT = 3;

/** Сколько обращений уже сделано и сколько осталось. */
type QuestionQuota = { limit: number; used: number; remaining: number };

/** Остаток попыток из ответа сервера (успешного или отказа). */
function quotaFrom(data?: { limit?: unknown; used?: unknown; remaining?: unknown } | null): QuestionQuota | null {
  const limit = Number(data?.limit);
  const used = Number(data?.used);
  if (!Number.isFinite(limit) || !Number.isFinite(used) || limit <= 0) return null;
  const remainingRaw = Number(data?.remaining);
  const remaining = Number.isFinite(remainingRaw) ? remainingRaw : Math.max(0, limit - used);
  return { limit, used: Math.max(0, used), remaining: Math.max(0, remaining) };
}

/**
 * Строка второго мнения. Модель-арбитр отвечает только вердиктом, поэтому его
 * можно сравнивать с вердиктом разбора механически: если они расходятся,
 * студент видит предупреждение, а не уверенное «ваш ответ вернее».
 */
function ArbiterNote({
  arbiter, firstAnswer, options,
}: { arbiter: AiAnswerCheck | null; firstAnswer: string; options?: string[] }) {
  const line = arbiterLine(arbiter, firstAnswer, options);
  if (!line) return null;
  const { text, disagree } = line;
  const citation = citationLine(arbiter);

  return (
    <div
      className={
        "mb-2 rounded-xl border px-2.5 py-1.5 text-[11px] leading-snug "
        + (disagree
          ? "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
          : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)]")
      }
    >
      {text}
      {disagree ? " · разбор выше написан иначе — доверяйте перепроверке" : ""}
      {/* Проверяющий ссылается на пояснение кафедры дословно: цитату сверил
          сервер, поэтому студент видит, откуда взялся эталон. */}
      {citation ? <div className="mt-1 text-[11px] italic opacity-80">{citation}</div> : null}
    </div>
  );
}

/**
 * Ответ модели в markdown. Берём чистый mdToHtml, а не TutorMarkdown: тот тянет
 * KaTeX/Mermaid и весь рендерер лекций, а здесь нужны абзацы, списки, таблицы,
 * чипы эффектов и структуры по SMILES.
 */
function AnswerMarkdown({ content }: { content: string }) {
  // Один рендерер на оба режима: обычная подсказка и полный разбор идут через
  // BreakdownBody (markdown-таблицы, юникод-формулы, чипы эффектов, структуры
  // RDKit). Второй рендерер неизбежно расходится с первым в разметке.
  return <BreakdownBody content={content} />;
}

export function ExplainWithAi({
  question,
  chosen,
  correct,
  subjectSlug,
  subjectName,
  review = false,
  clarify = false,
  options,
  optionsAreImages = false,
  referenceKind = "text",
  fullOnly = false,
  ladder = false,
  hintsUsed = 0,
  onHintUsed,
  questionId,
  className = "",
}: {
  /** Текст вопроса теста. */
  question: string;
  /** Что выбрал студент. */
  chosen?: string;
  /** Правильный ответ из ключа. */
  correct?: string;
  /** Варианты — рисунки: модель их не видит, объясняет признаки. */
  optionsAreImages?: boolean;
  /** Что лежит в ключе: номер варианта или текстовый ответ. */
  referenceKind?: "option" | "text";
  /** Слаг предмета: по нему тьютор берёт лекции. */
  subjectSlug?: string | null;
  subjectName?: string | null;
  /** В источнике нет ключа: разбираем вопрос по материалам курса, а не ошибку. */
  review?: boolean;
  /** Разрешить спросить ИИ до ответа: объяснит вопрос, не выдавая правильный вариант. */
  clarify?: boolean;
  /** Варианты ответа — чтобы ИИ объяснил, что значит каждый. */
  options?: string[];
  /** Только кнопка «Полный разбор»: ответ верный, разбирать ошибку нечего. */
  fullOnly?: boolean;
  /**
   * Лестница подсказок вместо одной кнопки «Полный разбор»: каждый раздел
   * разбора открывается отдельным шагом. Вердикт от этого не меняется.
   */
  ladder?: boolean;
  /** Сколько подсказок уже открыто в прогрессе (поле `hints_used`). */
  hintsUsed?: number;
  /** Сохранить новое число открытых подсказок в прогрессе. */
  onHintUsed?: (count: number) => void;
  /**
   * id вопроса банка: по нему сервер отдаёт готовый разбор из кэша. Без него
   * работает локальный промпт — текст тот же, но каждый раз новый запрос.
   */
  questionId?: string;
  className?: string;
}) {
  /** Что видит студент: ответы ИИ и его уточняющие вопросы. */
  const [shown, setShown] = useState<Turn[]>([]);
  /** История для модели: включает исходный промпт с вопросом и ответами. */
  const historyRef = useRef<Turn[]>([]);
  const [images, setImages] = useState<AiAnswerImage[]>([]);
  const [imageUrls, setImageUrls] = useState<Record<string, string>>({});
  const [sources, setSources] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [provider, setProvider] = useState<AiProvider>("auto");
  /** Второе мнение независимого арбитра: только вердикт, без разбора. */
  const [arbiter, setArbiter] = useState<AiAnswerCheck | null>(null);
  /**
   * Полный разбор — отдельный ответ и своя история: не смешивается с разбором
   * ошибки, иначе уточняющий вопрос уходит не в тот контекст.
   */
  const [full, setFull] = useState<string | null>(null);
  const [fullBusy, setFullBusy] = useState(false);
  const [fullError, setFullError] = useState<string | null>(null);
  const [fullSources, setFullSources] = useState<unknown>(null);
  const [fullOpen, setFullOpen] = useState(true);
  /** Перепроверка сказала «правы вы»: разбор обязан с этим согласоваться. */
  const keyDisputed = arbiter?.verdict === "user";
  /** Разбор пришёл из общего кэша вопроса — значит модель не звали (У-772). */
  const [sharedText, setSharedText] = useState(false);
  /** У-797: остаток обращений по этому вопросу (сервер отдаёт с каждым ответом). */
  const [quota, setQuota] = useState<QuestionQuota | null>(null);
  /** Лимит выбран: кнопка и уточнения блокируются, подпись — «Лимит исчерпан». */
  const limitReached = !!quota && quota.remaining <= 0;

  useEffect(() => {
    let alive = true;
    void savedExplainProvider().then((p) => { if (alive) setProvider(p); });
    return () => { alive = false; };
  }, []);

  // Ссылка на картинку живёт в защищённом эндпоинте тренажёра: получаем её как
  // и весь остальной тренажёр, а не храним в ответе ИИ.
  useEffect(() => {
    if (!images.length) return;
    let alive = true;
    void Promise.all(images.map(async (image) => [image.card_id, await getTrainerImageUrl(image.card_id)] as const))
      .then((pairs) => {
        if (!alive) return;
        const next: Record<string, string> = {};
        for (const [cardId, url] of pairs) if (url) next[cardId] = url;
        setImageUrls(next);
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [images]);

  async function send(history: Turn[], visible: Turn[]) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const response = await aiChat(history, provider, { mode: "precise", subjectSlug: subjectSlug || undefined });
    setBusy(false);
    if (!response.ok) {
      setError(describeApiError(response.error));
      return;
    }
    historyRef.current = [...history, { role: "assistant", content: response.data.message.content }];
    setShown([...visible, { role: "assistant", content: response.data.message.content }]);
    setSources(response.data.sources ?? null);
    if (response.data.images?.length) setImages(response.data.images);
  }

  function explain() {
    const prompt = buildExplainPrompt({ question, chosen, correct, subjectName, review, clarify, options, optionsAreImages, referenceKind });
    const history: Turn[] = [{ role: "user", content: prompt }];
    historyRef.current = history;
    setImages([]);
    setSources(null);
    setArbiter(null);
    // Второе мнение — параллельно с разбором: слабая модель судит только
    // вердикт, поэтому её ответ приходит раньше и не задерживает разбор.
    if (!clarify && !review && correct && chosen) {
      void aiCheckAnswer({ question, key: correct, chosen, options, question_id: questionId })
        .then((response) => { if (response.ok) setArbiter(response.data); })
        .catch(() => undefined);
    }
    void sendExplain(history);
  }

  /**
   * Первый разбор ошибки: если у вопроса есть id, просим общий кэш — текст один
   * на всех, кто ошибся в этом же вопросе (У-772). Маршрут ещё не развёрнут или
   * вопрос без id — работаем как раньше, через чат.
   */
  async function sendExplain(history: Turn[]) {
    if (busy) return;
    if (!questionId || clarify) {
      setSharedText(false);
      await send(history, []);
      return;
    }
    setBusy(true);
    setError(null);
    const response = await aiExplain({
      questionId,
      prompt: history[0]?.content || "",
      subjectName: subjectName || null,
    }).catch(() => null);
    setBusy(false);
    if (response?.ok && response.data.text.trim()) {
      const answer: Turn = { role: "assistant", content: response.data.text };
      historyRef.current = [...history, answer];
      setShown([answer]);
      setSharedText(response.data.cached);
      const next = quotaFrom(response.data);
      if (next) setQuota(next);
      return;
    }
    // У-797: отказ по лимиту — не повод уходить в чат старым путём, иначе запрет
    // обходится одним нажатием. Показываем сообщение сервера и блокируем кнопку.
    if (response && !response.ok && response.error?.code === "AI_QUESTION_LIMIT") {
      setQuota(quotaFrom(response.error.details as QuestionQuota | null)
        ?? { limit: DEFAULT_QUESTION_AI_LIMIT, used: DEFAULT_QUESTION_AI_LIMIT, remaining: 0 });
      setError(describeApiError(response.error));
      return;
    }
    // 404/422/5xx — не молчим и не показываем пустоту: идём старым путём.
    setSharedText(false);
    await send(history, []);
  }

  /**
   * Полный разбор: тот же вопрос, но промпт требует семь разделов — правила,
   * шаги, «почему не другие варианты», типичную ошибку, самопроверку и
   * источник. Панель сворачиваемая и живёт ниже вопроса, задание не перекрывает.
   */
  async function explainFull(): Promise<string | null> {
    if (fullBusy) return null;
    setFullBusy(true);
    setFullError(null);
    setFullOpen(true);
    // Разбор принадлежит вопросу, а не студенту: сервер держит один текст в
    // `site_content`, поэтому повторный клик не тратит квоту и не даёт другого
    // ответа. Локальный промпт остаётся путём для случаев, когда маршрут ещё не
    // развёрнут или вопрос без id.
    if (questionId) {
      const cached = await aiBreakdownGet(questionId).catch(() => null);
      if (cached?.ok && cached.data.markdown.trim()) {
        const markdown = cached.data.markdown;
        setFull(markdown);
        setFullBusy(false);
        return markdown;
      }
      const created = await aiBreakdownCreate(questionId).catch(() => null);
      if (created?.ok && created.data.markdown.trim()) {
        const markdown = created.data.markdown;
        setFull(markdown);
        setFullBusy(false);
        return markdown;
      }
    }
    const prompt = buildExplainPrompt({
      question, chosen, correct, subjectName, review, options, optionsAreImages, referenceKind, mode: "full",
      keyDisputed,
    });
    const response = await aiChat([{ role: "user", content: prompt }], provider, {
      mode: "precise",
      subjectSlug: subjectSlug || undefined,
    });
    setFullBusy(false);
    if (!response.ok) {
      setFullError(describeApiError(response.error));
      return null;
    }
    const markdown = stripInlineSourceList(response.data.message.content);
    setFull(markdown);
    setFullSources(response.data.sources ?? null);
    return markdown;
  }

  function askFollowUp() {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    const history: Turn[] = [...historyRef.current, { role: "user", content: text }];
    historyRef.current = history;
    void send(history, [...shown, { role: "user", content: text }]);
  }

  const answered = shown.length > 0;

  return (
    <div className={className}>
      <div className="flex flex-wrap items-center gap-2">
        {!fullOnly ? (
          <button
            type="button"
            onClick={explain}
            disabled={busy || limitReached}
            title={limitReached ? "ИИ по этому вопросу уже отвечал три раза — лимит исчерпан" : undefined}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--primary)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:bg-[var(--primary-soft)] disabled:opacity-50"
          >
            {busy && !answered ? <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> : <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />}
            {limitReached
              ? `Лимит исчерпан (${quota!.used} из ${quota!.limit})`
              : clarify ? "Не понял вопрос — спросить ИИ" : review ? "Разобрать · ИИ" : "Объяснить · ИИ"}
          </button>
        ) : null}
        {/* У-797: остаток обращений виден до клика — студент знает, сколько
            подсказок по этому вопросу у него осталось. */}
        {!fullOnly && quota && !limitReached ? (
          <span className="text-[11px] font-semibold text-[var(--muted)]">
            осталось {quota.remaining} из {quota.limit}
          </span>
        ) : null}

        {/* Полный разбор — для любого вопроса банка, в том числе когда ответ
            верный или ключа нет. До ответа его не показываем: он раскрывает
            решение целиком и обесценил бы прохождение теста. В режиме
            лестницы эту кнопку заменяют шаги `HintLadder`. */}
        {!clarify && !ladder ? (
          <button
            type="button"
            onClick={() => { void explainFull(); }}
            disabled={fullBusy}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
          >
            {fullBusy ? <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" /> : <BookOpen aria-hidden="true" className="h-3.5 w-3.5" />}
            Полный разбор
          </button>
        ) : null}
      </div>

      {error ? <p className="mt-2 text-xs text-[var(--status-critical-fg)]">{error}</p> : null}

      {answered ? (
        <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 text-sm leading-relaxed">
          <ArbiterNote
            arbiter={arbiter}
            firstAnswer={shown.find((turn) => turn.role === "assistant")?.content || ""}
            options={options}
          />

          {shown.map((turn, index) => (
            turn.role === "user" ? (
              <p key={`u-${index}`} className="mt-3 border-t border-dashed border-[var(--border)] pt-2 text-xs font-semibold text-[var(--muted)]">
                Ваш вопрос: {turn.content}
              </p>
            ) : (
              <div key={`a-${index}`}>
                {index === 0 && sharedText ? (
                  <p className="mb-1 text-xs font-semibold text-[var(--muted)]">
                    Общий разбор вопроса — этот текст уже готовили для других студентов.
                  </p>
                ) : null}
                <AnswerMarkdown
                  content={index === 0 ? stripInlineSourceList(turn.content) : turn.content}
                />
              </div>
            )
          ))}

          {images.length ? (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {images.map((image) => {
                const url = imageUrls[image.card_id];
                return (
                  <figure key={image.card_id} className="overflow-hidden rounded-xl border border-[var(--border)]">
                    {url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={url} alt={image.title} loading="lazy" decoding="async" className="max-h-56 w-full bg-slate-50 object-contain" />
                    ) : null}
                    <figcaption className="px-2 py-1 text-[11px] text-[var(--muted)]">
                      {image.kind === "electronogram" ? "Электронограмма" : "Микропрепарат"} · {image.title}
                    </figcaption>
                  </figure>
                );
              })}
            </div>
          ) : null}

          <AnswerSources sources={sources} />

          {busy ? (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--muted)]">
              <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" /> ИИ отвечает…
            </p>
          ) : null}

          <form
            onSubmit={(event) => { event.preventDefault(); askFollowUp(); }}
            className="mt-2 flex items-center gap-1.5"
          >
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              disabled={limitReached}
              placeholder={limitReached ? "Лимит обращений по вопросу исчерпан" : "Спросить по разбору…"}
              aria-label="Уточняющий вопрос по разбору"
              className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs outline-none focus:border-[var(--primary)] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={busy || limitReached || !draft.trim()}
              aria-label="Спросить"
              className="rounded-full border border-[var(--primary)]/40 p-1.5 text-[var(--primary)] transition hover:bg-[var(--primary-soft)] disabled:opacity-40"
            >
              <Send aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      ) : null}

      {ladder && !clarify ? (
        <div className="mt-2">
          <HintLadder
            content={full}
            hintsUsed={hintsUsed}
            onHintUsed={onHintUsed}
            onLoad={explainFull}
            busy={fullBusy}
            error={fullError}
            renderContent={(text) => <BreakdownBody content={text} />}
          />
        </div>
      ) : null}

      {!ladder && (full || fullBusy || fullError) ? (
        <section
          aria-label="Полный разбор"
          className="mt-2 rounded-xl border border-[var(--primary)]/30 bg-[var(--background)] px-3 py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">Полный разбор</div>
            <button
              type="button"
              onClick={() => setFullOpen((value) => !value)}
              aria-expanded={fullOpen}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted)] transition hover:text-[var(--foreground)]"
            >
              {fullOpen ? <ChevronUp aria-hidden="true" className="h-3 w-3" /> : <ChevronDown aria-hidden="true" className="h-3 w-3" />}
              {fullOpen ? "Свернуть" : "Развернуть"}
            </button>
          </div>

          {fullOpen ? (
            <div className="mt-2">
              {fullError ? <p className="text-xs text-[var(--status-critical-fg)]">{fullError}</p> : null}
              {fullBusy && !full ? (
                <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                  <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" /> ИИ собирает разбор по разделам…
                </p>
              ) : null}
              {full && keyDisputed && contradictsKeyDispute(full) ? (
                <div
                  role="status"
                  className="mb-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--status-warn-fg)]"
                >
                  Разбор ниже расходится с перепроверкой: одна модель считает ключ ошибочным, другая — верным.
                  Доверяйте методичке; спорный вопрос отмечен для проверки — нажмите «Сообщить об ошибке», если ключ действительно неверен.
                </div>
              ) : null}
              {full ? <BreakdownBody content={full} /> : null}
              <AnswerSources sources={fullSources} />
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
