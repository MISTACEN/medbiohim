/**
 * Статический сервер игры для настольной оболочки (и для проверки без окна).
 *
 * ES-модули под `file://` браузер блокирует, поэтому Electron поднимает этот
 * сервер на 127.0.0.1 и грузит `http://127.0.0.1:<порт>/index.html`.
 * Модуль намеренно без Electron: его можно проверить обычным Node.
 */
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

function createStaticServer(root) {
  const base = path.resolve(root);
  return http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = urlPath === "/" ? "/index.html" : urlPath;
    const file = path.join(base, rel);
    // Выход за пределы папки игры запрещён: сервер смотрит наружу.
    if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
}

module.exports = { createStaticServer, TYPES };
