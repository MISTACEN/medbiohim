import { readFileSync } from "node:fs";
import { join } from "node:path";

import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * QA-09: обход маршрутов нашёл `/` без `h1` в серверном HTML. Главная — клиентская
 * страница, но первый кадр (SSR и ожидание сессии) отдавал только скелетоны;
 * `h1` появлялись лишь после гидрации — у гостя из `HomeSignedOut`, у вошедшего
 * из `HomeHero`. Краулер и скринридер без JS видели страницу без заголовка.
 *
 * Здесь проверяется именно SSR-вывод `DashboardPage` (renderToString, без DOM):
 * в состоянии загрузки есть sr-only `h1`, у гостя — видимый `h1` из
 * `HomeSignedOut`, а после гидрации на странице ровно один `h1` (без дубля).
 */

const homeMock = vi.hoisted(() => ({
  page: {} as Record<string, unknown>,
}));

vi.mock("@/components/home/useHomeDashboard", () => ({ useHomeDashboard: () => homeMock.page }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children?: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// В состоянии загрузки и у гостя эти компоненты не рендерятся; заглушки нужны
// только чтобы не тянуть в тест их зависимости (API-клиент, DnD и т. п.).
vi.mock("@/components/home/HomeDashboard", () => ({ HomeDashboard: () => null }));
vi.mock("@/components/home/HomeStateBanner", () => ({ HomeStateBanner: () => null }));
vi.mock("@/components/home/NextStepCard", () => ({ default: () => null }));
vi.mock("@/components/home/HomeWidgets", () => ({ homeWidgets: () => [] }));
vi.mock("@/components/tests/hub/ContinueCard", () => ({ ContinueCard: () => null }));
vi.mock("@/components/ui/ServiceNoticeBanner", () => ({ ServiceNoticeBanner: () => null }));

import DashboardPage from "@/app/page";
import { HomeHero } from "@/components/home/HomeHero";
import { HomeSignedOut } from "@/components/home/HomeSignedOut";

const ROOT = join(process.cwd(), "src");
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");
const h1s = (html: string) => html.match(/<h1[\s>]/g)?.length ?? 0;

function loadingPage() {
  return { authLoading: true, loading: false, user: null };
}

describe("QA-09: h1 на главной", () => {
  it("SSR в ожидании сессии отдаёт sr-only h1, а не только скелетоны", () => {
    homeMock.page = loadingPage();
    const html = renderToString(<DashboardPage />);

    expect(h1s(html)).toBe(1);
    expect(html).toMatch(/<h1[^>]*class="sr-only"[^>]*>Главная — Медбиохим<\/h1>/);
  });

  it("SSR у гостя отдаёт видимый h1 из HomeSignedOut и не дублирует его", () => {
    homeMock.page = { authLoading: false, loading: false, user: null };
    const html = renderToString(<DashboardPage />);

    expect(h1s(html)).toBe(1);
    expect(html).toMatch(/<h1[^>]*>Медбиохим<\/h1>/);
  });

  it("после гидрации у гостя и у вошедшего — по одному видимому h1", () => {
    const guest = renderToString(<HomeSignedOut />);
    expect(h1s(guest)).toBe(1);
    expect(guest).toContain("Медбиохим");
    expect(guest).not.toContain("sr-only");

    const user = renderToString(<HomeHero page={{ user: { name: "Анна" }, apiTransport: null } as never} />);
    expect(h1s(user)).toBe(1);
    expect(user).toContain("Привет, <!-- -->Анна");
    expect(user).not.toContain("sr-only");
  });

  it("в оболочке главной ровно один h1 — в ветке загрузки, а не в разметке состояний", () => {
    const page = read("app/page.tsx");
    expect(page.match(/<h1[\s>]/g)?.length).toBe(1);
    expect(page).toMatch(/authLoading \|\| page\.loading[\s\S]*?<h1/);

    expect(read("components/home/HomeSignedOut.tsx").match(/<h1[\s>]/g)?.length).toBe(1);
    expect(read("components/home/HomeHero.tsx").match(/<h1[\s>]/g)?.length).toBe(1);
  });
});
