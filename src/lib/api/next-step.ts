/**
 * «Что дальше» на главной: один запрос, один модуль.
 *
 * Лежит отдельно от `misc.ts` намеренно: счётчик бюджета запросов считает
 * запросы по импортированному модулю, и общий `misc` поднял бы цену каждой
 * страницы, которая его тянет (/progress вышел за контракт 13 → 14).
 */
import { api } from "./client";
import { endpoints } from "../endpoints";

export async function getNextStep() {
  return api<any>(endpoints.content.meNextStep(), { retryTransient: true });
}
