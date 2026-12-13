/**
 * Настольная оболочка игры: Electron + локальный статический сервер.
 *
 * Почему сервер, а не `file://`: игра собрана на ES-модулях, а браузер под
 * `file://` их блокирует (CORS). Крошечный сервер на 127.0.0.1 отдаёт папку
 * игры — тот же код, что и на сайте, без правок и без сборки.
 */
const { app, BrowserWindow, Menu, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { createStaticServer } = require("./server");

// В собранном приложении игра лежит в desktop/app (внутри asar), в
// репозитории — уровнем выше. Находим ту, что есть рядом.
const ROOT = fs.existsSync(path.join(__dirname, "app"))
  ? path.join(__dirname, "app")
  : path.resolve(__dirname, "..");

function serve() {
  return new Promise((resolve) => {
    const server = createStaticServer(ROOT);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

async function main() {
  const server = await serve();
  const port = server.address().port;
  const win = new BrowserWindow({
    width: 430,
    height: 860,
    minWidth: 340,
    minHeight: 600,
    backgroundColor: "#0b1220",
    title: "MEDBIOHIM · Виртуальная лаборатория",
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  Menu.setApplicationMenu(null);
  try {
    await win.loadURL(`http://127.0.0.1:${port}/index.html`);
  } catch (error) {
    if (process.env.LABSIM_SMOKE === "1") {
      fs.writeFileSync(
        process.env.LABSIM_SMOKE_FILE || path.join(require("node:os").tmpdir(), "labsim-smoke.json"),
        JSON.stringify({ loadFailed: String(error), root: ROOT, hasIndex: fs.existsSync(path.join(ROOT, "index.html")) }),
        "utf8",
      );
    }
    throw error;
  }

  // Режим проверки сборки: печатаем, что игра реально загрузилась, и выходим.
  if (process.env.LABSIM_SMOKE === "1") {
    const probe = await win.webContents.executeJavaScript(
      `JSON.stringify({ title: document.title, levels: document.querySelectorAll('.level').length, errors: (window.__labErrors || []).length, body: document.body.innerText.slice(0, 60) })`,
    );
    // Electron на Windows — GUI-подсистема: console не виден из терминала,
    // поэтому результат проверки пишем в файл рядом.
    // В упакованном приложении код лежит в app.asar — туда писать нельзя,
    // поэтому результат проверки кладём во временную папку (или по env).
    const smokePath = process.env.LABSIM_SMOKE_FILE || path.join(require("node:os").tmpdir(), "labsim-smoke.json");
    fs.writeFileSync(smokePath, probe, "utf8");
    console.log("SMOKE " + probe);
    server.close();
    app.quit();
    return;
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http")) shell.openExternal(url);
    return { action: "deny" };
  });
}

app.whenReady().then(main).catch((error) => {
  console.error("LABSIM_START_FAILED", error);
  app.quit();
});
