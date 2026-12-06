"use client";

/**
 * B-257 / Ф3-05: выбор режима диагностикума вынесен из раннера.
 *
 * Раннер отвечает за сценарий задания, а не за запоминание чужих состояний;
 * здесь — режим, снимок набранного и адрес. Вынесено ещё и потому, что
 * `DiagnosticumRunner.tsx` упирается в архитектурный бюджет строк.
 */
import { useCallback, useEffect, useRef } from "react";
import type { DiagnosticumMode } from "@/lib/diagnosticum-api";
import {
  isDiagnosticumMode,
  recallMode,
  rememberMode,
  withModeInUrl,
  type ModeSnapshot,
  type ModeStore,
} from "@/components/trainers/diagnosticum-mode-switch";

type Args = {
  /** Текущий режим и его сеттер: состоянием владеет раннер. */
  mode: DiagnosticumMode;
  setMode: (mode: DiagnosticumMode) => void;
  /** Режим, заданный снаружи: тогда переключатель внутри скрыт. */
  controlledMode?: DiagnosticumMode;
  /** Что сейчас набрано в текущем режиме. */
  snapshot: ModeSnapshot;
  /** Применить восстановленное состояние (или пустое). */
  restore: (snapshot: ModeSnapshot | null) => void;
  /** Сбросить то, что не переживает смену режима (подсказки, серия, таймер). */
  afterSwitch?: () => void;
};

export function useDiagnosticumModeSwitcher({ mode, setMode, controlledMode, snapshot, restore, afterSwitch }: Args) {
  const store = useRef<ModeStore>({});
  const modeRef = useRef<DiagnosticumMode>(mode);
  const snapshotRef = useRef(snapshot);
  const restoreRef = useRef(restore);
  const afterSwitchRef = useRef(afterSwitch);
  snapshotRef.current = snapshot;
  restoreRef.current = restore;
  afterSwitchRef.current = afterSwitch;

  const selectMode = useCallback((next: DiagnosticumMode) => {
    if (next === modeRef.current) return;
    store.current = rememberMode(store.current, modeRef.current, snapshotRef.current);
    modeRef.current = next;
    setMode(next);
    restoreRef.current(recallMode(store.current, next));
    afterSwitchRef.current?.();
    if (typeof window !== "undefined") {
      window.history.replaceState(null, "", withModeInUrl(window.location.href, next));
    }
  }, [setMode]);

  // Смена режима снаружи идёт тем же путём, что и чип в тулбаре.
  useEffect(() => {
    if (controlledMode) selectMode(controlledMode);
  }, [controlledMode, selectMode]);

  // `?mode=exam` в адресе: режим из ссылки применяется один раз при входе.
  useEffect(() => {
    if (controlledMode) return;
    const fromUrl = new URLSearchParams(window.location.search).get("mode");
    if (isDiagnosticumMode(fromUrl)) selectMode(fromUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { selectMode };
}
