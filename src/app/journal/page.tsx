"use client";

/**
 * Журнал преподавателя: фото распознаётся на устройстве, снимок и распознанный
 * текст не уходят на сервер, чужие строки не покидают браузер — показываем
 * ровно одну строку: свою.
 *
 * B-258: текст обещал отправку отметки «материал открыт», а запроса не было.
 * Теперь отметка действительно отправляется — но только для материала из плана
 * темы, если журнал открыт по ссылке `/journal?material=<id>`; сама страница
 * больше ничего на сервер не отправляет.
 */
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, Check, Copy, Loader2, ShieldCheck, TriangleAlert } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { markMaterialOpened } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { isolateStudentRow } from "@/lib/journal";
import { loadTesseract } from "@/lib/journal-ocr";

/** Формат id материала — тот же, что принимает воркер (`materials/:id/open`). */
const MATERIAL_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** В рамках вкладки повторно не отмечаем: отметка идемпотентна, но лишний POST не нужен. */
const MARK_KEY_PREFIX = "mbh:journal:opened:";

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
  const [fullName, setFullName] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [row, setRow] = useState<{ line: string; grades: string[]; candidates: number } | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (user?.name && !fullName) setFullName(user.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.name]);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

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

  function pickPhoto(file: File | null) {
    setError(""); setRow(null); setNotFound(false); setCopied(false);
    setPhoto(file);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(file ? URL.createObjectURL(file) : null);
  }

  async function recognize() {
    if (!photo) { setError("Сначала выберите фото журнала"); return; }
    if (fullName.trim().split(/\s+/).length < 2) { setError("Укажите фамилию и имя — иначе строку не отличить от однофамильца"); return; }
    setBusy(true); setError(""); setRow(null); setNotFound(false);
    try {
      setStep("Загружаем OCR-движок…");
      const tesseract = await loadTesseract();
      setStep("Распознаём фото на устройстве…");
      const worker = await tesseract.createWorker("rus", 1, {
        logger: (message: any) => {
          if (message?.status === "recognizing text") setStep(`Распознаём: ${Math.round(Number(message.progress || 0) * 100)}%`);
        },
      });
      try {
        const { data } = await worker.recognize(photo);
        // Важно: наружу отдаём только результат isolateStudentRow. Полный
        // текст OCR не попадает ни в состояние, ни в DOM.
        const isolated = isolateStudentRow(data?.text || "", fullName);
        if (!isolated.matched || !isolated.line) {
          setNotFound(true);
        } else {
          setRow({ line: isolated.line, grades: isolated.grades, candidates: isolated.candidates });
        }
      } finally {
        await worker.terminate().catch(() => undefined);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось распознать фото");
    } finally {
      setBusy(false);
      setStep("");
    }
  }

  async function copyRow() {
    if (!row) return;
    await navigator.clipboard.writeText(row.line).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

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

      <section className="card space-y-3 p-4">
        <label className="block text-sm">
          <span className="mb-1 block text-xs font-semibold text-slate-500">Ваши фамилия и имя</span>
          <input
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            placeholder="Иванов Иван"
            className="w-full rounded-xl border border-[var(--border)] px-3 py-2"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(event) => pickPhoto(event.target.files?.[0] || null)}
            className="hidden"
          />
          <button type="button" onClick={() => inputRef.current?.click()} className="btn-secondary inline-flex items-center gap-2">
            <Camera className="h-4 w-4" /> Сделать или выбрать фото
          </button>
          <button type="button" onClick={() => void recognize()} disabled={busy || !photo} className="btn-primary inline-flex items-center gap-2 disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            {busy ? (step || "Распознаём…") : "Распознать на устройстве"}
          </button>
        </div>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Фото журнала" className="max-h-64 w-auto rounded-xl border object-contain" />
        )}
        {error && <p className="rounded-xl bg-[var(--status-critical-bg)] p-2 text-sm text-[var(--status-critical-fg)]">{error}</p>}
      </section>

      {notFound && (
        <section className="card flex items-start gap-3 p-4 text-sm">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warn-fg)]" />
          <div>
            <b>Строка не найдена.</b> Проверьте написание фамилии и имени или сделайте фото ровнее и ближе к своей строке.
            Чужой текст мы не показываем — даже для проверки.
          </div>
        </section>
      )}

      {row && (
        <section className="card space-y-3 p-4">
          <div className="flex items-center gap-2 font-semibold"><Check className="h-4 w-4 text-[var(--status-ok-fg)]" /> Ваша строка</div>
          <div className="rounded-xl border border-[var(--border)] bg-slate-50 p-3 font-medium">{row.line}</div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Оценки в строке:</span>
            {row.grades.length ? row.grades.map((grade, index) => (
              <span key={`${grade}-${index}`} className="rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--status-ok-fg)]">{grade}</span>
            )) : <span className="text-xs text-slate-500">не распознаны — проверьте глазами</span>}
          </div>
          {row.candidates > 1 && (
            <p className="text-xs text-[var(--status-warn-fg)]">Совпало строк: {row.candidates}. Показана самая полная — сверьте инициалы.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void copyRow()} className="btn-secondary inline-flex items-center gap-2 text-sm">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Скопировано" : "Скопировать строку"}
            </button>
            <Link href="/study#assignments" className="btn-primary inline-flex items-center gap-2 text-sm">Добавить отработку вручную</Link>
          </div>
          {row.grades.length > 0 && (
            <p className="text-xs text-slate-500">
              Оценки: {row.grades.join(", ")}. Импорт в отработки не автоматический — сверьте с журналом и внесите вручную.
            </p>
          )}
        </section>
      )}

      <section className="rounded-xl border border-[var(--border)] p-3 text-xs leading-relaxed text-slate-500">
        <b className="text-slate-700">Что остаётся на устройстве.</b> Снимок и распознанный текст на сервер не загружаются;
        OCR-движок скачивается один раз и работает локально. Единственный запрос этой страницы — отметка «материал открыт»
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
