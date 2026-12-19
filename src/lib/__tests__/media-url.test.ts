import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Медиа-контракт MIGRATE-8: `MEDIA_BASE_URL` читается на уровне модуля, поэтому
 * каждый сценарий перезагружает модуль после `vi.stubEnv`.
 */
async function loadMediaUrl() {
  vi.resetModules();
  return import("../media-url");
}

describe("mediaUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("пустой env: старые локальные пути остаются байт-в-байт", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "");
    const { MEDIA_BASE_URL, mediaUrl } = await loadMediaUrl();
    expect(MEDIA_BASE_URL).toBe("");
    expect(mediaUrl("/content/chem/images/a.jpg")).toBe("/content/chem/images/a.jpg");
    expect(mediaUrl("/library/physiology/cns.doc")).toBe("/library/physiology/cns.doc");
    expect(mediaUrl("/study/img/01-eps.jpg")).toBe("/study/img/01-eps.jpg");
  });

  it("пустой env: ключ без ведущего слэша получает один слэш", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "");
    const { mediaUrl } = await loadMediaUrl();
    expect(mediaUrl("content/chem/images/a.jpg")).toBe("/content/chem/images/a.jpg");
    expect(mediaUrl("/content/chem/images/кириллица.jpg")).toBe("/content/chem/images/кириллица.jpg");
  });

  it("база из env: ключ дописывается к базе", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://x/content-mirror");
    const { MEDIA_BASE_URL, mediaUrl } = await loadMediaUrl();
    expect(MEDIA_BASE_URL).toBe("https://x/content-mirror");
    expect(mediaUrl("/content/chem/images/a.jpg")).toBe("https://x/content-mirror/content/chem/images/a.jpg");
    expect(mediaUrl("content/chem/images/a.jpg")).toBe("https://x/content-mirror/content/chem/images/a.jpg");
    expect(mediaUrl("/library/physiology/cns.doc")).toBe("https://x/content-mirror/library/physiology/cns.doc");
  });

  it("хвостовые слэши базы снимаются", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://x/content-mirror///");
    const { MEDIA_BASE_URL, mediaUrl } = await loadMediaUrl();
    expect(MEDIA_BASE_URL).toBe("https://x/content-mirror");
    expect(mediaUrl("content/chem/images/a.jpg")).toBe("https://x/content-mirror/content/chem/images/a.jpg");
  });

  it("http(s)/data/blob — как есть при любом env", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://x/content-mirror");
    const { mediaUrl } = await loadMediaUrl();
    expect(mediaUrl("http://cdn.example/a.jpg")).toBe("http://cdn.example/a.jpg");
    expect(mediaUrl("https://cdn.example/a.jpg")).toBe("https://cdn.example/a.jpg");
    expect(mediaUrl("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(mediaUrl("blob:https://x/abc")).toBe("blob:https://x/abc");
  });

  it("пустое значение — пустая строка, а не «/»", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://x/content-mirror");
    const { mediaUrl } = await loadMediaUrl();
    expect(mediaUrl("")).toBe("");
    expect(mediaUrl("   ")).toBe("");
    expect(mediaUrl(null)).toBe("");
    expect(mediaUrl(undefined)).toBe("");
    expect(mediaUrl("/")).toBe("");
  });
});

describe("mediaHtml / mediaMarkdown", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("пустой env: HTML и markdown не меняются", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "");
    const { mediaHtml, mediaMarkdown } = await loadMediaUrl();
    const html = '<p><img src="/library/lectures/a.png" alt="a"></p><img src=\'/content/lectures-assets/b.png\'>';
    expect(mediaHtml(html)).toBe(html);
    const md = "![Схема](/content/physiology/images/cns.png)\n![Фото](figures/m.png)";
    expect(mediaMarkdown(md)).toBe(md);
  });

  it("база из env: локальные src переводятся на базу, внешние не трогаются", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://x/content-mirror");
    const { mediaHtml } = await loadMediaUrl();
    const html =
      '<img src="/library/lectures/a.png"><img src=\'/content/lectures-assets/b.png\'>' +
      '<img src="https://cdn.example/c.png"><a href="/library/physiology/cns.doc">методичка</a>';
    expect(mediaHtml(html)).toBe(
      '<img src="https://x/content-mirror/library/lectures/a.png"><img src=\'https://x/content-mirror/content/lectures-assets/b.png\'>' +
        '<img src="https://cdn.example/c.png"><a href="/library/physiology/cns.doc">методичка</a>',
    );
  });

  it("база из env: markdown-картинки с локальным путём переводятся на базу", async () => {
    vi.stubEnv("NEXT_PUBLIC_MEDIA_BASE_URL", "https://x/content-mirror");
    const { mediaMarkdown } = await loadMediaUrl();
    const md = "![Схема](/content/physiology/images/cns.png) и ![Фото](figures/m.png) и ![Внеш](https://cdn.example/e.png)";
    expect(mediaMarkdown(md)).toBe(
      "![Схема](https://x/content-mirror/content/physiology/images/cns.png) и ![Фото](figures/m.png) и ![Внеш](https://cdn.example/e.png)",
    );
  });
});
