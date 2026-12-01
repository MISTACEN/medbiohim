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
import { getTrainerImageUrl } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { getAccountSettings } from "@/lib/settings-api";
import { AnswerSources } from "@/components/ai/AnswerSources";
import { stripInlineSourceList } from "@/components/tutor/model";
import { arbiterLine } from "@/components/tests/arbiter-line";
import { BreakdownBody } from "@/components/tests/FullBreakdown";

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

/** Режим разбора: обычная подсказка или полный разбор варианта контрольной. */
export type ExplainMode = "full";

/** Тип задания: от него зависит раздел «Почему не другие варианты». */
export type QuestionKind = "closed" | "images" | "matching" | "ordering" | "open";

/**
 * Тип задания по тексту вопроса. Ключ теста в базе не размечен типом, поэтому
 * смотрим формулировку: «установите соответствие», «расположите», «варианты —
 * рисунки». Ошибка в определении не ломает разбор — меняется только правило
 * для одного раздела, но таблица вместо абзаца появляется там, где нужна.
 */
export function detectQuestionKind(
  question: string,
  options?: string[],
  optionsAreImages?: boolean,
): QuestionKind {
  const q = String(question || "").toLowerCase();
  // `\w` в JS — только латиница, поэтому кириллические окончания берём классом
  // [а-яё]: иначе «установите соответствие» не распознавалось как соответствие.
  if (/установи[а-яё]*\s+соответств|в\s+соответствие|соответствие\s+между/.test(q)) return "matching";
  if (/располож[а-яё]*|упорядоч[а-яё]*|в\s+порядке\s+(увеличени|убывани|возрастани)|ряд\s+(увеличени|убывани)/.test(q)) {
    return "ordering";
  }
  if (optionsAreImages || (/варианты/.test(q) && /рисун/.test(q))) return "images";
  if (options?.length) return "closed";
  return "open";
}

/** Ключи чипов эффектов — ровно те, что есть в `src/lib/chemistry/effects.ts`. */
const EFFECT_KEYS =
  "no2, so3h, cn, cho, cooh, coor, conh2, ccl3, cf3, nh3plus, nr3plus, no, f, cl, br, i, "
  + "oh, or, nh2, nr2, nhcor, ocor, o-minus, sr, ch3, ethyl, isopropyl, tbu, carbonyl, phenyl";

/**
 * Режим «Полный разбор»: не подсказка, а разбор варианта контрольной — что
 * требует задание, какие правила нужны, пошаговое решение, почему остальные
 * варианты не подходят, типичная ошибка, самопроверка и источник.
 *
 * Структура жёсткая: рендерер (`FullBreakdown`) и студент одинаково
 * рассчитывают на эти семь заголовков, поэтому названия разделов — часть
 * контракта, а не пожелание.
 */
export function buildFullPrompt({
  question, chosen, correct, subjectName, options, optionsAreImages,
}: {
  question: string;
  chosen?: string;
  correct?: string;
  subjectName?: string | null;
  options?: string[];
  optionsAreImages?: boolean;
}) {
  const context = subjectName ? ` по предмету «${subjectName}»` : "";
  const kind = detectQuestionKind(question, options, optionsAreImages);
  // Задания на соответствие и упорядочивание разваливаются в абзаце: студент
  // не видит, какая пара где. Поэтому для них — таблица и одна строка с рядом.
  const alternativesRule =
    kind === "matching"
      ? "Таблица `левый → правый`: по строке на каждый левый пункт, с признаком, по которому выбрано соответствие. После таблицы — одна строка с итоговым рядом: «А-2, Б-3, В-1»."
      : kind === "ordering"
        ? "Таблица `позиция → вещество → почему`: по строке на каждое вещество в порядке ответа. После таблицы — одна строка с итоговым рядом: «1 → …, 2 → …, 3 → …»."
        : kind === "images"
          ? "Таблица `номер рисунка → что на нём видно → подходит/не подходит`: разбери все номера по признакам (аксиальные и экваториальные связи, 1,3-диаксиальные взаимодействия, торсионное и угловое напряжение, устойчивость конформера) и отдельно скажи, каким признакам должен отвечать номер из ключа."
          : kind === "open"
            ? "Разбери, какие близкие к верному ответы не засчитываются и почему: что забыли бы в неполном ответе, какая формулировка была бы химически неверной."
            : "Таблица `вариант → почему не подходит`: по строке на каждый неверный вариант. Причина должна быть химической («ориентирует в орто/пара, а в задании мета»), а не «не подходит по смыслу».";

  return [
    `Сделай полный разбор тестового вопроса${context} — такой же подробный, как разбор варианта контрольной: от «что требуется» до источника, с правилами, шагами решения и самопроверкой.`,
    `Вопрос: ${question}`,
    optionsAreImages
      ? "Варианты 1–5 — рисунки. Ты их не видишь: не делай вид, что видишь, и не описывай конкретный рисунок. Разбирай признаки, по которым выбирается нужный."
      : options?.length
        ? `Варианты:\n${options.map((option, index) => `${index + 1}. ${option.trim() || "рисунок"}`).join("\n")}`
        : "",
    chosen ? `Мой ответ: ${chosen}` : "",
    correct ? `Ответ в ключе: ${correct}` : "",
    "Разбор — для студента, который хочет понять тему, а не угадать букву. Полнота важнее краткости: 400–800 слов, без повтора вопроса и без воды.",
    "Если ключ или мой ответ расходятся с химией — скажи это прямо одной строкой в разделе «Решение по шагам», но не подгоняй разбор под ключ.",
    "Структура ответа обязательна — ровно эти семь разделов, заголовками `##`, в этом порядке и с этими названиями:",
    "## Что требует задание",
    "Своими словами: что дано → что нужно найти → в какой форме записать ответ (номер варианта, ряд «А-2, Б-3», формула, число). Скажи, сколько пунктов в ответе и что считается полным ответом.",
    "## Что нужно знать",
    "3–6 правил и определений, на которых держится решение. По одному пункту на правило: название, определение в одну строку, формула или признак. Не пересказывай учебник — только то, что нужно ниже.",
    "## Решение по шагам",
    "Нумерованные шаги: что делаем и почему именно так. На каждом шаге — формула, структурная схема или расчёт.",
    "Если задача на перебор (изомеры, конформеры, варианты) — сначала посчитай, сколько всего должно быть (DBE = (2C + 2 + N − H − X)/2, 2ⁿ для n стереоцентров), потом перечисляй и в конце сверь число: перебор с проверкой полноты, а не «и так далее».",
    "Если нужен механизм — по стадиям: атака → интермедиат → перегруппировка → отщепление, с зарядами и резонансными структурами.",
    "Если сравниваешь два вещества (устойчивость, кислотность, скорость) — дай таблицу сравнения по признакам, а не абзац.",
    "## Почему не другие варианты",
    alternativesRule,
    "## Типичная ошибка",
    "Одна конкретная ошибка, которую в этом задании делают чаще всего, и как её не допустить: что путают, на что смотреть, как проверить себя за десять секунд.",
    "## Проверь себя",
    "2–3 вопроса себе с коротким ответом в скобках; последний — «что изменится, если …» (заместитель, растворитель, температура, положение связи).",
    "## Источник",
    "Учебник и глава, например «Травень, т. 1, гл. 5». Том и главу указывай, только если знаешь; номер страницы не выдумывай никогда. Если главу не помнишь — назови тему курса и раздел лекции.",
    "Формулы — только юникодом с подстрочными и надстрочными знаками: C₂H₅OH, H₃O⁺, CH₃–CH₂–OH, sp², π, σ, ⇌, →. Никакого LaTeX: ни $…$, ни \\[…\\], ни \\text{}, ни \\rightleftharpoons.",
    "Структурные формулы — чипами `[chem:SMILES|Название]`, не больше трёх на разбор, каждый чип отдельной строкой. `[smiles:SMILES|Название]` — только если уверен в SMILES: неверная формула хуже, чем её отсутствие.",
    `Электронные эффекты — токенами {{eff:key}}, тогда на сайте появляется чип с расшифровкой. Разрешённые ключи: ${EFFECT_KEYS}. Не заменяй чип словами «−M-эффект», но рядом объясняй словами, что эффект делает с плотностью.`,
    "Сопряжение различай строго: π,π — две π-связи через одну σ-связь; p,π — неподелённая пара O/N/S рядом с π-связью. Для −M-заместителей (NO₂, C≡N, CHO, COOH) акцепторность создаёт поляризованная π-связь и низкая π*, а не неподелённая пара.",
    "Таблицы — markdown-ом (`| … | … |`), не списком через дефис; 2–4 колонки, чтобы читалось на телефоне.",
    "Не выдумывай номера страниц, ISBN, годы издания и названия глав, которых не знаешь.",
  ].filter(Boolean).join("\n");
}

/** Сообщение для модели: вопрос, оба ответа и требование проверить ключ. */
export function buildExplainPrompt({
  question, chosen, correct, subjectName, review, clarify, options, optionsAreImages, referenceKind, mode,
}: {
  question: string;
  chosen?: string;
  correct?: string;
  subjectName?: string | null;
  review: boolean;
  clarify?: boolean;
  options?: string[];
  optionsAreImages?: boolean;
  referenceKind?: "option" | "text";
  /** `full` — разбор как у варианта контрольной: 7 разделов, правила, шаги, источник. */
  mode?: ExplainMode;
}) {
  const context = subjectName ? ` по предмету «${subjectName}»` : "";
  const common = [
    "Проверь себя перед ответом: факты верны по сути, противоречий внутри разбора нет.",
    "Оформи markdown-ом: прямая мысль, затем пункты механизма, в конце одна мнемоника.",
    "Ставь сноску [N] после утверждений из фрагментов.",
    "Если разбор про конкретные вещества и ты уверен в точном строении, добавь в конце до двух строк [smiles:SMILES|Название] — по ним рисуется структурная формула.",
    "Не добавляй SMILES, если не уверен, что он соответствует веществу: неверная формула хуже, чем её отсутствие. Стереохимию указывай только когда она есть в вопросе.",
    "Сопряжение различай строго: π,π — две π-связи через одну σ-связь; p,π — неподелённая пара O/N/S рядом с π-связью. Не называй π,π-сопряжение p,π и наоборот.",
    "−M-эффект (–C≡N, –NO₂, –CHO, –COOH, –COOR) объясняй поляризацией π-связи и низкой π*-орбиталью: π-плотность смещена к N/O, разрыхляющая π*-орбиталь заместителя лежит низко, поэтому кольцо отдаёт π-плотность, а в резонансных структурах положительный заряд оказывается в кольце (Ar⁺=C=N⁻, Ar⁺=N(=O)O⁻). С кольцом это π,π-сопряжение, а не p,π.",
    "Не пиши, что электронную плотность от кольца «принимает неподелённая пара» заместителя –C≡N, –NO₂ или –C=O: у –C≡N пара азота лежит в sp-орбитали вдоль оси σ-связи C–N и в π-систему не входит, у –NO₂ и –C=O неподелённые пары кислорода — в sp²-орбиталях в плоскости связи; акцепторность создаёт поляризованная π-связь и низколежащая π*, а не пара.",
    "+M-эффект (Cl, OH, OR, NH₂, NR₂) — наоборот: неподелённая пара гетероатома стоит в p-орбитали параллельно π-системе кольца и отдаётся в него; здесь формулировка про пару верна.",
    "Если карбонильное соединение может существовать в енольной форме, скажи об этом отдельной строкой: в кето-форме сопряжения может не быть, в енольной — есть.",
    "Название вещества должно соответствовать его формуле: CH₃OCH₂–CH₂OH — это 2-метоксиэтанол, а не «эфир + спирт».",
    "Если задание на соответствие («установите соответствие»), дай ответ таблицей: буква варианта → номер/тип — и одной строкой объясни признак, по которому выбрано.",
    "Не используй LaTeX: никаких $…$, \\[…\\], \\text{}, \\rightleftharpoons. Пиши Unicode-символами: ⇌, →, ⁺, ⁻, ≡, ± и обычными индексами.",
  ];
  // Полный разбор — отдельный контракт: семь разделов, правила, источник.
  // Он возвращается раньше остальных режимов: «не понял вопрос» и разбор
  // ошибки — это подсказки, а полный разбор отвечает на другой запрос.
  if (mode === "full") {
    return buildFullPrompt({ question, chosen, correct, subjectName, options, optionsAreImages });
  }
  // «Не понял вопрос» прямо во время теста: объясняем смысл и термины, но не
  // отдаём готовый вариант — иначе прохождение теста теряет смысл.
  if (clarify) {
    return [
      `Помоги разобраться с тестовым вопросом${context}: я ещё не отвечал и не хочу видеть готовый ответ.`,
      `Вопрос: ${question}`,
      options?.length
        ? `Варианты:\n${options
            .map((option, index) => `${index + 1}. ${option.trim() || (optionsAreImages ? "рисунок" : "—")}`)
            .join("\n")}`
        : "",
      "Объясни простыми словами, что именно спрашивают, и что значит каждый термин и каждый вариант.",
      "Не называй правильный вариант и не подсказывай, какой выбрать — я решу сам.",
      ...common,
    ].filter(Boolean).join("\n");
  }
  if (review) {
    return [
      `Разбери тестовый вопрос${context}: к нему нет ключа в источнике.`,
      `Вопрос: ${question}`,
      chosen ? `Мой выбор: ${chosen}` : "",
      "Скажи, какой вариант верен и почему, и что именно проверяет вопрос.",
      "Если мой выбор защитим по существу — скажи это прямо, а не подгоняй разбор под воображаемый ключ.",
      ...common,
    ].filter(Boolean).join("\n");
  }
  const visualLines: string[] = [];
  if (optionsAreImages) {
    visualLines.push(
      "Варианты ответа — рисунки (номера по порядку). Ты их не видишь и не должен делать вид, что видишь.",
      "Объясни, что именно сравнивать на таких рисунках: аксиальные и экваториальные связи, 1,3-диаксиальные взаимодействия, торсионное и угловое напряжение, устойчивость конформера.",
      "Затем скажи, каким признакам должен отвечать рисунок под номером из ключа, чтобы студент нашёл его сам.",
    );
  } else if (options?.length) {
    visualLines.push(
      `Варианты:\n${options.map((option, index) => `${index + 1}. ${option.trim() || "рисунок"}`).join("\n")}`,
    );
  }
  if (referenceKind === "option" && correct && !optionsAreImages) {
    visualLines.push(`В ключе указан номер варианта: ${correct}.`);
  }

  return [
    `Разбери мою ошибку в тесте${context}.`,
    ...visualLines,
    "Структура ответа обязательна: 1) «**Что требует вопрос**» — своими словами, что надо найти; 2) «**Что смотреть**» — признаки, по которым это определяется; 3) «**Почему ответ из ключа**» — разбор; 4) «**Как проверить себя**» — короткий способ самопроверки.",
    `Вопрос: ${question}`,
    chosen ? `Мой ответ: ${chosen}` : "",
    correct ? `Ответ в ключе: ${correct}` : "",
    "Сначала сам проверь и мой ответ, и ключ — по факту, а не по формулировке.",
    "Начни ответ ровно с одного вердикта: «**Ключ верен.**», «**В ключе ошибка: ваш ответ вернее.**» "
      + "или «**Оба ответа неверны: правильный — …**» — и только потом разбор.",
    "Не защищай мой ответ: если он неверен, скажи это прямо, даже когда ключ тоже неверен."
      + " «Ваш ответ вернее» — только если мой вариант действительно правильный по механизму.",
    "Если верный вариант оказался третьим (не в ключе и не мой), вердикт — «**Оба ответа неверны: правильный — …**»."
      + " Пример: ключ «не изменяется», я ответил «увеличивается», а верно «уменьшается» →"
      + " «Оба ответа неверны: правильный — уменьшается», а не «мой ответ вернее».",
    "Если ключ прав — покажи, где именно ошибка в моём ответе.",
    ...common,
  ].filter(Boolean).join("\n");
}

type Turn = { role: "user" | "assistant"; content: string };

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

  return (
    <div
      className={
        "mb-2 rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug "
        + (disagree
          ? "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
          : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)]")
      }
    >
      {text}
      {disagree ? " · разбор выше написан иначе — доверяйте перепроверке" : ""}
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
      void aiCheckAnswer({ question, key: correct, chosen, options })
        .then((response) => { if (response.ok) setArbiter(response.data); })
        .catch(() => undefined);
    }
    void send(history, []);
  }

  /**
   * Полный разбор: тот же вопрос, но промпт требует семь разделов — правила,
   * шаги, «почему не другие варианты», типичную ошибку, самопроверку и
   * источник. Панель сворачиваемая и живёт ниже вопроса, задание не перекрывает.
   */
  async function explainFull() {
    if (fullBusy) return;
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
        setFull(cached.data.markdown);
        setFullBusy(false);
        return;
      }
      const created = await aiBreakdownCreate(questionId).catch(() => null);
      if (created?.ok && created.data.markdown.trim()) {
        setFull(created.data.markdown);
        setFullBusy(false);
        return;
      }
    }
    const prompt = buildExplainPrompt({
      question, chosen, correct, subjectName, review, options, optionsAreImages, referenceKind, mode: "full",
    });
    const response = await aiChat([{ role: "user", content: prompt }], provider, {
      mode: "precise",
      subjectSlug: subjectSlug || undefined,
    });
    setFullBusy(false);
    if (!response.ok) {
      setFullError(describeApiError(response.error));
      return;
    }
    setFull(stripInlineSourceList(response.data.message.content));
    setFullSources(response.data.sources ?? null);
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
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:bg-[var(--primary-soft)] disabled:opacity-50"
          >
            {busy && !answered ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {clarify ? "Не понял вопрос — спросить ИИ" : review ? "Разобрать · ИИ" : "Объяснить · ИИ"}
          </button>
        ) : null}
        {/* Полный разбор — для любого вопроса банка, в том числе когда ответ
            верный или ключа нет. До ответа его не показываем: он раскрывает
            решение целиком и обесценил бы прохождение теста. */}
        {!clarify ? (
          <button
            type="button"
            onClick={() => { void explainFull(); }}
            disabled={fullBusy}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs font-semibold text-[var(--foreground)] transition hover:border-[var(--primary)] hover:text-[var(--primary)] disabled:opacity-50"
          >
            {fullBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BookOpen className="h-3.5 w-3.5" />}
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
              <AnswerMarkdown
                key={`a-${index}`}
                content={index === 0 ? stripInlineSourceList(turn.content) : turn.content}
              />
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
              <Loader2 className="h-3 w-3 animate-spin" /> ИИ отвечает…
            </p>
          ) : null}

          <form
            onSubmit={(event) => { event.preventDefault(); askFollowUp(); }}
            className="mt-2 flex items-center gap-1.5"
          >
            <input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Спросить по разбору…"
              aria-label="Уточняющий вопрос по разбору"
              className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-3 py-1.5 text-xs outline-none focus:border-[var(--primary)]"
            />
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label="Спросить"
              className="rounded-full border border-[var(--primary)]/40 p-1.5 text-[var(--primary)] transition hover:bg-[var(--primary-soft)] disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      ) : null}

      {full || fullBusy || fullError ? (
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
              {fullOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
              {fullOpen ? "Свернуть" : "Развернуть"}
            </button>
          </div>

          {fullOpen ? (
            <div className="mt-2">
              {fullError ? <p className="text-xs text-[var(--status-critical-fg)]">{fullError}</p> : null}
              {fullBusy && !full ? (
                <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
                  <Loader2 className="h-3 w-3 animate-spin" /> ИИ собирает разбор по разделам…
                </p>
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
