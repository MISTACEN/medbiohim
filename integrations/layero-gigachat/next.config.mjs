/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Приложение деплоится как отдельный корень Layero; фиксируем корень трассировки,
  // чтобы next build не искал lock-файл выше по дереву репозитория.
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
