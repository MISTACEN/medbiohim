"use client";

/**
 * У-109 (T-07): на телефоне правая колонка `/study` — 9 блоков подряд, и до
 * «Отработок» получалось 22+ экрана прокрутки. Главные блоки (слабые темы,
 * SRS, лига, лента, присутствие) остаются на виду, второстепенные (серия,
 * карточка дня, квесты, значки) сворачиваются за кнопку «Ещё».
 *
 * На широком экране ничего не меняется: кнопка скрыта (`lg:hidden`), а панель
 * видна всегда (`lg:block`), даже если аккордеон на телефоне закрыт. Поэтому
 * разметка одна на оба режима и DOM не дублируется — `secondary` рендерится
 * один раз.
 */
import { useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export function AsideMore({
  primary,
  secondary,
  label = "Ещё: серия, карточка дня, квесты, значки",
}: {
  /** Блоки, которые остаются на виду всегда. */
  primary: ReactNode;
  /** Блоки, которые на телефоне прячутся в «Ещё». */
  secondary: ReactNode;
  /** Подпись кнопки; по умолчанию перечисляет спрятанное. */
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <>
      {primary}
      <button
        type="button"
        className="btn-secondary flex w-full items-center justify-between gap-2 lg:hidden"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span>{open ? "Свернуть" : label}</span>
        {open ? <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" /> : <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />}
      </button>
      <div id={panelId} className={open ? "space-y-5" : "hidden space-y-5 lg:block"}>
        {secondary}
      </div>
    </>
  );
}
