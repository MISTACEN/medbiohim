"use client";

/**
 * Свайп влево/вправо для перелистывания вопросов (У-111).
 *
 * На телефоне кнопки «Назад»/«Дальше» внизу карточки, и до них надо дотянуться
 * — свайп избавляет от этого. Жесты вводятся осторожно, чтобы не мешать:
 *
 * * только касание (мышь и клавиатура идут мимо);
 * * жест считается, лишь если по горизонтали ушли больше, чем по вертикали, —
 *   иначе это обычная прокрутка страницы;
 * * порог 64 px: короткие взмахи при чтении вопрос не листают;
 * * если жест начался на варианте ответа, кнопке или ссылке — не реагируем
 *   вовсе, иначе тап по ответу внизу экрана превращался бы в перелистывание.
 */
import { useCallback, useRef } from "react";

const THRESHOLD = 64;
const INTERACTIVE = "input,textarea,select,button,a,label,[role=button],[contenteditable=true]";

type Options = {
  onNext?: () => void;
  onPrev?: () => void;
  enabled?: boolean;
  /** Проверка на границе: не листать за пределы списка. */
  canNext?: () => boolean;
  canPrev?: () => boolean;
};

export function useSwipeNav({ onNext, onPrev, enabled = true, canNext, canPrev }: Options) {
  const start = useRef<{ x: number; y: number; blocked: boolean } | null>(null);

  const onTouchStart = useCallback(
    (event: React.TouchEvent) => {
      if (!enabled) return;
      const touch = event.touches[0];
      if (!touch) return;
      const target = event.target as Element | null;
      const blocked = Boolean(target && target.closest && target.closest(INTERACTIVE));
      start.current = { x: touch.clientX, y: touch.clientY, blocked };
    },
    [enabled],
  );

  const onTouchEnd = useCallback(
    (event: React.TouchEvent) => {
      const origin = start.current;
      start.current = null;
      if (!enabled || !origin || origin.blocked) return;
      const touch = event.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - origin.x;
      const dy = touch.clientY - origin.y;
      if (Math.abs(dx) < THRESHOLD || Math.abs(dx) < Math.abs(dy)) return;
      if (dx < 0) {
        if (canNext && !canNext()) return;
        onNext?.();
      } else {
        if (canPrev && !canPrev()) return;
        onPrev?.();
      }
    },
    [enabled, onNext, onPrev, canNext, canPrev],
  );

  return { onTouchStart, onTouchEnd };
}
