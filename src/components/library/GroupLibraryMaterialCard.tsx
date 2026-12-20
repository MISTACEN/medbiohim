"use client";

import { Download, FileText, Link2, Lock, Users } from "lucide-react";
import { GroupLibraryMaterialAccess } from "@/components/library/GroupLibraryMaterialAccess";
import { MaterialShareControls } from "@/components/library/MaterialShareControls";
import { MaterialAccessControls } from "@/components/library/MaterialAccessControls";
import { formatUploadedAt } from "@/components/library/GroupLibraryUtils";
import {
  groupLibraryDownloadUrl,
  type GroupLibraryMaterialRow,
} from "@/components/library/groupLibraryApi";
import {
  canDownloadMaterial,
  canManageAccess,
  canShareMaterial,
  type DownloadPolicy,
  type MaterialListing,
  type Viewer,
} from "@/lib/groupLibrary";

const LISTING_LABELS: Record<MaterialListing, string> = {
  group: "Видна группе",
  recipients: "Только получателям",
};

const DOWNLOAD_LABELS: Record<DownloadPolicy, string> = {
  viewers: "Скачивание всем, кому видно",
  managers: "Скачивание только управляющим",
};

/** Карточка материала: сведения, скачивание, права и управление доступом. */
export function GroupLibraryMaterialCard({
  viewer,
  material,
  groupName,
  open,
  onToggle,
  onChanged,
  onNotice,
}: {
  viewer: Viewer | null;
  material: GroupLibraryMaterialRow;
  groupName: (id: string) => string;
  open: boolean;
  onToggle: () => void;
  onChanged: () => Promise<void> | void;
  onNotice: (message: string) => void;
}) {
  const uploaded = formatUploadedAt(material.uploadedAt);
  const downloadAllowed = canDownloadMaterial(viewer, material);
  const shareAllowed = canShareMaterial(viewer, material);
  const accessAllowed = canManageAccess(viewer, material);
  const groupNames = material.groupIds.map(groupName);

  return (
    <article
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3"
      data-testid={`group-library-material-${material.id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold text-[var(--text)]">{material.title}</h3>
          {material.description && (
            <p className="mt-0.5 text-xs text-[var(--muted)]">{material.description}</p>
          )}
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--muted)]">
            {uploaded && <span>{uploaded}</span>}
            {groupNames.length > 0 && (
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3" />{groupNames.join(", ")}
              </span>
            )}
            {material.fileId ? (
              <span className="inline-flex items-center gap-1"><FileText className="h-3 w-3" />файл</span>
            ) : material.externalUrl ? (
              <span className="inline-flex items-center gap-1"><Link2 className="h-3 w-3" />ссылка</span>
            ) : null}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[var(--muted)]">
              {LISTING_LABELS[material.access.listing]}
            </span>
            <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[var(--muted)]">
              {DOWNLOAD_LABELS[material.access.download]}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {downloadAllowed && (
            <a
              href={groupLibraryDownloadUrl(material.id)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--primary)]"
            >
              <Download className="h-3.5 w-3.5" />Скачать
            </a>
          )}
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-label={`Права и доступ: ${material.title}`}
            className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-xs font-semibold hover:border-[var(--primary)]"
          >
            <Lock className="h-3.5 w-3.5" />Права и доступ
          </button>
        </div>
      </div>
      {open && (
        <div className="mt-3 space-y-3">
          <GroupLibraryMaterialAccess viewer={viewer} material={material} />
          {shareAllowed && (
            <MaterialShareControls material={material} onChanged={onChanged} onNotice={onNotice} />
          )}
          {accessAllowed && (
            <MaterialAccessControls material={material} onChanged={onChanged} onNotice={onNotice} />
          )}
        </div>
      )}
    </article>
  );
}
