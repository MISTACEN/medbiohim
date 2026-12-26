"use client";

/**
 * Контейнер очереди мнемоник (У-788) поверх презентационного MnemonicQueue.
 * Подключает серверные запросы (endpoints.teacher — та же группа, что уже есть
 * в кабинете преподавателя) и роли текущего пользователя из useAuth.
 */
import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { MnemonicQueue, type MnemonicQueueItem } from "@/components/admin/MnemonicQueue";
import { describeApiError } from "@/lib/errors";
import {
  createTeacherMnemonic,
  listTeacherMnemonics,
  moderateTeacherMnemonic,
  type MnemonicProposalItem,
} from "@/lib/api/teacherMnemonics";

function toQueueItem(item: MnemonicProposalItem): MnemonicQueueItem {
  return { id: item.id, text: item.text, question: item.question ?? null, status: item.status, source: item.source ?? null };
}

export function MnemonicReviewPanel() {
  const { user } = useAuth();
  const roles: string[] = Array.isArray(user?.roles) ? user.roles : user?.role ? [user.role] : [];

  const [items, setItems] = useState<MnemonicQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [question, setQuestion] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const res = await listTeacherMnemonics();
    if (res.ok) {
      setItems((res.data.items || []).map(toQueueItem));
      setError(null);
    } else {
      setError(describeApiError(res.error));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function decide(id: string, action: "approve" | "reject") {
    setBusyId(id);
    setError(null);
    const res = await moderateTeacherMnemonic(id, action);
    if (res.ok) {
      const updated = toQueueItem(res.data.item);
      setItems((prev) => prev.map((item) => (item.id === id ? updated : item)));
    } else {
      setError(describeApiError(res.error));
      void load();
    }
    setBusyId(null);
  }

  async function propose() {
    const clean = text.trim();
    if (clean.length < 3) {
      setError("Напишите текст мнемоники (минимум 3 символа).");
      return;
    }
    setBusyId("new");
    setError(null);
    const res = await createTeacherMnemonic({ text: clean, question: question.trim() || undefined });
    if (res.ok) {
      setText("");
      setQuestion("");
      await load();
    } else {
      setError(describeApiError(res.error));
    }
    setBusyId(null);
  }

  return (
    <div className="card space-y-4 p-4 sm:p-5" data-testid="mnemonic-review-panel">
      <div>
        <h2 className="text-lg font-bold text-[var(--text)]">Очередь мнемоник</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Мнемоника от ИИ или студента публикуется только после решения преподавателя или администратора.
        </p>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--muted)]" aria-busy="true">
          <Loader2 className="h-4 w-4 animate-spin" /> Загружаем очередь…
        </div>
      ) : (
        <MnemonicQueue
          items={items}
          roles={roles}
          busyId={busyId}
          error={error}
          onApprove={(item) => void decide(item.id, "approve")}
          onReject={(item) => void decide(item.id, "reject")}
        />
      )}

      <div className="space-y-2 rounded-xl border border-[var(--border)] p-3">
        <p className="text-sm font-semibold text-[var(--text)]">Предложить мнемонику на проверку</p>
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Вопрос или понятие (необязательно)"
          aria-label="Вопрос к мнемонике"
          className="w-full rounded-xl border border-[var(--border)] bg-transparent px-3 py-2 text-sm"
        />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Текст мнемоники — как запомнить признак, пару или последовательность"
          aria-label="Текст мнемоники"
          className="w-full rounded-xl border border-[var(--border)] bg-transparent px-3 py-2 text-sm"
        />
        <button
          type="button"
          disabled={busyId !== null}
          onClick={() => void propose()}
          className="btn-primary inline-flex min-h-11 items-center gap-1.5 text-sm"
        >
          <Plus className="h-4 w-4" /> Отправить на проверку
        </button>
      </div>
    </div>
  );
}
