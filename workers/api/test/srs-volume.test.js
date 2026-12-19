/**
 * У-649: loadCards честно читает колоду больше потолка 1000 строк.
 *
 * Фикс: один .limit(limit) читал не больше 1000 строк, даже если вызов
 * был 2000/5000. Теперь loadCards читает постранично .range(from, to)
 * до исчерпания или потолка limit.
 *
 * Стаб Supabase имитирует серверный потолок 1000 строк: любая страница
 * шире 1000 строк (или вообще без range) отдаёт только первые 1000.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = (relative) => readFile(path.join(ROOT, relative), "utf8");

// Динамический импорт loadCards из shared.ts, вырезанного как чистый JS.
async function loadLoadCards() {
  const src = await read("workers/api/src/routes/srs/shared.ts");
  const start = src.indexOf("export async function loadCards");
  assert.ok(start >= 0, "loadCards найдена в shared.ts");
  const end = src.indexOf("export function", start + 10);
  assert.ok(end > start, "loadCards окружена экспортами");
  let body = src.slice(start, end)
    .replace(/export async function loadCards/, "async function loadCards")
    .replace(/\(supabase: any, userId: string, limit: number\)/, "(supabase, userId, limit)")
    .replace(/\): Promise<SrsRow\[\]> \{/, ") {")
    .replace(/as SrsRow\[\]/g, "")
    .replace(/: SrsRow\[\]/g, "")
    // CARD_FIELDS используется в body — несём константу из исходника.
    .replace(/const PAGE = 1000;/, "const CARD_FIELDS = 'id,user_id';\n  const PAGE = 1000;");
  body += "\nexport { loadCards };";
  const moduleUrl = "data:text/javascript;base64," + Buffer.from(body, "utf8").toString("base64");
  return (await import(moduleUrl)).loadCards;
}

const loadCards = await loadLoadCards();

// Стаб: supabase-like query builder, честно отдающий не больше серверного
// потолка 1000 строк за одну итерацию (без range — как старое .limit).
function makeSupabaseStub(allRows, cap = 1000) {
  const calls = [];
  return {
    calls,
    from(table) {
      assert.equal(table, "srs_cards");
      let filterUserId = null;
      let orderAsc = true;
      let rangeFrom = null;
      let rangeTo = null;
      let limitArg = null;
      const builder = {
        select() { return builder; },
        eq(col, value) {
          assert.equal(col, "user_id");
          filterUserId = value;
          return builder;
        },
        order(col, opts) { assert.equal(col, "due_at"); orderAsc = opts?.ascending !== false; return builder; },
        range(from, to) { rangeFrom = from; rangeTo = to; return builder; },
        limit(n) { limitArg = n; return builder; },
        then(resolve, reject) {
          const rows = allRows.filter((r) => String(r.user_id) === String(filterUserId));
          rows.sort((a, b) => (toEpoch(a.due_at) - toEpoch(b.due_at)) * (orderAsc ? 1 : -1));
          let slice;
          if (rangeFrom !== null) {
            slice = rows.slice(rangeFrom, rangeTo + 1);
          } else if (limitArg !== null) {
            // старый код: .limit(limit) обрезается серверным потолком
            slice = rows.slice(0, Math.min(limitArg, cap));
          } else {
            slice = rows.slice(0, cap);
          }
          // серверный потолок: одна страница не больше cap строк
          slice = slice.slice(0, cap);
          calls.push({ rangeFrom, rangeTo, limitArg, returned: slice.length });
          resolve({ data: slice, error: null });
          return undefined;
        },
      };
      return builder;
    },
  };
}

function toEpoch(value) {
  const parsed = Date.parse(String(value || ""));
  return Number.isFinite(parsed) ? Math.round(parsed / 1000) : 0;
}

function makeCards(count, tag) {
  const cards = [];
  for (let i = 0; i < count; i += 1) {
    cards.push({
      id: `${tag}-${String(i).padStart(5, "0")}`,
      user_id: "user-1",
      source_type: i % 3 === 0 ? "question" : "trainer_card",
      source_id: i % 3 === 0 ? `q-${i}` : null,
      front: `front-${i}`,
      back: `back-${i}`,
      subject_id: "subject-1",
      subject_slug: "anatomy",
      topic: "topic",
      ease: 2.5,
      interval: 1,
      reps: 1,
      due_at: new Date(Date.now() + i * 1000).toISOString(),
      reviewed_at: null,
      image_url: null,
      source_href: null,
    });
  }
  return cards;
}

test("У-649: 500 карточек — все возвращаются (limit 5000)", async () => {
  const stub = makeSupabaseStub(makeCards(500, "a"));
  const rows = await loadCards(stub, "user-1", 5000);
  assert.equal(rows.length, 500);
  assert.equal(stub.calls.length, 1);
  assert.equal(stub.calls[0].rangeFrom, 0);
});

test("У-649: 1500 карточек — все возвращаются (limit 5000), одна загрузка режет на 1000", async () => {
  const stub = makeSupabaseStub(makeCards(1500, "b"));
  const rows = await loadCards(stub, "user-1", 5000);
  assert.equal(rows.length, 1500, "loadCards должен вернуть все 1500 карточек");
  // Доказательство, что один .limit(5000) режется сервером до 1000:
  const sliceOnly = makeSupabaseStub(makeCards(1500, "b"));
  const query = sliceOnly.from("srs_cards").select("*").eq("user_id", "user-1").order("due_at", { ascending: true }).limit(5000);
  const { data: limited } = await query;
  assert.equal(limited.length, 1000, "старый путь .limit(5000) отдаёт только 1000");
});

test("У-649: потолок limit режет результат, пагинация не выходит за него", async () => {
  const stub = makeSupabaseStub(makeCards(1500, "c"));
  const rows = await loadCards(stub, "user-1", 1200);
  assert.equal(rows.length, 1200);
  const ranges = stub.calls.map((c) => [c.rangeFrom, c.rangeTo]);
  assert.deepEqual(ranges, [[0, 999], [1000, 1199]]);
});

test("У-649: карточки другого пользователя не попадают в ответ", async () => {
  const rows = makeCards(50, "d");
  rows.forEach((r, i) => { if (i % 2 === 0) r.user_id = "user-2"; });
  const stub = makeSupabaseStub(rows);
  const result = await loadCards(stub, "user-1", 2000);
  assert.equal(result.length, 25);
  assert.ok(result.every((r) => r.user_id === "user-1"));
});

test("У-649: сортировка по due_at возрастает, страницы не дублируются", async () => {
  const stub = makeSupabaseStub(makeCards(2300, "e"));
  const rows = await loadCards(stub, "user-1", 5000);
  assert.equal(rows.length, 2300);
  const ids = new Set(rows.map((r) => r.id));
  assert.equal(ids.size, rows.length, "страниц не должно дублироваться");
  const times = rows.map((r) => Date.parse(r.due_at));
  for (let i = 1; i < times.length; i += 1) {
    assert.ok(times[i] >= times[i - 1], "due_at должен расти по порядку");
  }
});

test("У-649: ошибка supabase пробрасывается", async () => {
  const stub = {
    from() {
      return {
        select() { return this; },
        eq() { return this; },
        order() { return this; },
        range() { return this; },
        then(resolve) { resolve({ data: null, error: new Error("boom") }); return undefined; },
      };
    },
  };
  await assert.rejects(() => loadCards(stub, "user-1", 5000), /boom/);
});
