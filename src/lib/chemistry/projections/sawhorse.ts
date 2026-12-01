import type { ProjectionInput, ProjectionResult, Triple } from "./types";
import { conformationRu, normalizeAngle } from "./common";
import { dot, line, svgWrap, text } from "./svg";

const FRONT: [number, number] = [110, 202];
const BOND_ANGLE = -30; // ось C–C: вверх-вправо, как в учебнике
const BOND_LEN = 96;
const ARM_LEN = 46;
const LABEL_GAP = 14;
const ARMS = [-90, 30, 150]; // Y-образный веер: вверх, вниз-вправо, вниз-влево

/**
 * Sawhorse: косой вид вдоль C–C. Ось связи лежит в плоскости листа, поэтому
 * видны оба углерода; у каждого — три заместителя под 120°, у заднего веер
 * повёрнут на угол (60° — заторможённая, 0° — заслонённая).
 * Это принципиально не Newman: там связь смотрит в глаз и виден один круг.
 */
export function renderSawhorse(input: ProjectionInput): ProjectionResult {
  const angle = normalizeAngle(input.sawhorse?.angle, input.sawhorse?.conformation);
  const front = input.sawhorse?.front ?? ["H", "H", "H"];
  const back = input.sawhorse?.back ?? ["H", "H", "H"];
  const confRu = conformationRu(angle);
  return {
    kind: "sawhorse",
    fidelity: input.sawhorse ? "educational" : "approximate",
    note: `Sawhorse · ${confRu} (поворот ${angle}°) · косой вид вдоль связи C–C${input.sawhorse ? "" : "; заместители по умолчанию — H"}.`,
    svg: sawhorseSvg(front, back, angle, input.name || "C–C", confRu),
  };
}

function pointAt(origin: [number, number], angleDeg: number, len: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [origin[0] + Math.cos(rad) * len, origin[1] + Math.sin(rad) * len];
}

function sawhorseSvg(front: Triple, back: Triple, angle: number, label: string, confRu: string): string {
  const backC = pointAt(FRONT, BOND_ANGLE, BOND_LEN);
  const parts: string[] = [line(FRONT[0], FRONT[1], backC[0], backC[1], "#111", 2.8)];

  const fan = (origin: [number, number], groups: Triple, offset: number, color: string) => {
    groups.forEach((group, i) => {
      const dir = ARMS[i] + offset;
      const tip = pointAt(origin, dir, ARM_LEN);
      const lab = pointAt(origin, dir, ARM_LEN + LABEL_GAP);
      parts.push(line(origin[0], origin[1], tip[0], tip[1], color, 2.2));
      const anchor = Math.cos((dir * Math.PI) / 180) > 0.25 ? "start" : Math.cos((dir * Math.PI) / 180) < -0.25 ? "end" : "middle";
      parts.push(text(lab[0], lab[1] + 4, group, { size: 13, fill: color, anchor }));
    });
  };

  fan(FRONT, front, 0, "#111");
  fan(backC, back, angle, "#2563eb");

  parts.push(dot(FRONT[0], FRONT[1], 4.5, "#111"));
  parts.push(dot(backC[0], backC[1], 5.5, "#fff", "#111"));
  parts.push(text(FRONT[0] - 4, FRONT[1] + 20, "C1", { size: 10, fill: "#94a3b8" }));
  parts.push(text(backC[0] + 8, backC[1] + 20, "C2", { size: 10, fill: "#94a3b8" }));

  parts.push(text(160, 300, `${label} · Sawhorse · ${confRu} (${angle}°)`, { size: 12, fill: "#555" }));
  parts.push(text(160, 318, `front C1: ${front.join(" – ")} · back C2: ${back.join(" – ")}`, { size: 10, fill: "#94a3b8" }));
  parts.push(text(160, 334, "ось C–C в плоскости листа · 120° между заместителями", { size: 10, fill: "#94a3b8" }));
  return svgWrap(parts.join(""), 320, 348);
}
