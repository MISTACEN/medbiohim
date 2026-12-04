/**
 * B-166/B-173: у каждого устройства своё имя кнопки «Завершить», а у вариантов
 * формата тестов состояние объявлено через `aria-pressed`. Тест держит обе
 * выборки: ни одна не возвращает null и ни одно имя не повторяется.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ActiveDevices } from "@/components/settings/ActiveDevices";
import { TestLayoutCard } from "@/components/settings/TestLayoutCard";
import type { ActiveSession } from "@/lib/settings-api";

const CHROME_WIN = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0";

function session(id: string, userAgent: string, extra: Partial<ActiveSession> = {}): ActiveSession {
  return {
    session_id: id,
    user_agent: userAgent,
    is_current: false,
    created_at: "2026-11-28T09:00:00.000Z",
    last_used_at: "2026-12-01T10:30:00.000Z",
    ip_hint: "94.100.*.*",
    ...extra,
  } as ActiveSession;
}

function renderDevices(sessions: ActiveSession[]) {
  return render(
    <ActiveDevices
      sessions={sessions}
      error={null}
      busy={null}
      onRetry={() => {}}
      onRevoke={() => {}}
      onRevokeOthers={() => {}}
    />,
  );
}

describe("настройки: имена кнопок и состояние переключателей (B-166, B-173)", () => {
  it("каждый сеанс получает своё имя «Завершить сеанс: …», без null и дублей", () => {
    renderDevices([
      session("s1", CHROME_WIN),
      session("s2", SAFARI_IPHONE),
      session("s3", FIREFOX_LINUX),
    ]);

    const buttons = screen.getAllByRole("button", { name: /^Завершить сеанс: / });
    expect(buttons).toHaveLength(3);

    const names = buttons.map((button) => button.getAttribute("aria-label"));
    expect(names.every((name) => Boolean(name))).toBe(true);
    expect(new Set(names).size).toBe(3);

    expect(screen.getByRole("button", { name: /^Завершить сеанс: Chrome на Windows 10\/11/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Завершить сеанс: Safari на iOS/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Завершить сеанс: Firefox на Linux/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Завершить" })).toBeNull();
  });

  it("одно и то же устройство в двух сеансах не даёт двух одинаковых имён", () => {
    renderDevices([
      session("s1", CHROME_WIN, { created_at: "2026-11-28T09:00:00.000Z" }),
      session("s2", CHROME_WIN, { created_at: "2026-11-20T09:00:00.000Z" }),
    ]);

    const names = screen
      .getAllByRole("button", { name: /^Завершить сеанс: / })
      .map((button) => button.getAttribute("aria-label"));
    expect(names).toHaveLength(2);
    expect(new Set(names).size).toBe(2);
  });

  it("варианты формата тестов — кнопки-переключатели с aria-pressed", () => {
    render(<TestLayoutCard trainerLayout="list" onSelect={vi.fn()} />);

    const toggles = screen.getAllByRole("button", { pressed: false });
    expect(toggles).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Списком/, pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Сайдбар/, pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Верхняя пагинация/, pressed: false })).toBeInTheDocument();
  });
});
