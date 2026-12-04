# knowledge-src — текстовый корпус «Материалов»

Достаёт текст из раздела «Материалы» (`public.materials`) и складывает его в
`public/content/knowledge-src/materials/<subject>.json`, чтобы индекс знаний
тьютора видел не только лекции. Инструмент отдельный от `tools/knowledge/**`:
там индекс лекций и эталонов, здесь — сырьё из БД, без чанков и без записи в БД.

## Что реально есть в данных

Проверено SELECT'ом по production-БД (снимок 2026-12-04):

| тип | строк | с текстом | заглушек | needs_ocr | знаков текста |
|---|---:|---:|---:|---:|---:|
| pdf | 7 | 0 | 0 | 7 | 0 |
| docx | 7 | 0 | 7 | 0 | 0 |
| table | 30 | 27 | 3 | 0 | 49 955 |
| other | 43 | 38 | 5 | 0 | 264 168 |
| **итого** | **87** | **65** | **15** | **7** | **314 123** |

* `file_id` пустой у всех 87 строк, в `files` одна запись — скачивать из Storage
  нечего, PDF-слой (`pdfjs-dist`) и распаковка DOCX не запускаются.
* 7 строк `pdf` (учебники Афанасьева, атласы Кузнецова/Юшканцевой) — разрыв
  данных: ни файла, ни `content_html`. Текст не выдумывается: `text: ""`,
  `needs_ocr: true`, `missing: "no_file_no_html"`.
* 15 строк — заглушки импорта («Документ зарегистрирован как канонический
  источник»): 7 `docx` + 5 `other` + 3 `table`. Помечены `placeholder: true`,
  в «с текстом» не считаются.
* 6 коротких HTML-записей (<100 знаков, например «Апоптоз») помечены `short`,
  но не `needs_ocr`: сканировать в них нечего.

## Команды

```bash
node tools/knowledge-src/extract_materials.mjs           # пересобрать корпус
node tools/knowledge-src/extract_materials.mjs --check   # сверить диск с БД, exit 1 при расхождении
node tools/knowledge-src/extract_materials.mjs --stats   # таблица по строкам БД, ничего не пишет
node --test tools/knowledge-src/__tests__/*.test.mjs     # тесты инструмента
```

`--check` читает БД и пересобирает корпус в памяти, затем сравнивает с диском;
сети, кроме Postgres, не требует.

## Доступ к данным

* `.env.local` → `DB_URL` (service-строка Postgres). Ключи не печатаются и не
  логируются, скрипт сообщает только их наличие/отсутствие.
* Только чтение: соединение открывает `BEGIN TRANSACTION READ ONLY`, один
  `SELECT` по `public.materials` + `subjects` + `files`, `COMMIT`.
* Ничего не пишется в БД, Storage или Supabase — только файлы корпуса.

## Формат

```json
{
  "version": 1,
  "subject": "histology",
  "subject_title": "Гистология, цитология",
  "source": "public.materials.content_html",
  "min_chars": 100,
  "summary": { "rows": 87, "with_text": 65, "short": 6, "placeholders": 15, "needs_ocr": 7, "missing": 7, "chars": 314123 },
  "files": [
    { "id": "uuid", "title": "…", "kind": "other", "chars": 91076,
      "needs_ocr": false, "short": false, "placeholder": false,
      "missing": null, "sha256": "…", "text": "…" }
  ]
}
```

* `sha256` — от исходного `content_html` (не от очищенного текста), поэтому
  идемпотентность ловится даже при изменении разметки.
* `needs_ocr` — `kind` из `pdf`/`docx`/`doc` и меньше 100 знаков.
* `missing` — `no_file_no_html` (разрыв данных), `file_not_downloaded`
  (файл есть, но не скачан), `empty_html`.
* Порядок файлов детерминирован: тип → название → id. Отметок времени в файле
  нет, повторный прогон даёт байт-в-байт тот же JSON.

## HTML → текст

`<p>`, `<div>`, заголовки, `</li>` → переводы строк; `<br>` → перевод строки;
ячейки `<td>/<th>` → табуляция; `<li>` → «- ». `<script>`, `<style>`,
`<noscript>`, `<template>`, `<svg>` и комментарии выбрасываются целиком.
Сущности (`&nbsp;`, `&laquo;`, `&#1055;` …) разворачиваются. Ничего не
добавляется: текст записи — это её HTML без разметки.

## Когда появятся файлы

Тогда добавлять второй шаг: скачивание по `files.object_key` тем же
`SUPABASE_URL` + service-ключом и извлечение текста (PDF — `pdfjs-dist`,
`legacy/build/pdf.mjs`, постранично; DOCX — `word/document.xml`). Пока таких
строк нет, код не пишется: непроверяемая ветка хуже её отсутствия.

## Интеграция

Тесты лежат вне общего прогона, потому что `package.json` вне зоны этой задачи.
Чтобы включить их в `npm test`, добавить в `scripts.test` второй glob:

```diff
- "test": "node --test \"test/**/*.test.mjs\" \"tools/knowledge/__tests__/*.test.mjs\"",
+ "test": "node --test \"test/**/*.test.mjs\" \"tools/knowledge/__tests__/*.test.mjs\" \"tools/knowledge-src/__tests__/*.test.mjs\"",
```
