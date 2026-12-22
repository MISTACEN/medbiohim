"use client";

/**
 * Поиск в шапке (B-142): под полем сразу появляется контейнер с живыми
 * подсказками, а Enter ведёт на /search, где выдачу считает useSearchPage.
 *
 * Раньше шапка только делала router.push по Enter: ни подсказок, ни контейнера
 * результатов в DOM не было, а при сбое API страница /search оставалась в
 * вечном loading. Здесь используется тот же эндпоинт подсказок, что и в
 * строке /search (`/search/suggest`), плюс локальные пособия из model.ts.
 */
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { suggestSearch, type SearchSuggestion } from "@/lib/features-api";
import { TYPE_ICON, actionCommands, findAction, intentCommand, librarySuggestions, searchMetaLabel } from "@/components/search/model";
import type { PaletteAction } from "@/components/search/model";
import { loadRecent, recordRecent, type RecentCommand } from "@/lib/search-recent";
import { useTheme } from "@/components/theme/ThemeProvider";
import { normalizeLibraryText } from "@/lib/library";

const LIST_ID = "header-search-suggestions";
const EMPTY_HINT = "поиск по препаратам, учебникам и предметам";
/** Безопасные команды: только навигация. Изменяющие действия сюда не попадают —
 *  по Тому VII они требуют плана и подтверждения, а не одной строки в палитре. */
const COMMANDS: Array<{ label: string; href: string; keys: string; hint: string }> = [
  { label: "Главная", href: "/", keys: "главная сегодня домой home", hint: "сегодняшний экран" },
  { label: "Тесты и банки", href: "/tests", keys: "тесты банк вопросы практика", hint: "каталог тестов" },
  { label: "База вопросов", href: "/tests?view=questions", keys: "вопросы практика тренировка", hint: "все вопросы с поиском" },
  { label: "Учёба", href: "/study", keys: "учеба прогресс план", hint: "прогресс и следующее занятие" },
  { label: "Расписание", href: "/schedule", keys: "расписание пары занятия", hint: "занятия недели" },
  { label: "Предметы", href: "/subjects", keys: "предметы дисциплины", hint: "каталог предметов" },
  { label: "Закладки", href: "/bookmarks", keys: "закладки избранное", hint: "сохранённое" },
  { label: "Атлас", href: "/atlas", keys: "атлас препараты микроскопия", hint: "фото препаратов" },
  { label: "Настройки", href: "/settings", keys: "настройки профиль тема", hint: "профиль и интерфейс" },
  { label: "Кабинет преподавателя", href: "/teacher", keys: "преподаватель кабинет назначения", hint: "свои тесты и назначения" },
  // Режим «сегодня» — в конце списка: первые пять команд должны остаться прежними,
  // а найти его можно словом «сегодня» или намерением (оно показывается первым).
  { label: "Сегодня", href: "/today", keys: "сегодня сейчас режим день day", hint: "один шаг на день" },
];


export function HeaderSearch() {
  const router = useRouter();
  const { toggleClassicMode } = useTheme();
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<SearchSuggestion[]>([]);
  const [empty, setEmpty] = useState(false);
  const [hint, setHint] = useState("");
  const [active, setActive] = useState(-1);
  // Панель открыта, пока поле в фокусе: команды должны быть видны до ввода.
  const [focused, setFocused] = useState(false);
  // «Недавние» команды (OS-COMMAND-CENTER, инкремент 2): id и подпись из localStorage.
  const [recent, setRecent] = useState<RecentCommand[]>([]);

  useEffect(() => {
    try {
      setRecent(loadRecent(window.localStorage));
    } catch {
      // localStorage недоступен (приватный режим/политика) — блок просто пуст
      setRecent([]);
    }
  }, []);

  // C11: Ctrl/Cmd+K — фокус в поиск из любого места платформы.
  useEffect(() => {
    function onHotkey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onHotkey);
    return () => window.removeEventListener("keydown", onHotkey);
  }, []);

  useEffect(() => {
    const term = text.trim();
    if (term.length < 2) {
      setItems([]);
      setOpen(true);
      setLoading(false);
      setEmpty(false);
      setHint("");
      setActive(-1);
      return;
    }
    // Контейнер существует с первой же буквы: это и был дефект B-142.
    setOpen(true);
    setLoading(true);
    const current = seq.current + 1;
    seq.current = current;
    const timer = setTimeout(async () => {
      let remote: SearchSuggestion[] = [];
      let remoteOk = false;
      let remoteHint = "";
      try {
        const res = await suggestSearch(term, 6);
        remoteOk = res.ok;
        if (res.ok) {
          remote = res.data.items || [];
          remoteHint = String(res.data.hint || "");
        }
      } catch {
        // подсказки — необязательный слой, ошибка не должна ломать шапку
        remoteOk = false;
      }
      if (current !== seq.current) return;
      const local = librarySuggestions(term);
      const seen = new Set(local.map((item) => normalizeLibraryText(item.title)));
      const merged = [...local, ...remote.filter((item) => !seen.has(normalizeLibraryText(item.title)))]
        .filter((item, index, list) => list.findIndex((other) => normalizeLibraryText(other.title) === normalizeLibraryText(item.title)) === index)
        .slice(0, 6);
      setLoading(false);
      setItems(merged);
      setEmpty(remoteOk && merged.length === 0);
      setHint(remoteHint);
      setActive(-1);
    }, 180);
    return () => clearTimeout(timer);
  }, [text]);

  // Панель реально в DOM только при open и (фокус или подсказки) — см. рендер ниже.
  // aria-expanded/aria-controls обязаны следовать этому же условию (axe: aria-valid-attr-value).
  const panelVisible = open && (focused || items.length > 0);

  // Команда-намерение идёт первой: «материалы гемостаз» — это действие, а не поиск.
  const intent = intentCommand(text);

  const commandRows = COMMANDS.filter((command) => {
    const term = normalizeLibraryText(text.trim());
    if (!term) return true;
    return normalizeLibraryText(command.label + " " + command.keys).includes(term);
  }).slice(0, 5);

  // Команды действий (OS-COMMAND-CENTER): переход к форме или обратимое действие.
  // Всего команд 10 — при пустом запросе показываем все (раньше их было 6 и срез
  // на 6 не скрывал ничего); при вводе срез оставляет первые 6 совпадений.
  const actionRows = actionCommands(text).slice(0, 10);

  // «Недавние» показываем только при пустом запросе и только если они есть.
  const recentRows = !text.trim() ? recent : [];

  function runAction(action: PaletteAction) {
    try {
      setRecent(recordRecent(window.localStorage, { id: action.id, label: action.label }));
    } catch {
      // не сохранилось — команда всё равно выполняется
    }
    setOpen(false);
    setFocused(false);
    if (action.href) {
      router.push(action.href);
      return;
    }
    if (action.run === "toggle-theme") toggleClassicMode();
  }

  function runRecent(entry: RecentCommand) {
    const action = findAction(entry.id);
    if (action) runAction(action);
  }

  function goAllResults() {
    const term = text.trim();
    if (!term) return;
    setOpen(false);
    router.push("/search?q=" + encodeURIComponent(term));
  }

  /** Enter открывает выбранную подсказку, а без выбора — полную выдачу /search. */
  function run() {
    const chosen = active >= 0 ? items[active] : undefined;
    if (chosen) {
      setOpen(false);
      router.push(chosen.href);
      return;
    }
    goAllResults();
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    run();
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      run();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((current) => (items.length ? (current + 1) % items.length : -1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => (items.length ? (current - 1 + items.length) % items.length : -1));
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  return (
    <form
      role="search"
      aria-label="Глобальный поиск"
      onSubmit={submit}
      className="relative hidden max-w-md flex-1 sm:block"
    >
      <Search
        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
        style={{ color: "var(--muted)" }}
      />
      <input
        ref={inputRef}
        type="search"
        value={text}
        onChange={(event) => { setText(event.target.value); setActive(-1); }}
        onKeyDown={onKeyDown}
        onFocus={() => { setFocused(true); setOpen(true); }}
        onBlur={() => { setTimeout(() => { setFocused(false); setOpen(false); }, 120); }}
        placeholder="Поиск по платформе..."
        aria-label="Поиск по платформе"
        aria-keyshortcuts="Control+K Meta+K"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={panelVisible}
        aria-controls={panelVisible ? LIST_ID : undefined}
        aria-activedescendant={active >= 0 ? LIST_ID + "-" + active : undefined}
        className="w-full rounded-full border py-2 pl-10 pr-14 text-sm outline-none transition focus:ring-2"
        style={{ borderColor: "var(--border)", background: "var(--background)", color: "var(--text)" }}
      />
      <kbd
        className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-xl border px-1.5 py-0.5 text-[11px] font-semibold text-slate-500 sm:block"
        style={{ borderColor: "var(--border)" }}
      >
        Ctrl K
      </kbd>

      {panelVisible && (
        <div
          className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border bg-[var(--card)] shadow-xl"
          style={{ borderColor: "var(--border)" }}
        >
          <div className="border-b border-[var(--border)] px-3 py-2 text-[11px] text-[var(--muted)]">
            {loading ? "ищем…" : !text.trim() ? "команды или начните вводить запрос" : empty ? EMPTY_HINT : (hint || "подсказки") + " · ↑↓ выбрать, Enter открыть"}
          </div>
          {recentRows.length > 0 && (
            <div className="border-b border-[var(--border)] px-3 py-2" data-testid="search-recent">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Недавние</p>
              <div className="flex flex-wrap gap-1.5">
                {recentRows.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => runRecent(entry)}
                    title="недавняя команда"
                    className="min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs font-semibold text-[var(--text)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {intent && (
            <div className="border-b border-[var(--border)] px-3 py-2" data-testid="search-intent">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Действие</p>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => { setOpen(false); setFocused(false); router.push(intent.href); }}
                title={intent.hint}
                className="min-h-[44px] rounded-xl border border-[var(--primary)] bg-[var(--background)] px-3 text-xs font-semibold text-[var(--primary)]"
              >
                {intent.label}
              </button>
            </div>
          )}
          {actionRows.length > 0 && (
            <div className="border-b border-[var(--border)] px-3 py-2" data-testid="search-actions">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Действия</p>
              <div className="flex flex-wrap gap-1.5">
                {actionRows.map((action) => (
                  <button
                    key={action.id}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => runAction(action)}
                    title={action.hint}
                    className="min-h-[44px] rounded-xl border border-[var(--primary)] bg-[var(--background)] px-2.5 text-xs font-semibold text-[var(--primary)] transition hover:bg-[var(--primary-soft)]"
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {commandRows.length > 0 && (
            <div className="border-b border-[var(--border)] px-3 py-2" data-testid="search-commands">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Команды</p>
              <div className="flex flex-wrap gap-1.5">
                {commandRows.map((command) => (
                  <button
                    key={command.href}
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => { setOpen(false); setFocused(false); router.push(command.href); }}
                    title={command.hint}
                    className="min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--background)] px-2.5 text-xs font-semibold text-[var(--text)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
                  >
                    {command.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <ul id={LIST_ID} role="listbox" aria-label="Подсказки поиска в шапке" className="max-h-80 overflow-y-auto">
            {empty && !loading && (
              <li role="presentation" className="px-3 py-3 text-sm">
                <p className="font-medium">Ничего не найдено</p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Нажмите Enter — откроем полную выдачу по запросу «{text.trim()}».
                </p>
              </li>
            )}
            {items.map((item, index) => {
              const Icon = TYPE_ICON[item.type] || Search;
              const subject = searchMetaLabel(item.subject);
              return (
                <li key={item.type + "-" + item.id} id={LIST_ID + "-" + index} role="option" aria-selected={index === active}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActive(index)}
                    onClick={() => { setOpen(false); router.push(item.href); }}
                    className={
                      "flex w-full items-start gap-2.5 px-3 py-2 text-left transition " +
                      (index === active ? "bg-[var(--primary-soft)]" : "hover:bg-[var(--background)]")
                    }
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--primary)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium leading-snug">{item.title}</span>
                      <span className="mt-0.5 block text-xs text-[var(--muted)]">
                        <span className="font-semibold">{item.type_label}</span>
                        {subject ? " · " + subject : ""}
                        {item.hint ? " · " + item.hint : ""}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="border-t border-[var(--border)] px-3 py-2">
            {loading ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)]">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> ищем по платформе…
              </span>
            ) : (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={goAllResults}
                className="text-xs font-semibold text-[var(--primary)] hover:underline"
              >
                Все результаты по запросу «{text.trim()}» →
              </button>
            )}
          </div>
        </div>
      )}
    </form>
  );
}
