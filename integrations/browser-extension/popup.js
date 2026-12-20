// Site origin comes only from the operator's chrome.storage.sync config
// (key "appOrigin"). Without it the extension refuses to open any site.
function appOrigin() {
  return new Promise((resolve) => {
    chrome.storage.sync.get({ appOrigin: "" }, ({ appOrigin: configured }) => {
      const raw = String(configured || "").trim();
      if (!raw) return resolve(null);
      try {
        const url = new URL(raw);
        if (url.protocol !== "https:") return resolve(null);
        resolve(url.origin);
      } catch {
        resolve(null);
      }
    });
  });
}

document.querySelectorAll("[data-path]").forEach((control) => {
  control.addEventListener("click", () => {
    const path = control.getAttribute("data-path") || "/";
    if (!path.startsWith("/") || path.startsWith("//")) return;
    appOrigin().then((origin) => {
      if (!origin) {
        alert("Адрес платформы не настроен: задайте https-адрес сайта в chrome.storage.sync (ключ appOrigin).");
        return;
      }
      chrome.tabs.create({ url: new URL(path, origin).toString() });
    });
  });
});
