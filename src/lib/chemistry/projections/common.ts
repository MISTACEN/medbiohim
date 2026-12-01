/** Общие правила конформаций для Newman и sawhorse. */

/** Угол 0..300 с шагом 60; `conformation` — запасной вариант, если угол не задан. */
export function normalizeAngle(angle: number | undefined, conformation: "staggered" | "eclipsed" | undefined): number {
  if (typeof angle === "number" && Number.isFinite(angle)) {
    return ((Math.round(angle / 60) * 60) % 360 + 360) % 360;
  }
  return conformation === "eclipsed" ? 0 : 60;
}

/** 0/120/240 — заслонённая, 60/180/300 — заторможённая. */
export function conformationOf(angle: number): "staggered" | "eclipsed" {
  return angle % 120 === 0 ? "eclipsed" : "staggered";
}

export function conformationRu(angle: number): string {
  return conformationOf(angle) === "eclipsed" ? "заслонённая" : "заторможённая";
}
