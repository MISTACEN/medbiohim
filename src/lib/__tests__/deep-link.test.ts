import { describe, expect, it } from "vitest";

import { buildDeepLink, parseDeepLink } from "@/lib/test-prep/deep-link";

const URL_ID = "772b8d83-f48f-485d-b076-9f5efc96d214";

describe("У-784: parseDeepLink", () => {
  it("читает experience из URL", () => {
    expect(parseDeepLink(new URLSearchParams("experience=control"))).toEqual({ experience: "control", count: null });
  });

  it("читает count из URL (10/20/50/100)", () => {
    expect(parseDeepLink(new URLSearchParams("count=20"))).toEqual({ experience: null, count: 20 });
    expect(parseDeepLink(new URLSearchParams("count=100"))).toEqual({ experience: null, count: 100 });
  });

  it("legacy mode — запасной вариант вместо experience", () => {
    expect(parseDeepLink(new URLSearchParams("mode=exam"))).toEqual({ experience: "exam", count: null });
  });

  it("предпочитает experience над legacy mode", () => {
    expect(parseDeepLink(new URLSearchParams("experience=solve&mode=control"))).toEqual({ experience: "solve", count: null });
  });

  it("мусорный experience → null", () => {
    expect(parseDeepLink(new URLSearchParams("experience=banana")).experience).toBeNull();
  });

  it("мусорный count → null", () => {
    expect(parseDeepLink(new URLSearchParams("count=15")).count).toBeNull();
    expect(parseDeepLink(new URLSearchParams("count=abc")).count).toBeNull();
    expect(parseDeepLink(new URLSearchParams("count=10.5")).count).toBeNull();
  });

  it("count=all — не поддерживается в deep link", () => {
    expect(parseDeepLink(new URLSearchParams("count=all")).count).toBeNull();
  });

  it("пустой адрес — оба поля null", () => {
    expect(parseDeepLink(new URLSearchParams(""))).toEqual({ experience: null, count: null });
  });
});

describe("У-784: buildDeepLink", () => {
  it("строит относительный URL без count", () => {
    expect(buildDeepLink(URL_ID, "control")).toBe(`/tests/preparation/${URL_ID}?experience=control`);
  });

  it("строит URL с count", () => {
    expect(buildDeepLink(URL_ID, "solve", 20)).toBe(`/tests/preparation/${URL_ID}?experience=solve&count=20`);
  });

  it("drops count вне допустимых значений", () => {
    expect(buildDeepLink(URL_ID, "prepare", 15)).toBe(`/tests/preparation/${URL_ID}?experience=prepare`);
    expect(buildDeepLink(URL_ID, "prepare", null)).toBe(`/tests/preparation/${URL_ID}?experience=prepare`);
  });

  it("строит абсолютный URL при переданном origin", () => {
    expect(buildDeepLink(URL_ID, "control", 100, "https://medbiohim.vercel.app/")).toBe(
      `https://medbiohim.vercel.app/tests/preparation/${URL_ID}?experience=control&count=100`,
    );
  });

  it("не ломается на невалидном experience (форс на prepare)", () => {
    expect(buildDeepLink(URL_ID, "banana")).toBe(`/tests/preparation/${URL_ID}?experience=prepare`);
  });
});
