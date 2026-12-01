import type { ProjectionInput, ProjectionResult } from "./types";
import { assignFischerRS, hexoseChain, ligand, type CipNode, type FischerSide } from "./fischerCip";
import { line, svgWrap, text } from "./svg";

const CX = 180;
const WIDTH = 360;

interface Row {
  y: number;
  left?: string;
  right?: string;
  center: string;
  /** Метка R/S у центра. */
  tag?: string;
}

/** Educational Fischer projection with explicit D/L and R/S labels. */
export function renderFischer(input: ProjectionInput): ProjectionResult {
  const series = resolveSeries(input);
  const sugar = sugarKind(input);
  if (sugar === "glucose") return glucoseResult(series);
  if (sugar === "glyceraldehyde") return glyceraldehydeResult(series);
  return genericResult(input);
}

function resolveSeries(input: ProjectionInput): "D" | "L" {
  if (input.fischer?.series) return input.fischer.series;
  const key = `${input.name || ""} ${input.smiles || ""}`.toLowerCase();
  if (/(^|[\s(])l[-−]/i.test(key) || key.includes("л-") || key.includes("l-глюкоз")) return "L";
  return "D";
}

function sugarKind(input: ProjectionInput): "glucose" | "glyceraldehyde" | "none" {
  const key = `${input.name || ""} ${input.smiles || ""}`.toLowerCase();
  if (key.includes("glucose") || key.includes("глюкоз")) return "glucose";
  if (key.includes("glyceraldehyde") || key.includes("глицеральдегид")) return "glyceraldehyde";
  return "none";
}

function rowsToSvg(rows: Row[], caption: string[], height: number): string {
  const parts: string[] = [];
  for (let i = 0; i < rows.length - 1; i += 1) {
    parts.push(line(CX, rows[i].y + 12, CX, rows[i + 1].y - 12, "#111", 1.8));
  }
  for (const row of rows) {
    if (row.left) {
      parts.push(line(CX - 56, row.y, CX, row.y));
      parts.push(text(CX - 64, row.y + 5, row.left, { anchor: "end" }));
    }
    if (row.right) {
      parts.push(line(CX, row.y, CX + 56, row.y));
      parts.push(text(CX + 64, row.y + 5, row.right, { anchor: "start" }));
    }
    parts.push(text(CX, row.y + 5, row.center, { weight: "600" }));
    if (row.tag) {
      parts.push(text(CX + 14, row.y - 8, row.tag, { anchor: "start", size: 10, fill: "#b91c1c", weight: "600" }));
    }
  }
  const captionY = rows[rows.length - 1].y + 36;
  caption.forEach((row, i) => {
    parts.push(text(CX, captionY + i * 18, row, { size: 11, fill: i === 0 ? "#555" : "#94a3b8" }));
  });
  return svgWrap(parts.join(""), WIDTH, height);
}

function rsTag(side: Record<FischerSide, CipNode | null>): string | undefined {
  const value = assignFischerRS(side);
  return value ?? undefined;
}

function glucoseResult(series: "D" | "L"): ProjectionResult {
  // Сахарозапись D-глюкозы: C2 H|OH, C3 HO|H, C4 H|OH, C5 H|OH.
  const conf: Array<{ carbon: number; left: string; right: string }> = [
    { carbon: 2, left: "H", right: "OH" },
    { carbon: 3, left: "HO", right: "H" },
    { carbon: 4, left: "H", right: "OH" },
    { carbon: 5, left: "H", right: "OH" },
  ];
  const rows: Row[] = [{ y: 46, center: "CHO" }];
  const tags: string[] = [];
  for (const item of conf) {
    const left = series === "D" ? item.left : item.right;
    const right = series === "D" ? item.right : item.left;
    const cip: Record<FischerSide, CipNode | null> = {
      top: hexoseChain(item.carbon - 1, -1, 1),
      right: ligand(right),
      bottom: hexoseChain(item.carbon + 1, 1, 6),
      left: ligand(left),
    };
    const tag = rsTag(cip);
    if (tag) tags.push(`${item.carbon}${tag}`);
    rows.push({ y: 96 + (item.carbon - 2) * 52, left, right, center: "C", tag: tag ? `${item.carbon}${tag}` : "?" });
  }
  rows.push({ y: 306, center: "CH₂OH" });
  const title = `${series}-глюкоза · открытая форма (Фишер)`;
  const caption = [
    title,
    `R/S по CIP: ${tags.join(", ") || "не определено"}`,
    `${series}-ряд: OH у C5 ${series === "D" ? "справа" : "слева"}`,
    "горизонтальные связи — к наблюдателю",
  ];
  return {
    kind: "fischer",
    fidelity: "educational",
    note: `${series}-Glucose, open-chain Fischer. R/S: ${tags.join(", ")} (CIP по проекции).`,
    svg: rowsToSvg(rows, caption, 412),
  };
}

function glyceraldehydeResult(series: "D" | "L"): ProjectionResult {
  const left = series === "D" ? "H" : "OH";
  const right = series === "D" ? "OH" : "H";
  const cip: Record<FischerSide, CipNode | null> = {
    top: ligand("CHO"),
    right: ligand(right),
    bottom: ligand("CH2OH"),
    left: ligand(left),
  };
  const tag = rsTag(cip);
  const rows: Row[] = [
    { y: 50, center: "CHO" },
    { y: 110, left, right, center: "C", tag: tag ? `2${tag}` : "?" },
    { y: 170, center: "CH₂OH" },
  ];
  return {
    kind: "fischer",
    fidelity: "educational",
    note: `${series}-Glyceraldehyde Fischer. C2 = ${tag ?? "?"} (CIP).`,
    svg: rowsToSvg(rows, [
      `${series}-глицеральдегид · Фишер`,
      `R/S: C2 = ${tag ?? "?"} (CIP)`,
      `${series}-ряд: OH у C2 ${series === "D" ? "справа" : "слева"}`,
    ], 260),
  };
}

function genericResult(input: ProjectionInput): ProjectionResult {
  const explicit = input.fischer?.centers;
  if (explicit && explicit.length > 0) {
    const rows: Row[] = [];
    const top = input.fischer?.top || "CHO";
    const bottom = input.fischer?.bottom || "CH₂OH";
    rows.push({ y: 46, center: top });
    explicit.forEach((center, i) => {
      const cip: Record<FischerSide, CipNode | null> = {
        top: ligand(center.top || top),
        right: ligand(center.right || "H"),
        bottom: ligand(center.bottom || bottom),
        left: ligand(center.left || "H"),
      };
      const tag = rsTag(cip);
      rows.push({
        y: 96 + i * 52,
        left: center.left || "H",
        right: center.right || "H",
        center: "C",
        tag: tag ? `C${i + 2} ${tag}` : "?",
      });
    });
    rows.push({ y: 96 + explicit.length * 52, center: bottom });
    return {
      kind: "fischer",
      fidelity: "educational",
      note: "Fischer по заданным центрам. R/S считается по CIP, где лиганды известны.",
      svg: rowsToSvg(rows, [`${input.name || "Молекула"} · Фишер`, "R/S — по CIP для заданных центров"], 200 + explicit.length * 52),
    };
  }

  const rows: Row[] = [
    { y: 50, center: input.fischer?.top || "CHO" },
    { y: 110, left: "?", right: "?", center: "C", tag: "?" },
    { y: 170, left: "?", right: "?", center: "C", tag: "?" },
    { y: 230, center: input.fischer?.bottom || "CH₂OH" },
  ];
  return {
    kind: "fischer",
    fidelity: "schematic",
    note: "Схема Фишера: стереохимия молекулы неизвестна, R/S и D/L не определяются — показан только скелет цепи.",
    svg: rowsToSvg(rows, [
      `${(input.name || "Молекула").slice(0, 26)} · Фишер (схема)`,
      "R/S: нет стереохимических данных",
      "горизонтальные связи — к наблюдателю",
    ], 340),
  };
}
