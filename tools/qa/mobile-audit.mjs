/**
 * Аудит мобильной вёрстки на живом проде (390×844 и 320×568).
 *
 * Проверяет то, что реально мешает с телефона:
 *  - горизонтальный скролл страницы и элементы, вылезающие за экран;
 *  - пальцевые цели меньше 44 px;
 *  - поля ввода с font-size < 16 px (iOS зумит страницу при фокусе);
 *  - фиксированные панели, закрывающие больше трети экрана;
 *  - текст мельче 12 px.
 *
 * Вывод — JSON по маршрутам. Ничего не меняет.
 */
export const AUDIT_JS = String.raw`
(() => {
  const vw = window.innerWidth, vh = window.innerHeight;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
  };
  const label = (el) => {
    const text = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 40);
    const cls = (el.className && String(el.className).split(" ").slice(0, 2).join(".")) || "";
    return el.tagName.toLowerCase() + (cls ? "." + cls : "") + (text ? " «" + text + "»" : "");
  };

  const overflowNodes = [];
  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 2 || r.left < -2) {
      if (getComputedStyle(el).position === "fixed") continue;
      overflowNodes.push({ el: label(el), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) });
    }
    if (overflowNodes.length > 14) break;
  }

  const smallTargets = [];
  for (const el of document.querySelectorAll('a,button,[role="button"],input[type="checkbox"],input[type="radio"],summary')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 44 || r.width < 44) {
      smallTargets.push({ el: label(el), h: Math.round(r.height), w: Math.round(r.width) });
    }
    if (smallTargets.length > 24) break;
  }

  const smallInputs = [];
  for (const el of document.querySelectorAll("input,select,textarea")) {
    if (!visible(el)) continue;
    const size = parseFloat(getComputedStyle(el).fontSize) || 0;
    if (size > 0 && size < 16 && !["checkbox", "radio", "hidden", "range"].includes(el.type)) {
      smallInputs.push({ el: label(el), font: size });
    }
    if (smallInputs.length > 10) break;
  }

  const bigFixed = [];
  for (const el of document.querySelectorAll("body *")) {
    const style = getComputedStyle(el);
    if (style.position !== "fixed") continue;
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.height * r.width > vw * vh * 0.33) bigFixed.push({ el: label(el), h: Math.round(r.height), w: Math.round(r.width) });
    if (bigFixed.length > 5) break;
  }

  const tinyText = [];
  for (const el of document.querySelectorAll("p,li,span,dd,dt")) {
    if (!visible(el) || el.children.length > 0) continue;
    const size = parseFloat(getComputedStyle(el).fontSize) || 0;
    if (size > 0 && size < 12) tinyText.push({ el: label(el), font: size });
    if (tinyText.length > 12) break;
  }

  return JSON.stringify({
    url: location.pathname + location.search,
    viewport: vw + "x" + vh,
    docWidth: document.documentElement.scrollWidth,
    overflowX: document.documentElement.scrollWidth - vw,
    overflowNodes,
    smallTargets,
    smallInputs,
    bigFixed,
    tinyText,
  });
})()
`;
