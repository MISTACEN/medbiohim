import type { Metadata } from "next";
import TodayMode from "@/components/today/TodayMode";

export const metadata: Metadata = {
  title: "Сегодня — Медбиохим",
  description: "Один шаг на день: что делать сейчас, норма дня и занятия.",
};

/**
 * Режим «сегодня» (Том V, OS-01): только сегодняшние дела.
 *
 * Отдельный маршрут, а не вкладка главной: главная показывает всё, этот экран —
 * одно действие. Ссылки ведут сюда с главной и из палитры команд.
 */
export default function TodayPage() {
  return <TodayMode />;
}
