"use client";

/**
 * Один снимок учебных данных на всю страницу «Учёба» (У-212).
 *
 * До этого каждая секция (`AcademicSection`, `AssignmentsSection`,
 * `StudySection`) вызывала `useStudySources()` сама. Сеть при этом не
 * дублировалась — кэш общий, — но состояний было столько же, сколько секций:
 * отметка «отработка сдана» обновляла снимок секции, а шапка продолжала считать
 * «Долги» по своему, более старому. Два числа «Долги» на одном экране — это
 * ровно то, что не должно расходиться.
 *
 * Теперь снимок создаёт хаб (`useStudyHub`) и отдаёт его провайдеру; секции
 * читают тот же объект через `useStudyData()`, то есть получают данные
 * пропсами, а не собственным запросом.
 */
import { createContext, useContext, type ReactNode } from "react";
import { useStudySources, type StudySources } from "@/lib/study/study-data";

const StudyDataContext = createContext<StudySources | null>(null);

/** Провайдер без собственного запроса: значение приходит от хаба страницы. */
export function StudyDataProvider({ value, children }: { value: StudySources; children: ReactNode }) {
  return <StudyDataContext.Provider value={value}>{children}</StudyDataContext.Provider>;
}

/**
 * Данные секции. Внутри `/study` — снимок хаба (одно состояние на страницу);
 * вне провайдера секция берёт тот же снимок из общего кэша сама, поэтому
 * страница, где она стоит одна, продолжает работать без обёртки.
 *
 * `enabled` — гейт сессии (B-236): пока AuthProvider не знает пользователя,
 * собственный запрос секции не уходит. Внутри провайдера гейт уже учтён хабом.
 */
export function useStudyData(options: { enabled?: boolean } = {}): StudySources {
  const fromPage = useContext(StudyDataContext);
  const own = useStudySources({ enabled: fromPage === null && (options.enabled ?? true) });
  return fromPage ?? own;
}
