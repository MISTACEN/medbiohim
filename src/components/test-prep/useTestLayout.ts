"use client";

/**
 * Формат отображения тестов из настроек (`trainer_layout`).
 *
 * Параметр был в настройках с мини-примерами, но экраны его не читали: три
 * варианта сохранялись в аккаунт и ни на что не влияли. Хук отдаёт выбранный
 * формат и не падает, если настройки не загрузились — по умолчанию «top».
 *
 * Значения: `sidebar` — номера и статус слева, `list` — все задания списком,
 * `top` — одно задание и номера сверху.
 */
import { useEffect, useState } from "react";

import { getAccountSettings } from "@/lib/settings-api";

export type TestLayout = "sidebar" | "list" | "top";

export const TEST_LAYOUTS: TestLayout[] = ["sidebar", "list", "top"];

export function normalizeTestLayout(value: unknown): TestLayout {
  const raw = String(value ?? "").trim().toLowerCase();
  return raw === "sidebar" || raw === "list" || raw === "top" ? raw : "top";
}

let cached: TestLayout | null = null;
let inflight: Promise<TestLayout> | null = null;

function loadLayout(): Promise<TestLayout> {
  if (cached) return Promise.resolve(cached);
  if (!inflight) {
    inflight = getAccountSettings()
      .then((r) => {
        const preferences = (r.ok ? (r.data.preferences as Record<string, unknown>) : null) ?? {};
        cached = normalizeTestLayout(preferences.trainer_layout);
        return cached;
      })
      .catch(() => "top" as TestLayout)
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** Только для тестов: сброс кэша между кейсами. */
export function resetTestLayoutCache() {
  cached = null;
  inflight = null;
}

export function useTestLayout(): TestLayout {
  const [layout, setLayout] = useState<TestLayout>(() => cached ?? "top");
  useEffect(() => {
    let alive = true;
    void loadLayout().then((value) => {
      if (alive && value !== layout) setLayout(value);
    });
    return () => {
      alive = false;
    };
    // layout в зависимостях не нужен: сравнение внутри, чтобы не зациклиться.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return layout;
}
