/**
 * Личный центр уведомлений (У-808) — отдельным модулем: если положить эти
 * функции в content.ts, `endpoints.staff.*` попадёт в замыкание всех страниц,
 * которые импортируют контент, и раздует их бюджет запросов.
 */
import { api } from "./client";
import { endpoints } from "../endpoints";

export async function listMyNotifications() {
  return api<any>(endpoints.staff.notifications());
}
export async function getUnreadNotifications() {
  return api<any>(endpoints.staff.notificationsUnread());
}
export async function markNotificationsRead(id?: string) {
  return api<any>(endpoints.staff.notificationsRead(), { method: "POST", body: JSON.stringify(id ? { id } : {}) });
}
