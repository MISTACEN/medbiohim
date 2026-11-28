"use client";

/**
 * Оси задания: какие части включает «Разбор».
 *
 * Название препарата есть всегда — это ядро диагностики. Структуры и утверждения
 * можно выключить: сервер сведёт набор к существующему режиму (`identify`,
 * `schema`, `complex`), поэтому старые попытки и статистика не меняются.
 *
 * Выбор хранится в localStorage (мгновенно) и в `account_settings.preferences`
 * (переезжает между устройствами); сервер читается, только если локально пусто.
 */
import { useEffect, useState } from "react";
import { getAccountSettings, saveAccountPreferences } from "@/lib/settings-api";

export type DiagnosticumPartId = "structures" | "statements";

const DEFAULT: DiagnosticumPartId[] = ["structures", "statements"];
const STORAGE_KEY = "mbh:diagnosticum:parts";
const PREF_KEY = "trainer_parts";

function isPart(value: unknown): value is DiagnosticumPartId {
  return value === "structures" || value === "statements";
}

function readLocal(): DiagnosticumPartId[] | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return null;
    return parsed.filter(isPart);
  } catch {
    return null;
  }
}

export function useDiagnosticumParts(onChange?: () => void): [
  DiagnosticumPartId[],
  (part: DiagnosticumPartId) => void,
] {
  const [extra, setExtra] = useState<DiagnosticumPartId[]>(DEFAULT);

  useEffect(() => {
    const local = readLocal();
    if (local !== null) {
      setExtra(local);
      return;
    }
    let alive = true;
    void getAccountSettings()
      .then((result) => {
        if (!alive || !result.ok) return;
        const preferred = result.data.preferences?.[PREF_KEY];
        if (Array.isArray(preferred)) setExtra(preferred.filter(isPart));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const toggle = (part: DiagnosticumPartId) => {
    setExtra((current) => {
      const next = current.includes(part)
        ? current.filter((item) => item !== part)
        : [...current, part];
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* приватный режим */
      }
      void saveAccountPreferences({ [PREF_KEY]: next }).catch(() => undefined);
      return next;
    });
    // Набор осей изменился — текущее задание собрано по старым.
    onChange?.();
  };

  return [extra, toggle];
}
