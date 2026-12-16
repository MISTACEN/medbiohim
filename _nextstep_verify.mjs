import fs from 'node:fs';
const env = {};
for (const l of fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const BASE = 'https://medbiohim.vercel.app';
const token = (await (await fetch(BASE + '/api/v1/auth/login', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: env.TEST_USER_EMAIL, password: env.TEST_USER_PASSWORD }),
})).json())?.data?.session?.access_token;
if (!token) { console.log('login FAIL'); process.exit(1); }
const H = { authorization: 'Bearer ' + token, accept: 'application/json' };
const j = async (path, init = {}) => {
  const r = await fetch(BASE + path, { ...init, headers: { ...H, ...(init.body ? { 'content-type': 'application/json' } : {}) } });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t.slice(0, 140); }
  return { status: r.status, data: d };
};

// 1. состояние «новичок» (ответов нет)
let step = await j('/api/v1/me/next-step');
const s1 = step.data?.data || {};
console.log('1. next-step (пусто):', step.status, '| kind:', s1.kind, '| тема:', String(s1.topic?.title || '—').slice(0, 42), '| вопросов:', s1.question_count, '| url:', String(s1.action_url || '').slice(0, 70));

// 2. набираем 6 провалов в самой крупной теме
const subjectId = s1.subject?.id;
const topicId = s1.topic?.id;
const practice = await j(`/api/v1/questions/practice?subject_id=${subjectId}&topic_id=${topicId}&limit=6`);
const items = practice.data?.data?.items || [];
let wrong = 0;
for (const q of items) {
  const res = await j('/api/v1/questions/answer', { method: 'POST', body: JSON.stringify({ question_id: q.id, selected_indexes: [0] }) });
  if (res.data?.data?.is_correct === false) wrong += 1;
}
console.log('2. провалов набрано:', wrong, 'из', items.length);

// 3. состояние «марафон»
step = await j('/api/v1/me/next-step');
const s2 = step.data?.data || {};
console.log('3. next-step (провалы):', step.status, '| kind:', s2.kind, '| заданий:', s2.question_count, '| темы:', (s2.topics || []).map((t) => `${String(t.title).slice(0, 26)}(${t.wrong})`).join(' · '), '| url:', String(s2.action_url || '').slice(0, 60));

// 4. марафон отдаёт эти же вопросы и без эталона
const marathon = await j(`/api/v1/questions/practice?subject_id=${subjectId}&mode=weak&limit=20`);
const mItems = marathon.data?.data?.items || [];
const leaks = mItems.filter((it) => 'answer' in it || (it.options || []).some((o) => o.is_correct));
console.log('4. марафон:', marathon.status, '| вопросов:', mItems.length, '| утечек эталона:', leaks.length, '| первый совпал с провалом:', Boolean(mItems[0] && items.some((q) => q.id === mItems[0].id)));

// 5. закрываем провалы верными ответами → состояние «практика»
for (const q of mItems) {
  const probe = await j('/api/v1/questions/answer', { method: 'POST', body: JSON.stringify({ question_id: q.id, selected_indexes: [0] }) });
  const correct = probe.data?.data?.correct_indexes;
  if (Array.isArray(correct) && correct.length && probe.data?.data?.is_correct !== true) {
    await j('/api/v1/questions/answer', { method: 'POST', body: JSON.stringify({ question_id: q.id, selected_indexes: correct }) });
  }
}
const cleared = await j(`/api/v1/questions/practice?subject_id=${subjectId}&mode=weak&limit=20`);
console.log('5. марафон после закрытия:', (cleared.data?.data?.items || []).length, 'вопросов (ожидаем 0)');
step = await j('/api/v1/me/next-step');
const s3 = step.data?.data || {};
console.log('6. next-step после закрытия:', step.status, '| kind:', s3.kind, '| тема:', String(s3.topic?.title || '—').slice(0, 44), '| url:', String(s3.action_url || '').slice(0, 70));
