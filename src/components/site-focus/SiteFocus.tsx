"use client";

/**
 * Фокус сайта для голосового экзаменатора.
 *
 * Студент отвечает в звонке не «вообще», а по конкретному месту: предмет,
 * раздел коллоквиума или банк теста, текущий вопрос. Страница (коллоквиум,
 * раннер теста) публикует это место, звонок его читает — экзаменатор начинает
 * с текущего вопроса, а не с первого.
 *
 * Место живёт в трёх местах и всегда согласовано:
 * 1. контекст `SiteFocusProvider` — для компонентов внутри дерева (звонок);
 * 2. URL (`?subject=…&kind=…&section=…&q=…`) — ссылка «позвонить и отвечать»
 *    восстанавливает место после перезагрузки и шаринга;
 * 3. sessionStorage — список вопросов банка, который страница уже загрузила
 *    (тест нельзя восстановить из URL: банк приходит с сервера по попытке).
 *
 * Хуки терпимы к отсутствию провайдера: страница коллоквиума может стоять вне
 * него, и публикация тогда просто уходит в URL/хранилище.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

export type SiteFocusKind = "colloquium" | "test";

/** Где студент находится. `kind: null` — место известно, режим ещё нет. */
export type SiteFocus = {
  subjectSlug: string;
  sectionId?: string;
  /** id вопроса в источнике: номер коллоквиума или номер вопроса банка. */
  questionId?: string;
  /** Индекс в полном списке, 0-based: «вопрос 3» = 2. */
  questionIndex?: number;
  total?: number;
  kind: SiteFocusKind | null;
};

/** Вопрос в том виде, в каком его читает экзаменатор. */
export type SiteFocusQuestion = {
  id: string;
  text: string;
  /** Эталон: ответ коллоквиума или разбор тестового вопроса. */
  answer?: string;
};

export type SiteFocusStatus = "idle" | "loading" | "ready" | "missing";

export type SiteFocusState = {
  focus: SiteFocus | null;
  questions: SiteFocusQuestion[] | null;
  status: SiteFocusStatus;
  /** Звонок открыт по ссылке «Отвечать голосом» (`?oral=1`). */
  callRequested: boolean;
  setFocus: (focus: SiteFocus | null, questions?: SiteFocusQuestion[]) => void;
  clearFocus: () => void;
  closeCall: () => void;
};

const NOOP_CONTEXT: SiteFocusState = {
  focus: null,
  questions: null,
  status: "idle",
  callRequested: false,
  setFocus: () => {},
  clearFocus: () => {},
  closeCall: () => {},
};

const SiteFocusContext = createContext<SiteFocusState>(NOOP_CONTEXT);

/** Параметры URL, которыми место зеркалится наружу. */
const PARAM = {
  oral: "oral",
  subject: "subject",
  kind: "kind",
  section: "section",
  question: "q",
  index: "i",
  total: "total",
} as const;

const STORAGE_KEY = "medbiohim.site-focus.v1";
/** Один вопрос банка не должен раздувать sessionStorage до отказа записи. */
const MAX_QUESTION_CHARS = 6000;

function positiveInt(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function normalizeKind(value: string | null): SiteFocusKind | null {
  return value === "colloquium" || value === "test" ? value : null;
}

function focusFromParams(params: URLSearchParams): SiteFocus | null {
  const subjectSlug = (params.get(PARAM.subject) ?? "").trim();
  const kind = normalizeKind(params.get(PARAM.kind));
  if (!subjectSlug || !kind) return null;
  const sectionId = (params.get(PARAM.section) ?? "").trim() || undefined;
  const questionId = (params.get(PARAM.question) ?? "").trim() || undefined;
  return {
    subjectSlug,
    sectionId,
    questionId,
    questionIndex: positiveInt(params.get(PARAM.index)),
    total: positiveInt(params.get(PARAM.total)),
    kind,
  };
}

/** Разбор строки запроса: `?subject=…&kind=…&section=…&q=…`. */
export function parseSiteFocus(search: string): SiteFocus | null {
  const raw = search.startsWith("?") ? search.slice(1) : search;
  return focusFromParams(new URLSearchParams(raw));
}

/** Ссылка «позвонить и отвечать» с местом в параметрах. */
export function siteFocusHref(focus: SiteFocus): string {
  const params = new URLSearchParams();
  params.set("tab", "tutor");
  params.set(PARAM.oral, "1");
  params.set(PARAM.subject, focus.subjectSlug);
  if (focus.kind) params.set(PARAM.kind, focus.kind);
  if (focus.sectionId) params.set(PARAM.section, focus.sectionId);
  if (focus.questionId) params.set(PARAM.question, focus.questionId);
  if (focus.questionIndex !== undefined) params.set(PARAM.index, String(focus.questionIndex));
  if (focus.total !== undefined) params.set(PARAM.total, String(focus.total));
  return `/tools?${params.toString()}`;
}

/**
 * Ключ банка, а не вопроса: в звонке студент переходит к следующему вопросу,
 * и список не должен при этом пропадать. Один банк — kind + предмет + раздел.
 */
export function siteFocusKey(focus: SiteFocus): string {
  return [focus.kind ?? "", focus.subjectSlug, focus.sectionId ?? ""].join("|");
}

function clampQuestion(question: SiteFocusQuestion): SiteFocusQuestion {
  const text = typeof question.text === "string" ? question.text : "";
  const answer = typeof question.answer === "string" ? question.answer : "";
  return {
    id: String(question.id),
    text: text.slice(0, MAX_QUESTION_CHARS),
    ...(answer ? { answer: answer.slice(0, MAX_QUESTION_CHARS) } : {}),
  };
}

export function normalizeSiteFocusQuestions(questions: readonly SiteFocusQuestion[]): SiteFocusQuestion[] {
  return questions.map(clampQuestion);
}

/** Запомнить список вопросов для звонка: тестовый банк из URL не восстановить. */
export function storeSiteFocusQuestions(focus: SiteFocus, questions: readonly SiteFocusQuestion[]): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ key: siteFocusKey(focus), questions: normalizeSiteFocusQuestions(questions) }),
    );
  } catch {
    /* приватный режим или переполнение — звонок покажет честную плашку */
  }
}

export function readSiteFocusQuestions(focus: SiteFocus): SiteFocusQuestion[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { key?: unknown; questions?: unknown };
    if (parsed.key !== siteFocusKey(focus) || !Array.isArray(parsed.questions)) return null;
    const questions = parsed.questions.filter((item): item is SiteFocusQuestion => {
      if (!item || typeof item !== "object") return false;
      const candidate = item as Partial<SiteFocusQuestion>;
      return typeof candidate.id === "string" && typeof candidate.text === "string";
    });
    return questions.length ? questions.map(clampQuestion) : null;
  } catch {
    return null;
  }
}

/** Вопросы коллоквиума раздела: id, текст и эталон из публичного реестра. */
export async function loadColloquiumQuestions(
  subjectSlug: string,
  sectionId?: string,
): Promise<SiteFocusQuestion[]> {
  const { getColloquiums } = await import("@/components/physiology/colloquium/registry");
  const section = getColloquiums(subjectSlug).find((item) => item.id === sectionId);
  if (!section) return [];
  return section.questions.map((item) => ({
    id: String(item.id),
    text: item.question || item.title,
    answer: item.answer || undefined,
  }));
}

/**
 * Форма вопроса для движка экзаменатора (`call/oral/types.ts` → `OralQuestion`):
 * там эталон называется `reference`. Импортировать чужой тип не нужно — важен
 * только набор полей.
 */
export function toOralQuestions(
  questions: readonly SiteFocusQuestion[] | null,
): Array<{ id: string; text: string; reference: string }> {
  return (questions ?? []).map((question) => ({
    id: question.id,
    text: question.text,
    reference: question.answer ?? "",
  }));
}

type FocusState = {
  focus: SiteFocus | null;
  questions: SiteFocusQuestion[] | null;
  status: SiteFocusStatus;
  callRequested: boolean;
};

const EMPTY_STATE: FocusState = { focus: null, questions: null, status: "idle", callRequested: false };

function readStateFromWindow(): FocusState {
  if (typeof window === "undefined") return EMPTY_STATE;
  const params = new URLSearchParams(window.location.search);
  const focus = focusFromParams(params);
  const callRequested = params.get(PARAM.oral) === "1";
  if (!focus) return { focus: null, questions: null, status: "idle", callRequested };
  const stored = readSiteFocusQuestions(focus);
  return {
    focus,
    questions: stored,
    status: stored ? "ready" : "loading",
    callRequested,
  };
}

function writeFocusToUrl(focus: SiteFocus | null, callRequested: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    for (const name of Object.values(PARAM)) url.searchParams.delete(name);
    if (focus) {
      url.searchParams.set(PARAM.subject, focus.subjectSlug);
      if (focus.kind) url.searchParams.set(PARAM.kind, focus.kind);
      if (focus.sectionId) url.searchParams.set(PARAM.section, focus.sectionId);
      if (focus.questionId) url.searchParams.set(PARAM.question, focus.questionId);
      if (focus.questionIndex !== undefined) url.searchParams.set(PARAM.index, String(focus.questionIndex));
      if (focus.total !== undefined) url.searchParams.set(PARAM.total, String(focus.total));
      if (callRequested) url.searchParams.set(PARAM.oral, "1");
    }
    window.history.replaceState(null, "", url.toString());
  } catch {
    /* history может быть недоступен в песочнице — фокус всё равно в контексте */
  }
}

export function SiteFocusProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<FocusState>(EMPTY_STATE);
  // До гидратации окно не читаем: SSR и первый клиентский рендер совпадают.
  const hydrated = useRef(false);

  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    setState(readStateFromWindow());
  }, []);

  const setFocus = useCallback((focus: SiteFocus | null, questions?: SiteFocusQuestion[]) => {
    if (focus && questions?.length) storeSiteFocusQuestions(focus, questions);
    setState((current) => {
      const samePlace = Boolean(focus && current.focus && siteFocusKey(current.focus) === siteFocusKey(focus));
      const nextQuestions = focus
        ? questions?.length
          ? normalizeSiteFocusQuestions(questions)
          : samePlace
            ? current.questions
            : readSiteFocusQuestions(focus)
        : null;
      writeFocusToUrl(focus, current.callRequested);
      return {
        focus,
        questions: nextQuestions,
        status: !focus ? "idle" : nextQuestions?.length ? "ready" : "loading",
        callRequested: current.callRequested,
      };
    });
  }, []);

  const clearFocus = useCallback(() => {
    setState((current) => {
      writeFocusToUrl(null, current.callRequested);
      return { ...current, focus: null, questions: null, status: "idle" };
    });
  }, []);

  const closeCall = useCallback(() => {
    setState((current) => {
      writeFocusToUrl(current.focus, false);
      return { ...current, callRequested: false };
    });
  }, []);

  // Коллоквиум восстанавливается из публичного реестра: ссылку можно открыть
  // на другом устройстве, где sessionStorage пуст.
  const focusKey = state.focus ? siteFocusKey(state.focus) : "";
  useEffect(() => {
    const focus = state.focus;
    if (!focus || focus.kind !== "colloquium" || !focus.sectionId) return;
    if (state.questions?.length) return;
    let alive = true;
    void loadColloquiumQuestions(focus.subjectSlug, focus.sectionId).then((questions) => {
      if (!alive) return;
      setState((current) => {
        if (!current.focus || siteFocusKey(current.focus) !== focusKey) return current;
        if (!questions.length) return { ...current, status: "missing" };
        storeSiteFocusQuestions(focus, questions);
        return { ...current, questions, status: "ready" };
      });
    });
    return () => {
      alive = false;
    };
  }, [focusKey, state.focus, state.questions]);

  // Банк теста в URL не живёт: если страница не передала вопросы, честно
  // сообщаем, что отвечать не по чему.
  useEffect(() => {
    if (!state.focus || state.questions?.length) return;
    if (state.focus.kind === "colloquium" && state.focus.sectionId) return;
    setState((current) => (current.status === "loading" ? { ...current, status: "missing" } : current));
  }, [state.focus, state.questions]);

  const value = useMemo<SiteFocusState>(
    () => ({
      focus: state.focus,
      questions: state.questions,
      status: state.status,
      callRequested: state.callRequested,
      setFocus,
      clearFocus,
      closeCall,
    }),
    [state, setFocus, clearFocus, closeCall],
  );

  return <SiteFocusContext.Provider value={value}>{children}</SiteFocusContext.Provider>;
}

/** Текущее место студента. Без провайдера — `null`: звонок просто не знает места. */
export function useSiteFocus(): SiteFocus | null {
  return useContext(SiteFocusContext).focus;
}

/** Полный контекст: место, вопросы, статус загрузки и действия. */
export function useSiteFocusContext(): SiteFocusState {
  return useContext(SiteFocusContext);
}

/** Список вопросов для звонка и готовность: `ready` — можно отвечать. */
export function useSiteFocusQuestions(): { questions: SiteFocusQuestion[] | null; status: SiteFocusStatus } {
  const { questions, status } = useContext(SiteFocusContext);
  return { questions, status };
}
