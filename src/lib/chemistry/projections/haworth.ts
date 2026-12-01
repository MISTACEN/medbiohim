import type { ProjectionInput, ProjectionResult } from "./types";
import { inspectMolecule } from "./capability";
import { line, polygon, svgWrap, text } from "./svg";

const W = 360;

interface Group {
  /** 1..5 — углероды кольца (0 — кольцевой кислород). */
  vertex: number;
  group: string;
  direction: "up" | "down";
}

/** Пиранозное кольцо: O вверху справа, C1 справа, дальше по часовой стрелке. */
const RING: Array<[number, number]> = [
  [246, 118], // 0 — O
  [252, 172], // 1 — C1 (аномерный)
  [198, 204], // 2 — C2
  [118, 204], // 3 — C3
  [64, 172], // 4 — C4
  [70, 118], // 5 — C5
];
const CENTER: [number, number] = [154, 150];

/**
 * Haworth: заместители показаны строго up/down относительно плоскости кольца,
 * у аномерного центра C1 — α (вниз) или β (вверх) для D-ряда.
 */
export function renderHaworth(input: ProjectionInput): ProjectionResult {
  const key = `${input.name || ""} ${input.smiles || ""}`.toLowerCase();
  const info = inspectMolecule(input);
  const furanose =
    /фруктоз|fructose|рибоз|ribose|дезоксирибоз|deoxyribose/.test(key) ||
    (info.ringSizes.includes(5) && !info.ringSizes.includes(6));
  const anomer = input.haworth?.anomer || "alpha";
  const isGlucose = /глюкоз|glucose/.test(key);

  if (furanose) return furanoseResult(input, anomer);
  if (isGlucose) return pyranoseResult(input, anomer, "D", true);
  if (info.ringSizes.includes(6)) return pyranoseResult(input, anomer, "D", false);
  return genericRing(input, anomer);
}

function pyranoseResult(input: ProjectionInput, anomer: "alpha" | "beta", series: "D" | "L", exact: boolean): ProjectionResult {
  // D-глюкоза: C1 — аномерный OH, C2 OH вниз, C3 OH вверх, C4 OH вниз, C5 CH₂OH вверх.
  const defaults: Group[] = [
    { vertex: 1, group: "OH", direction: anomer === "beta" ? "up" : "down" },
    { vertex: 2, group: "OH", direction: "down" },
    { vertex: 3, group: "OH", direction: "up" },
    { vertex: 4, group: "OH", direction: "down" },
    { vertex: 5, group: "CH₂OH", direction: "up" },
  ];
  const custom = input.haworth?.ring;
  const groups = custom && custom.length
    ? custom.slice(0, 5).map((row, i) => ({ vertex: i + 1, group: row.group, direction: row.direction }))
    : defaults;
  const name = input.name || "D-Glucose";
  return {
    kind: "haworth",
    fidelity: exact ? "educational" : "approximate",
    note: exact
      ? `${series}-Glucopyranose, аномер ${anomer === "alpha" ? "α" : "β"}: заместители up/down относительно плоскости кольца.`
      : `Пиранозное кольцо (${name}): up/down заданы по умолчанию — проверьте конфигурацию по источнику.`,
    svg: pyranoseSvg(groups, anomer, series, exact),
  };
}

function pyranoseSvg(groups: Group[], anomer: "alpha" | "beta", series: "D" | "L", exact: boolean): string {
  const parts: string[] = [polygon(RING, "#111", "#fcfcfc", 2.2)];
  // утолщённые «передние» связи кольца — так Haworth читается как перспектива
  for (let i = 1; i <= 3; i += 1) {
    parts.push(line(RING[i][0], RING[i][1], RING[i + 1][0], RING[i + 1][1], "#111", 3.4));
  }
  parts.push(text(RING[0][0] + 18, RING[0][1] - 18, "O", { weight: "700", size: 15 }));

  const byVertex = new Map<number, Group>(groups.map((g) => [g.vertex, g]));
  for (let idx = 1; idx <= 5; idx += 1) {
    const [x, y] = RING[idx];
    const main = byVertex.get(idx);
    for (const side of ["up", "down"] as const) {
      const isMain = main?.direction === side;
      const label = isMain ? main?.group : "H";
      if (!label) continue;
      const dy = side === "up" ? -46 : 46;
      parts.push(line(x, y, x, y + dy, "#111", isMain ? 2 : 1.2));
      parts.push(
        text(x, y + dy + (side === "up" ? -8 : 16), label, {
          size: isMain ? 13 : 10,
          weight: isMain ? "600" : "normal",
          fill: isMain ? "#111" : "#94a3b8",
        }),
      );
    }
    // номер углерода ставим внутрь кольца, чтобы не наезжать на подписи заместителей
    const dx = CENTER[0] - x;
    const dy = CENTER[1] - y;
    const len = Math.hypot(dx, dy) || 1;
    parts.push(text(x + (dx / len) * 19, y + (dy / len) * 19 + 3, `C${idx}`, { size: 9, fill: "#94a3b8" }));
  }

  parts.push(text(190, 300, `${series}-пираноза · ${anomer === "alpha" ? "α" : "β"}-аномер · Haworth`, { size: 12, fill: "#555" }));
  parts.push(text(190, 320, "up — над плоскостью кольца, down — под ней", { size: 10, fill: "#94a3b8" }));
  if (!exact) parts.push(text(190, 336, "схема: конфигурация заместителей не подтверждена", { size: 10, fill: "#b45309" }));
  return svgWrap(parts.join(""), W, exact ? 340 : 350);
}

function furanoseResult(input: ProjectionInput, anomer: "alpha" | "beta"): ProjectionResult {
  const center: [number, number] = [186, 150];
  const r = 62;
  const vertices = Array.from({ length: 5 }, (_, i) => {
    const t = ((-90 + i * 72) * Math.PI) / 180;
    return [center[0] + r * Math.cos(t), center[1] + r * Math.sin(t)] as [number, number];
  });
  const parts: string[] = [polygon(vertices, "#111", "#fcfcfc", 2.2)];
  parts.push(text(vertices[0][0], vertices[0][1] - 6, "O", { weight: "700", size: 15 }));
  for (let i = 1; i < 5; i += 1) {
    const [x, y] = vertices[i];
    const dir = i <= 2 ? 1 : -1;
    parts.push(line(x, y, x, y + dir * 44, "#111", 1.4));
    parts.push(text(x, y + dir * 44 + (dir > 0 ? 14 : -6), "?", { size: 13, fill: "#475569" }));
    parts.push(text(x, y + dir * 44 + (dir > 0 ? 28 : -20), dir > 0 ? "↓ down" : "↑ up", { size: 9, fill: "#94a3b8" }));
  }
  parts.push(text(190, 292, `Фураноза · ${anomer === "alpha" ? "α" : "β"}-аномер (схема)`, { size: 12, fill: "#555" }));
  parts.push(text(190, 312, "конфигурация заместителей не подтверждена — сверьте с источником", { size: 10, fill: "#b45309" }));
  return {
    kind: "haworth",
    fidelity: "schematic",
    note: `Фуранозное кольцо (${input.name || "сахар"}): показана только схема Haworth, α/β-аномер у C2, конфигурация заместителей не выводится автоматически.`,
    svg: svgWrap(parts.join(""), W, 330),
  };
}

function genericRing(input: ProjectionInput, anomer: "alpha" | "beta"): ProjectionResult {
  const parts: string[] = [polygon(RING, "#94a3b8", "#fcfcfc", 2)];
  parts.push(text(RING[0][0] + 14, RING[0][1] - 8, "O", { weight: "700", size: 15, fill: "#94a3b8" }));
  parts.push(text(154, 150, "?", { size: 26, fill: "#cbd5e1", weight: "600" }));
  parts.push(text(190, 286, `${(input.name || "Молекула").slice(0, 26)} · Haworth (схема)`, { size: 12, fill: "#555" }));
  parts.push(text(190, 306, `аномер ${anomer === "alpha" ? "α" : "β"} не определён: нет стереохимии кольца`, { size: 10, fill: "#94a3b8" }));
  return {
    kind: "haworth",
    fidelity: "schematic",
    note: "Haworth: в молекуле есть кольцо, но конфигурация заместителей неизвестна — показан только контур пиранозы.",
    svg: svgWrap(parts.join(""), W, 330),
  };
}
