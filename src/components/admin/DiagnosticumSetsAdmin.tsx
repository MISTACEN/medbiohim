"use client";

/**
 * Редактор набора «Первая диагностика».
 *
 * Состав раньше жил в `sets.ts`: чтобы поменять порядок или убрать препарат,
 * нужна была правка кода и деплой. Здесь то же самое делается в кабинете:
 * позиции двигаются, добавляются и удаляются, сервер проверяет ключи методичек.
 */
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { describeApiError } from "@/lib/errors";

type SetItem = { exam: string; key: string };
type SetRow = { id: string; title: string; items: SetItem[]; is_active?: boolean; updated_at?: string };

export function DiagnosticumSetsAdmin() {
  const [sets, setSets] = useState<SetRow[]>([]);
  const [setId, setSetId] = useState("first");
  const [title, setTitle] = useState("");
  const [items, setItems] = useState<SetItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newKey, setNewKey] = useState("");

  const load = useCallback(async () => {
    const result = await api<{ items?: SetRow[] }>("/admin/diagnosticum-sets").catch(() => null);
    if (!result?.ok) {
      setError(describeApiError(result?.error as never) || "Наборы недоступны");
      return;
    }
    const list = result.data.items || [];
    setSets(list);
    const current = list.find((row) => row.id === "first") || list[0];
    if (current) {
      setSetId(current.id);
      setTitle(current.title);
      setItems(Array.isArray(current.items) ? current.items : []);
    }
    setError(null);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const move = (index: number, delta: number) => {
    setItems((current) => {
      const next = [...current];
      const target = index + delta;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await api<{ item?: SetRow }>(`/admin/diagnosticum-sets/${encodeURIComponent(setId)}`, {
      method: "PUT",
      body: JSON.stringify({ title, items }),
    }).catch(() => null);
    setBusy(false);
    if (!result?.ok) {
      setError(describeApiError(result?.error as never) || "Не удалось сохранить набор");
      return;
    }
    setNotice(`Набор сохранён: ${items.length} позиций`);
    void load();
  };

  return (
    <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={setId}
          onChange={(event) => {
            const next = sets.find((row) => row.id === event.target.value);
            setSetId(event.target.value);
            setTitle(next?.title || "");
            setItems(Array.isArray(next?.items) ? next.items : []);
          }}
          className="min-h-10 rounded-xl border border-[var(--border)] bg-white px-3 text-sm"
          aria-label="Набор"
        >
          {sets.map((row) => (
            <option key={row.id} value={row.id}>
              {row.title} · {row.items?.length ?? 0}
            </option>
          ))}
        </select>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className="min-h-10 min-w-56 rounded-xl border border-[var(--border)] px-3 text-sm"
          aria-label="Название набора"
        />
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy || !items.length}
          className="rounded-xl bg-[var(--primary-solid)] px-3 py-1.5 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-50"
        >
          {busy ? "Сохраняю…" : "Сохранить"}
        </button>
        <span className="text-xs text-[var(--muted)]">позиций: {items.length}</span>
      </div>

      {notice ? <p className="text-sm text-[var(--status-ok-fg)]">{notice}</p> : null}
      {error ? <p className="text-sm text-[var(--status-critical-fg)]">{error}</p> : null}

      <ul className="space-y-1.5">
        {items.map((item, index) => (
          <li key={`${item.key}-${index}`} className="flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 text-sm">
            <span className="w-10 shrink-0 text-xs text-[var(--muted)]">{index + 1}</span>
            <input
              value={item.exam}
              onChange={(event) =>
                setItems((current) => current.map((row, i) => (i === index ? { ...row, exam: event.target.value } : row)))
              }
              className="w-20 rounded-xl border border-[var(--border)] px-2 py-1 text-xs"
              aria-label={`Номер позиции ${index + 1}`}
            />
            <input
              value={item.key}
              onChange={(event) =>
                setItems((current) => current.map((row, i) => (i === index ? { ...row, key: event.target.value } : row)))
              }
              className="min-w-64 flex-1 rounded-xl border border-[var(--border)] px-2 py-1 text-xs"
              aria-label={`Ключ методички ${index + 1}`}
            />
            <button type="button" onClick={() => move(index, -1)} aria-label={`Переместить позицию ${index + 1} выше`} className="rounded-xl border px-2 py-0.5 text-xs">
              <span aria-hidden="true">↑</span>
            </button>
            <button type="button" onClick={() => move(index, 1)} aria-label={`Переместить позицию ${index + 1} ниже`} className="rounded-xl border px-2 py-0.5 text-xs">
              <span aria-hidden="true">↓</span>
            </button>
            <button
              type="button"
              onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
              aria-label={`Удалить позицию ${index + 1}${item.key ? ` — ${item.key}` : ""}`}
              className="rounded-xl border px-2 py-0.5 text-xs text-[var(--status-critical-fg)]"
            >
              удалить
            </button>
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
        <input
          value={newKey}
          onChange={(event) => setNewKey(event.target.value)}
          placeholder="ключ методички, например nerve-myelin"
          className="min-h-10 min-w-72 rounded-xl border border-[var(--border)] px-3 text-sm"
          aria-label="Новый препарат"
        />
        <button
          type="button"
          onClick={() => {
            const key = newKey.trim();
            if (!key) return;
            setItems((current) => [...current, { exam: "", key }]);
            setNewKey("");
          }}
          className="rounded-xl border px-3 py-1.5 text-sm font-semibold"
        >
          Добавить позицию
        </button>
        <span className="text-xs text-[var(--muted)]">
          ключ сверяется с методичками при сохранении — без методички позиция не пройдёт
        </span>
      </div>
    </div>
  );
}
