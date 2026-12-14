"use client";

/**
 * Глобальный поиск: запрос, подсказки с задержкой, фильтры и результаты.
 *
 * Источник истины — URL (q, type, subject_slug), а не локальное состояние:
 * - запрос из шапки меняет только URL → эффект ниже перезапускает выдачу (B-190);
 * - поиск с полем на странице сначала пишет URL, потом идёт выдача (B-191);
 * - предмет/тип всегда в ссылке, поэтому F5 и «назад/вперёд» её восстанавливают.
 *
 * api() бросает исключение на таймауте и обрыве сети, поэтому любой запрос
 * обёрнут в try/catch: иначе loading оставался true навсегда и контейнера
 * результатов в DOM не появлялось вовсе (B-142).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { globalSearch, suggestSearch, type SearchHit, type SearchSuggestion } from "@/lib/features-api";
import { listSubjectsCatalog } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { normalizeLibraryText } from "@/lib/library";
import {
  DEFAULT_EXAMPLES,
  TYPE_ALIASES,
  parsePartial,
  librarySuggestions,
  loadLectureIndex,
  searchLectures,
  withLibrary,
  type LectureSearchItem,
} from "@/components/search/model";

/** URL выдачи: ссылку можно переслать и обновить страницу (B-190/B-191). */
export function buildSearchUrl(query: string, type?: string, subjectSlug?: string): string {
  const params = new URLSearchParams();
  const qq = query.trim();
  if (qq) params.set("q", qq);
  if (type) params.set("type", type);
  if (subjectSlug) params.set("subject_slug", subjectSlug);
  const qs = params.toString();
  return qs ? "/search?" + qs : "/search";
}

export type SearchParamsState = { query: string; type: string; subject: string };

/** Одно чтение состояния страницы из URL: одна точка правды для входа и навигации. */
export function readSearchParams(
  params: { get(key: string): string | null } | null | undefined
): SearchParamsState {
  const query = (params?.get("q") || "").trim();
  const type = TYPE_ALIASES[(params?.get("type") || "").trim().toLowerCase()] || "";
  const subject = (params?.get("subject_slug") || "").trim();
  return { query, type, subject };
}

export type SearchState = ReturnType<typeof useSearchPage>;

export function useSearchPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { query: urlQuery, type: urlType, subject: urlSubject } = readSearchParams(searchParams);

  const [q, setQState] = useState(urlQuery);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SearchHit[]>([]);
  const [lectureHits, setLectureHits] = useState<LectureSearchItem[]>([]);
  const [total, setTotal] = useState(0);
  const [partial, setPartial] = useState<{ failed: string[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const [typeFilter, setTypeFilter] = useState(urlType);
  const [subjectSlug, setSubjectSlug] = useState(urlSubject);
  const [subjects, setSubjects] = useState<Array<{ name: string; slug: string }>>([]);

  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestHint, setSuggestHint] = useState("");
  const [suggestEmpty, setSuggestEmpty] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);
  const [intentHint, setIntentHint] = useState("");
  const [examples, setExamples] = useState<string[]>(DEFAULT_EXAMPLES);

  const suggestSeq = useRef(0);
  /** Запрос пришёл от пользователя, а не из URL: только тогда раскрываем подсказки. */
  const typed = useRef(false);
  /** Последний ответ API: старый (медленный) ответ не должен перебить новый (B-190). */
  const requestSeq = useRef(0);
  /** Повторный Enter по тому же URL не меняет searchParams — толкаем выдачу вручную. */
  const [refreshToken, setRefreshToken] = useState(0);

  const setQ = useCallback((value: string) => {
    typed.current = true;
    setQState(value);
  }, []);

  /** Любая навигация — только через URL: выдача и адресная строка не расходятся. */
  const navigate = useCallback(
    (nextQuery: string, nextType: string, nextSubject: string, mode: "push" | "replace") => {
      const nextUrl = buildSearchUrl(nextQuery, nextType, nextSubject);
      const currentUrl = buildSearchUrl(urlQuery, urlType, urlSubject);
      if (nextUrl === currentUrl) {
        if (nextQuery.trim()) setRefreshToken((token) => token + 1);
        return;
      }
      router[mode](nextUrl, { scroll: false });
    },
    [router, urlQuery, urlType, urlSubject]
  );

  // Поле ввода и фильтры отражают URL: так приходят переход из шапки и
  // «назад/вперёд» браузера, и два поля больше не живут в разных состояниях.
  useEffect(() => {
    typed.current = false;
    setQState(urlQuery);
    setTypeFilter(urlType);
    setSubjectSlug(urlSubject);
  }, [urlQuery, urlType, urlSubject]);

  // Выдача пересчитывается ровно при изменении URL — единственный триггер поиска.
  useEffect(() => {
    if (!urlQuery) {
      setSearched(false);
      setItems([]);
      setLectureHits([]);
      setTotal(0);
      setError(null);
      setPartial(null);
      setLoading(false);
      return;
    }

    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    let alive = true;
    setLoading(true);
    setError(null);
    setPartial(null);
    setSearched(true);
    setIntentHint("");
    setSuggestOpen(false);
    setSuggestEmpty(false);

    // Конспекты ищутся на клиенте по лёгкому индексу — независимо от API.
    void loadLectureIndex().then((index) => {
      if (!alive || seq !== requestSeq.current) return;
      setLectureHits(searchLectures(index, urlQuery));
    });

    void (async () => {
      let res: Awaited<ReturnType<typeof globalSearch>> | null = null;
      let failure = "";
      try {
        res = await globalSearch(urlQuery, {
          limit: 30,
          type: urlType || undefined,
          subject_slug: urlSubject || undefined,
        });
      } catch (caught) {
        // Таймаут/обрыв сети/отмена: без этого loading висел бы вечно (B-142).
        failure = describeApiError(caught as { code?: string; message?: string });
      }
      if (!alive || seq !== requestSeq.current) return;
      setLoading(false);

      if (!res) {
        setError(failure || "Поиск временно недоступен");
        setPartial(null);
        const fallback = withLibrary([], urlQuery, urlType, urlSubject);
        setItems(fallback);
        setTotal(fallback.length);
        return;
      }
      if (!res.ok) {
        setError(describeApiError(res.error));
        setPartial(null);
        const fallback = withLibrary([], urlQuery, urlType, urlSubject);
        setItems(fallback);
        setTotal(fallback.length);
        return;
      }
      const merged = withLibrary(res.data.items || [], urlQuery, urlType, urlSubject);
      setItems(merged);
      setTotal(Math.max(Number(res.data.total || 0), merged.length));
      setIntentHint(String(res.data.intent?.hint || ""));
      setPartial(parsePartial(res.data.partial));
      if (res.data.examples?.length) setExamples(res.data.examples);
    })();

    return () => {
      alive = false;
    };
  }, [urlQuery, urlType, urlSubject, refreshToken]);

  // Список предметов — из каталога, а не из зашитых шести названий.
  useEffect(() => {
    void listSubjectsCatalog().then((result) => {
      if (result.ok) {
        const list = (result.data as { items?: Array<{ name?: string; slug?: string }> })?.items || [];
        // Дедупликация по слагу: у предмета бывает несколько активных строк
        // (курсы/семестры), а пункты фильтра ключуются слагом.
        const seen = new Set<string>();
        setSubjects(
          list
            .map((item) => ({ name: String(item.name || ""), slug: String(item.slug || "") }))
            .filter((item) => item.name && item.slug)
            .filter((item) => (seen.has(item.slug) ? false : (seen.add(item.slug), true)))
        );
      }
    });
  }, []);

  // Подсказки с задержкой: не дёргаем API на каждую букву и игнорируем
  // устаревшие ответы, если пользователь уже напечатал другое.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setSuggestions([]);
      setSuggestOpen(false);
      setSuggestLoading(false);
      setSuggestHint("");
      setSuggestEmpty(false);
      return;
    }
    const seq = suggestSeq.current + 1;
    suggestSeq.current = seq;
    setSuggestLoading(true);
    const timer = setTimeout(async () => {
      let res: Awaited<ReturnType<typeof suggestSearch>> | null = null;
      try {
        res = await suggestSearch(term, 8);
      } catch {
        // Подсказки — необязательный слой: сбой сети не должен оставлять спиннер
        // и не должен перекрывать выдачу.
        res = null;
      }
      if (seq !== suggestSeq.current) return;
      setSuggestLoading(false);
      const local = librarySuggestions(term);
      const remote = res?.ok ? res.data.items || [] : [];
      const seen = new Set(local.map((item) => normalizeLibraryText(item.title)));
      const merged = [...local, ...remote.filter((item) => !seen.has(normalizeLibraryText(item.title)))]
        .filter((item, index, list) => list.findIndex((other) => normalizeLibraryText(other.title) === normalizeLibraryText(item.title)) === index)
        .slice(0, 8);
      setSuggestions(merged);
      setSuggestEmpty(Boolean(res?.ok) && merged.length === 0);
      // Раскрываем список только по вводу пользователя: при заходе по ссылке
      // подсказки не должны накрывать уже найденную выдачу.
      setSuggestOpen(typed.current && (merged.length > 0 || (Boolean(res?.ok) && merged.length === 0)));
      setActiveSuggestion(-1);
      if (!res?.ok) return;
      setSuggestHint(String(res.data.hint || ""));
      if (res.data.examples?.length) setExamples(res.data.examples);
    }, 220);
    return () => {
      clearTimeout(timer);
      setSuggestLoading(false);
    };
  }, [q]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (suggestOpen && activeSuggestion >= 0 && suggestions[activeSuggestion]) {
      router.push(suggestions[activeSuggestion].href);
      return;
    }
    const nextQuery = q.trim();
    if (!nextQuery) return;
    // после отправки подсказки больше не нужны: они не должны накрывать выдачу
    typed.current = false;
    setSuggestOpen(false);
    navigate(nextQuery, typeFilter, subjectSlug, "push");
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!suggestOpen && suggestions.length) setSuggestOpen(true);
      setActiveSuggestion((current) => (suggestions.length ? (current + 1) % suggestions.length : -1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestion((current) => (suggestions.length ? (current - 1 + suggestions.length) % suggestions.length : -1));
      return;
    }
    if (e.key === "Escape") {
      setSuggestOpen(false);
      setActiveSuggestion(-1);
    }
  }

  function applyExample(example: string) {
    setQ(example);
    typed.current = false;
    setTypeFilter("");
    setSubjectSlug("");
    setSuggestOpen(false);
    navigate(example, "", "", "push");
  }

  /** Фильтры — часть адреса: меняем URL, а не только внутреннее состояние. */
  function changeType(value: string) {
    setTypeFilter(value);
    navigate(q, value, subjectSlug, "replace");
  }

  function changeSubject(value: string) {
    setSubjectSlug(value);
    navigate(q, typeFilter, value, "replace");
  }

  return {
    router,
    q,
    setQ,
    loading,
    items,
    lectureHits,
    total,
    error,
    searched,
    typeFilter,
    setTypeFilter: changeType,
    subjectSlug,
    setSubjectSlug: changeSubject,
    subjects,
    suggestions,
    suggestOpen,
    setSuggestOpen,
    suggestLoading,
    suggestHint,
    suggestEmpty,
    activeSuggestion,
    setActiveSuggestion,
    intentHint,
    examples,
    partial,
    retrySearch: () => setRefreshToken((token) => token + 1),
    run: navigate,
    onSubmit,
    onKeyDown,
    applyExample,
  };
}
