"use client";

/**
 * S1-A — синхронизация прогресса аттестации с сервером.
 *
 * Хук для AttestationRunner: при входе подмешивает серверное состояние
 * (приоритет над localStorage), а локальные правки пишет на сервер с debounce.
 * Отказ API (нет миграции, офлайн) не ломает страницу — прогресс остаётся
 * локальным, как раньше.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { getAttestationProgress, saveAttestationProgress, type AttestationProgressState } from "@/lib/api/attestationProgress";
import { parseAttestationProgress, serializeAttestationProgress, type AttestationProgress } from "./attestation-storage";

const PUSH_DEBOUNCE_MS = 800;

function hasContent(state: AttestationProgress): boolean {
  return Boolean(
    state.read.length
    || state.correct.length
    || state.tasks.length
    || state.checked.length
    || Object.keys(state.answers).length
    || Object.keys(state.drafts).length,
  );
}

export function useAttestationServerSync(subjectSlug: string, slug: string, userId: string | null) {
  const [serverState, setServerState] = useState<AttestationProgress | null>(null);
  const enabled = Boolean(userId && subjectSlug && slug);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<AttestationProgress | null>(null);

  useEffect(() => {
    if (!enabled) {
      setServerState(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const result = await getAttestationProgress(subjectSlug, slug, { cache: "no-store" });
      if (cancelled) return;
      if (!result.ok) {
        setServerState(null);
        return;
      }
      const parsed = parseAttestationProgress(JSON.stringify((result.data?.state ?? {}) as AttestationProgressState));
      setServerState(hasContent(parsed) ? parsed : null);
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, subjectSlug, slug, userId]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const push = useCallback(
    (progress: AttestationProgress) => {
      if (!enabled) return;
      pendingRef.current = progress;
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        const pending = pendingRef.current;
        pendingRef.current = null;
        if (!pending) return;
        void saveAttestationProgress(subjectSlug, slug, JSON.parse(serializeAttestationProgress(pending)) as AttestationProgressState);
      }, PUSH_DEBOUNCE_MS);
    },
    [enabled, subjectSlug, slug],
  );

  return { serverState, push };
}
