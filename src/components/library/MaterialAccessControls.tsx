"use client";

import { useState } from "react";
import { ShieldOff } from "lucide-react";
import { IdListEditor } from "@/components/library/MaterialIdListEditor";
import { parseIds } from "@/components/library/GroupLibraryUtils";
import {
  addGroupLibraryBlock,
  addGroupLibraryManager,
} from "@/components/library/groupLibraryApi";
import { describeApiError } from "@/lib/errors";
import {
  ACCESS_CHANGE_MESSAGES,
  MAX_BLOCKED,
  MAX_CO_MANAGERS,
  type GroupLibraryMaterial,
} from "@/lib/groupLibrary";

/** Соуправляющие и запреты (стр. 87): только управляющий доступом. */
export function MaterialAccessControls({
  material,
  onChanged,
  onNotice,
}: {
  material: GroupLibraryMaterial;
  onChanged: () => Promise<void> | void;
  onNotice: (message: string) => void;
}) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function addManagers(raw: string) {
    const ids = parseIds(raw);
    if (!ids.length) return;
    if (material.access.coManagerUserIds.length + ids.length > MAX_CO_MANAGERS) {
      setError(`Соуправляющих — не больше ${MAX_CO_MANAGERS}`);
      return;
    }
    setBusy("managers");
    setError("");
    for (const userId of ids) {
      const result = await addGroupLibraryManager(material.id, userId);
      if (!result.ok) {
        setError(describeApiError(result.error));
        setBusy("");
        return;
      }
    }
    setBusy("");
    onNotice("Соуправляющий добавлен.");
    await onChanged();
  }

  async function addBlocks(raw: string) {
    const ids = parseIds(raw);
    if (!ids.length) return;
    if (material.access.blockedUserIds.length + ids.length > MAX_BLOCKED) {
      setError(`В списке запрета — не больше ${MAX_BLOCKED}`);
      return;
    }
    if (ids.includes(material.ownerId)) {
      setError(ACCESS_CHANGE_MESSAGES.OWNER_BLOCKED);
      return;
    }
    setBusy("blocks");
    setError("");
    for (const userId of ids) {
      const result = await addGroupLibraryBlock(material.id, userId);
      if (!result.ok) {
        setError(describeApiError(result.error));
        setBusy("");
        return;
      }
    }
    setBusy("");
    onNotice("Доступ запрещён.");
    await onChanged();
  }

  return (
    <div className="space-y-1.5">
      <IdListEditor
        title="Соуправляющие"
        hint="Редактируют описание и распространяют материал, но не меняют правила доступа."
        ids={material.access.coManagerUserIds}
        inputLabel="ID соуправляющего"
        placeholder="ID пользователя или несколько через запятую"
        addLabel="Добавить соуправляющего"
        max={MAX_CO_MANAGERS}
        busy={busy !== ""}
        onAdd={addManagers}
        testId="group-library-managers"
      />
      <IdListEditor
        title="Запрет доступа"
        hint="Запрет сильнее любого разрешения, кроме прав автора."
        ids={material.access.blockedUserIds}
        inputLabel="ID пользователя для запрета"
        placeholder="ID пользователя или несколько через запятую"
        addLabel="Запретить доступ"
        max={MAX_BLOCKED}
        busy={busy !== ""}
        onAdd={addBlocks}
        testId="group-library-blocks"
      />
      {error && (
        <p role="alert" className="inline-flex items-center gap-1 text-xs text-[var(--status-critical-fg)]">
          <ShieldOff className="h-3.5 w-3.5" />{error}
        </p>
      )}
    </div>
  );
}
