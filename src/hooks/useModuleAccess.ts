"use client";

/**
 * Доступные пользователю разделы (Access Control).
 *
 * Один запрос на сессию; null = ответа нет (гость, ошибка сети) — навигация
 * тогда показывает всё (fail-open на клиенте). Реальную проверку делает
 * Worker: закрытый раздел не отдаст данные даже при прямом URL.
 */
import { useEffect, useState } from "react";
import { myModules } from "@/lib/api/access";
import { hasToken } from "@/lib/api";

/**
 * Один запрос на сессию на всё приложение.
 *
 * Sidebar и MobileNav рендерятся одновременно и раньше дёргали хук независимо:
 * каждая страница получала два одинаковых `GET /access/my-modules` (P-103).
 * Промис кешируется на модуле — второй вызов ждёт тот же ответ.
 */
let modulesPromise: Promise<Set<string> | null> | null = null;

function loadModules(): Promise<Set<string> | null> {
  if (!modulesPromise) {
    modulesPromise = myModules()
      .then((result) => {
        if (!result.ok || !Array.isArray(result.data?.items)) return null;
        // staff (admin/teacher) не фильтруем вовсе: их границы задают
        // capability и роль, а не студенческие разделы.
        if (result.data.staff === true) return null;
        return new Set(result.data.items.map((item) => item.key));
      })
      .catch(() => null);
  }
  return modulesPromise;
}

/** Сброс кеша после смены пользователя (выход/вход в том же окне). */
export function resetModuleAccessCache(): void {
  modulesPromise = null;
}

export function useModuleAccess(enabled: boolean): {
  keys: Set<string> | null;
} {
  const [keys, setKeys] = useState<Set<string> | null>(null);

  useEffect(() => {
    if (!enabled || !hasToken()) return;
    let cancelled = false;
    // Ошибка → null: навигация не исчезает из-за сбоя (fail-open на клиенте).
    void loadModules().then((value) => { if (!cancelled) setKeys(value); });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  return { keys };
}
