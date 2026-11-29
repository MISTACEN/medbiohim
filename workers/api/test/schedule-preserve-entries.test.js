import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("расписание: пересохранение не удаляет занятия с зависимыми данными (P-82)", async () => {
  const route = await source("../src/routes/admin/schedule.ts");
  const put = route.slice(route.indexOf('admin.put("/schedule"'), route.indexOf('admin.post("/schedule/import"'));

  // Удаления набора больше нет: от schedule_entries.id каскадом висят
  // attendance_records и study_plans.
  assert.doesNotMatch(put, /from\("schedule_entries"\)\.delete\(\)/);
  assert.match(put, /\.upsert\(chunk, \{ onConflict: "id" \}\)/);
  // Исчезнувшие занятия остаются в базе, но помечаются отменёнными.
  assert.match(put, /update\(\{ is_cancelled: true \}\)\.in\("id", chunk\)/);
  // Ключ сопоставления: дата + время + предмет + тип.
  assert.match(put, /const entryKey = \(row: any\) => \[/);
  assert.match(put, /subject_id \|\| row\.subject_name/);
  // Ответ сообщает, что произошло, чтобы админ видел сводку.
  assert.match(put, /saved, updated, cancelled: toCancel\.length/);
});
