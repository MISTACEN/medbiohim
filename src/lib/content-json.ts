/**
 * Загрузка статического контентного JSON из public/content.
 *
 * Канон для histologyContent / physiologyContent / portalContent /
 * subject-plan-static (раньше fetch no-cache копировался в каждом).
 * Кэширование поверх — ответственность вызывающего модуля: у каждого
 * своя политика (per-slug, per-url, без кэша).
 */

/**
 * Текст ошибки для человека: без технического кода ответа и без обрыва
 * на «(4…». Код статуса остаётся в `ContentLoadError.status` — его пишут в
 * консоль, чтобы дефект можно было разобрать по логу.
 */
export function contentLoadMessage(status: number): string {
  if (status === 401) return "Нужно войти заново, чтобы открыть материал.";
  if (status === 403) {
    return "Нет доступа к материалу: у учётной записи нет прав на этот раздел. Войдите заново или вернитесь назад.";
  }
  if (status === 404) {
    return "Материал не найден на сервере — возможно, файл переименовали. Обновите страницу или откройте раздел заново.";
  }
  return "Материал не загрузился. Проверьте соединение и нажмите «Повторить».";
}

export class ContentLoadError extends Error {
  readonly status: number;
  readonly url: string;

  constructor(url: string, status: number) {
    super(contentLoadMessage(status));
    this.name = "ContentLoadError";
    this.status = status;
    this.url = url;
  }
}

export async function fetchContentJson<T>(
  url: string,
  options: { signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(url, { cache: "no-cache", signal: options.signal });
  if (!response.ok) {
    // Технический код не попадает в интерфейс, но остаётся в логе.
    console.error("[content-json]", url, response.status);
    throw new ContentLoadError(url, response.status);
  }
  return (await response.json()) as T;
}
