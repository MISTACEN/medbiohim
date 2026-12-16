/**
 * У-803 «Графовая проверка схем»: проверяются не только узлы, но и связи,
 * направления стрелок, последовательность и знак отношения (плюс/минус).
 *
 * Чистая функция без сети; нормализация id — trim + нижний регистр.
 */

export type SchemaEdgeKind = "plus" | "minus" | "arrow";

export type SchemaEdge = {
  from: string;
  to: string;
  kind?: SchemaEdgeKind | string | null;
};

export type SchemaCheckResult = {
  /** Ожидаемые связи, которых нет в ответе. */
  missing: Array<{ from: string; to: string; kind: SchemaEdgeKind | null }>;
  /** Связь есть, но направление перевёрнуто. */
  wrongDirection: Array<{ from: string; to: string; expected: { from: string; to: string; kind: SchemaEdgeKind | null } }>;
  /** Связь есть и по узлам верна, но знак/тип не тот (плюс вместо минуса). */
  wrongKind: Array<{ from: string; to: string; kind: SchemaEdgeKind | null; expectedKind: SchemaEdgeKind | null }>;
  /** Лишние связи, которых в эталоне нет. */
  extra: Array<{ from: string; to: string; kind: SchemaEdgeKind | null }>;
  /** 0..1: доля эталонных связей, найденных без ошибок направления и знака. */
  score: number;
};

const KINDS: readonly SchemaEdgeKind[] = ["plus", "minus", "arrow"];

function norm(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function normId(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function normKind(value: unknown): SchemaEdgeKind | null {
  const raw = norm(value);
  return KINDS.includes(raw as SchemaEdgeKind) ? (raw as SchemaEdgeKind) : null;
}

function edgeKey(edge: { from: unknown; to: unknown }): string {
  return `${normId(edge.from)}→${normId(edge.to)}`;
}

function normalizeEdges(edges: readonly SchemaEdge[]): Array<{ from: string; to: string; kind: SchemaEdgeKind | null }> {
  const out: Array<{ from: string; to: string; kind: SchemaEdgeKind | null }> = [];
  for (const edge of edges ?? []) {
    const from = normId(edge?.from);
    const to = normId(edge?.to);
    if (!from || !to) continue;
    out.push({ from, to, kind: normKind(edge?.kind) });
  }
  return out;
}

/**
 * Сравнивает ответ студента с эталоном по связям. Самопетли и дубликаты
 * игнорируются (первое вхождение выигрывает); пустой ответ — score 0.
 */
export function checkSchema(
  answerEdges: readonly SchemaEdge[],
  expectedEdges: readonly SchemaEdge[],
): SchemaCheckResult {
  const expected = normalizeEdges(expectedEdges);
  const answer = normalizeEdges(answerEdges);

  const byKey = new Map<string, { from: string; to: string; kind: SchemaEdgeKind | null }>();
  for (const edge of answer) {
    const key = edgeKey(edge);
    if (!byKey.has(key)) byKey.set(key, edge);
  }

  const missing: SchemaCheckResult["missing"] = [];
  const wrongDirection: SchemaCheckResult["wrongDirection"] = [];
  const wrongKind: SchemaCheckResult["wrongKind"] = [];
  let matched = 0;

  for (const expectedEdge of expected) {
    const key = edgeKey(expectedEdge);
    if (byKey.has(key)) {
      const found = byKey.get(key)!;
      if (found.kind !== expectedEdge.kind) {
        wrongKind.push({
          from: found.from,
          to: found.to,
          kind: found.kind,
          expectedKind: expectedEdge.kind,
        });
      } else {
        matched += 1;
      }
      continue;
    }
    const reverseKey = `${edgeKey({ from: expectedEdge.to, to: expectedEdge.from })}`;
    if (reverseKey !== key && byKey.has(reverseKey)) {
      const found = byKey.get(reverseKey)!;
      wrongDirection.push({
        from: found.from,
        to: found.to,
        expected: { from: expectedEdge.from, to: expectedEdge.to, kind: expectedEdge.kind },
      });
      continue;
    }
    missing.push({ from: expectedEdge.from, to: expectedEdge.to, kind: expectedEdge.kind });
  }

  const expectedKeys = new Set(expected.map(edgeKey));
  const extra = answer
    .filter((edge) => {
      const key = edgeKey(edge);
      const reverse = edgeKey({ from: edge.to, to: edge.from });
      return !expectedKeys.has(key) && !expectedKeys.has(reverse);
    })
    .map((edge) => ({ from: edge.from, to: edge.to, kind: edge.kind }));

  const total = expected.length;
  const score = total === 0 ? (answer.length === 0 ? 1 : 0) : matched / total;

  return { missing, wrongDirection, wrongKind, extra, score };
}
