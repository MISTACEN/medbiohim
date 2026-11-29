/**
 * Поиск дубликатов файлов в бакете Backblaze B2.
 *
 * Сравниваем по `contentSha1` + размеру: одинаковый хеш и размер — один и тот же
 * файл, даже если ключи разные. Ничего не удаляет: только отчёт (сколько групп,
 * сколько лишних байт, примеры ключей).
 *
 *   node scripts/check-b2-duplicates.mjs
 *
 * Ключи берутся из `.env.local` (B2_KEY_ID / B2_APPLICATION_KEY / B2_BUCKET),
 * в вывод не попадают.
 */
import fs from "node:fs";

const env = fs.readFileSync(".env.local", "utf8");
const get = (key) => {
  const match = env.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+)$`, "m"));
  return match ? match[1].trim().replace(/^["']|["']$/g, "") : "";
};

const keyId = get("B2_KEY_ID");
const appKey = get("B2_APPLICATION_KEY");
const bucketName = get("B2_BUCKET") || "medbiohim-files";
if (!keyId || !appKey) {
  console.error("нет B2_KEY_ID / B2_APPLICATION_KEY в .env.local");
  process.exit(2);
}

const basic = Buffer.from(`${keyId.trim()}:${appKey.trim()}`).toString("base64");
const auth = await fetch("https://api.backblazeb2.com/b2api/v3/b2_authorize_account", {
  headers: { authorization: `Basic ${basic}` },
});
if (!auth.ok) {
  console.error("authorize failed:", auth.status);
  process.exit(2);
}
const account = await auth.json();
const apiUrl = account.apiInfo?.storageApi?.apiUrl || account.apiUrl;
const token = account.authorizationToken;

async function call(path, body) {
  const response = await fetch(`${apiUrl}/b2api/v3/${path}`, {
    method: "POST",
    headers: { authorization: token, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
  return response.json();
}

const { buckets } = await call("b2_list_buckets", { accountId: account.accountId, bucketName });
const bucket = buckets?.[0];
if (!bucket) {
  console.error("бакет не найден:", bucketName);
  process.exit(2);
}

const files = [];
let startFileName;
for (let page = 0; page < 200; page += 1) {
  const chunk = await call("b2_list_file_names", {
    bucketId: bucket.bucketId,
    maxFileCount: 1000,
    startFileName,
  });
  files.push(...chunk.files);
  startFileName = chunk.nextFileName;
  if (!startFileName) break;
}

const groups = new Map();
let verified = 0;
for (const file of files) {
  const hash = String(file.contentSha1 || "");
  if (hash && !hash.startsWith("unverified:")) verified += 1;
  // `unverified:` — файл загружен через S3 API, B2 хеш не считал: сравнивать
  // по нему нельзя. Такие пропускаем, а не выдаём за дубликаты.
  if (!hash || hash.startsWith("unverified:") || file.contentLength < 4096) continue;
  const key = `${hash}:${file.contentLength}`;
  const list = groups.get(key) || [];
  list.push(file);
  groups.set(key, list);
}

const duplicates = [...groups.values()].filter((list) => list.length > 1);
const wasted = duplicates.reduce(
  (sum, list) => sum + list[0].contentLength * (list.length - 1),
  0,
);
const largest = [...files]
  .sort((a, b) => b.contentLength - a.contentLength)
  .slice(0, 5)
  .map((file) => ({ key: file.fileName, kb: Math.round(file.contentLength / 1024) }));

console.log(
  JSON.stringify(
    {
      bucket: bucket.bucketName,
      files: files.length,
      files_with_verified_sha1: verified,
      files_without_hash: files.length - verified,
      total_mb: Math.round(files.reduce((sum, file) => sum + file.contentLength, 0) / 1024 / 1024 * 10) / 10,
      duplicate_groups: duplicates.length,
      redundant_files: duplicates.reduce((sum, list) => sum + list.length - 1, 0),
      redundant_mb: Math.round((wasted / 1024 / 1024) * 10) / 10,
      largest,
      examples: duplicates.slice(0, 5).map((list) => ({
        size: list[0].contentLength,
        sha1: String(list[0].contentSha1).slice(0, 12),
        keys: list.map((file) => file.fileName).slice(0, 4),
      })),
    },
    null,
    2,
  ),
);
