import type { ProjectionInput, ProjectionKind, ProjectionResult } from "./types";
import { inspectMolecule, projectionApplicability } from "./capability";
import { panelSvg } from "./svg";
import { renderFischer } from "./fischer";
import { renderHaworth } from "./haworth";
import { renderNewman } from "./newman";
import { renderSawhorse } from "./sawhorse";
import { renderChair } from "./chair";

export type { ProjectionInput, ProjectionKind, ProjectionResult, ProjectionFidelity, Triple } from "./types";
export { inspectMolecule, projectionApplicability } from "./capability";

/** Вкладки проекций в порядке показа (ключ + подпись). */
export const PROJECTION_TABS: Array<{ key: ProjectionKind; label: string }> = [
  { key: "fischer", label: "Fischer" },
  { key: "haworth", label: "Haworth" },
  { key: "newman", label: "Newman" },
  { key: "sawhorse", label: "Sawhorse" },
  { key: "chair", label: "Кресло" },
];

const TITLE: Record<ProjectionKind, string> = {
  fischer: "Проекция Фишера",
  haworth: "Проекция Хоуорса",
  newman: "Проекция Ньюмена",
  sawhorse: "Косая проекция (sawhorse)",
  chair: "Кресло циклогексана",
};

export function renderProjection(kind: ProjectionKind, input: ProjectionInput): ProjectionResult {
  const result = render(kind, input);
  const applicability = projectionApplicability(kind, inspectMolecule(input));
  if (applicability.applies) return { ...result, applicable: true };

  const name = input.name || input.formula || "эта молекула";
  return {
    kind,
    fidelity: "schematic",
    applicable: false,
    note: applicability.note,
    svg: panelSvg(`${TITLE[kind]} не применима`, [
      applicability.note || "Для этой молекулы проекция бессмысленна.",
      `Молекула: ${name}.`,
    ], "Выберите другую проекцию: 2D-формулу, VSEPR или карточку вещества."),
  };
}

function render(kind: ProjectionKind, input: ProjectionInput): ProjectionResult {
  switch (kind) {
    case "fischer":
      return renderFischer(input);
    case "haworth":
      return renderHaworth(input);
    case "newman":
      return renderNewman(input);
    case "sawhorse":
      return renderSawhorse(input);
    case "chair":
      return renderChair(input);
    default:
      return renderFischer(input);
  }
}
