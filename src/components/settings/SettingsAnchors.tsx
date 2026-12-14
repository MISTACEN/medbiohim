"use client";

/**
 * Якоря по секциям настроек (У-761): ряд чипов, липнет под шапкой, активная
 * секция подсвечивается через IntersectionObserver. Вынесено из страницы —
 * у неё архитектурный лимит 200 строк.
 */
import { useEffect, useState } from "react";
import clsx from "clsx";

type SectionDef = { id: string; label: string };

// Порядок совпадает с порядком секций на странице: иначе якоря прыгают вразнобой.
const SECTIONS: readonly SectionDef[] = [
  { id: "section-account", label: "Аккаунт" },
  { id: "section-interface", label: "Интерфейс" },
  { id: "section-security", label: "Безопасность" },
  { id: "section-services", label: "Сервисы" },
  { id: "section-data", label: "Данные" },
];

/**
 * Ряд чипов-якорей к секциям настроек. На телефоне прокручивается по горизонтали
 * сам по себе (страница не растягивается); активная секция подсвечивается через
 * IntersectionObserver без внешних библиотек.
 */
export function SettingsAnchors() {
  const [activeId, setActiveId] = useState<string>(SECTIONS[0].id);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveId(entry.target.id);
        }
      },
      // считаем активной секцию, попавшую в середину видимой зоны
      { rootMargin: "-30% 0px -55% 0px", threshold: 0 },
    );
    for (const section of SECTIONS) {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  // активный чип подтягиваем к видимой части ряда (не скроллим страницу)
  useEffect(() => {
    const chip = document.getElementById(`anchor-chip-${activeId}`);
    chip?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [activeId]);

  function scrollTo(id: string) {
    setActiveId(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <nav aria-label="Секции настроек" className="mobile-scroll-x sticky top-16 z-10 -mx-1 max-w-full overflow-x-auto overscroll-x-contain bg-[var(--background)]/95 px-1 py-2 backdrop-blur">
      <ul className="flex min-w-max gap-2 pb-1">
        {SECTIONS.map((section) => {
          const active = section.id === activeId;
          return (
            <li key={section.id}>
              <button
                id={`anchor-chip-${section.id}`}
                type="button"
                aria-current={active ? "location" : undefined}
                onClick={() => scrollTo(section.id)}
                className={clsx(
                  "inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors",
                  active
                    ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--primary)]"
                    : "border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]",
                )}
              >
                {section.label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

