/**
 * Client-only загрузчик 3Dmol.js.
 *
 * Библиотека лежит у нас в `public/vendor/3Dmol-min.js`: страница под CSP, а
 * внешний CDN в РФ то медленный, то недоступен — из-за этого вкладка «3D»
 * показывала «Не удалось загрузить 3Dmol.js». CDN остаётся запасным путём.
 */

export type ThreeDmolViewer = {
  addModel: (data: string, format: string) => unknown;
  setStyle: (sel: object, style: object) => void;
  zoomTo: () => void;
  render: () => void;
  clear: () => void;
  /** 3Dmol >=2.2 освобождает WebGL-контекст; в старых сборках может отсутствовать. */
  dispose?: () => void;
  resize: () => void;
  spin: (axis?: string | boolean, speed?: number) => void;
  setBackgroundColor: (c: string) => void;
};

type ThreeDmolNS = {
  createViewer: (
    element: HTMLElement,
    config?: { backgroundColor?: string; antialias?: boolean },
  ) => ThreeDmolViewer;
};

declare global {
  interface Window {
    $3Dmol?: ThreeDmolNS;
  }
}

const CDN = "https://cdnjs.cloudflare.com/ajax/libs/3Dmol/2.4.2/3Dmol-min.js";
const LOCAL = "/vendor/3Dmol-min.js";

let loadPromise: Promise<ThreeDmolNS | null> | null = null;

export function load3Dmol(): Promise<ThreeDmolNS | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.$3Dmol) return Promise.resolve(window.$3Dmol);
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    // Своя копия первым делом: не зависим ни от CDN, ни от его доступности.
    for (const src of [LOCAL, CDN]) {
      try {
        await injectScript(src, "3dmol");
      } catch {
        continue;
      }
      if (window.$3Dmol) return window.$3Dmol;
    }
    return null;
  })();

  return loadPromise;
}

function injectScript(src: string, tag: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const selector = `script[data-${tag}="${src}"]`;
    const existing = document.querySelector<HTMLScriptElement>(selector);
    if (existing) {
      if (existing.dataset.loaded === "1") resolve();
      else {
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener("error", () => reject(new Error(src)), { once: true });
      }
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.dataset[tag] = src;
    script.addEventListener("load", () => {
      script.dataset.loaded = "1";
      resolve();
    }, { once: true });
    script.addEventListener("error", () => reject(new Error(src)), { once: true });
    document.body.appendChild(script);
  });
}

/** PubChem SDF URL → cid. Понимает и record/SDF, и cid/<n>. */
export function cidFromSdfUrl(url: string): number | null {
  const match = url.match(/compound\/cid\/(\d+)/i) || url.match(/\/cid\/(\d+)/i);
  if (!match) return null;
  const cid = Number(match[1]);
  return Number.isInteger(cid) && cid > 0 ? cid : null;
}

/** Fetch SDF text (PubChem 3D conformer or any SDF URL). */
export async function fetchSdf(url: string): Promise<string | null> {
  // PubChem по CID — через свой API: страница под CSP, а внешний сервис не
  // гарантирует CORS. Прямое обращение остаётся запасным путём для прочих SDF.
  const cid = cidFromSdfUrl(url);
  if (cid) {
    try {
      const res = await fetch(`/api/v1/chemistry/sdf?cid=${cid}`);
      if (res.ok) {
        const text = await res.text();
        if (text && text.length > 20) return text;
      }
    } catch {
      /* идём напрямую */
    }
  }
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.length < 20) return null;
    return text;
  } catch {
    return null;
  }
}
