/**
 * Чанки -> шарды. Шард — самодостаточный JSON `{ version, chunks: [...] }`
 * (схема `src/lib/knowledge/types.ts`): клиент грузит только свой раздел.
 *
 * Если раздел не влезает в лимит, он режется на части: `<id>`, `<id>-2`, … .
 * Порядок чанков детерминирован, поэтому части стабильны между прогонами.
 * Манифест перечисляет все части; поиск по предмету грузит их все.
 */

/** Потолок файла шарда: 600 КБ в десятичных килобайтах (строже, чем 600 КиБ). */
export const SHARD_LIMIT_BYTES = 600 * 1000;

export function serializeShard(chunks) {
  if (!chunks.length) return '{"version":1,"chunks":[]}\n';
  return (
    '{"version":1,"chunks":[\n' + chunks.map((chunk) => JSON.stringify(chunk)).join(",\n") + "\n]}\n"
  );
}

export function shardBytes(chunks) {
  return Buffer.byteLength(serializeShard(chunks), "utf8");
}

/** Байты UTF-8, а не знаки: кириллица занимает два байта, лимит — в байтах. */

/** Точный текст шарда в UTF-8: один чанк — одна строка (удобно диффать). */
function chunkBytes(chunk) {
  return Buffer.byteLength(JSON.stringify(chunk), "utf8");
}

/**
 * Убирает чанки с одинаковым текстом внутри шарда. Возвращает, сколько убрано:
 * копии одного абзаца в двух лекциях не должны занимать промпт дважды.
 */
export function dedupeChunks(chunks) {
  const seen = new Set();
  const kept = [];
  for (const chunk of chunks) {
    const key = chunk.text;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(chunk);
  }
  return { chunks: kept, dropped: chunks.length - kept.length };
}

/**
 * Режет список чанков на части не тяжелее лимита.
 * `section` — `{ id, title }`; первая часть получает исходный id.
 */
export function packShard(chunks, section, limit = SHARD_LIMIT_BYTES) {
  const OVERHEAD = 24; // '{"version":1,"chunks":[\n' + '\n]}\n'
  const sizes = chunks.map((chunk) => chunkBytes(chunk) + 2);
  const contentBytes = sizes.reduce((sum, size) => sum + size, 0);

  // Делим не «полный шард + огрызок», а поровну: иначе последняя часть — один
  // чанк. Минимальная ёмкость, при которой хватает n частей, ищется двоичным
  // поиском — результат детерминирован.
  const partsCount = Math.max(1, Math.ceil(contentBytes / Math.max(1, limit - OVERHEAD)));
  const fill = (capacity) => {
    const out = [];
    let current = [];
    let bytes = 0;
    for (let i = 0; i < chunks.length; i += 1) {
      if (current.length && bytes + sizes[i] > capacity) {
        out.push(current);
        current = [];
        bytes = 0;
      }
      current.push(chunks[i]);
      bytes += sizes[i];
    }
    if (current.length) out.push(current);
    return out;
  };

  let low = Math.ceil(contentBytes / partsCount);
  let high = contentBytes;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (fill(middle).length <= partsCount) high = middle;
    else low = middle + 1;
  }
  const parts = fill(low);
  if (!parts.length) parts.push([]);

  return parts.map((partChunks, index) => {
    const part = index + 1;
    return {
      id: part === 1 ? section.id : `${section.id}-${part}`,
      title: part === 1 ? section.title : `${section.title} (часть ${part})`,
      chunks: partChunks,
      bytes: shardBytes(partChunks),
    };
  });
}
