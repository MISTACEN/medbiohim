"use client";

import { useState } from "react";
import { IdListEditor } from "@/components/library/MaterialIdListEditor";
import { parseIds } from "@/components/library/GroupLibraryUtils";
import {
  shareGroupLibraryMaterial,
  unshareGroupLibraryMaterial,
} from "@/components/library/groupLibraryApi";
import { describeApiError } from "@/lib/errors";
import {
  MAX_PERSONAL_RECIPIENTS,
  SHARE_MESSAGES,
  type GroupLibraryMaterial,
} from "@/lib/groupLibrary";

/** Личные получатели материала (стр. 84): `POST /:id/shares`, `DELETE /:id/shares/:userId`. */
export function MaterialShareControls({
  material,
  onChanged,
  onNotice,
}: {
  material: GroupLibraryMaterial;
  onChanged: () => Promise<void> | void;
  onNotice: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(raw: string) {
    const ids = parseIds(raw);
    if (!ids.length) return;
    if (material.sharedWithUserIds.length + ids.length > MAX_PERSONAL_RECIPIENTS) {
      setError(SHARE_MESSAGES.TOO_MANY_RECIPIENTS);
      return;
    }
    setBusy(true);
    setError("");
    for (const userId of ids) {
      const result = await shareGroupLibraryMaterial(material.id, userId);
      if (!result.ok) {
        setError(describeApiError(result.error));
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    onNotice("Личный доступ выдан.");
    await onChanged();
  }

  async function remove(userId: string) {
    setBusy(true);
    setError("");
    const result = await unshareGroupLibraryMaterial(material.id, userId);
    setBusy(false);
    if (!result.ok) {
      setError(describeApiError(result.error));
      return;
    }
    onNotice("Получатель убран.");
    await onChanged();
  }

  return (
    <div className="space-y-1.5">
      <IdListEditor
        title="Личные получатели"
        hint="Видят материал, даже если он опубликован только для получателей."
        ids={material.sharedWithUserIds}
        inputLabel="ID пользователя для личного доступа"
        placeholder="ID пользователя или несколько через запятую"
        addLabel="Добавить получателя"
        max={MAX_PERSONAL_RECIPIENTS}
        busy={busy}
        onAdd={add}
        onRemove={remove}
        testId="group-library-shares"
      />
      {error && <p role="alert" className="text-xs text-[var(--status-critical-fg)]">{error}</p>}
    </div>
  );
}
