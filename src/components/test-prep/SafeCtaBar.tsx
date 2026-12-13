"use client";

/**
 * Ряд главных действий вопроса: «Проверить ответ / Сохранить» и «Назад /
 * Следующий».
 *
 * B-019 (телефон 390x844): кнопка «Проверить ответ» оказывалась в полосе
 * фиксированного нижнего меню AppShell — тап по ней открывал /study, студент
 * выходил из теста, не отправив ответ. На узких экранах (<1024px, где меню ещё
 * видно) ряд липнет к низу экрана ВЫШЕ меню и остаётся кликабельным при любой
 * прокрутке; на десктопе это обычный поток внутри карточки.
 *
 * `active` — липнет ли ряд сейчас. На странице подготовки одновременно видимы
 * два ряда (проверка ответа и переход дальше), липким должен быть только тот,
 * действие которого доступно: иначе они накладываются друг на друга.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";

import styles from "./attempt-safe-area.module.css";

export function SafeCtaBar({
  children,
  className,
  active = true,
}: {
  children: React.ReactNode;
  className?: string;
  active?: boolean;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);

  const bar = (
    <div
      className={clsx(styles.ctaBar, active && styles.ctaBarActive, className)}
      data-cta-bar={active ? "sticky" : "inline"}
    >
      {children}
    </div>
  );

  // 13.12: `position: fixed` внутри карточки не работает — у предков есть
  // transform/backdrop-filter, они становятся containing block, и бар уезжает
  // за экран (замер: barTop 1013 при окне 844). Поэтому активный ряд уходит в
  // document.body порталом, а в потоке остаётся распорка под его высоту.
  if (!active || !host) return bar;

  return (
    <>
      <div className={styles.ctaBarSpacer} aria-hidden />
      {createPortal(bar, host)}
    </>
  );
}
