"use client";

/**
 * Переключатель «ответ вариантами / ответ текстом».
 *
 * Хранится в двух местах: localStorage — чтобы работало мгновенно и без сети,
 * и `account_settings.preferences` — чтобы выбор переезжал между устройствами.
 * Если в localStorage пусто, берём серверную настройку; при переключении пишем
 * в оба места (сервер — best-effort, ошибка не мешает работать).
 */
import { useEffect, useState } from "react";
import { getAccountSettings, saveAccountPreferences } from "@/lib/settings-api";

const STORAGE_KEY = "mbh:diagnosticum:text-mode";
const PREF_KEY = "trainer_answer_mode";

function readLocal(): boolean | null {
  try {
    const value = window.localStorage.getItem(STORAGE_KEY);
    return value === null ? null : value === "1";
  } catch {
    return null;
  }
}

export function useDiagnosticumTextMode(): [boolean, (value: boolean) => void] {
  const [textMode, setTextMode] = useState(false);

  useEffect(() => {
    const local = readLocal();
    if (local !== null) {
      setTextMode(local);
      return;
    }
    let alive = true;
    void getAccountSettings()
      .then((result) => {
        if (!alive || !result.ok) return;
        const preferred = result.data.preferences?.[PREF_KEY];
        if (typeof preferred === "boolean") setTextMode(preferred);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const update = (value: boolean) => {
    setTextMode(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
    } catch {
      /* приватный режим: выбор живёт до перезагрузки */
    }
    void saveAccountPreferences({ [PREF_KEY]: value }).catch(() => undefined);
  };

  return [textMode, update];
}
