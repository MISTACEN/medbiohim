"use client";

/**
 * Права зрителя на материал библиотеки группы (пак 13, стр. 83–87).
 *
 * Карточка честно показывает, что человеку можно с материалом: смотреть,
 * скачивать, редактировать, удалять, распространять, публиковать в группы,
 * менять доступ. Решения — из чистого модуля `src/lib/groupLibrary.ts`, того
 * же, что проверяет сервер. Оформление — только токены темы, без сырых цветов.
 */
import {
  MATERIAL_PERMISSIONS,
  PERMISSION_LABELS,
  materialAccessSummary,
  type GroupLibraryMaterial,
  type Viewer,
} from "@/lib/groupLibrary";

export function GroupLibraryMaterialAccess({
  viewer,
  material,
}: {
  viewer: Viewer | null;
  material: GroupLibraryMaterial | null;
}) {
  const summary = materialAccessSummary(viewer, material);
  return (
    <section
      data-testid="group-library-access"
      aria-label="Права на материал библиотеки группы"
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
    >
      <h3 className="text-sm font-semibold text-[var(--text)]">Ваши права на материал</h3>
      <p className="mt-1 text-xs text-[var(--muted)]" data-testid="group-library-access-note">
        {summary.note}
      </p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {MATERIAL_PERMISSIONS.map((permission) => {
          const allowed = summary.permissions[permission];
          return (
            <li
              key={permission}
              data-testid={`group-library-permission-${permission}`}
              data-allowed={allowed ? "true" : "false"}
              className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium"
              style={{
                color: allowed ? "var(--status-ok-fg)" : "var(--muted)",
                background: allowed ? "var(--status-ok-bg)" : "transparent",
                borderColor: allowed ? "var(--status-ok-border)" : "var(--border)",
              }}
            >
              {PERMISSION_LABELS[permission]}: {allowed ? "да" : "нет"}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export default GroupLibraryMaterialAccess;
