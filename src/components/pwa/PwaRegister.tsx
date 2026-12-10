"use client";

import { useEffect } from "react";
import { BUILD_VERSION } from "@/lib/build-version";
import { isDataSaver, readConnection } from "./connection";

export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const register = () => {
      // B-184: адрес воркера версионирован отпечатком релиза. При смене
      // сборки браузер ставит новый воркер, тот открывает новый ключ кэша
      // и удаляет прежние — без ожидания TTL.
      const script = BUILD_VERSION ? `/sw.js?v=${encodeURIComponent(BUILD_VERSION)}` : "/sw.js";
      navigator.serviceWorker
        .register(script, { scope: "/" })
        .then(() => {
          // Экономия трафика: воркер не перепроверяет в фоне картинки и шрифты,
          // если браузер сообщает Save-Data или канал 2G/3G. Повторный заход
          // тогда не тратит ни одного лишнего байта и не будит радио.
          void navigator.serviceWorker.ready
            .then((registration) => {
              const target = navigator.serviceWorker.controller || registration.active;
              target?.postMessage({ type: "medbiohim:save-data", value: isDataSaver(readConnection()) });
            })
            .catch(() => {});
        })
        .catch((error) => {
          if (process.env.NODE_ENV !== "production") console.warn("MEDBIOHIM service worker registration failed", error);
        });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, []);

  return null;
}
