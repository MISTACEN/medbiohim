/**
 * Сложные графические задания (пак 7, стр. 49): детерминированная проверка
 * кликов по рисунку химической задачи.
 *
 * Задание — это рисунок (схема установки, график титрования, структурная
 * формула на скан-странице) и области на нём в процентах от ширины/высоты.
 * Область — прямоугольник или эллипс (его описывает рамка w×h). Студент либо
 * выбирает одну область (например, «где точка эквивалентности»), либо несколько
 * в любом порядке, либо в заданном порядке (цепочка узлов схемы).
 *
 * Проверка чистая: координаты в процентах, никакого DOM и канваса, поэтому
 * одинаково работает в тесте, на клиенте и в воркере.
 */

export type GraphicZoneShape = "rect" | "ellipse";

export type GraphicZone = {
  id: string;
  label?: string;
  shape?: GraphicZoneShape;
  /** Левый верхний угол рамки (или центр для ellipse) в % от ширины/высоты. */
  x: number;
  y: number;
  /** Ширина/высота рамки для rect; полуоси×2 для ellipse. */
  w: number;
  h: number;
};

export type GraphicTask = {
  /** Идентификатор рисунка (img/… или upload id) — для отчётности. */
  figure: string;
  zones: GraphicZone[];
  /** Правильные области. В одиночном режиме — одна, в множественном — все нужные. */
  correctZoneIds: string[];
  /** Несколько кликов (по нескольким областям). */
  multiple?: boolean;
  /** Порядок кликов важен (для цепочек на схеме). */
  orderMatters?: boolean;
  /** Расширение областей в процентах с каждой стороны — «прощающий» допуск. */
  tolerance?: number;
  /** Подпись задания, уходит в разбор. */
  prompt?: string;
};

export type GraphicPoint = { x: number; y: number };

export type NormalizedGraphicTask = GraphicTask & {
  multiple: boolean;
  orderMatters: boolean;
  tolerance: number;
  normalizedZones: Array<GraphicZone & { shape: "rect" | "ellipse"; label: string }>;
};

export type GraphicValidation = {
  ok: boolean;
  problems: string[];
  warnings: string[];
};

export type ClickVerdict = {
  index: number;
  point: GraphicPoint;
  zoneId: string | null;
  zoneLabel: string | null;
  expectedId: string | null;
  ok: boolean;
  message: string;
};

export type GraphicGrade = {
  correct: boolean;
  score: number;
  percent: number;
  required: number;
  hits: number;
  misses: number;
  extra: number;
  clicks: ClickVerdict[];
  feedback: string;
};

function clampNumber(value: unknown, fallback: number): number {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

/** Приводит задание к полному виду с значениями по умолчанию. */
export function normalizeGraphicTask(task: GraphicTask): NormalizedGraphicTask {
  return {
    ...task,
    multiple: Boolean(task.multiple),
    orderMatters: Boolean(task.orderMatters),
    tolerance: Math.max(0, clampNumber(task.tolerance, 0)),
    normalizedZones: (task.zones ?? []).map((zone) => ({
      ...zone,
      shape: zone.shape === "ellipse" ? "ellipse" : "rect",
      label: zone.label ?? zone.id,
    })),
  };
}

function zoneBox(zone: GraphicZone): { x1: number; y1: number; x2: number; y2: number } {
  const w = Math.abs(zone.w);
  const h = Math.abs(zone.h);
  return { x1: zone.x, y1: zone.y, x2: zone.x + w, y2: zone.y + h };
}

function zoneArea(zone: GraphicZone): number {
  return Math.abs(zone.w) * Math.abs(zone.h);
}

/** Точка внутри области с учётом допуска (в процентах). */
export function zoneContains(zone: GraphicZone, point: GraphicPoint, tolerance = 0): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
  const shape = zone.shape === "ellipse" ? "ellipse" : "rect";
  const w = Math.abs(zone.w);
  const h = Math.abs(zone.h);
  if (w <= 0 || h <= 0) return false;
  if (shape === "ellipse") {
    const cx = zone.x + w / 2;
    const cy = zone.y + h / 2;
    const rx = w / 2 + tolerance;
    const ry = h / 2 + tolerance;
    if (rx <= 0 || ry <= 0) return false;
    return ((point.x - cx) / rx) ** 2 + ((point.y - cy) / ry) ** 2 <= 1 + 1e-9;
  }
  const box = zoneBox(zone);
  return (
    point.x >= box.x1 - tolerance &&
    point.x <= box.x2 + tolerance &&
    point.y >= box.y1 - tolerance &&
    point.y <= box.y2 + tolerance
  );
}

/** Какая область накрывает точку; при пересечении берётся самая маленькая. */
export function findZoneAt(task: GraphicTask, point: GraphicPoint): GraphicZone | null {
  const normalized = normalizeGraphicTask(task);
  const hits = normalized.normalizedZones.filter((zone) => zoneContains(zone, point, normalized.tolerance));
  if (!hits.length) return null;
  return [...hits].sort((a, b) => zoneArea(a) - zoneArea(b))[0];
}

function rectsOverlap(a: GraphicZone, b: GraphicZone, gap = 0): boolean {
  const ba = zoneBox(a);
  const bb = zoneBox(b);
  return ba.x1 < bb.x2 + gap && bb.x1 < ba.x2 + gap && ba.y1 < bb.y2 + gap && bb.y1 < ba.y2 + gap;
}

/**
 * Проверяет описание задания до показа студенту: координаты в 0…100,
 * идентификаторы уникальны, правильные области существуют, режимы согласованы.
 */
export function validateGraphicTask(task: GraphicTask): GraphicValidation {
  const normalized = normalizeGraphicTask(task);
  const problems: string[] = [];
  const warnings: string[] = [];
  const zones = normalized.normalizedZones;

  if (!String(task.figure ?? "").trim()) problems.push("Не указан рисунок задания");
  if (!zones.length) problems.push("У задания нет ни одной области на рисунке");

  const seen = new Set<string>();
  for (const zone of zones) {
    if (!zone.id) problems.push("У области пустой идентификатор");
    if (seen.has(zone.id)) problems.push(`Идентификатор области «${zone.id}» повторяется`);
    seen.add(zone.id);
    if (zone.x < 0 || zone.y < 0 || zone.x > 100 || zone.y > 100) {
      problems.push(`Область «${zone.id}» начинается за пределами рисунка (${zone.x}×${zone.y})`);
    }
    if (zone.w <= 0 || zone.h <= 0) {
      problems.push(`У области «${zone.id}» неположительный размер`);
    }
    if (zone.x + zone.w > 100.5 || zone.y + zone.h > 100.5) {
      warnings.push(`Область «${zone.id}» выходит за правый/нижний край рисунка`);
    }
  }

  const correct = task.correctZoneIds ?? [];
  if (!correct.length) problems.push("Не указаны правильные области");
  if (!normalized.multiple && correct.length > 1) {
    problems.push("В одиночном задании верной может быть только одна область");
  }
  if (new Set(correct).size !== correct.length) {
    problems.push("Правильные области перечислены с повторами");
  }
  for (const id of correct) {
    if (!seen.has(id)) problems.push(`Правильная область «${id}» отсутствует в списке областей`);
  }
  if (normalized.orderMatters && !normalized.multiple) {
    problems.push("Порядок имеет смысл только в задании с несколькими кликами");
  }

  for (let i = 0; i < zones.length; i += 1) {
    for (let j = i + 1; j < zones.length; j += 1) {
      const bothCorrect = correct.includes(zones[i].id) && correct.includes(zones[j].id);
      if (bothCorrect && rectsOverlap(zones[i], zones[j])) {
        warnings.push(`Правильные области «${zones[i].id}» и «${zones[j].id}» пересекаются`);
      }
    }
  }

  return { ok: problems.length === 0, problems, warnings };
}

function pointInBounds(point: GraphicPoint): boolean {
  return (
    Number.isFinite(point.x) &&
    Number.isFinite(point.y) &&
    point.x >= 0 &&
    point.x <= 100 &&
    point.y >= 0 &&
    point.y <= 100
  );
}

function verdict(index: number, point: GraphicPoint, zone: ReturnType<typeof findZoneAt>, expectedId: string | null, ok: boolean, message: string): ClickVerdict {
  return {
    index,
    point,
    zoneId: zone?.id ?? null,
    zoneLabel: zone?.label ?? null,
    expectedId,
    ok,
    message,
  };
}

/**
 * Проверяет клики студента. Одиночное задание ждёт один клик в правильную
 * область; множественное — по клику в каждую нужную область (в любом порядке
 * или в заданном, если `orderMatters`). Лишние и промахнувшиеся клики
 * учитываются в знаменателе — «кликнуть везде» не даёт полный балл.
 */
export function gradeGraphicTask(task: GraphicTask, input: GraphicPoint | GraphicPoint[]): GraphicGrade {
  const normalized = normalizeGraphicTask(task);
  const clicks = (Array.isArray(input) ? input : [input]).filter(Boolean) as GraphicPoint[];
  const correctIds = [...new Set(task.correctZoneIds ?? [])];
  const required = normalized.multiple ? correctIds.length : Math.min(1, correctIds.length);
  const zoneById = new Map(normalized.normalizedZones.map((zone) => [zone.id, zone]));
  const verdicts: ClickVerdict[] = [];
  let hits = 0;
  let misses = 0;
  let extra = 0;

  const labelOf = (id: string | null): string | null => (id ? zoneById.get(id)?.label ?? id : null);

  if (!required) {
    return {
      correct: false,
      score: 0,
      percent: 0,
      required: 0,
      hits: 0,
      misses: clicks.length,
      extra: 0,
      clicks: [],
      feedback: "В задании не указана правильная область.",
    };
  }

  if (!normalized.multiple) {
    const expectedId = correctIds[0];
    clicks.forEach((point, index) => {
      const zone = pointInBounds(point) ? findZoneAt(task, point) : null;
      if (index === 0) {
        const ok = zone?.id === expectedId;
        if (ok) hits += 1;
        else misses += 1;
        verdicts.push(
          verdict(
            index,
            point,
            zone,
            expectedId,
            ok,
            ok
              ? `Клик попал в область «${labelOf(zone.id)}» — верно.`
              : zone
                ? `Клик попал в «${labelOf(zone.id)}», а нужна область «${labelOf(expectedId)}».`
                : "Клик не попал ни в одну область рисунка.",
          ),
        );
      } else {
        extra += 1;
        verdicts.push(verdict(index, point, zone, expectedId, false, "Лишний клик: в этом задании нужен один ответ."));
      }
    });
    if (!clicks.length) {
      misses += 1;
      verdicts.push(verdict(0, { x: NaN, y: NaN }, null, expectedId, false, "Ответ не дан: кликните по области рисунка."));
    }
  } else if (normalized.orderMatters) {
    clicks.forEach((point, index) => {
      const zone = pointInBounds(point) ? findZoneAt(task, point) : null;
      const expectedId = index < correctIds.length ? correctIds[index] : null;
      if (!expectedId) {
        extra += 1;
        verdicts.push(verdict(index, point, zone, null, false, "Лишний клик: все нужные области уже отмечены."));
        return;
      }
      const ok = zone?.id === expectedId;
      if (ok) hits += 1;
      else misses += 1;
      verdicts.push(
        verdict(
          index,
          point,
          zone,
          expectedId,
          ok,
          ok
            ? `Шаг ${index + 1}: область «${labelOf(zone.id)}» — верно.`
            : `Шаг ${index + 1}: здесь нужна область «${labelOf(expectedId)}», а выбрано ${
                zone ? `«${labelOf(zone.id)}»` : "мимо рисунка"
              }.`,
        ),
      );
    });
    if (clicks.length < correctIds.length) {
      for (let index = clicks.length; index < correctIds.length; index += 1) {
        misses += 1;
        verdicts.push(verdict(index, { x: NaN, y: NaN }, null, correctIds[index], false, `Шаг ${index + 1} не выполнен: нужна область «${labelOf(correctIds[index])}».`));
      }
    }
  } else {
    const hitIds = new Set<string>();
    clicks.forEach((point, index) => {
      const zone = pointInBounds(point) ? findZoneAt(task, point) : null;
      if (!zone) {
        misses += 1;
        verdicts.push(verdict(index, point, zone, null, false, "Клик не попал ни в одну область рисунка."));
        return;
      }
      if (!correctIds.includes(zone.id)) {
        misses += 1;
        verdicts.push(verdict(index, point, zone, null, false, `Область «${labelOf(zone.id)}» неверна.`));
        return;
      }
      if (hitIds.has(zone.id)) {
        extra += 1;
        verdicts.push(verdict(index, point, zone, zone.id, false, `Область «${labelOf(zone.id)}» отмечена повторно.`));
        return;
      }
      hitIds.add(zone.id);
      hits += 1;
      verdicts.push(verdict(index, point, zone, zone.id, true, `Область «${labelOf(zone.id)}» отмечена верно.`));
    });
    const missedIds = correctIds.filter((id) => !hitIds.has(id));
    for (const id of missedIds) {
      misses += 1;
      verdicts.push(verdict(clicks.length + missedIds.indexOf(id), { x: NaN, y: NaN }, null, id, false, `Не отмечена нужная область «${labelOf(id)}».`));
    }
  }

  const denominator = required + misses + extra;
  const score = denominator ? Math.max(0, Math.min(1, hits / denominator)) : 0;
  const correct = hits === required && misses === 0 && extra === 0;
  const parts: string[] = [];
  if (correct) {
    parts.push(required === 1 ? "Область выбрана верно." : `Все нужные области отмечены (${required} из ${required}).`);
  } else {
    parts.push(`Верно областей: ${hits} из ${required}.`);
    if (misses) parts.push(`Промахов/ошибок: ${misses}.`);
    if (extra) parts.push(`Лишних кликов: ${extra}.`);
    const firstBad = verdicts.find((item) => !item.ok);
    if (firstBad) parts.push(firstBad.message);
  }

  return {
    correct,
    score,
    percent: Math.round(score * 100),
    required,
    hits,
    misses,
    extra,
    clicks: verdicts,
    feedback: parts.join(" "),
  };
}
