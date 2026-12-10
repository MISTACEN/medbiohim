import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "MEDBIOHIM — подготовка к занятиям и экзаменам",
    short_name: "MEDBIOHIM",
    description: "Учебная платформа студентов: материалы, тесты, расписание и подготовка к экзаменам.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait-primary",
    background_color: "#f8fafc",
    theme_color: "#4f46e5",
    lang: "ru",
    categories: ["education", "medical"],
    // Скриншоты для расширенной установки (Chrome/Android, десктопная
    // диалоговая установка): реальные мобильные экраны 1080×1920, снятые с
    // прода через CDP (Page.captureScreenshot, 540×960 @dpr 2, гостевой вход —
    // без личных данных). Открытые страницы оболочки выглядят как приложение,
    // поэтому install-промпт показывает интерфейс, а не иконку-заглушку.
    screenshots: [
      { src: "/screenshots/about.png", sizes: "1080x1920", type: "image/png", form_factor: "narrow", label: "О проекте: что умеет платформа" },
      { src: "/screenshots/help.png", sizes: "1080x1920", type: "image/png", form_factor: "narrow", label: "Помощь и разделы подготовки" },
    ],
    // Быстрые действия в меню долгого нажатия на иконку приложения: самое
    // частое у студента — тесты, учёба и расписание. Без них установленная
    // PWA ощущается как браузерная закладка.
    shortcuts: [
      { name: "Тесты и подготовка", short_name: "Тесты", url: "/tests", description: "Каталог тестов, подготовка и отработка ошибок" },
      { name: "Учёба", short_name: "Учёба", url: "/study", description: "План на сегодня и слабые места" },
      { name: "Расписание", short_name: "Расписание", url: "/schedule", description: "Пары, домашние задания и дедлайны" },
    ],
    // Chrome/Tide не декодирует SVG-иконки надёжно: растровые PNG обязательны,
    // SVG остаётся подстраховкой для любого size (PWA-установки старых билдов).
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/apple-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }
    ]
  };
}
