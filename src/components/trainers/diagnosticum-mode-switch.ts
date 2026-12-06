/**
 * B-257 / Ф3-05: переключение режима диагностикума не должно терять ответ.
 *
 * Раньше `DiagnosticumRunner` на любое изменение режима чистил попытку,
 * результат и отметки вариантов: студент переключался посмотреть «экзамен»,
 * возвращался — и введённый ответ исчезал. Здесь только чистые функции, чтобы
 * поведение было проверяемо тестом без монтирования всего раннера.
 */
import type { DiagnosticumAttempt, DiagnosticumMode, DiagnosticumResult } from "@/lib/diagnosticum-api";

export type ModeSnapshot = {
  attempt: DiagnosticumAttempt | null;
  result: DiagnosticumResult | null;
  selected: Record<string, string[]>;
  textValues: Record<string, string>;
};

export type ModeStore = Partial<Record<DiagnosticumMode, ModeSnapshot>>;

export const MODE_PARAM = "mode";

const VALID_MODES: DiagnosticumMode[] = [
  "identify",
  "structures",
  "differential",
  "complex",
  "schema",
  "exam",
  "electronogram",
  "labels",
];

/** Режим из адреса: неизвестное значение игнорируется, а не ломает страницу. */
export function isDiagnosticumMode(value: string | null | undefined): value is DiagnosticumMode {
  return Boolean(value) && VALID_MODES.includes(value as DiagnosticumMode);
}

/** Режим в ссылке: `?mode=exam`, остальные параметры сохраняются как есть. */
export function withModeInUrl(href: string, mode: DiagnosticumMode): string {
  const url = new URL(href, "http://local.invalid");
  url.searchParams.set(MODE_PARAM, mode);
  const search = url.searchParams.toString();
  return `${url.pathname}${search ? `?${search}` : ""}${url.hash}`;
}

/** Запомнить состояние режима, не меняя исходный объект. */
export function rememberMode(store: ModeStore, mode: DiagnosticumMode, snapshot: ModeSnapshot): ModeStore {
  return { ...store, [mode]: snapshot };
}

/**
 * Восстановить состояние режима. `null` — в этом режиме ещё ничего не начато,
 * и раннер ведёт себя как при первом входе.
 */
export function recallMode(store: ModeStore, mode: DiagnosticumMode): ModeSnapshot | null {
  const snapshot = store[mode];
  if (!snapshot) return null;
  return {
    attempt: snapshot.attempt ?? null,
    result: snapshot.result ?? null,
    // Массивы копируем по-настоящему: иначе правка выбора после возврата
    // меняла бы сохранённый снимок (нашёл тест).
    selected: Object.fromEntries(Object.entries(snapshot.selected).map(([partId, ids]) => [partId, [...ids]])),
    textValues: { ...snapshot.textValues },
  };
}
