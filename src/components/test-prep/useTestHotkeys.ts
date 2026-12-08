"use client";

/**
 * Горячие клавиши раннера теста: 1–5 — вариант, Enter — ответить/дальше,
 * R — разбор.
 *
 * Слушатель один на экран и живёт на `window`: вопрос не получает фокус сам,
 * студент отвечает, не трогая мышь. Всё, что мешает вводу, отсекается до
 * действия — поле ответа, поиск, открытый диалог, модификаторы и уже
 * обработанное событие.
 *
 * Клавиши не дублируют кнопки, а нажимают их: обработчики передаются снаружи,
 * поэтому разметка и поведение остаются единственным источником истины.
 */
import { useEffect } from "react";

import {
  isExplanationKey,
  isModalOpen,
  isNativeActivationTarget,
  isTextEntryTarget,
  optionNumberFromKey,
} from "@/components/test-prep/hotkeys";

export type TestHotkeysConfig = {
  /** Ключи вариантов в том порядке, в котором они видны на экране. */
  optionKeys?: string[];
  /** Номер варианта (с нуля) — цифра нажата. */
  onPickOption?: (index: number) => void;
  /** Enter. Верните true, если клавиша что-то сделала. */
  onEnter?: () => boolean;
  /** R: открыть/закрыть разбор. Не передан — в этом режиме разбора нет. */
  onToggleExplanation?: () => boolean;
  /** Выключить на время загрузки/финиша: в это время вопроса ещё нет. */
  enabled?: boolean;
};

export function useTestHotkeys({
  optionKeys,
  onPickOption,
  onEnter,
  onToggleExplanation,
  enabled = true,
}: TestHotkeysConfig) {
  useEffect(() => {
    if (!enabled) return;

    function onKeyDown(event: KeyboardEvent) {
      // Ctrl/Cmd/Alt — системные сочетания браузера, не наши.
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      // Поле ответа, поиск, редактор: цифра — цифра, Enter — перенос строки.
      if (isTextEntryTarget(event.target)) return;
      if (isModalOpen()) return;

      const number = optionNumberFromKey(event.key);
      if (number) {
        if (!optionKeys || optionKeys.length < number || !onPickOption) return;
        event.preventDefault();
        onPickOption(number - 1);
        return;
      }

      if (event.key === "Enter") {
        // Фокус на кнопке: Enter уже нажмёт её сам, второй вызов — двойной шаг.
        if (isNativeActivationTarget(event.target)) return;
        if (onEnter?.()) event.preventDefault();
        return;
      }

      if (isExplanationKey(event.key) && onToggleExplanation?.()) {
        event.preventDefault();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enabled, optionKeys, onPickOption, onEnter, onToggleExplanation]);
}
