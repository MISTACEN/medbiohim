import type { Metadata } from "next";
import { ProgressPage } from "@/components/study/ProgressPage";

/**
 * `/progress` — самостоятельная страница прогресса (Ф6-03).
 *
 * Здесь нет редиректа на `/study#progress`: у страницы своя задача — показать
 * точность по предметам, посещаемость и темы, которые проседают. «Что делать
 * сегодня» осталось на `/study`, поэтому страницы не дублируют друг друга.
 */
export const metadata: Metadata = {
  title: "Прогресс по предметам и темам",
  description: "Точность тестов и тренажёра, посещаемость и темы, которые стоит подтянуть.",
};

export default function ProgressRoute() {
  return (
    <div className="mx-auto max-w-[1100px]">
      <ProgressPage />
    </div>
  );
}
