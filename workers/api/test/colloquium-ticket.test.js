/**
 * Ф5-02: билет — данные, а проверка имеет два независимых способа.
 *
 * «По критериям» сверяет ответ с критериями билета (или keyPoints вопроса),
 * «по эталону» — с предложениями полного эталонного ответа. Состав билета и
 * его критерии лежат в `src/data/physiology-colloquium.json`, а не в коде UI.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createColloquiumRouter, indexDataset, findTicketItem, pointsForCheck } from "../src/routes/colloquium.ts";

const QUESTION = {
  id: 902,
  topic: "irritation",
  title: "Возбудимость ткани",
  answer: "Реобаза и хронаксия описывают возбудимость ткани.",
  simple: "Порог и время.",
  keyPoints: [
    "Потенциал покоя — отрицательный заряд внутри клетки",
    "Хронаксия — время действия током в две реобазы",
  ],
  traps: [],
  curated: true,
};

const DATA = indexDataset({
  questions: [QUESTION],
  tasks: [{ ...QUESTION, id: 902, title: "Задача 902", answer: "Задача про реобазу и хронаксию." }],
  tickets: [
    {
      id: "ticket-1",
      title: "Билет 1. Возбудимость",
      description: "Два вопроса по теории",
      items: [
        {
          kind: "question",
          questionId: 902,
          criteria: ["Потенциал покоя отрицательный заряд", "Хронаксия время две реобазы"],
        },
        { kind: "question", questionId: 903, criteria: ["Тезис без карточки"] },
      ],
    },
    { id: "broken", title: "Пустой билет", items: [] },
  ],
});

const authAs = (id = "u-1") => async (c, next) => {
  c.set("user", { id });
  await next();
};
const post = (app, body) =>
  app.request(
    "/grade",
    { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    {},
  );
const json = async (response) => JSON.parse(await response.text());
const router = () =>
  createColloquiumRouter({ data: DATA, auth: authAs(), complete: async () => ({ text: "{}" }) });

test("билет разбирается из данных: стабильный id, состав и критерии", () => {
  assert.equal(DATA.tickets.size, 1, "пустой билет без items отбрасывается");
  const ticket = DATA.tickets.get("ticket-1");
  assert.equal(ticket.title, "Билет 1. Возбудимость");
  assert.equal(ticket.items.length, 2);
  assert.deepEqual(ticket.items[0].criteria, ["Потенциал покоя отрицательный заряд", "Хронаксия время две реобазы"]);

  const item = findTicketItem(DATA, "ticket-1", "question", 902);
  assert.ok(item);
  assert.equal(findTicketItem(DATA, "ticket-1", "task", 902), null, "вид задания не смешивается");
  assert.equal(findTicketItem(DATA, "nope", "question", 902), null);
});

test("pointsForCheck: критерии билета vs предложения эталона", () => {
  const ticketItem = findTicketItem(DATA, "ticket-1", "question", 902);
  const criteria = pointsForCheck(QUESTION, "criteria", ticketItem);
  assert.deepEqual(criteria, ticketItem.criteria);

  const reference = pointsForCheck(QUESTION, "reference", ticketItem);
  assert.equal(reference.length, 1);
  assert.match(reference[0], /Реобаза и хронаксия/);

  // Без билета критерии падают обратно на keyPoints вопроса.
  assert.deepEqual(pointsForCheck(QUESTION, "criteria", null), QUESTION.keyPoints);
});

test("grade по критериям билета: покрытие строится по данным билета", async () => {
  const app = router();
  const response = await post(app, {
    questionId: 902,
    kind: "question",
    ticketId: "ticket-1",
    checkMode: "criteria",
    transcript: "Потенциал покоя — отрицательный заряд внутри клетки, хронаксия — время в две реобазы",
  });
  assert.equal(response.status, 200);
  const body = await json(response);
  assert.equal(body.data.coverage.length, 2);
  assert.equal(body.data.coverage[0].point, "Потенциал покоя отрицательный заряд");
  assert.equal(body.data.verdict, "pass");
});

test("grade по эталону: сверяет с полным ответом, а не с краткими критериями", async () => {
  const app = router();
  const response = await post(app, {
    questionId: 902,
    kind: "question",
    ticketId: "ticket-1",
    checkMode: "reference",
    transcript: "Реобаза и хронаксия описывают возбудимость ткани",
  });
  assert.equal(response.status, 200);
  const body = await json(response);
  assert.equal(body.data.coverage.length, 1);
  assert.match(body.data.coverage[0].point, /Реобаза и хронаксия/);
  assert.equal(body.data.verdict, "pass");
});

test("два способа независимы: ответ по критериям не проходит сверку с эталоном", async () => {
  const app = router();
  const short = "Потенциал покоя отрицательный заряд, хронаксия две реобазы";
  const criteria = await json(await post(app, { questionId: 902, ticketId: "ticket-1", checkMode: "criteria", transcript: short }));
  const reference = await json(await post(app, { questionId: 902, ticketId: "ticket-1", checkMode: "reference", transcript: short }));
  assert.equal(criteria.data.verdict, "pass");
  assert.notEqual(reference.data.verdict, "pass", "эталон требует полной формулировки");
});

test("валидация: неизвестный способ, билет и вопрос не из билета — 422", async () => {
  const app = router();
  assert.equal((await post(app, { questionId: 902, checkMode: "guess", transcript: "ответ" })).status, 422);
  assert.equal((await post(app, { questionId: 902, ticketId: "nope", transcript: "ответ" })).status, 422);
  assert.equal((await post(app, { questionId: 902, ticketId: "ticket-1", kind: "task", transcript: "ответ" })).status, 422);
});
