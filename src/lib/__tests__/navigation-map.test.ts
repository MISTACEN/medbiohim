/**
 * Инварианты карты навигации (пак 11, стр. 73–76).
 *
 * Тест сверяет карту с реальным репозиторием: каждый адрес имеет page.tsx,
 * каждый пункт меню есть в ИА, каждый якорь /study действительно отрисован,
 * а каждый старый адрес-дубль отдаёт записанный в карте редирект.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ACCOUNT_NAV, MORE_NAV, PRIMARY_NAV, SITE_NAV_HREFS } from "@/components/layout/nav-config";

import {
  ALIAS_REDIRECTS,
  DUPLICATE_RESOLUTIONS,
  LEARNING_FLOW,
  LEARNING_SURFACES,
  LEGACY_REDIRECTS,
  PAGE_TRANSITIONS,
  PAGE_TRANSITION_PATTERNS,
  SITE_IA,
  aliasRedirectFor,
  canonicalHref,
  duplicateResolution,
  duplicateSurfaces,
  iaBreadcrumb,
  iaFind,
  iaHrefs,
  iaItems,
  isLearningSurface,
  learningSurface,
  matchRoutePattern,
  nextConfigRedirects,
  normalizeRoute,
  transitionTargets,
  transitionsFor,
} from "../navigation-map";
import nextConfig from "../../../next.config";

const appDir = join(process.cwd(), "src", "app");

/** Файл page.tsx для адреса; динамический сегмент (`histology`) ищется как `[id]`. */
function resolvePageFile(href: string): string | null {
  const path = normalizeRoute(href);
  const segments = path === "/" ? [] : path.split("/").filter(Boolean);
  let dir = appDir;
  for (const segment of segments) {
    const exact = join(dir, segment);
    if (existsSync(exact)) {
      dir = exact;
      continue;
    }
    if (!existsSync(dir)) return null;
    const dynamic = readdirSync(dir, { withFileTypes: true }).find(
      (entry) => entry.isDirectory() && /^\[.+\]$/.test(entry.name),
    );
    if (!dynamic) return null;
    dir = join(dir, dynamic.name);
  }
  const file = join(dir, "page.tsx");
  return existsSync(file) ? file : null;
}

function routeExists(href: string): boolean {
  return resolvePageFile(href) !== null;
}

function readAppFile(href: string): string {
  const file = resolvePageFile(href);
  if (!file) throw new Error(`Нет страницы для ${href}`);
  return readFileSync(file, "utf8");
}

describe("стр. 74 — единая информационная архитектура", () => {
  it("у каждого пункта ИА есть настоящий page.tsx", () => {
    const missing = iaHrefs().filter((href) => !routeExists(href));
    expect(missing).toEqual([]);
  });

  it("один маршрут — ровно один пункт ИА", () => {
    const hrefs = iaHrefs();
    const duplicates = hrefs.filter((href, index) => hrefs.indexOf(href) !== index);
    expect(duplicates).toEqual([]);
  });

  it("в ИА есть все пункты меню (десктоп и телефон не расходятся с картой)", () => {
    const ia = new Set(iaHrefs());
    const missing = SITE_NAV_HREFS.filter((href) => !ia.has(href));
    expect(missing).toEqual([]);
  });

  it("у разделов ИА есть вход и осмысленное назначение", () => {
    for (const section of SITE_IA) {
      expect(section.entry.startsWith("/")).toBe(true);
      expect(routeExists(section.entry)).toBe(true);
      expect(section.items.length).toBeGreaterThan(0);
      expect(section.purpose.length).toBeGreaterThan(10);
      expect(section.items.some((item) => item.href === section.entry)).toBe(true);
    }
  });

  it("все якоря /study реально отрисованы на странице «Учёба»", () => {
    const page = readAppFile("/study");
    const study = iaFind("/study")?.item;
    expect(study?.anchors?.length).toBeGreaterThan(0);
    const missing = (study?.anchors ?? [])
      .map((anchor) => anchor.id)
      .filter((id) => !page.includes(`id="${id}"`));
    expect(missing).toEqual([]);
  });

  it("меню собрано из тех же разделов: у каждого пункта меню есть раздел ИА", () => {
    for (const item of [...PRIMARY_NAV, ...MORE_NAV, ...ACCOUNT_NAV]) {
      expect(iaFind(item.href)).not.toBeNull();
    }
  });

  it("хлебные крошки ведут от раздела к странице и не ломаются на динамике", () => {
    expect(iaBreadcrumb("/study")).toEqual([{ label: "Учёба", href: "/study" }]);
    expect(iaBreadcrumb("/tests")).toEqual([
      { label: "Учёба", href: "/study" },
      { label: "Тесты", href: "/tests" },
    ]);
    expect(iaBreadcrumb("/subjects/histology")).toEqual([
      { label: "Предметы и материалы", href: "/subjects" },
    ]);
    expect(iaBreadcrumb("/tests/attempt/abc")).toEqual([
      { label: "Учёба", href: "/study" },
      { label: "Тесты", href: "/tests" },
    ]);
    expect(iaBreadcrumb("/no-such-page")).toEqual([{ label: "Главная", href: "/" }]);
  });
});

describe("стр. 73 — «Главная» и «Учёба» — один учебный контур", () => {
  it("контур состоит из существующих страниц в порядке шаг → линза → хаб → детали", () => {
    expect(LEARNING_FLOW).toEqual(["/", "/today", "/study", "/progress"]);
    for (const surface of LEARNING_SURFACES) {
      expect(routeExists(surface.href)).toBe(true);
      expect(surface.shows.length).toBeGreaterThan(0);
    }
  });

  it("одни и те же блоки не показаны на двух поверхностях", () => {
    const seen = new Map<string, string>();
    for (const surface of LEARNING_SURFACES) {
      for (const block of surface.shows) {
        expect(seen.has(block), `блок ${block} уже есть на ${seen.get(block)}`).toBe(false);
        seen.set(block, surface.href);
      }
    }
  });

  it("главная и «Учёба» опознаются как поверхности одного контура", () => {
    expect(isLearningSurface("/")).toBe(true);
    expect(isLearningSurface("/study#today")).toBe(true);
    expect(isLearningSurface("/today")).toBe(true);
    expect(isLearningSurface("/progress")).toBe(true);
    expect(isLearningSurface("/settings")).toBe(false);
    expect(learningSurface("/study")?.role).toBe("hub");
    expect(learningSurface("/")?.role).toBe("shot");
  });
});

describe("стр. 75 — связи страниц и переходы", () => {
  it("каждый переход ведёт на существующую страницу", () => {
    const missing = transitionTargets().filter((href) => !routeExists(href));
    expect(missing).toEqual([]);
  });

  it("у каждого статического перехода есть метка и тип", () => {
    for (const [source, transitions] of Object.entries(PAGE_TRANSITIONS)) {
      expect(routeExists(source), `нет страницы-источника ${source}`).toBe(true);
      expect(transitions.length).toBeGreaterThan(0);
      for (const transition of transitions) {
        expect(transition.label.length).toBeGreaterThan(1);
        expect(["primary", "next", "related", "back"]).toContain(transition.kind);
        // страница не ссылается сама на себя
        expect(normalizeRoute(transition.href)).not.toBe(source);
      }
    }
  });

  it("«Учёба» связана с главной, прогрессом и тестами, главная — с «Учёбой»", () => {
    const study = transitionsFor("/study").map((t) => t.href);
    expect(study).toContain("/progress");
    expect(study).toContain("/tests");
    expect(study).toContain("/");
    const home = transitionsFor("/").map((t) => t.href);
    expect(home).toContain("/study#today");
    expect(home).toContain("/today");
  });

  it("динамические разделы получают переходы по шаблону", () => {
    expect(matchRoutePattern("/subjects/[id]", "/subjects/histology")).toBe(true);
    expect(matchRoutePattern("/subjects/[id]", "/subjects")).toBe(false);
    expect(transitionsFor("/subjects/histology").map((t) => t.href)).toContain("/tests");
    expect(transitionsFor("/tests/attempt/t-42").map((t) => t.href)).toContain("/progress");
    expect(transitionsFor("/no-such-page")).toEqual([]);
    expect(PAGE_TRANSITION_PATTERNS.length).toBeGreaterThan(0);
  });

  it("якоря переходов есть в ИА как якоря той же страницы", () => {
    const studyAnchors = new Set((iaFind("/study")?.item.anchors ?? []).map((a) => a.id));
    const targets = transitionTargets().filter((href) => href.startsWith("/study#"));
    expect(targets.length).toBeGreaterThan(0);
    for (const href of targets) {
      expect(studyAnchors.has(href.split("#")[1])).toBe(true);
    }
  });
});

describe("стр. 76 — дубли разделов сняты", () => {
  it("каждый старый адрес-дубль действительно отдаёт записанный редирект", () => {
    for (const [alias, target] of Object.entries(LEGACY_REDIRECTS)) {
      const source = readAppFile(alias);
      expect(source, `${alias} должен редиректить`).toContain("redirect(");
      expect(source, `${alias} должен вести на ${target}`).toContain(target);
    }
  });

  it("старые адреса не занимают отдельного пункта ИА", () => {
    const ia = new Set(iaHrefs());
    for (const alias of Object.keys(LEGACY_REDIRECTS)) {
      expect(ia.has(alias)).toBe(false);
    }
  });

  it("канонические цели дублей существуют, а разрешения описаны", () => {
    for (const resolution of DUPLICATE_RESOLUTIONS) {
      expect(routeExists(resolution.canonical), `нет цели ${resolution.canonical}`).toBe(true);
      expect(resolution.surfaces.length).toBeGreaterThan(0);
      expect(resolution.reason.length).toBeGreaterThan(10);
      expect(["redirect", "link-out", "keep-as-view", "preview"]).toContain(resolution.fate);
    }
  });

  it("canonicalHref переводит алиас на канон и не трогает канон", () => {
    expect(canonicalHref("/academic")).toBe("/study#plan");
    expect(canonicalHref("/curriculum")).toBe("/study#plan");
    expect(canonicalHref("/assignments")).toBe("/study#assignments");
    expect(canonicalHref("/study#progress")).toBe("/progress");
    expect(canonicalHref("/progress")).toBe("/progress");
    expect(canonicalHref("/study#today")).toBe("/study#today");
    expect(canonicalHref("/academic/")).toBe("/study#plan");
    expect(duplicateResolution("/study#progress")?.canonical).toBe("/progress");
    expect(duplicateResolution("/study#today")).toBeNull();
    expect(duplicateSurfaces()).toContain("/academic");
  });

  it("ИА не содержит адресов-дублей как отдельных разделов", () => {
    const ia = new Set(iaHrefs());
    const leaked = [...Object.keys(LEGACY_REDIRECTS), "/study#progress"].filter((href) => ia.has(href));
    expect(leaked).toEqual([]);
  });
});

describe("нормализация адресов", () => {
  it("отбрасывает query, якорь и хвостовой слеш", () => {
    expect(normalizeRoute("/study/?tab=1#today")).toBe("/study");
    expect(normalizeRoute("/")).toBe("/");
    expect(normalizeRoute("")).toBe("/");
    expect(normalizeRoute("/subjects/")).toBe("/subjects");
  });

  it("все пункты ИА набраны уникальными id", () => {
    const ids = iaItems().map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("У-323 — реестр алиасов с deprecatedAt", () => {
  it("все редиректы next.config есть в реестре алиасов", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    expect(redirects.length).toBe(7);
    for (const redirect of redirects) {
      const entry = aliasRedirectFor(redirect.source);
      expect(entry, `${redirect.source} нет в ALIAS_REDIRECTS`).toBeDefined();
      expect(entry?.destination).toBe(redirect.destination);
      expect(entry?.permanent).toBe(Boolean(redirect.permanent));
      expect(entry?.deprecatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("next.config строит redirects только из реестра и не теряет записи", async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const fromRegistry = ALIAS_REDIRECTS.filter(
      (entry) => entry.delivery === "next-config" || entry.delivery === "both",
    );
    expect(nextConfigRedirects()).toEqual(
      fromRegistry.map(({ source, destination, permanent }) => ({ source, destination, permanent })),
    );
    const configSources = new Set(redirects.map((redirect) => redirect.source));
    for (const entry of fromRegistry) {
      expect(configSources.has(entry.source), `${entry.source} не отдаётся next.config`).toBe(true);
    }
  });

  it("у каждой записи реестра есть deprecatedAt, цель и уникальный источник", () => {
    const sources = ALIAS_REDIRECTS.map((entry) => entry.source);
    expect(new Set(sources).size).toBe(sources.length);
    for (const entry of ALIAS_REDIRECTS) {
      expect(entry.source.startsWith("/")).toBe(true);
      expect(entry.destination.startsWith("/")).toBe(true);
      expect(entry.deprecatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(entry.deprecatedAt))).toBe(false);
      expect(["page", "next-config", "both"]).toContain(entry.delivery);
    }
    // Тонкие страницы и next.config вместе покрывают весь реестр.
    const pageBacked = Object.keys(LEGACY_REDIRECTS);
    const configBacked = nextConfigRedirects().map((redirect) => redirect.source);
    expect(new Set([...pageBacked, ...configBacked])).toEqual(new Set(sources));
  });
});
