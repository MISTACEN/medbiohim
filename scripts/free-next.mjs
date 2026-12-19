// У-612 — безопасное освобождение `.next` для локальной сборки.
//
// Зачем. `.next` — кэш и результат сборки Next (в git не входит, `.gitignore`),
// но он переживает прерванный `next build`, параллельные сборки и `next dev`:
//   • после прерванной сборки в нём остаётся недописанный манифест/типы, и
//     следующий `tsc --noEmit` падает с `TS6053 .next/types/... not found`,
//     а `next build` — с `ENOENT ... pages-manifest.json`;
//   • две сборки в одном каталоге затирают манифесты друг друга;
//   • на Windows запущенный `next dev`/`next build` держит файлы открытыми —
//     удаление падает с EBUSY/EPERM;
//   • `.next/cache` разрастается до гигабайт (снимок 20.12.2026: 1.7 ГБ из 1.8 ГБ).
//
// Что делает скрипт:
//   node scripts/free-next.mjs           — только проверка (по умолчанию, ничего не трогает):
//                                          размер, возраст BUILD_ID, запущенные next-процессы;
//   node scripts/free-next.mjs --force   — удалить `.next`, если next-процессов нет;
//   node scripts/free-next.mjs --help    — справка.
//
// Гарантии безопасности:
//   • скрипт НИКОГДА не убивает процессы — только показывает PID и просит закрыть руками;
//   • удаляет ровно `<корень репо>/.next` и ничего больше (проверка пути ниже);
//   • не удаляет, если найден запущенный `next dev|build|start`;
//   • не трогает симлинк/файл вместо каталога — сообщает и выходит с ошибкой.
//
// Запуск из любого каталога: корень вычисляется от расположения скрипта.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nextDir = path.join(repoRoot, ".next");
const force = process.argv.includes("--force");
const help = process.argv.includes("--help") || process.argv.includes("-h");

if (help) {
  console.log(
    [
      "У-612 — освобождение .next для локальной сборки.",
      "",
      "  node scripts/free-next.mjs          проверка (по умолчанию, ничего не удаляет)",
      "  node scripts/free-next.mjs --force  удалить .next, если next-процессов нет",
      "  node scripts/free-next.mjs --help   эта справка",
      "",
      "Альтернатива для dev-сервера: npm run dev:clean (удаляет .next и сразу запускает next dev).",
    ].join("\n"),
  );
  process.exit(0);
}

// Защита от опечатки/подмены: удаляем только каталог `.next` внутри корня репо.
const rel = path.relative(repoRoot, nextDir);
if (rel !== ".next" || path.isAbsolute(rel)) {
  console.error(`Отказ: путь ${nextDir} не равен <корень репо>/.next`);
  process.exit(1);
}

// Найти запущенные next-процессы (dev/build/start): они держат файлы .next.
// Возвращает { supported, pids }: supported=false — проверить не удалось
// (нет powershell/ps), и тогда --force не блокируется, но печатается предупреждение.
function runningNextProcs() {
  const matcher = /\bnext(?:\.js)?["']?\s+(?:dev|build|start)\b/i;
  if (process.platform === "win32") {
    const script =
      "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | " +
      "Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress";
    const res = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
      encoding: "utf8",
      timeout: 25000,
      windowsHide: true,
    });
    if (res.error || res.status !== 0) return { supported: false, pids: [] };
    try {
      const text = (res.stdout || "").trim();
      if (!text) return { supported: true, pids: [] };
      const rows = JSON.parse(text);
      const list = Array.isArray(rows) ? rows : [rows];
      const pids = list
        .filter((r) => r && r.ProcessId !== process.pid && matcher.test(String(r.CommandLine || "")))
        .map((r) => Number(r.ProcessId))
        .filter((n) => Number.isFinite(n));
      return { supported: true, pids };
    } catch {
      return { supported: false, pids: [] };
    }
  }
  const res = spawnSync("ps", ["-eo", "pid=,args="], { encoding: "utf8", timeout: 15000 });
  if (res.error || res.status !== 0) return { supported: false, pids: [] };
  const pids = [];
  for (const line of (res.stdout || "").split(/\r?\n/)) {
    const m = line.trim().match(/^(\d+)\s+(.+)$/);
    if (!m) continue;
    const pid = Number(m[1]);
    if (pid === process.pid) continue;
    if (matcher.test(m[2])) pids.push(pid);
  }
  return { supported: true, pids };
}

function dirStat(dir) {
  let files = 0;
  let bytes = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        files++;
        try {
          bytes += fs.statSync(p).size;
        } catch {
          /* файл исчез во время обхода — не считаем */
        }
      }
    }
  };
  try {
    walk(dir);
  } catch {
    return null;
  }
  return { files, bytes, mb: (bytes / 1024 / 1024).toFixed(1) };
}

function describeAge(buildIdPath) {
  try {
    const st = fs.statSync(buildIdPath);
    const id = fs.readFileSync(buildIdPath, "utf8").trim();
    const hours = (Date.now() - st.mtimeMs) / 3_600_000;
    const age = hours < 1 ? "менее часа" : hours < 48 ? `${hours.toFixed(1)} ч` : `${(hours / 24).toFixed(1)} дн`;
    return `BUILD_ID ${id.slice(0, 28)}… от ${st.mtime.toLocaleString("ru-RU")} (возраст: ${age})`;
  } catch {
    return "BUILD_ID отсутствует — сборка неполная или прервана";
  }
}

if (!fs.existsSync(nextDir)) {
  console.log(".next отсутствует — освобождать нечего, можно запускать next build.");
  process.exit(0);
}

const lst = fs.lstatSync(nextDir);
if (lst.isSymbolicLink() || !lst.isDirectory()) {
  console.error(`Отказ: ${nextDir} — не обычный каталог (симлинк или файл). Разберитесь вручную.`);
  process.exit(1);
}

const stat = dirStat(nextDir);
const procs = runningNextProcs();

console.log(`Репозиторий: ${repoRoot}`);
console.log(
  `.next: ${stat ? `${stat.files} файлов, ${stat.mb} МБ` : "не читается (нет прав?)"}; ${describeAge(path.join(nextDir, "BUILD_ID"))}`,
);

if (!procs.supported) {
  console.log("Процессы проверить не удалось (нет powershell.exe/ps) — блокеры не определены.");
} else if (procs.pids.length) {
  console.log(`Найдены запущенные next-процессы (PID: ${procs.pids.join(", ")}).`);
  console.log("Останови их (Ctrl+C в терминале с dev/build), затем повтори с --force.");
  process.exit(1);
} else {
  console.log("Запущенных next-процессов (dev/build/start) не найдено.");
}

if (!force) {
  console.log("Для удаления .next запусти: node scripts/free-next.mjs --force");
  console.log("(или npm run dev:clean — удалит .next и сразу запустит next dev)");
  process.exit(0);
}

try {
  fs.rmSync(nextDir, { recursive: true, maxRetries: 5, retryDelay: 500 });
} catch (e) {
  console.error("Не удалось удалить .next:", String(e).slice(0, 300));
  console.error("Скорее всего файл держит процесс (next dev/build, антивирус, редактор) — закрой и повтори.");
  process.exit(1);
}

if (fs.existsSync(nextDir)) {
  console.error("Удаление прошло без ошибки, но .next на месте — какой-то процесс пересоздал его. Повтори после остановки next.");
  process.exit(1);
}

console.log(`.next удалена (освобождено ≈ ${stat ? stat.mb : "?"} МБ). Можно запускать next build.`);
process.exit(0);
