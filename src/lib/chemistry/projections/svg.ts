/** Tiny SVG helpers for projection renderers. */

function num(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

export function svgWrap(
  body: string,
  width = 320,
  height = 360,
  viewBox?: string,
): string {
  const vb = viewBox || `0 0 ${width} ${height}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${vb}" ` +
    `font-family="system-ui,Segoe UI,sans-serif" font-size="14" role="img">` +
    `<rect width="100%" height="100%" fill="#fff"/>` +
    body +
    `</svg>`
  );
}

export function text(
  x: number,
  y: number,
  t: string,
  opts: { anchor?: string; weight?: string; size?: number; fill?: string; style?: string } = {},
) {
  const anchor = opts.anchor || "middle";
  const weight = opts.weight || "normal";
  const size = opts.size || 14;
  const fill = opts.fill || "#111";
  const style = opts.style ? ` font-style="${opts.style}"` : "";
  return `<text x="${num(x)}" y="${num(y)}" text-anchor="${anchor}" font-weight="${weight}" font-size="${size}" fill="${fill}"${style}>${escapeXml(t)}</text>`;
}

export function line(x1: number, y1: number, x2: number, y2: number, stroke = "#111", w = 1.8, dash?: string) {
  const d = dash ? ` stroke-dasharray="${dash}"` : "";
  return `<line x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"${d}/>`;
}

export function dot(cx: number, cy: number, r = 4, fill = "#111", stroke = "none") {
  return `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}" fill="${fill}" stroke="${stroke}"/>`;
}

export function polygon(points: Array<[number, number]>, stroke = "#111", fill = "#fafafa", w = 2) {
  const p = points.map(([x, y]) => `${num(x)},${num(y)}`).join(" ");
  return `<polygon points="${p}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round"/>`;
}

export function escapeXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Простой перенос по словам: подписи не вылезают за viewBox. */
export function wrapLines(t: string, max = 38): string[] {
  const out: string[] = [];
  let current = "";
  for (const word of t.split(/\s+/).filter(Boolean)) {
    if (!current) current = word;
    else if (current.length + 1 + word.length <= max) current += " " + word;
    else {
      out.push(current);
      current = word;
    }
  }
  if (current) out.push(current);
  return out;
}

/**
 * Частично применимая проекция: вместо выдуманной геометрии — понятная карточка
 * с объяснением, почему для этой молекулы проекция не рисуется.
 */
export function panelSvg(title: string, lines: string[], hint?: string): string {
  const body: string[] = [];
  body.push(`<rect x="12" y="12" width="296" height="276" rx="14" fill="#fff" stroke="#cbd5e1" stroke-width="1.5" stroke-dasharray="6 4"/>`);
  body.push(text(160, 52, title, { weight: "600", size: 15, fill: "#334155" }));
  let y = 84;
  for (const paragraph of lines) {
    for (const row of wrapLines(paragraph, 36)) {
      body.push(text(160, y, row, { size: 12, fill: "#475569" }));
      y += 18;
    }
    y += 6;
  }
  if (hint) {
    for (const row of wrapLines(hint, 40)) {
      body.push(text(160, y, row, { size: 11, fill: "#94a3b8" }));
      y += 15;
    }
  }
  return svgWrap(body.join(""), 320, 300);
}
