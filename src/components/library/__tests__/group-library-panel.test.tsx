import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearRequestCoalesceCache } from "@/lib/api/client";
import type { Viewer } from "@/lib/groupLibrary";

const { uploadFileMock } = vi.hoisted(() => ({ uploadFileMock: vi.fn() }));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: null, loading: false, refresh: async () => {}, logout: () => {} }),
}));
vi.mock("@/lib/api/files", () => ({ uploadFile: uploadFileMock }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

import { GroupLibraryPanel } from "@/components/library/GroupLibraryPanel";
import LibraryBrowser from "@/components/library/LibraryBrowser";

const GROUPS = [{ id: "g1", name: "МБХ 201" }];

const starosta: Viewer = {
  userId: "u-starosta",
  platformRole: "student",
  memberships: [{ groupId: "g1", role: "starosta", isActive: true }],
};

const student: Viewer = {
  userId: "u-student",
  platformRole: "student",
  memberships: [{ groupId: "g1", role: "student", isActive: true }],
};

const MATERIAL_ROW = {
  id: "m1",
  title: "Конспект по ферментам",
  owner_id: "u-owner",
  file_id: "f1",
  group_ids: ["g1"],
  shared_with_user_ids: [],
  listing: "group",
  download_policy: "viewers",
  co_manager_user_ids: [],
  blocked_user_ids: [],
  created_at: "2026-12-17T10:00:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function envelope(data: unknown): Response {
  return jsonResponse({ ok: true, data, requestId: "test" });
}

function stubFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
  vi.stubGlobal("fetch", fn);
  return fn;
}

function postedCalls(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls
    .map(([input, init]) => ({ url: String(input), init: init as RequestInit | undefined }))
    .filter((call) => String(call.init?.method || "GET").toUpperCase() === "POST");
}

beforeEach(() => {
  clearRequestCoalesceCache();
  uploadFileMock.mockReset();
  uploadFileMock.mockResolvedValue({ ok: true, data: { file: { id: "file-1" } }, requestId: "test" });
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearRequestCoalesceCache();
});

describe("Библиотека группы: список и карточка прав", () => {
  it("загружает материалы с /api/v1/group-library?group_id= и монтирует GroupLibraryMaterialAccess", async () => {
    const fetchMock = stubFetch((url, init) => {
      if (String(init?.method || "GET").toUpperCase() === "POST") return envelope({ item: MATERIAL_ROW });
      if (url.startsWith("/api/v1/group-library")) return envelope({ items: [MATERIAL_ROW] });
      return envelope({ items: [] });
    });

    render(<GroupLibraryPanel groupId="g1" groups={GROUPS} viewer={starosta} />);

    expect(await screen.findByText("Конспект по ферментам")).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([input]) => String(input) === "/api/v1/group-library?group_id=g1")).toBe(true);

    // Карточка прав (GroupLibraryMaterialAccess) смонтирована у материала.
    fireEvent.click(screen.getByRole("button", { name: "Права и доступ: Конспект по ферментам" }));
    expect(screen.getByTestId("group-library-access")).toBeInTheDocument();
    expect(screen.getByTestId("group-library-permission-manage_access").getAttribute("data-allowed")).toBe("true");
    expect(screen.getByTestId("group-library-permission-view").getAttribute("data-allowed")).toBe("true");
  });

  it("рядовой участник видит материал, но не видит управления доступом", async () => {
    stubFetch((url) => {
      if (url.startsWith("/api/v1/group-library")) return envelope({ items: [MATERIAL_ROW] });
      return envelope({ items: [] });
    });

    render(<GroupLibraryPanel groupId="g1" groups={GROUPS} viewer={student} />);

    expect(await screen.findByText("Конспект по ферментам")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Права и доступ: Конспект по ферментам" }));
    expect(screen.getByTestId("group-library-permission-view").getAttribute("data-allowed")).toBe("true");
    expect(screen.getByTestId("group-library-permission-download").getAttribute("data-allowed")).toBe("true");
    expect(screen.queryByTestId("group-library-shares")).not.toBeInTheDocument();
    expect(screen.queryByTestId("group-library-managers")).not.toBeInTheDocument();
    expect(screen.queryByTestId("group-library-blocks")).not.toBeInTheDocument();
  });

  it("ошибка загрузки списка показывается и не роняет панель", async () => {
    stubFetch((url) => {
      if (url.startsWith("/api/v1/group-library")) {
        return jsonResponse({ ok: false, error: { code: "DB_UNAVAILABLE", message: "db down" }, requestId: "test" }, 503);
      }
      return envelope({ items: [] });
    });

    render(<GroupLibraryPanel groupId="g1" groups={GROUPS} viewer={student} />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("База данных временно недоступна");
    expect(screen.getByRole("button", { name: "Повторить" })).toBeInTheDocument();
  });
});

describe("Библиотека группы: пустое состояние", () => {
  it("показывает «Пока никто не добавил материалы» и кнопку «Добавить материал»", async () => {
    stubFetch((url) => {
      if (url.startsWith("/api/v1/group-library")) return envelope({ items: [] });
      return envelope({ items: [] });
    });

    render(<GroupLibraryPanel groupId="g1" groups={GROUPS} viewer={student} />);

    expect(await screen.findByText("Пока никто не добавил материалы")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Добавить материал/ })).toBeInTheDocument();
  });

  it("без вошедшего пользователя кнопки загрузки нет", async () => {
    stubFetch((url) => {
      if (url.startsWith("/api/v1/group-library")) return envelope({ items: [] });
      return envelope({ items: [] });
    });

    render(<GroupLibraryPanel groupId="g1" groups={GROUPS} viewer={null} />);

    expect(await screen.findByText("Пока никто не добавил материалы")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Добавить материал/ })).not.toBeInTheDocument();
  });
});

describe("Библиотека группы: форма загрузки", () => {
  it("отправляет POST /api/v1/group-library с названием, описанием, файлом, группами, listing и download_policy", async () => {
    const fetchMock = stubFetch((url, init) => {
      if (String(init?.method || "GET").toUpperCase() === "POST" && url === "/api/v1/group-library") {
        return envelope({ item: MATERIAL_ROW });
      }
      if (url.startsWith("/api/v1/group-library")) return envelope({ items: [] });
      return envelope({ items: [] });
    });

    render(<GroupLibraryPanel groupId="g1" groups={GROUPS} viewer={starosta} />);

    fireEvent.click(await screen.findByRole("button", { name: /Добавить материал/ }));
    expect(screen.getByTestId("group-library-upload-form")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Название"), { target: { value: "Шпаргалка по циклам" } });
    fireEvent.change(screen.getByLabelText("Описание"), { target: { value: "Кратко: цикл Кребса" } });
    fireEvent.change(screen.getByLabelText(/Файл/), {
      target: { files: [new File(["%PDF-1.4"], "konspekt.pdf", { type: "application/pdf" })] },
    });
    // Домашняя группа подставлена и отмечена.
    expect(screen.getByRole("checkbox", { name: "МБХ 201" })).toBeChecked();
    fireEvent.change(screen.getByLabelText("Кто может скачивать"), { target: { value: "managers" } });

    fireEvent.click(screen.getByRole("button", { name: "Опубликовать материал" }));

    await waitFor(() => expect(postedCalls(fetchMock).length).toBe(1));
    const post = postedCalls(fetchMock)[0];
    expect(post.url).toBe("/api/v1/group-library");
    const body = JSON.parse(String(post.init?.body || "{}"));
    expect(body).toMatchObject({
      title: "Шпаргалка по циклам",
      description: "Кратко: цикл Кребса",
      file_id: "file-1",
      group_ids: ["g1"],
      listing: "group",
      download_policy: "managers",
    });
    expect(uploadFileMock).toHaveBeenCalledTimes(1);
    expect(uploadFileMock.mock.calls[0][1]).toBe("g1");
    expect(await screen.findByRole("status")).toHaveTextContent("Материал добавлен в библиотеку группы.");
  });

  it("без названия форма не отправляет запрос", async () => {
    const fetchMock = stubFetch((url) => {
      if (url.startsWith("/api/v1/group-library")) return envelope({ items: [] });
      return envelope({ items: [] });
    });

    render(<GroupLibraryPanel groupId="g1" groups={GROUPS} viewer={starosta} />);
    fireEvent.click(await screen.findByRole("button", { name: /Добавить материал/ }));
    fireEvent.click(screen.getByRole("button", { name: "Опубликовать материал" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Укажите название материала");
    expect(postedCalls(fetchMock)).toHaveLength(0);
  });
});

describe("Библиотека группы: получатели, соуправляющие, блокировки", () => {
  it("вызывает POST /:id/shares, /:id/managers и /:id/blocks", async () => {
    const fetchMock = stubFetch((url, init) => {
      if (String(init?.method || "GET").toUpperCase() === "POST") return envelope({ item: MATERIAL_ROW });
      if (url.startsWith("/api/v1/group-library")) return envelope({ items: [MATERIAL_ROW] });
      return envelope({ items: [] });
    });

    render(<GroupLibraryPanel groupId="g1" groups={GROUPS} viewer={starosta} />);

    fireEvent.click(await screen.findByRole("button", { name: "Права и доступ: Конспект по ферментам" }));

    fireEvent.change(screen.getByLabelText("ID пользователя для личного доступа"), { target: { value: "u-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Добавить получателя" }));
    await waitFor(() =>
      expect(postedCalls(fetchMock).some((call) => call.url === "/api/v1/group-library/m1/shares")).toBe(true),
    );

    fireEvent.change(screen.getByLabelText("ID соуправляющего"), { target: { value: "u-3" } });
    fireEvent.click(screen.getByRole("button", { name: "Добавить соуправляющего" }));
    await waitFor(() =>
      expect(postedCalls(fetchMock).some((call) => call.url === "/api/v1/group-library/m1/managers")).toBe(true),
    );

    fireEvent.change(screen.getByLabelText("ID пользователя для запрета"), { target: { value: "u-4" } });
    fireEvent.click(screen.getByRole("button", { name: "Запретить доступ" }));
    await waitFor(() =>
      expect(postedCalls(fetchMock).some((call) => call.url === "/api/v1/group-library/m1/blocks")).toBe(true),
    );

    const bodies = postedCalls(fetchMock).map((call) => JSON.parse(String(call.init?.body || "{}")));
    expect(bodies).toEqual(
      expect.arrayContaining([{ user_id: "u-2" }, { user_id: "u-3" }, { user_id: "u-4" }]),
    );
  });
});

describe("Вкладка «Библиотека группы» на /library", () => {
  it("вкладка видна и открывает панель библиотеки группы", async () => {
    stubFetch((url, init) => {
      if (String(init?.method || "GET").toUpperCase() === "POST") return envelope({ item: MATERIAL_ROW });
      if (url.startsWith("/api/v1/group-library")) return envelope({ items: [] });
      if (url.startsWith("/api/v1/groups")) return envelope({ items: [{ id: "g1", display_name: "МБХ 201" }] });
      return envelope({ items: [] });
    });

    render(<LibraryBrowser />);

    const tab = screen.getByRole("button", { name: "Библиотека группы" });
    expect(tab).toBeInTheDocument();
    fireEvent.click(tab);

    expect(screen.getByTestId("group-library-panel")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Библиотека группы" })).toBeInTheDocument();
    expect(await screen.findByText("Пока никто не добавил материалы")).toBeInTheDocument();
  });
});
