"use client";

/**
 * Вкладка «Материалы» предмета (ЗАДАЧА A5 шаг 2): библиотека кафедры + 
 * rich-материалы с чтением на месте. Вынесено из монолита subjects/[id]/page.tsx.
 */
import { FolderOpen, ExternalLink } from "lucide-react";
import HistologyMaterials from "@/components/trainers/HistologyMaterials";
import { EmbryologyTimeline } from "@/components/embryology/EmbryologyTimeline";
import { materialTypeLabel, originalLinkLabel, previewText } from "./tabs-config";

type Props = {
  histology: boolean;
  materialsRich: any[];
  subjectLibrary: Array<{ href: string; title: string; type: string }>;
  onRead: (m: any) => void;
  onSelectTab: (tab: "practice" | "tests") => void;
};

export function MaterialsTab({ histology, materialsRich, subjectLibrary, onRead, onSelectTab }: Props) {
  if (histology) {
    return (
      <div className="space-y-4">
        {/* Эмбриология — раздел гистологии, а не отдельная страница /embryology.
            Держим свёрнутым, чтобы не отодвигать материалы; режим определения
            стадии живёт здесь же. */}
        <details className="card p-5">
          <summary className="cursor-pointer text-lg font-bold">
            Эмбриология: этапы развития
          </summary>
          <p className="mt-1 text-sm text-slate-500">
            Десять стадий от гаметогенеза до плацентации: срок, механизм и термины, плюс режим
            определения стадии по описанию.
          </p>
          <div className="mt-4">
            <EmbryologyTimeline />
          </div>
        </details>
        <HistologyMaterials />
      </div>
    );
  }
  return (
    <section className="card p-5">
      <h2 className="text-lg font-bold">Материалы</h2>
      <p className="mt-1 text-sm text-slate-500">
        {materialsRich.length
          ? materialsRich.length + " материалов — читаются прямо здесь, оригинал доступен отдельно."
          : subjectLibrary.length
            ? subjectLibrary.length + " исходных пособий кафедры — открываются здесь же."
            : "Материалы пока не найдены."}
      </p>
      {subjectLibrary.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {subjectLibrary.map((file) => (
            <a
              key={file.href}
              href={file.href}
              target="_blank"
              rel="noreferrer"
              className="flex gap-3 rounded-xl border bg-slate-50 p-4 transition hover:border-indigo-300 hover:bg-white"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
                <FolderOpen className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block font-semibold leading-snug">{file.title}</span>
                <span className="mt-1 block text-xs text-slate-500">{file.type}</span>
              </span>
            </a>
          ))}
        </div>
      )}
      {materialsRich.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {materialsRich.map((m: any) => {
            // В карточке — только превью: полный распознанный текст (до 82 534
            // символов) под `line-clamp` всё равно оставался в DOM (B-208), а
            // читается он в читалке — туда приходит отдельным запросом.
            const preview = previewText(m.content_preview || m.content_html);
            const original = String(m.source?.download_url || "");
            const fileName = String(m.source?.file_name || m.source?.original_name || m.source?.name || "");
            return (
              <article key={m.id} className="rounded-xl border bg-slate-50 p-4">
                <div className="font-semibold leading-snug">{m.title}</div>
                <div className="mt-1 text-xs text-slate-500">
                  {materialTypeLabel(m.type)}
                  {fileName ? " · " + fileName : ""}
                </div>
                {preview && <p className="mt-2 line-clamp-2 text-sm text-slate-600">{preview}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-primary text-xs"
                    onClick={() => onRead(m)}
                    aria-label={`Читать материал «${m.title}»`}
                  >
                    Читать
                  </button>
                  {original ? (
                    <a
                      href={original}
                      target="_blank"
                      rel="noreferrer"
                      title={fileName || undefined}
                      aria-label={`${originalLinkLabel(m.source)}${fileName ? ` «${fileName}»` : ` — ${m.title}`}`}
                      className="inline-flex items-center gap-1 rounded-xl border bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden /> {originalLinkLabel(m.source)}
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {!materialsRich.length && !subjectLibrary.length && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={() => onSelectTab("practice")} className="btn-primary inline-flex">Открыть базу вопросов</button>
          <button
            type="button"
            onClick={() => onSelectTab("tests")}
            className="rounded-xl border bg-white px-4 py-2 text-sm font-semibold text-indigo-700 hover:border-indigo-300"
            style={{ background: "var(--card)", borderColor: "var(--border)" }}
          >
            Перейти к тестам
          </button>
        </div>
      )}
    </section>
  );
}

