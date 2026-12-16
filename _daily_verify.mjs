import fs from 'node:fs';
const env = {};
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const BASE = 'https://medbiohim.vercel.app';
const login = await fetch(BASE + '/api/v1/auth/login', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: env.TEST_USER_EMAIL, password: env.TEST_USER_PASSWORD }),
});
const token = (await login.json())?.data?.session?.access_token;
const H = { authorization: 'Bearer ' + token, accept: 'application/json' };
const j = async (path, init = {}) => {
  const r = await fetch(BASE + path, { ...init, headers: { ...H, ...(init.body ? { 'content-type': 'application/json' } : {}) } });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t.slice(0, 140); }
  return { status: r.status, data: d };
};

// 0. исходная сводка дня
let ns = await j('/api/v1/me/next-step');
const d0 = ns.data?.data?.daily || {};
console.log('0. daily:', JSON.stringify(d0));

// 1. три ответа: верный + неверный + повтор того же вопроса
const practice = await j(`/api/v1/questions/practice?subject_id=${ns.data.data.subject.id}&topic_id=${ns.data.data.topic.id}&limit=3`);
const items = practice.data?.data?.items || [];
const first = items[0];
let r1 = await j('/api/v1/questions/answer', { method: 'POST', body: JSON.stringify({ question_id: first.id, selected_indexes: [0] }) });
// добиваем до верного, если попали не туда
let r1b = r1;
if (r1.data?.data?.is_correct === false) {
  r1b = await j('/api/v1/questions/answer', { method: 'POST', body: JSON.stringify({ question_id: first.id, selected_indexes: r1.data.data.correct_indexes }) });
}
console.log('1. первый вопрос:', r1.data?.data?.is_correct, '→ повтор:', r1b.data?.data?.is_correct, '| status:', r1b.data?.data?.status);
// повторный ответ на тот же вопрос (XP не должен задвоиться)
const again = await j('/api/v1/questions/answer', { method: 'POST', body: JSON.stringify({ question_id: first.id, selected_indexes: [0] }) });
console.log('2. третья попытка того же:', again.data?.data?.is_correct, '(XP не растёт второй раз)');

// ответы на остальные
for (const q of items.slice(1)) {
  const res = await j('/api/v1/questions/answer', { method: 'POST', body: JSON.stringify({ question_id: q.id, selected_indexes: [0] }) });
  if (res.data?.data?.is_correct === false) {
    await j('/api/v1/questions/answer', { method: 'POST', body: JSON.stringify({ question_id: q.id, selected_indexes: res.data.data.correct_indexes }) });
  }
}

// 3. сводка после ответов
ns = await j('/api/v1/me/next-step');
console.log('3. daily после ответов:', JSON.stringify(ns.data?.data?.daily));

// 4. XP за лабораторную: старт → ответы → финиш, дважды проверяем идемпотентность
const templates = await j('/api/v1/labs/templates');
const tpl = templates.data?.data?.items?.[0];
if (tpl) {
  const start = await j('/api/v1/labs/start', { method: 'POST', body: JSON.stringify({ template_id: tpl.id }) });
  const session = start.data?.data?.session;
  const view = await j(`/api/v1/labs/${session.id}`);
  for (const cp of view.data?.data?.checkpoints || []) {
    await j('/api/v1/labs/checkpoints/submit', { method: 'POST', body: JSON.stringify({ checkpoint_id: cp.id, answers: [{ value: 'Фенолфталеин (8,2–10,0)' }] }) });
  }
  await j(`/api/v1/labs/${session.id}/finish`, { method: 'POST', body: '{}' });
  const ns2 = await j('/api/v1/me/next-step');
  console.log('4. XP после лабораторной:', JSON.stringify(ns2.data?.data?.daily));
  // ещё раз finish (повторно) — XP не должен вырасти
  await j(`/api/v1/labs/${session.id}/finish`, { method: 'POST', body: '{}' });
  const ns3 = await j('/api/v1/me/next-step');
  console.log('5. XP после повторного finish:', JSON.stringify(ns3.data?.data?.daily));
}
