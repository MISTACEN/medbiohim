import type { ElectronArrow, MechanismAtomRef, MechanismStep } from "./types";
import { escapeXml } from "../projections/svg";
import { arrowGeometry, bondStyle } from "./layout";

type StepLike = Pick<MechanismStep, "atoms" | "bonds">;

function markerFor(type: ElectronArrow["type"]): string {
  return type === "single-electron" ? "url(#arrowhead-half)" : "url(#arrowhead-full)";
}

/** SVG-путь стрелки; концы привязаны к атомам/связям, а не к координатам. */
export function electronArrowPath(arrow: ElectronArrow, step: StepLike): string {
  const geo = arrowGeometry(arrow.from, arrow.to, step, arrow.curvature ?? 0.35);
  if (!geo) return "";
  const label = arrow.label
    ? `<text x="${geo.labelAt.x}" y="${geo.labelAt.y}" text-anchor="middle" font-size="11" fill="#c02626">${escapeXml(arrow.label)}</text>`
    : "";
  return (
    `<path class="mech-arrow" d="${geo.d}" fill="none" stroke="#c02626" stroke-width="2" ` +
    `stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" ` +
    `marker-end="${markerFor(arrow.type)}">` +
    `<animate attributeName="stroke-dashoffset" from="1" to="0" dur="0.45s" fill="freeze"/>` +
    `</path>` +
    label
  );
}

function lonePairDots(atom: MechanismAtomRef, count: number): string {
  if (!count) return "";
  let out = "";
  for (let i = 0; i < count; i += 1) {
    const angle = Math.PI / 2 + (i - (count - 1) / 2) * 0.34;
    const x = atom.x + Math.cos(angle) * 24;
    const y = atom.y + Math.sin(angle) * 24;
    out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2" fill="#c02626"/>`;
  }
  return out;
}

function bondMarkup(step: StepLike): string {
  return step.bonds
    .map((b) => {
      const a = step.atoms.find((t) => t.id === b.from);
      const c = step.atoms.find((t) => t.id === b.to);
      if (!a || !c) return "";
      const st = bondStyle(b.status);
      const dash = st.dash ? ` stroke-dasharray="${st.dash}"` : "";
      if (b.order === 2) {
        return (
          `<line x1="${a.x}" y1="${a.y - 4}" x2="${c.x}" y2="${c.y - 4}" stroke="${st.stroke}" stroke-width="${st.width}"${dash}/>` +
          `<line x1="${a.x}" y1="${a.y + 4}" x2="${c.x}" y2="${c.y + 4}" stroke="${st.stroke}" stroke-width="${st.width}"${dash}/>`
        );
      }
      if (b.order === 3) {
        return [ -5, 0, 5 ]
          .map((off) => `<line x1="${a.x}" y1="${a.y + off}" x2="${c.x}" y2="${c.y + off}" stroke="${st.stroke}" stroke-width="${st.width}"${dash}/>`)
          .join("");
      }
      return `<line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}" stroke="${st.stroke}" stroke-width="${st.width}" stroke-linecap="round"${dash}/>`;
    })
    .join("");
}

function atomMarkup(step: StepLike): string {
  return step.atoms
    .map((a) => {
      const charge = a.charge
        ? `<text x="${a.x + 13}" y="${a.y - 10}" font-size="11" font-weight="700" fill="#c02626">${escapeXml(a.charge)}</text>`
        : "";
      return (
        `<circle cx="${a.x}" cy="${a.y}" r="15" fill="#fff" stroke="#111" stroke-width="1.5"/>` +
        `<text x="${a.x}" y="${a.y + 5}" text-anchor="middle" font-size="13" font-weight="600">${escapeXml(a.label)}</text>` +
        charge +
        lonePairDots(a, a.lonePairs ?? 0)
      );
    })
    .join("");
}


/** Подпись шага для экспортного SVG — одна строка, без разметки эффектов. */
function svgNoteLine(note: string, maxChars = 72): string {
  const plain = note
    .replace(/\{\{\s*eff\s*:\s*[^}]+\}\}/g, "")
    .replace(/\s*—\s*\./g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();
  return plain.length > maxChars ? `${plain.slice(0, maxChars - 1).trimEnd()}…` : plain;
}

/** Готовый SVG шага одной строкой (для тестов, экспорта и серверного рендера). */
export function mechanismStepSvg(step: MechanismStep, width = 480, height = 300): string {
  const defs =
    `<defs>` +
    `<marker id="arrowhead-full" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">` +
    `<path d="M0,0 L8,3 L0,6 Z" fill="#c02626"/></marker>` +
    `<marker id="arrowhead-half" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">` +
    `<path d="M0,0 L8,3 L0,3 Z" fill="#c02626"/></marker>` +
    `</defs>`;
  const title = `<text x="12" y="22" font-size="13" font-weight="600" fill="#333">${escapeXml(step.title)}</text>`;
  const note = step.note
    ? `<text x="12" y="${height - 12}" font-size="11" fill="#666">${escapeXml(svgNoteLine(step.note))}</text>`
    : "";
  const arrows = step.arrows.map((a) => electronArrowPath(a, step)).join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" ` +
    `font-family="system-ui,Segoe UI,sans-serif" role="img" aria-label="${escapeXml(step.title)}">` +
    `<rect width="100%" height="100%" fill="#fff"/>` +
    defs +
    bondMarkup(step) +
    arrows +
    atomMarkup(step) +
    title +
    note +
    `</svg>`
  );
}
