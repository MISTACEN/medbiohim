"use client";

/**
 * Пакетный редактор подписей ЭМ-карточек.
 *
 * Источник — `public/content/em-captions.json` (28 docx из архива, сверены с
 * банком 1:1). Показывает, что лежит в карточке сейчас, что предлагает архив,
 * и пишет изменения только по кнопке. Раньше это делал скрипт `sync-em-captions`
 * из терминала; теперь — в кабинете админа.
 */
import { useEffect, useMemo, useState } from "react";
import { adminGetTrainerCard, adminUpdateTrainerCard } from "@/lib/api/admin";
import { describeApiError } from "@/lib/errors";

type ManifestFile = { file: string; paragraphs?: string[] };
type ManifestRow = { file: string; card_id: string; card_name: string; status: string };
type Manifest = { files: ManifestFile[]; matching: ManifestRow[] };

type RowState = {
  cardId: string;
  name: string;
  file: string;
  next: string[];
  current: string[] | null;
  busy: boolean;
  saved: boolean;
  error: string | null;
};

/** Подписи из docx: первый абзац дублирует название, поэтому его пропускаем. */
function captionsOf(manifest: Manifest, file: string): string[] {
  const item = manifest.files.find((entry) => entry.file === file);
  const paragraphs = (item?.paragraphs || []).map((text) => String(text).trim()).filter(Boolean);
  const body = paragraphs.slice(1);
  return (body.length ? body : paragraphs).slice(0, 4);
}

function currentCaptions(card: unknown): string[] {
  const source = card as { item?: { preparation?: { captions?: unknown } }; preparation?: { captions?: unknown } };
  const preparation = source?.item?.preparation || source?.preparation;
  const captions = preparation?.captions;
  return Array.isArray(captions) ? captions.map(String) : [];
}

export function EmCaptionsBulk() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [rows, setRows] = useState<RowState[]>([]);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void fetch("/content/em-captions.json", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((data: Manifest) => {
        if (!alive) return;
        setManifest(data);
        setRows(
          (data.matching || [])
            .filter((row) => row.card_id)
            .map((row) => ({
              cardId: row.card_id,
              name: row.card_name || row.file,
              file: row.file,
              next: captionsOf(data, row.file),
              current: null,
              busy: false,
              saved: false,
              error: null,
            })),
        );
      })
      .catch(() => alive && setError("Не удалось загрузить манифест подписей"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  // Архив иногда короче того, что уже стоит в карточке: у двух ЭМ в docx был
  // только заголовок, а подписи на карточке — подробные (7 и 13 пунктов).
  // Перезапись такого «архивом» обеднила бы контент, поэтому такие строки
  // защищаем и показываем отдельно.
  const protectedRows = useMemo(
    () => rows.filter((row) => row.current !== null && row.next.length < row.current.length),
    [rows],
  );
  const changed = useMemo(
    () =>
      rows.filter(
        (row) =>
          row.current !== null &&
          row.next.length >= row.current.length &&
          (row.current.length !== row.next.length ||
            row.current.some((text, index) => text !== row.next[index])),
      ),
    [rows],
  );
  const loaded = rows.filter((row) => row.current !== null).length;

  async function loadCurrent() {
    setError(null);
    setNotice(null);
    for (const row of rows) {
      setRows((current) => current.map((item) => (item.cardId === row.cardId ? { ...item, busy: true } : item)));
      const result = await adminGetTrainerCard(row.cardId);
      setRows((current) =>
        current.map((item) =>
          item.cardId === row.cardId
            ? {
                ...item,
                busy: false,
                current: result.ok ? currentCaptions(result.data) : [],
                error: result.ok ? null : describeApiError(result.error),
              }
            : item,
        ),
      );
    }
  }

  async function applyChanged() {
    if (!changed.length || applying) return;
    setApplying(true);
    setError(null);
    setNotice(null);
    let written = 0;
    for (const row of changed) {
      const result = await adminUpdateTrainerCard(row.cardId, { preparation: { captions: row.next } });
      setRows((current) =>
        current.map((item) =>
          item.cardId === row.cardId
            ? {
                ...item,
                current: result.ok ? item.next : item.current,
                saved: result.ok,
                error: result.ok ? null : describeApiError(result.error),
              }
            : item,
        ),
      );
      if (result.ok) written += 1;
    }
    setApplying(false);
    setNotice(`Записано карточек: ${written} из ${changed.length}`);
  }

  if (loading) return <p className="text-sm text-slate-500">Загружаю манифест…</p>;
  if (error && !rows.length) return <p className="text-sm text-[var(--status-critical-fg)]">{error}</p>;

  return (
    <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void loadCurrent()} className="rounded-xl border px-3 py-1.5 text-sm font-semibold">
          Загрузить текущие подписи
        </button>
        <button
          type="button"
          onClick={() => void applyChanged()}
          disabled={!changed.length || applying}
          className="rounded-xl bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {applying ? "Записываю…" : `Применить изменения (${changed.length})`}
        </button>
        <span className="text-xs text-slate-500">
          карточек: {rows.length} · проверено: {loaded} · изменятся: {changed.length}
          {protectedRows.length ? ` · защищено (архив короче): ${protectedRows.length}` : ""}
        </span>
      </div>
      {notice ? <p className="text-sm text-[var(--status-ok-fg)]">{notice}</p> : null}
      {error ? <p className="text-sm text-[var(--status-critical-fg)]">{error}</p> : null}

      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.cardId} className="rounded-xl border px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-800">{row.name}</span>
              <span className="text-xs text-slate-500">
                {row.current === null
                  ? "не проверено"
                  : row.saved
                    ? "записано"
                    : protectedRows.some((item) => item.cardId === row.cardId)
                      ? "архив короче — не трогаю"
                      : changed.some((item) => item.cardId === row.cardId)
                        ? "к записи"
                        : "совпадает"}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              архив: {row.next.length ? row.next.join(" · ") : "нет текста"}
            </p>
            {row.current?.length ? (
              <p className="mt-0.5 text-xs text-slate-400">сейчас: {row.current.join(" · ")}</p>
            ) : null}
            {row.error ? <p className="text-xs text-[var(--status-critical-fg)]">{row.error}</p> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
