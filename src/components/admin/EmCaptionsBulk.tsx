"use client";

/**
 * Пакетный редактор подписей ЭМ-карточек.
 *
 * Источник — манифест `manifest:em-captions` из `content_collections` через
 * API (`GET /api/v1/admin/content/em-captions`, маршрут
 * `workers/api/src/routes/admin-content-extras.ts`). 28 docx из архива,
 * сверены с банком 1:1. Статика `seeds/content/em-captions.json` в рантайме
 * больше не читается (MIGRATE-15). Показывает снимок карточки, что лежит в
 * ней сейчас, что предлагает архив, и пишет изменения только по кнопке.
 * Раньше это делал скрипт `sync-em-captions` из терминала; теперь — в
 * кабинете админа.
 *
 * B-220: до этого на экране были только строки текста — ни снимка, ни полей
 * редактирования, поэтому «поправить подпись» было нельзя, хотя кнопка
 * «Применить» обещала запись. Подписи редактируются построчно, снимок
 * подтягивается вместе с текущими подписями.
 */
import { useEffect, useMemo, useState } from "react";
import { ImageOff, Plus, Trash2 } from "lucide-react";
import { getTrainerImageUrl } from "@/lib/api";
import { adminContentManifest, adminGetTrainerCard, adminUpdateTrainerCard } from "@/lib/api/admin";
import { describeApiError } from "@/lib/errors";

type ManifestFile = { file: string; paragraphs?: string[] };
type ManifestRow = { file: string; card_id: string; card_name: string; status: string };
type Manifest = { files: ManifestFile[]; matching: ManifestRow[] };

/**
 * MIGRATE-15: манифест только из API (GET /admin/content/em-captions →
 * content_collections, ключ manifest:em-captions), без статического fallback.
 */
async function loadCaptionsManifest(): Promise<Manifest> {
  const res = await adminContentManifest("em-captions");
  const payload = res?.ok ? res.data?.payload : null;
  if (payload && Array.isArray(payload.files) && Array.isArray(payload.matching)) return payload as Manifest;
  throw new Error("Манифест em-captions недоступен (API)");
}

type RowState = {
  cardId: string;
  name: string;
  file: string;
  next: string[];
  current: string[] | null;
  imageUrl: string | null;
  busy: boolean;
  saved: boolean;
  error: string | null;
};

/** Подписи из docx: первый абзац дублирует название, поэтому его пропускаем. */
export function captionsOf(manifest: Manifest, file: string): string[] {
  const item = manifest.files.find((entry) => entry.file === file);
  const paragraphs = (item?.paragraphs || []).map((text) => String(text).trim()).filter(Boolean);
  const body = paragraphs.slice(1);
  return (body.length ? body : paragraphs).slice(0, 4);
}

export function currentCaptions(card: unknown): string[] {
  const source = card as { item?: { preparation?: { captions?: unknown } }; preparation?: { captions?: unknown } };
  const preparation = source?.item?.preparation || source?.preparation;
  const captions = preparation?.captions;
  return Array.isArray(captions) ? captions.map(String) : [];
}

export function EmCaptionsBulk() {
  const [rows, setRows] = useState<RowState[]>([]);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void loadCaptionsManifest()
      .then((data: Manifest) => {
        if (!alive) return;
        setRows(
          (data.matching || [])
            .filter((row) => row.card_id)
            .map((row) => ({
              cardId: row.card_id,
              name: row.card_name || row.file,
              file: row.file,
              next: captionsOf(data, row.file),
              current: null,
              imageUrl: null,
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

  function updateRow(cardId: string, patch: Partial<RowState>) {
    setRows((current) => current.map((item) => (item.cardId === cardId ? { ...item, ...patch } : item)));
  }

  function editCaption(cardId: string, index: number, value: string) {
    setRows((current) =>
      current.map((item) =>
        item.cardId === cardId
          ? { ...item, next: item.next.map((line, i) => (i === index ? value : line)), saved: false, error: null }
          : item,
      ),
    );
  }

  function addCaption(cardId: string) {
    setRows((current) =>
      current.map((item) =>
        item.cardId === cardId ? { ...item, next: [...item.next, ""], saved: false, error: null } : item,
      ),
    );
  }

  function removeCaption(cardId: string, index: number) {
    setRows((current) =>
      current.map((item) =>
        item.cardId === cardId
          ? { ...item, next: item.next.filter((_, i) => i !== index), saved: false, error: null }
          : item,
      ),
    );
  }

  async function loadCurrent() {
    setError(null);
    setNotice(null);
    for (const row of rows) {
      updateRow(row.cardId, { busy: true });
      const [result, image] = await Promise.all([
        adminGetTrainerCard(row.cardId),
        getTrainerImageUrl(row.cardId).catch(() => null),
      ]);
      updateRow(row.cardId, {
        busy: false,
        current: result.ok ? currentCaptions(result.data) : [],
        imageUrl: image || null,
        error: result.ok ? null : describeApiError(result.error),
      });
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
      updateRow(row.cardId, {
        current: result.ok ? row.next : row.current,
        saved: result.ok,
        error: result.ok ? null : describeApiError(result.error),
      });
      if (result.ok) written += 1;
    }
    setApplying(false);
    setNotice(`Записано карточек: ${written} из ${changed.length}`);
  }

  if (loading) return <p role="status" aria-live="polite" className="text-sm text-[var(--muted)]">Загружаю манифест…</p>;
  if (error && !rows.length) return <p className="text-sm text-[var(--status-critical-fg)]">{error}</p>;

  return (
    <section className="card space-y-3 p-4" aria-labelledby="em-captions-heading">
      <div>
        <h2 id="em-captions-heading" className="text-lg font-bold">Карточки и подписи</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Снимок карточки и подписи можно править здесь же. «Применить» пишет только
          изменённые строки; строчки, которых нет в архиве, остаются как есть.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void loadCurrent()} className="rounded-xl border px-3 py-1.5 text-sm font-semibold">
          Загрузить текущие подписи и снимки
        </button>
        <button
          type="button"
          onClick={() => void applyChanged()}
          disabled={!changed.length || applying}
          className="rounded-xl bg-[var(--primary-solid)] px-3 py-1.5 text-sm font-semibold text-[var(--on-primary)] disabled:opacity-50"
        >
          {applying ? "Записываю…" : `Применить изменения (${changed.length})`}
        </button>
        <span className="text-xs text-[var(--muted)]" role="status" aria-live="polite">
          карточек: {rows.length} · проверено: {loaded} · изменятся: {changed.length}
          {protectedRows.length ? ` · защищено (архив короче): ${protectedRows.length}` : ""}
        </span>
      </div>
      {notice ? <p className="text-sm text-[var(--status-ok-fg)]">{notice}</p> : null}
      {error ? <p className="text-sm text-[var(--status-critical-fg)]">{error}</p> : null}

      {!rows.length ? (
        <p className="rounded-xl border border-dashed px-3 py-4 text-sm text-[var(--muted)]">
          В манифесте нет карточек, сверенных с банком: проверьте коллекцию `manifest:em-captions` (импорт — `node tools/content/import_collections.mjs`).
        </p>
      ) : (
        <ul className="space-y-2">
          {rows.map((row) => (
            <li key={row.cardId} className="rounded-xl border px-3 py-2 text-sm">
              <div className="flex flex-wrap items-start gap-3">
                {row.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img loading="lazy" decoding="async" src={row.imageUrl} alt={`Снимок: ${row.name}`} className="h-16 w-24 shrink-0 rounded-xl object-cover" />
                ) : (
                  <div className="flex h-16 w-24 shrink-0 flex-col items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[10px] text-[var(--muted)]">
                    <ImageOff className="h-4 w-4" aria-hidden="true" />
                    <span>{row.current === null ? "снимок при загрузке" : "нет снимка"}</span>
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--text)]">{row.name}</span>
                    <span className="text-xs text-[var(--muted)]">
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
                  <p className="mt-0.5 text-[11px] text-[var(--muted)]">{row.file}</p>
                </div>
              </div>

              <div className="mt-2 space-y-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">Подписи из архива</p>
                {row.next.map((line, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <input
                      value={line}
                      onChange={(event) => editCaption(row.cardId, index, event.target.value)}
                      aria-label={`Подпись ${index + 1} для ${row.name}`}
                      placeholder="Текст подписи"
                      className="w-full rounded-xl border border-[var(--border)] px-2 py-1 text-xs text-[var(--text)]"
                    />
                    <button
                      type="button"
                      onClick={() => removeCaption(row.cardId, index)}
                      aria-label={`Удалить подпись ${index + 1} для ${row.name}`}
                      className="rounded p-1 text-[var(--muted)] hover:text-[var(--status-critical-fg)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
                {!row.next.length ? <p className="text-xs text-[var(--muted)]">В архиве нет текста — добавьте строку.</p> : null}
                <button
                  type="button"
                  onClick={() => addCaption(row.cardId)}
                  className="inline-flex items-center gap-1 rounded-xl border border-dashed px-2 py-1 text-[11px] font-semibold text-[var(--muted)] hover:border-[var(--primary-border)] hover:text-[var(--primary)]"
                >
                  <Plus className="h-3 w-3" /> Добавить строку
                </button>
              </div>

              {row.current?.length ? (
                <p className="mt-1 text-xs text-[var(--muted)]">сейчас в карточке: {row.current.join(" · ")}</p>
              ) : null}
              {row.error ? <p className="text-xs text-[var(--status-critical-fg)]">{row.error}</p> : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
