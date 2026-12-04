/**
 * Минимальное чтение ZIP-контейнера без зависимостей.
 *
 * DOCX — это ZIP (`word/document.xml` внутри). Node умеет распаковывать deflate
 * стандартным `zlib`, поэтому сторонняя библиотека не нужна: разбираем только
 * central directory и достаём один нужный файл.
 *
 * Поддержаны методы `store` (0) и `deflate` (8) — других DOCX не использует.
 * ZIP64 не поддержан намеренно: документы методички меньше 4 ГБ, а «поддержка
 * всего» добавила бы сотню строк непроверенного кода.
 */

import { inflateRawSync } from "node:zlib";

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const MAX_COMMENT = 0xffff;

function findEndOfCentralDirectory(buffer) {
  const min = Math.max(0, buffer.length - 22 - MAX_COMMENT);
  for (let offset = buffer.length - 22; offset >= min; offset -= 1) {
    if (buffer.readUInt32LE(offset) === EOCD_SIGNATURE) return offset;
  }
  return -1;
}

/**
 * Возвращает Buffer содержимого `entryName` или `null`, если записи нет.
 * Архив битый — бросает Error с понятным текстом (молча терять DOCX нельзя).
 */
export function readZipEntry(buffer, entryName) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 22) throw new Error("ZIP: файл слишком мал");
  const eocd = findEndOfCentralDirectory(buffer);
  if (eocd === -1) throw new Error("ZIP: end of central directory не найден");

  const entries = buffer.readUInt16LE(eocd + 10);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  let position = centralOffset;

  for (let index = 0; index < entries; index += 1) {
    if (position + 46 > buffer.length || buffer.readUInt32LE(position) !== CENTRAL_SIGNATURE) {
      throw new Error("ZIP: битый central directory");
    }
    const method = buffer.readUInt16LE(position + 10);
    const compressedSize = buffer.readUInt32LE(position + 20);
    const nameLength = buffer.readUInt16LE(position + 28);
    const extraLength = buffer.readUInt16LE(position + 30);
    const commentLength = buffer.readUInt16LE(position + 32);
    const localOffset = buffer.readUInt32LE(position + 42);
    const name = buffer.toString("utf8", position + 46, position + 46 + nameLength);

    if (name === entryName) {
      if (buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) throw new Error(`ZIP: битый local header у ${entryName}`);
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const raw = buffer.subarray(start, start + compressedSize);
      if (method === 0) return Buffer.from(raw);
      if (method === 8) return inflateRawSync(raw);
      throw new Error(`ZIP: метод сжатия ${method} не поддержан (${entryName})`);
    }

    position += 46 + nameLength + extraLength + commentLength;
  }

  return null;
}
