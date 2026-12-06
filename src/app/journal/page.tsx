"use client";

/**
 * Журнал преподавателя: фото распознаётся на устройстве, снимок и распознанный
 * текст не уходят на сервер, чужие строки не покидают браузер — показываем
 * ровно одну строку: свою.
 *
 * B-258: на сервер уходят ровно две отметки — «журнал открыт»
 * (`POST /activity/open`, раз в день, `ref_id` = дата) и «материал открыт»
 * только при входе по ссылке из плана темы `/journal?material=<id>`
 * (`POST /materials/:id/open`). Снимок и распознанный текст — никогда.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { JournalOcrPanel } from "@/components/journal/JournalOcrPanel";
import { useAuth } from "@/components/auth/AuthProvider";
import { markMaterialOpened, openSurface } from "@/lib/api";
import { describeApiError } from "@/lib/errors";

/** Формат id материала — тот же, что принимает воркер (`materials/:id/open`). */
const MATERIAL_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** В рамках вкладки повторно не отмечаем: отметка идемпотентна, но лишний POST не нужен. */
const MARK_KEY_PREFIX = "mbh:journal:opened:";
/** Факт открытия страницы: ключ по дате, чтобы за день был один запрос. */
const VISIT_KEY_PREFIX = "mbh:journal:visit:";

type JournalMark =
  | { status: "idle"; materialId: "" }
  | { status: "sending"; materialId: string }
  | { status: "marked" | "failed" | "skipped"; materialId: string; message?: string };

function alreadyMarked(materialId: string): boolean {
  try { return window.sessionStorage.getItem(MARK_KEY_PREFIX + materialId) === "1"; } catch { return false; }
}

function rememberMarked(materialId: string): void {
  try { window.sessionStorage.setItem(MARK_KEY_PREFIX + materialId, "1"); } catch { /* приватный режим */ }
}

export default function JournalPage() {
  const { user, loading: authLoading } = useAuth();
  const [mark, setMark] = useState<JournalMark>({ status: "idle", materialId: "" });
  const markAttempts = useRef<Set<string>>(new Set());
  /**
   * Отметка «материал открыт» для материала из плана темы. Один запрос на
   * материал за жизнь страницы; повтор — только по кнопке «Повторить».
   * Ошибка сервера не мешает OCR и не блокирует интерфейс.
   */
  const sendMark = useCallback(async (materialId: string, force = false) => {
    if (!MATERIAL_ID_RE.test(materialId)) return;
    if (!force) {
      if (markAttempts.current.has(materialId)) return;
      markAttempts.current.add(materialId);
      if (alreadyMarked(materialId)) { setMark({ status: "marked", materialId }); return; }
    }
    setMark({ status: "sending", materialId });
    try {
      const result = await markMaterialOpened(materialId);
      if (result.ok) {
        rememberMarked(materialId);
        setMark({ status: "marked", materialId });
      } else {
        setMark({ status: "failed", materialId, message: describeApiError(result.error) });
      }
    } catch {
      setMark({ status: "failed", materialId, message: "Сервер не ответил" });
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    const fromUrl = new URLSearchParams(window.location.search).get("material") || "";
    const materialId = MATERIAL_ID_RE.test(fromUrl) ? fromUrl : "";
    if (!materialId) {
      setMark({ status: "skipped", materialId: "", message: "страница открыта не из плана темы" });
      return;
    }
    if (!user) {
      if (alreadyMarked(materialId)) { setMark({ status: "marked", materialId }); return; }
      setMark({ status: "skipped", materialId, message: "войдите, чтобы отметка сохранилась" });
      return;
    }
    void sendMark(materialId);
  }, [authLoading, user, sendMark]);

  /**
   * Факт открытия журнала. Один запрос в день на пользователя: повторный вход
   * ничего не шлёт, а сервер всё равно дедублицирует по `ref_id` = дата.
   */
  useEffect(() => {
    if (authLoading || !user) return;
    const day = new Date().toISOString().slice(0, 10);
    try {
      if (window.sessionStorage.getItem(VISIT_KEY_PREFIX + day) === "1") return;
    } catch { /* приватный режим: отправляем, сервер дедублицирует */ }
    void openSurface("journal").then((result) => {
      if (result.ok) {
        try { window.sessionStorage.setItem(VISIT_KEY_PREFIX + day, "1"); } catch { /* не критично */ }
      }
    });
  }, [authLoading, user]);

  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <header className="space-y-2">
        <Link href="/study#assignments" className="inline-flex items-center gap-1 text-sm text-indigo-700">
          <ArrowLeft className="h-4 w-4" /> К отработкам
        </Link>
        <h1 className="page-title">Журнал: только ваша строка</h1>
        <p className="page-subtitle">
          Сфотографируйте журнал — распознавание идёт на вашем устройстве. Чужие фамилии и оценки вырезаются
          до показа, фото никуда не отправляется. Это самопроверка, а не база слежки.
        </p>
      </header>

      <JournalOcrPanel initialName={user?.name || ""} />

      <section className="rounded-xl border border-[var(--border)] p-3 text-xs leading-relaxed text-slate-500">
        <b className="text-slate-700">Что остаётся на устройстве.</b> Снимок и распознанный текст на сервер не загружаются;
        OCR-движок скачивается один раз и работает локально. Запросы страницы — отметка «журнал открыт» (раз в день) и, если вы пришли из плана темы, отметка «материал открыт»
        для материала из плана темы, если журнал открыт по ссылке <code>/journal?material=…</code>: передаются только id
        материала и время, без фото, текста и оценок. Без такой ссылки страница не отправляет ничего.
        <div className="mt-2 border-t border-[var(--border)] pt-2" aria-live="polite">
          {mark.status === "sending" && <span>Отправляем отметку «материал открыт»…</span>}
          {mark.status === "marked" && (
            <span className="inline-flex items-center gap-1 font-medium text-[var(--status-ok-fg)]">
              <Check className="h-3.5 w-3.5" /> Материал отмечен открытым в плане темы.
            </span>
          )}
          {mark.status === "skipped" && <span>Отметка не отправлена: {mark.message}.</span>}
          {mark.status === "failed" && (
            <span className="inline-flex flex-wrap items-center gap-2">
              <span className="text-[var(--status-critical-fg)]">Отметку отправить не удалось: {mark.message}.</span>
              <button
                type="button"
                onClick={() => void sendMark(mark.materialId, true)}
                className="rounded-lg border border-[var(--border)] px-2 py-0.5 font-semibold text-indigo-700"
              >
                Повторить
              </button>
            </span>
          )}
        </div>
      </section>
    </main>
  );
}
