"use client";

/**
 * B-236: единый гейт сессии для защищённых запросов хаба «Учёба».
 *
 * Сессия живёт в HttpOnly-куке, поэтому `hasToken()` (legacy localStorage)
 * всегда false, а `user` из AuthProvider — единственный достоверный признак.
 * Пока `loading` не снят, ни один защищённый запрос уходить не должен: иначе
 * при истёкшем токене страница выпускает пачку 401 и только потом показывает
 * «Войти». Пока сессии нет (`guest`), защищённые блоки не монтируются вовсе.
 */
import { useAuth } from "@/components/auth/AuthProvider";

export type StudySessionStatus = "loading" | "guest" | "ready";

export type StudySession = {
  status: StudySessionStatus;
  /** true только когда известен вошедший пользователь. */
  ready: boolean;
  signedIn: boolean;
  userId: string | null;
  groupId: string | null;
};

const LOADING: StudySession = { status: "loading", ready: false, signedIn: false, userId: null, groupId: null };
const GUEST: StudySession = { status: "guest", ready: false, signedIn: false, userId: null, groupId: null };

export function useStudySession(): StudySession {
  const { user, loading } = useAuth();
  if (loading) return LOADING;
  if (!user) return GUEST;
  return {
    status: "ready",
    ready: true,
    signedIn: true,
    userId: user.id || null,
    groupId: user.groupId ?? null,
  };
}
