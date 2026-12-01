/**
 * Общая математика проекций: одна и та же тетраэдрическая геометрия в 3D,
 * разные камеры — «вдоль связи» (Newman), косой вид (sawhorse) и кресло.
 * Так все три вида согласованы между собой и не рисуются «на глазок».
 */

export type Vec3 = readonly [number, number, number];

export const DEG = Math.PI / 180;

/** Длина связи C–C, Å. */
export const CC_BOND = 1.54;

/** Тетраэдрический угол, °. */
export const TETRA = 109.4712206;

/**
 * Число для SVG: два знака, без `-0` и без `NaN`.
 * Любая ошибка в геометрии превращается в 0, а не в «дыру» в разметке.
 */
export function n(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

/**
 * Направление заместителя тетраэдрического углерода.
 * Ось C–C направлена по +z; передний углерод «отворачивает» заместители от
 * наблюдателя (−z), задний — наоборот (+z).
 */
export function tetraArm(thetaDeg: number, side: "front" | "back"): Vec3 {
  const t = thetaDeg * DEG;
  const spread = Math.sin(TETRA * DEG); // 0.9428
  const lean = Math.cos(TETRA * DEG) * (side === "front" ? -1 : 1); // ∓1/3
  return [spread * Math.cos(t), spread * Math.sin(t), lean];
}

/** Newman: смотрим строго вдоль оси C–C, глубина просто отбрасывается. */
export function projectAlongBond(v: Vec3): readonly [number, number] {
  return [v[0], -v[1]];
}

const CHAIR_PITCH = 20 * DEG;

/** Кресло: вид чуть сверху на конформер D3d циклогексана. */
export function projectChair(v: Vec3): readonly [number, number] {
  const y = v[1] * Math.cos(CHAIR_PITCH) + v[2] * Math.sin(CHAIR_PITCH);
  return [v[0], -y];
}

/** Вершина кресла: положение в проекции + признак «вверх» (axial смотрит вверх). */
export interface ChairSite {
  /** Номер углерода 1..6 (для подписей). */
  carbon: number;
  x: number;
  y: number;
  /** true — этот углерод «вверх»: его аксиальная связь смотрит вверх. */
  up: boolean;
  theta: number;
}

/**
 * Шесть вершин кресла. Кольцевой флип = z → −z: углероды остаются на своих
 * местах, но каждый узел меняет «вверх/вниз», то есть все ax и eq меняются
 * местами — как и происходит при флипе. Сам шестиугольник зеркалится.
 */
export function chairSites(flipped: boolean): ChairSite[] {
  const radius = 1.46;
  const lift = 0.25;
  return Array.from({ length: 6 }, (_, i) => {
    const theta = 60 * i * DEG;
    const base = i % 2 === 0 ? lift : -lift;
    const z = flipped ? -base : base;
    const [x, y] = projectChair([radius * Math.cos(theta), radius * Math.sin(theta), z]);
    return { carbon: i + 1, x, y, up: z > 0, theta };
  });
}

/** Аксиальное направление: строго вверх для «верхнего» углерода, вниз — для «нижнего». */
export function chairAxial(up: boolean): Vec3 {
  return [0, 0, up ? 1 : -1];
}

/** Экваториальное направление: наружу от центра и в противоположную сторону по z. */
export function chairEquatorial(theta: number, up: boolean): Vec3 {
  const spread = Math.sin(TETRA * DEG);
  const lean = Math.abs(Math.cos(TETRA * DEG)) * (up ? -1 : 1);
  return [spread * Math.cos(theta), spread * Math.sin(theta), lean];
}
