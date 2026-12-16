"use client";

/**
 * B-201 (У-226): на телефоне ИИ-карточки `/study` обрезались по ширине.
 * В сетке из двух колонок ребёнок по умолчанию имеет `min-width: auto`, и
 * длинный ответ/список предметов растягивал колонку шире экрана — страница
 * получала горизонтальный скролл, а карточка обрезалась.
 *
 * Здесь одна колонка до `lg`, `min-w-0` у обоих слотов и `min-w-0` у самой
 * сетки: содержимое может быть каким угодно длинным, ширину задаёт экран.
 */
import type { ReactNode } from "react";

export function StudyAiCards({ exam, assistant }: { exam: ReactNode; assistant: ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
      <div className="min-w-0">{exam}</div>
      <div className="min-w-0">{assistant}</div>
    </div>
  );
}
