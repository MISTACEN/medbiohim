import type { ProjectionInput, ProjectionResult, Triple } from "./types";
import { conformationOf, normalizeAngle } from "./common";
import { line, svgWrap, text } from "./svg";

const CX = 160;
const CY = 160;
const R = 66;
const FRONT_ANGLES = [-90, 30, 150];

/**
 * Newman: вид строго вдоль связи C–C. Угол поворота заднего углерода кратен 60°:
 * 0° — заслонённая (eclipsed), 60° — заторможённая (staggered).
 */
export function renderNewman(input: ProjectionInput): ProjectionResult {
  const angle = normalizeAngle(input.newman?.angle, input.newman?.conformation);
  const front = input.newman?.front ?? ["H", "H", "H"];
  const back = input.newman?.back ?? ["H", "H", "H"];
  const conf = conformationOf(angle);
  const label = input.name || "C–C";
  const confRu = conf === "eclipsed" ? "заслонённая" : "заторможённая";
  return {
    kind: "newman",
    fidelity: input.newman ? "educational" : "approximate",
    note: `Newman · ${confRu} (поворот ${angle}°) · вид вдоль связи C–C${input.newman ? "" : "; заместители по умолчанию — H"}.`,
    svg: newmanSvg(front, back, angle, label, confRu),
  };
}

function polar(angleDeg: number, radius: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [CX + Math.cos(rad) * radius, CY + Math.sin(rad) * radius];
}

function newmanSvg(front: Triple, back: Triple, angle: number, label: string, confRu: string): string {
  const parts: string[] = [
    `<circle cx="${CX}" cy="${CY}" r="${R}" fill="#fff" stroke="#111" stroke-width="2.5"/>`,
    `<circle cx="${CX}" cy="${CY}" r="4" fill="#111"/>`,
  ];

  // Передний углерод: три связи из центра, подписи ближе к кольцу.
  FRONT_ANGLES.forEach((a, i) => {
    const [x2, y2] = polar(a, R - 4);
    const [tx, ty] = polar(a, R + 16);
    parts.push(line(CX, CY, x2, y2, "#111", 2.2));
    parts.push(text(tx, ty + 4, front[i], { size: 13, weight: "600" }));
  });

  // Задний углерод спрятан за передним: видны только вышедшие из-за него связи.
  FRONT_ANGLES.forEach((a, i) => {
    const shifted = a + angle;
    const [x1, y1] = polar(shifted, R + 4);
    const [x2, y2] = polar(shifted, R + 40);
    const [tx, ty] = polar(shifted, R + 52);
    parts.push(line(x1, y1, x2, y2, "#2563eb", 2.2));
    parts.push(text(tx, ty + 4, back[i], { size: 13, fill: "#2563eb" }));
  });

  parts.push(text(CX, 306, `${label} · Newman · ${confRu} (${angle}°)`, { size: 12, fill: "#555" }));
  parts.push(text(CX, 324, `front: ${front.join(" – ")} · back: ${back.join(" – ")}`, { size: 10, fill: "#94a3b8" }));
  parts.push(text(CX, 340, "передний ● чёрный · задний ● синий · поворот кратен 60°", { size: 10, fill: "#94a3b8" }));
  return svgWrap(parts.join(""), 320, 352);
}
