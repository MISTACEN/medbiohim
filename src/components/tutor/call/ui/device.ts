"use client";

/**
 * Мелкие браузерные датчики мобильного экрана звонка: тип указателя, русский
 * голос синтеза и время текущей записи. Всё это — про устройство, а не про
 * движок, поэтому живёт рядом с экраном, а не в `call/engine/**`.
 */
import { useEffect, useState } from "react";

import { RECORD_LIMIT_S } from "./mode";

function pointerIsCoarse(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return Boolean(window.matchMedia("(pointer: coarse)").matches);
  } catch {
    return false;
  }
}

/**
 * Кнопка «Перебить» нужна только там, где голосом перебить нельзя: на телефоне
 * Android распознавание и синтез одновременно ломают микрофон (audio-capture),
 * поэтому перебивание — пальцем. На десктопе достаточно сказать.
 */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(pointerIsCoarse);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    let query: MediaQueryList;
    try {
      query = window.matchMedia("(pointer: coarse)");
    } catch {
      return;
    }
    const update = () => setCoarse(Boolean(query.matches));
    update();
    // Старые Safari знают только addListener — экран не должен падать.
    if (typeof query.addEventListener === "function") {
      query.addEventListener("change", update);
      return () => query.removeEventListener("change", update);
    }
    query.addListener(update);
    return () => query.removeListener(update);
  }, []);

  return coarse;
}

/**
 * Есть ли русский голос в системе. По умолчанию `true`: пока голоса грузятся
 * (в Chrome `getVoices()` сначала пуст), пугать пометкой рано. `voiceschanged`
 * и таймер на 2 с закрывают случай, когда событие так и не пришло.
 */
export function useRussianVoice(): boolean {
  const [ru, setRu] = useState(true);

  useEffect(() => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
    if (!synth || typeof synth.getVoices !== "function") return;
    let stopped = false;

    const check = () => {
      if (stopped) return;
      let voices: SpeechSynthesisVoice[] = [];
      try {
        voices = synth.getVoices() ?? [];
      } catch {
        return;
      }
      // Пустой список — голоса ещё грузятся; ждём voiceschanged или таймер.
      if (!voices.length) return;
      setRu(voices.some((voice) => /^ru/i.test(String(voice.lang || ""))));
    };

    check();
    const timer = setTimeout(check, 2000);
    try {
      synth.addEventListener?.("voiceschanged", check);
    } catch {
      /* без события обойдёмся таймером */
    }

    return () => {
      stopped = true;
      clearTimeout(timer);
      try {
        synth.removeEventListener?.("voiceschanged", check);
      } catch {
        /* уже отписались */
      }
    };
  }, []);

  return ru;
}

/**
 * Секунды текущей записи реплики. Считаем в экране, а не в движке: это
 * индикатор для студента, а не часть состояния звонка. На лимите 30 с
 * останавливаемся — движок сам обрывает запись.
 */
export function useRecordingSeconds(recording: boolean, limit: number = RECORD_LIMIT_S): number {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!recording) {
      setSeconds(0);
      return;
    }
    setSeconds(0);
    const id = setInterval(() => {
      setSeconds((value) => {
        const next = Math.min(limit, value + 1);
        if (next >= limit) clearInterval(id);
        return next;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [recording, limit]);

  return seconds;
}
