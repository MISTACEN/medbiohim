"use client";

/**
 * Личный центр уведомлений (У-808).
 *
 * Только персональные уведомления из таблицы `notifications` (они личные и не
 * относятся к разделам): серверный счётчик непрочитанного, отметка прочтения
 * по одному или всех сразу, ссылки на связанные объекты. Объявления сайта
 * (`/announcements`) и внешняя почта/Telegram сюда не смешиваются.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, ChevronRight, Loader2 } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { listMyNotifications, markNotificationsRead } from "@/lib/api/notifications";

type Notice = {
  id: string;
  kind: string;
  title: string;
  body?: string | null;
  href?: string | null;
  read_at?: string | null;
  created_at?: string | null;
};

const KIND_LABELS: Record<string, string> = {
  group: "Группа",
  homework: "Задание",
  workshop: "Мастерская",
  moderation: "Модерация",
  test: "Тест",
  attestation: "Аттестация",
  announcement: "Объявление",
};

function when(value?: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function NotificationsCenter() {
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response: any = await listMyNotifications();
      if (response?.ok) {
        setItems(Array.isArray(response.data?.items) ? response.data.items : []);
        setUnread(Number(response.data?.unread) || 0);
      } else {
        setError("Не удалось загрузить уведомления.");
      }
    } catch {
      setError("Не удалось загрузить уведомления.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setLoading(false);
      setItems([]);
      setUnread(0);
      return;
    }
    void load();
  }, [authLoading, user, load]);

  async function markOne(id: string) {
    setBusyId(id);
    try {
      await markNotificationsRead(id);
      setItems((current) => current.map((item) => (item.id === id ? { ...item, read_at: new Date().toISOString() } : item)));
      setUnread((current) => Math.max(0, current - 1));
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    setBulkBusy(true);
    try {
      await markNotificationsRead();
      const now = new Date().toISOString();
      setItems((current) => current.map((item) => ({ ...item, read_at: item.read_at || now })));
      setUnread(0);
    } finally {
      setBulkBusy(false);
    }
  }

  if (authLoading || (loading && user)) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <p className="inline-flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Загружаю уведомления…
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-[var(--text)]">
          <Bell className="h-6 w-6 text-[var(--primary)]" /> Уведомления
        </h1>
        <p className="mt-3 text-sm text-[var(--muted)]">
          Уведомления личные — войдите, чтобы их увидеть.{" "}
          <Link href="/login" className="font-semibold text-[var(--primary)] hover:underline">Войти</Link>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-[var(--text)]">
            <Bell className="h-6 w-6 text-[var(--primary)]" /> Уведомления
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Личные события: группы, задания, мастерская, модерация. Объявления сайта — в колокольчике отдельно.
          </p>
        </div>
        <span
          data-testid="notifications-unread"
          className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold text-[var(--text)]"
        >
          Непрочитанных: {unread}
        </span>
      </div>

      {unread > 0 && (
        <button
          type="button"
          onClick={() => void markAll()}
          disabled={bulkBusy}
          className="btn-secondary mt-4 inline-flex items-center gap-2"
        >
          {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />} Прочитать все
        </button>
      )}

      {error && <p className="mt-4 text-sm text-[var(--status-critical-fg)]">{error}</p>}

      {!error && items.length === 0 && (
        <p className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 text-sm text-[var(--muted)]">
          Уведомлений пока нет. Когда группа или мастерская что-то пришлёт — появится здесь.
        </p>
      )}

      {items.length > 0 && (
        <ul className="mt-4 space-y-2" data-testid="notifications-list">
          {items.map((item) => {
            const isUnread = !item.read_at;
            return (
              <li
                key={item.id}
                className={
                  "rounded-2xl border p-4 " +
                  (isUnread ? "border-[var(--primary)]/50 bg-[var(--card)]" : "border-[var(--border)] bg-[var(--card)]")
                }
              >
                <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                  <span className="rounded-full bg-[var(--background)] px-2 py-0.5 font-medium">
                    {KIND_LABELS[item.kind] || item.kind}
                  </span>
                  {when(item.created_at) && <span>{when(item.created_at)}</span>}
                  {isUnread && (
                    <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 font-semibold text-[var(--primary)]">
                      новое
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm font-semibold text-[var(--text)]">{item.title}</p>
                {item.body && <p className="mt-1 whitespace-pre-wrap text-sm text-[var(--muted)]">{item.body}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  {item.href && (
                    <Link
                      href={item.href}
                      onClick={() => { if (isUnread) void markOne(item.id); }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
                    >
                      Открыть <ChevronRight className="h-3.5 w-3.5" />
                    </Link>
                  )}
                  {isUnread && (
                    <button
                      type="button"
                      onClick={() => void markOne(item.id)}
                      disabled={busyId === item.id}
                      className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--primary)] disabled:opacity-50"
                    >
                      {busyId === item.id ? "Отмечаю…" : "Отметить прочитанным"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
