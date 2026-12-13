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

const MOBILE_QUERY = "(max-width: 1023px)";

/**
 * Телефон ли сейчас. SSR отдаёт false: до гидрации рисуем обычный поток, иначе
 * на ПК кнопка «Проверить» уезжала в конец body и пропадала с экрана.
 */
function useMobileViewport(): boolean {
  const [mobile, setMobile] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(MOBILE_QUERY);
    const apply = () => setMobile(query.matches);
    apply();
    query.addEventListener?.("change", apply);
    return () => query.removeEventListener?.("change", apply);
  }, []);
  return mobile;
}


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
  const mobile = useMobileViewport();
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
  // за экран (замер: barTop 1013 при окне 844). Поэтому на телефоне активный
  // ряд уходит в document.body порталом, а в потоке остаётся распорка.
  // На ПК — обычный блок в карточке: безусловный портал уносил кнопку
  // «Проверить» в конец body, и на компьютере её не было видно.
  if (!active || !mobile || !host) return bar;

  return (
    <>
      <div className={styles.ctaBarSpacer} aria-hidden />
      {createPortal(bar, host)}
    </>
  );
}
