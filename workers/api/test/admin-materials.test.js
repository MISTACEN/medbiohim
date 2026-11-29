import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("админские «Материалы» — это public.materials, а не public.files (P-109)", async () => {
  const route = await source("../src/routes/admin-parity/materials.ts");

  // Список читает таблицу материалов и не фильтрует только опубликованные:
  // черновики тоже должны быть видны администратору.
  const list = route.slice(route.indexOf('parity.get("/materials"'), route.indexOf('parity.post("/materials"'));
  assert.match(list, /\.from\("materials"\)/);
  assert.doesNotMatch(list, /\.from\("files"\)/);
  assert.doesNotMatch(list, /\.eq\("is_published", true\)/);
  // Названия предмета и файла приходят из связи, а не из `files` как таблицы.
  assert.match(route, /const MATERIAL_FIELDS =[\s\S]*subjects\(name,slug\),files\(id,original_name/);

  // Создание материала из загруженного файла — черновик, без публикации.
  assert.match(route, /parity\.post\("\/materials", requireAuth/);
  assert.match(route, /is_published: false/);
  assert.match(route, /validText\(body\?\.title, 200\)/);

  // Правка названия и публикации.
  assert.match(route, /parity\.patch\("\/materials\/:id", requireAuth/);
  assert.match(route, /typeof body\?\.is_published === "boolean"/);

  // DELETE — снятие с публикации, а не удаление строки материала.
  const remove = route.slice(route.indexOf('parity.delete("/materials/:id"'), route.indexOf('parity.delete("/materials/file/:id"'));
  assert.match(remove, /is_published: false/);
  assert.doesNotMatch(remove, /\.delete\(\)/);
  // Мягкое удаление самого файла осталось отдельным маршрутом.
  assert.match(route, /parity\.delete\("\/materials\/file\/:id"/);
});

test("UI админских материалов: список, публикация, переименование, черновик из файла (P-109)", async () => {
  const panel = await source("../../../src/components/admin/MaterialsPanel.tsx");
  assert.match(panel, /adminListMaterials\(\)/);
  assert.match(panel, /adminCreateMaterial\(\{/);
  assert.match(panel, /adminUpdateMaterial\(id, payload\)/);
  assert.match(panel, /adminUnpublishMaterial\(id\)/);
  // Загрузка файла сразу создаёт материал, иначе он не попадёт на /materials.
  assert.match(panel, /await uploadFile\(file\)/);
  assert.match(panel, /file_id: uploaded\.data\?\.file\?\.id/);
  assert.match(panel, /Всего материалов: \{items\.length\}/);
  assert.match(panel, /Опубликовать/);
  assert.match(panel, /Снять с публикации/);

  const tools = await source("../../../src/components/admin/AdminMissingTools.tsx");
  assert.match(tools, /<MaterialsPanel onMessage=\{onMessage\}\/>/);
  // Старая ветка с файлами и «Удалить файл» из вкладки убрана.
  assert.doesNotMatch(tools, /uploadMaterial/);
  assert.doesNotMatch(tools, /adminDeleteMaterial/);

  const api = await source("../../../src/lib/api/admin.ts");
  assert.match(api, /export async function adminCreateMaterial/);
  assert.match(api, /export async function adminUpdateMaterial/);
  assert.match(api, /export async function adminUnpublishMaterial/);
});
