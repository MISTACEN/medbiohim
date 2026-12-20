function appOrigin() {
  const raw = String(process.env.MEDBIOHIM_APP_URL || "").trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, "");
}

const COMMANDS = {
  start: {
    text: "Привет! MEDBIOHIM помогает готовиться к занятиям, тестам и экзаменам. Откройте платформу кнопкой ниже или используйте /help. Пока бот не запрашивает личные данные.",
    webApp: true,
  },
  help: {
    text: "Команды MEDBIOHIM:\n/start — приветствие и кнопка открытия приложения\n/app — открыть MEDBIOHIM внутри Telegram\n/site — открыть платформу\n/schedule — открыть расписание на сайте\n/tests — открыть тесты\n/subjects — открыть предметы и атлас\n/materials — открыть материалы\n/privacy — правила приватности",
  },
  site: { text: "Открыть MEDBIOHIM", path: "/" },
  app: { text: "Открыть MEDBIOHIM внутри Telegram", webApp: true },
  schedule: { text: "Открыть расписание MEDBIOHIM", path: "/schedule" },
  tests: { text: "Открыть тесты MEDBIOHIM", path: "/tests" },
  subjects: { text: "Открыть предметы и атлас MEDBIOHIM", path: "/subjects" },
  materials: { text: "Открыть материалы MEDBIOHIM", path: "/materials" },
  privacy: {
    text: "Бот пока не связывает Telegram с аккаунтом MEDBIOHIM и не получает личные данные. Не отправляйте сюда пароли, коды входа, токены или медицинские/учебные персональные данные. Приватные функции появятся только после отдельной безопасной привязки аккаунта.",
  },
};

function parseCommand(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) return null;
  const first = trimmed.split(/\s+/, 1)[0];
  const withoutSlash = first.slice(1);
  const [name, botName] = withoutSlash.split("@", 2);
  const configuredBotName = (process.env.TELEGRAM_BOT_USERNAME || "").replace(/^@/, "").toLowerCase();
  if (botName && (!configuredBotName || botName.toLowerCase() !== configuredBotName)) {
    return null;
  }
  return name.toLowerCase();
}

function getCommandResponse(text) {
  const command = parseCommand(text);
  if (!command) return null;
  const result = COMMANDS[command] || {
    text: "Не знаю эту команду. Напишите /help, чтобы увидеть список доступных команд.",
  };
  const origin = appOrigin();
  return {
    text: result.text,
    url: result.path && origin ? new URL(result.path, origin).toString() : null,
    webAppUrl: result.webApp && origin ? new URL("/", origin).toString() : null,
  };
}

module.exports = { parseCommand, getCommandResponse };
