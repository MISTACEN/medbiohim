import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { describeError, guardUrl } from "../university/fesmu/_shared";

/**
 * Ф2-02: ослабление TLS к сайту вуза (`rejectUnauthorized: false`) допустимо
 * только для доменов из белого списка. Тест держит две вещи: адрес вне списка
 * не проходит проверку и глобальный флаг `NODE_TLS_REJECT_UNAUTHORIZED` в коде
 * не выставляется — иначе «дыра» вернулась бы для всех HTTPS-запросов разом.
 */

describe("FESMU: белый список доменов", () => {
  it("свои домены проходят", () => {
    expect(guardUrl("https://www.fesmu.ru/").error).toBeNull();
    expect(guardUrl("https://fesmu.ru/news").error).toBeNull();
    expect(guardUrl("http://test.fesmu.ru:8080/").error).toBeNull();
    expect(guardUrl("https://ozizdvgmu.ru/categories").error).toBeNull();
  });

  it("чужие домены, поддомены-обманки и схемы отклоняются", () => {
    for (const bad of [
      "https://evil.example.com/",
      "https://fesmu.ru.evil.com/",
      "https://evilfesmu.ru/",
      "ftp://fesmu.ru/",
      "file:///etc/passwd",
      "",
    ]) {
      expect(guardUrl(bad).url, bad).toBeNull();
    }
    expect(guardUrl("https://evil.example.com/").error).toContain("fesmu.ru");
    expect(guardUrl("ftp://fesmu.ru/").error).toContain("схема");
  });

  it("ошибки TLS распознаются как TLS, а не как «нет сети»", () => {
    const cert = Object.assign(new Error("unable to verify"), { code: "UNABLE_TO_VERIFY_LEAF_SIGNATURE" });
    expect(describeError(cert)).toContain("TLS-сертификата");
    const dns = Object.assign(new Error("getaddrinfo"), { code: "ENOTFOUND" });
    expect(describeError(dns)).toContain("DNS");
  });

  it("глобальный NODE_TLS_REJECT_UNAUTHORIZED не выставляется ни в модуле, ни в окружении", () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(resolve(here, "../university/fesmu/_shared.ts"), "utf8");
    const assignments = src
      .split("\n")
      .filter((line) => /process\.env\.NODE_TLS_REJECT_UNAUTHORIZED\s*=/.test(line));
    expect(assignments).toEqual([]);
    expect(process.env.NODE_TLS_REJECT_UNAUTHORIZED).toBeUndefined();
  });
});
