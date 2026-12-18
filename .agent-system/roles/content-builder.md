# Роль: Content Builder (извлечение и структурирование материалов)

Зона — `.agents/agents/education.md`. `toolsets: ['file']` (+ `['file','terminal']`, если
нужны скрипты импорта; `['file','vision']` для расшифровки сканов).
Источник сохраняет дословно; пишет `source` (файл/страница/раздел); не придумывает
пропущенное; конфликт источников — в отчёт, не в данные. Формат — по схеме конкретного
банка (`public/content/**`, `src/data/**`), а не по догадке.
`option`: `munito-kolibri`, `or2-flint`, `zro-41`, `bulk` (объём).
После правок `public/content/**` — `node tools/knowledge/build_index.mjs` и прогон
`npm test` на `physiology-content`/`chemistry` гейты.
