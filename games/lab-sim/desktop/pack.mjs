/**
 * Сборка настольного приложения.
 *
 * Packager пакует только папку `desktop/`, а игра лежит уровнем выше, поэтому
 * перед сборкой копируем index.html/styles.css/src в `desktop/app/`, после —
 * удаляем: в репозитории одна копия игры, в сборке — своя.
 */
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const app = path.join(here, "app");
const root = path.resolve(here, "..");

fs.rmSync(app, { recursive: true, force: true });
fs.mkdirSync(app, { recursive: true });
for (const entry of ["index.html", "styles.css", "src"]) {
  fs.cpSync(path.join(root, entry), path.join(app, entry), { recursive: true });
}
console.log("скопировано в desktop/app:", fs.readdirSync(app).join(", "));

try {
  // Windows: npx — это npx.cmd, поэтому запускаем через shell.
  execSync(
    'npx --yes @electron/packager . MEDBIOHIM-Lab --platform=win32 --arch=x64 --out=dist --overwrite "--ignore=dist|electron.zip|smoke.json|boot.js"',
    { stdio: "inherit", cwd: here, shell: true },
  );
} finally {
  fs.rmSync(app, { recursive: true, force: true });
}
console.log("готово: dist/MEDBIOHIM-Lab-win32-x64/MEDBIOHIM-Lab.exe");
