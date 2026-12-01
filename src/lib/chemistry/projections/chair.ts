import type { ProjectionInput, ProjectionResult } from "./types";
import { chairAxial, chairEquatorial, chairSites, projectChair } from "./geometry";
import { line, polygon, svgWrap, text } from "./svg";

const S = 62; // px на Å
const CX = 190;
const CY = 160;
const AX_LEN = 46;
const EQ_LEN = 40;

interface Substituents {
  ax: string;
  eq: string;
}

/**
 * Кресло циклогексана: явные ax/eq у каждого углерода, чередование вверх/вниз
 * по кольцу и кольцевой флип (все ax ↔ eq).
 */
export function renderChair(input: ProjectionInput): ProjectionResult {
  const flipped = input.chair?.flipped ?? false;
  const key = `${input.name || ""} ${input.smiles || ""}`.toLowerCase();
  const methyl = /methylcyclohexane|метилциклогексан/.test(key);

  const groups = new Map<number, Substituents>();
  for (const row of input.chair?.substituents ?? []) {
    groups.set(((row.carbon - 1 + 6) % 6) + 1, { ax: row.ax ?? "H", eq: row.eq ?? "H" });
  }
  if (methyl && !groups.has(1)) groups.set(1, { ax: "H", eq: "Me" });
  for (let carbon = 1; carbon <= 6; carbon += 1) {
    if (!groups.has(carbon)) groups.set(carbon, { ax: "H", eq: "H" });
  }

  const note = methyl
    ? flipped
      ? "Метилциклогексан: после флипа Me ушёл в аксиальное положение (ax) — менее выгодный конформер."
      : "Метилциклогексан: Me в экваториальном положении (eq) — устойчивее аксиального примерно на 7 кДж/моль."
    : `Кресло циклогексана${flipped ? " после кольцевого флипа: все ax ↔ eq" : ""}. ax — вертикально, eq — наклонно.`;

  return {
    kind: "chair",
    fidelity: "educational",
    note,
    svg: chairSvg(flipped, groups),
  };
}

function chairSvg(flipped: boolean, groups: Map<number, Substituents>): string {
  const sites = chairSites(flipped);
  const points = sites.map((site) => [CX + site.x * S, CY + site.y * S] as [number, number]);
  const parts: string[] = [polygon(points, "#111", "#fcfcfc", 2.4)];
  const alternation: string[] = [];

  for (const site of sites) {
    const [px, py] = [CX + site.x * S, CY + site.y * S];
    const raw = groups.get(site.carbon) ?? { ax: "H", eq: "H" };
    // флип: заместитель, стоявший ax, оказывается eq и наоборот
    const pair: Substituents = flipped ? { ax: raw.eq, eq: raw.ax } : raw;
    alternation.push(`C${site.carbon}${site.up ? "↑" : "↓"}`);

    const axialDir = normalized(projectChair(chairAxial(site.up)));
    const eqDir = normalized(projectChair(chairEquatorial(site.theta, site.up)));

    parts.push(...substituent(px, py, axialDir, AX_LEN, pair.ax, "ax", "#111"));
    parts.push(...substituent(px, py, eqDir, EQ_LEN, pair.eq, "eq", "#2563eb"));
    parts.push(text(px + 7, py - 6, `${site.carbon}`, { size: 9, fill: "#cbd5e1" }));
  }

  const legend = flipped ? "флип: ax ↔ eq у всех шести углеродов" : "ax — вертикальная связь, eq — наклонная";
  parts.push(text(CX, 318, `Циклогексан · кресло${flipped ? " (после флипа)" : ""}`, { size: 12, fill: "#555" }));
  parts.push(text(CX, 336, `вверх/вниз по кольцу: ${alternation.join(" ")}`, { size: 10, fill: "#94a3b8" }));
  parts.push(text(CX, 352, legend, { size: 10, fill: "#94a3b8" }));
  return svgWrap(parts.join(""), 380, 366);
}

function normalized([x, y]: readonly [number, number]): [number, number] {
  const len = Math.hypot(x, y);
  if (!Number.isFinite(len) || len < 1e-6) return [0, -1];
  return [x / len, y / len];
}

function substituent(
  px: number,
  py: number,
  dir: [number, number],
  len: number,
  group: string,
  tag: "ax" | "eq",
  color: string,
): string[] {
  const tip: [number, number] = [px + dir[0] * len, py + dir[1] * len];
  const label: [number, number] = [px + dir[0] * (len + 13), py + dir[1] * (len + 13)];
  const tagPos: [number, number] = [px + dir[0] * (len * 0.55) - dir[1] * 9, py + dir[1] * (len * 0.55) + dir[0] * 9];
  const heavy = group !== "H";
  return [
    line(px, py, tip[0], tip[1], color, heavy ? 2 : 1.1),
    text(label[0], label[1] + 4, group, { size: heavy ? 13 : 10, weight: heavy ? "600" : "normal", fill: heavy ? color : "#94a3b8" }),
    text(tagPos[0], tagPos[1] + 3, tag, { size: 9, fill: color, weight: "600" }),
  ];
}
