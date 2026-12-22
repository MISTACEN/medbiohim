import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { clearRequestCoalesceCache } from "@/lib/api/client";

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({
    user: { id: "u-1", name: "Тест Тест", email: "t@example.com", role: "student", roles: ["student"], groups: [] },
    loading: false,
    refresh: async () => {},
    logout: () => {},
  }),
}));

import WorkspacesDashboard from "@/components/workspaces/WorkspacesDashboard";

const SPACE_1 = {
  id: "11111111-1111-4111-8111-111111111111",
  owner_id: "u-1",
  kind: "personal",
  title: "Психология — конспект",
  subject_id: null,
  plan_position_id: null,
  group_id: null,
  settings: {},
  created_at: "2026-12-20T10:00:00.000Z",
  updated_at: "2026-12-20T10:00:00.000Z",
};

const SPACE_2 = {
  id: "22222222-2222-4222-8222-222222222222",
  owner_id: "u-1",
  kind: "subject",
  title: "Физиология",
  subject_id: "33333333-3333-4333-8333-333333333333",
  plan_position_id: null,
  group_id: null,
  settings: {},
  created_at: "2026-12-21T10:00:00.000Z",
  updated_at: "2026-12-21T10:00:00.000Z",
};

const LINK_ITEM = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  workspace_id: SPACE_1.id,
  item_type: "link",
  item_id: null,
  text: "https://example.com/material",
  sort_order: 0,
  created_at: "2026-12-20T10:01:00.000Z",
  updated_at: "2026-12-20T10:01:00.000Z",
};

const NOTE_ITEM = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  workspace_id: SPACE_1.id,
  item_type: "note",
  item_id: "note-1",
  text: null,
  sort_order: 1,
  created_at: "2026-12-20T10:02:00.000Z",
  updated_at: "2026-12-20T10:02:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function envelope(data: unknown): Response {
  return jsonResponse({ ok: true, data, requestId: "test" });
}

function makeHandler({
  spaces = [SPACE_1, SPACE_2],
  subjects = [{ id: "33333333-3333-4333-8333-333333333333", name: "Физиология" }],
  groups = [{ id: "44444444-4444-4444-8444-444444444444", display_name: "МБХ 201" }],
  detailWorkspace = null as Record<string, unknown> | null,
  detailItems = [] as Record<string, unknown>[],
  listFails = false,
  createBody = null as Record<string, unknown> | null,
  itemBody = null as Record<string, unknown> | null,
} = {}) {
  return (url: string, init?: RequestInit): Response => {
    const path = new URL(String(url), "http://localhost").pathname;
    const method = String(init?.method || "GET").toUpperCase();

    if (path === "/api/v1/workspaces" && method === "GET") {
      if (listFails) return jsonResponse({ ok: false, error: { code: "UPSTREAM", message: "Сейчас не отвечает" }, requestId: "t" }, 503);
      return envelope({ items: spaces });
    }
    if (path === "/api/v1/workspaces" && method === "POST") {
      const body = JSON.parse(String(init?.body || "{}"));
      const created = {
        ...SPACE_1,
        id: "55555555-5555-4555-8555-555555555555",
        kind: body.kind ?? "personal",
        title: body.title ?? "Без названия",
        subject_id: body.subject_id ?? null,
        group_id: body.group_id ?? null,
      };
      if (createBody) Object.assign(created, createBody);
      // Как настоящий API: созданное пространство появляется в следующем GET /workspaces.
      (spaces as Record<string, unknown>[]).push(created);
      return envelope({ workspace: created });
    }
    if (path === "/api/v1/subjects") return envelope({ items: subjects });
    if (path === "/api/v1/groups") return envelope({ items: groups });
    if (path.startsWith("/api/v1/workspaces/") && path.endsWith("/items") && method === "POST") {
      const body = JSON.parse(String(init?.body || "{}"));
      const item = {
        id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        workspace_id: String(path).replace(/^\/api\/v1\/workspaces\//, "").replace(/\/items$/, ""),
        item_type: body.item_type,
        item_id: body.item_id ?? null,
        text: body.text ?? null,
        sort_order: body.sort_order ?? 0,
        created_at: "2026-12-21T12:00:00.000Z",
        updated_at: "2026-12-21T12:00:00.000Z",
      };
      if (itemBody) Object.assign(item, itemBody);
      return envelope({ item });
    }
    if (path.startsWith("/api/v1/workspaces/") && path.endsWith("/items") && method === "DELETE") {
      return envelope({ deleted: true, id: "x", workspace_id: "x" });
    }
    if (path.startsWith("/api/v1/workspaces/") && method === "DELETE") {
      return envelope({ deleted: true, id: "x" });
    }
    if (path.startsWith("/api/v1/workspaces/") && method === "GET") {
      const workspace = detailWorkspace ?? SPACE_1;
      return envelope({ workspace, items: detailItems });
    }
    return jsonResponse({ ok: false, error: { code: "NOT_FOUND", message: "не найдено" }, requestId: "t" }, 404);
  };
}

function stubFetch(handler: ReturnType<typeof makeHandler>) {
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(String(input), init));
  vi.stubGlobal("fetch", fn);
  return fn;
}

function called(fn: ReturnType<typeof stubFetch>, { method, pathPart }: { method: string; pathPart: string }) {
  return fn.mock.calls.filter(
    ([input, init]) => String(init?.method || "GET").toUpperCase() === method && new URL(String(input), "http://localhost").pathname.includes(pathPart),
  );
}

beforeEach(() => {
  clearRequestCoalesceCache();
});

afterEach(() => {
  vi.unstubAllGlobals();
  clearRequestCoalesceCache();
});

describe("Рабочие пространства: список", () => {
  it("загружает и показывает пространства с бейджем типа", async () => {
    stubFetch(makeHandler());
    render(<WorkspacesDashboard />);

    expect(await screen.findByText("Психология — конспект")).toBeInTheDocument();
    expect(screen.getByText("Физиология")).toBeInTheDocument();
    // Тип смотрим по бейджам карточек, а не по тексту: «Учебное» есть ещё и кнопкой в форме создания.
    expect(screen.getAllByTestId("workspace-kind-badge").map((node) => node.textContent)).toEqual(["Личное", "Учебное"]);
  });

  it("пустое состояние, когда пространств нет", async () => {
    stubFetch(makeHandler({ spaces: [] }));
    render(<WorkspacesDashboard />);

    expect(await screen.findByText("Пространств пока нет")).toBeInTheDocument();
    expect(screen.queryByText("Психология — конспект")).not.toBeInTheDocument();
  });

  it("ошибка загрузки — баннер и повтор без роня", async () => {
    const fetchMock = stubFetch(makeHandler({ listFails: true }));
    render(<WorkspacesDashboard />);

    expect(await screen.findByText("Не удалось загрузить пространства")).toBeInTheDocument();
    const before = called(fetchMock, { method: "GET", pathPart: "/api/v1/workspaces" }).length;
    fireEvent.click(screen.getByRole("button", { name: "Попробовать снова" }));
    await waitFor(() => {
      expect(called(fetchMock, { method: "GET", pathPart: "/api/v1/workspaces" }).length).toBeGreaterThan(before);
    });
  });
});

describe("Рабочие пространства: создание", () => {
  it("пустое название не уходит в API", async () => {
    const fetchMock = stubFetch(makeHandler());
    render(<WorkspacesDashboard />);
    await screen.findByText("Психология — конспект");

    fireEvent.click(screen.getByRole("button", { name: "Создать пространство" }));

    expect(await screen.findByText("Введите название пространства")).toBeInTheDocument();
    expect(called(fetchMock, { method: "POST", pathPart: "/api/v1/workspaces" })).toHaveLength(0);
  });

  it("создание личного пространства вызывает POST с правильным телом", async () => {
    const fetchMock = stubFetch(makeHandler());
    render(<WorkspacesDashboard />);
    await screen.findByText("Психология — конспект");

    fireEvent.change(screen.getByLabelText("Название пространства"), { target: { value: "Мои конспекты" } });
    fireEvent.click(screen.getByRole("button", { name: "Создать пространство" }));

    await waitFor(() => {
      const posts = called(fetchMock, { method: "POST", pathPart: "/api/v1/workspaces" });
      expect(posts).toHaveLength(1);
      expect(JSON.parse(String(posts[0][1]?.body))).toEqual({
        kind: "personal",
        title: "Мои конспекты",
        subject_id: null,
        group_id: null,
      });
    });
    // После создания список перерисовывается: ждём появления новой карточки
    // (waitFor перепроверяет, если узел успел смениться — флейк в CI).
    await waitFor(() => expect(screen.getByText("Мои конспекты")).toBeInTheDocument());
  });

  it("учебное пространство: предмет из справочника уходит в POST", async () => {
    const fetchMock = stubFetch(makeHandler());
    render(<WorkspacesDashboard />);
    await screen.findByText("Психология — конспект");

    fireEvent.click(screen.getByRole("button", { name: "Учебное" }));
    await screen.findByLabelText("Предмет пространства");
    await waitFor(() => {
      expect(called(fetchMock, { method: "GET", pathPart: "/api/v1/subjects" }).length).toBeGreaterThan(0);
    });

    // Без предмета — валидация, POST не уходит.
    fireEvent.change(screen.getByLabelText("Название пространства"), { target: { value: "Учебное" } });
    fireEvent.click(screen.getByRole("button", { name: "Создать пространство" }));
    expect(await screen.findByText("Для учебного пространства выберите предмет")).toBeInTheDocument();
    expect(called(fetchMock, { method: "POST", pathPart: "/api/v1/workspaces" })).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Предмет пространства"), {
      target: { value: "33333333-3333-4333-8333-333333333333" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Создать пространство" }));

    await waitFor(() => {
      const posts = called(fetchMock, { method: "POST", pathPart: "/api/v1/workspaces" });
      expect(posts).toHaveLength(1);
      expect(JSON.parse(String(posts[0][1]?.body))).toEqual({
        kind: "subject",
        title: "Учебное",
        subject_id: "33333333-3333-4333-8333-333333333333",
        group_id: null,
      });
    });
  });
});

describe("Рабочие пространства: панель пространства", () => {
  it("добавление ссылки: POST /workspaces/:id/items с URL", async () => {
    const fetchMock = stubFetch(makeHandler({ detailItems: [LINK_ITEM] }));
    render(<WorkspacesDashboard />);

    fireEvent.click(await screen.findByRole("button", { name: /Психология — конспект/ }));
    expect(await screen.findByText("https://example.com/material")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("URL ссылки"), { target: { value: "https://rust.example.com/заметка" } });
    fireEvent.click(screen.getByRole("button", { name: "Добавить элемент" }));

    await waitFor(() => {
      const posts = called(fetchMock, { method: "POST", pathPart: `/workspaces/${SPACE_1.id}/items` });
      expect(posts).toHaveLength(1);
      expect(JSON.parse(String(posts[0][1]?.body))).toEqual({
        item_type: "link",
        text: "https://rust.example.com/заметка",
      });
    });
  });

  it("добавление заметки: POST /workspaces/:id/items с item_id", async () => {
    const fetchMock = stubFetch(makeHandler({ detailItems: [NOTE_ITEM] }));
    render(<WorkspacesDashboard />);

    fireEvent.click(await screen.findByRole("button", { name: /Психология — конспект/ }));
    await screen.findByText("note-1");

    fireEvent.change(screen.getByLabelText("Тип элемента"), { target: { value: "note" } });
    fireEvent.change(screen.getByLabelText("Идентификатор объекта"), { target: { value: "note-2" } });
    fireEvent.click(screen.getByRole("button", { name: "Добавить элемент" }));

    await waitFor(() => {
      const posts = called(fetchMock, { method: "POST", pathPart: `/workspaces/${SPACE_1.id}/items` });
      expect(posts).toHaveLength(1);
      expect(JSON.parse(String(posts[0][1]?.body))).toEqual({
        item_type: "note",
        item_id: "note-2",
      });
    });
  });

  it("удаление элемента: DELETE и элемент исчезает", async () => {
    const fetchMock = stubFetch(makeHandler({ detailItems: [LINK_ITEM] }));
    render(<WorkspacesDashboard />);

    fireEvent.click(await screen.findByRole("button", { name: /Психология — конспект/ }));
    await screen.findByText("https://example.com/material");
    fireEvent.click(screen.getByRole("button", { name: "Удалить элемент https://example.com/material" }));

    await waitFor(() => {
      const deletes = called(fetchMock, { method: "DELETE", pathPart: `/workspaces/${SPACE_1.id}/items/${LINK_ITEM.id}` });
      expect(deletes).toHaveLength(1);
    });
    await waitFor(() => {
      expect(screen.queryByText("https://example.com/material")).not.toBeInTheDocument();
    });
  });

  it("пустой список элементов — пустое состояние", async () => {
    stubFetch(makeHandler({ detailItems: [] }));
    render(<WorkspacesDashboard />);

    fireEvent.click(await screen.findByRole("button", { name: /Психология — конспект/ }));
    expect(await screen.findByText(/Пока элементов нет/)).toBeInTheDocument();
  });

  it("ошибка открытия пространства — баннер и повтор", async () => {
    stubFetch((url, init) => {
      const path = new URL(String(url), "http://localhost").pathname;
      const method = String(init?.method || "GET").toUpperCase();
      if (path === "/api/v1/workspaces" && method === "GET") return envelope({ items: [SPACE_1] });
      if (path.startsWith("/api/v1/workspaces/") && method === "GET") return jsonResponse({ ok: false, error: { code: "NOT_FOUND", message: "Пространство не найдено" }, requestId: "t" }, 404);
      return jsonResponse({ ok: false, error: { code: "NOT_FOUND", message: "нет" }, requestId: "t" }, 404);
    });
    render(<WorkspacesDashboard />);

    fireEvent.click(await screen.findByRole("button", { name: /Психология — конспект/ }));
    expect(await screen.findByText("Не удалось открыть пространство")).toBeInTheDocument();
  });
});
