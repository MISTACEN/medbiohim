# У-612 — `.next` и локальная сборка: что мешает и как чистить (20.12.2026)

Снимок на `main` @ `e867259d`, Windows 11, Node v26.12.1. Только чтение; `.next` в
рабочем дереве **не удалялся** (1.8 ГБ), скрипт проверен на изолированной копии-фикстуре.

## Факт: что лежит в `.next` сейчас

| Что | Значение |
|---|---|
| В git | не входит, `.gitignore:2` → `.next/` |
| Объём | **1778 файлов, 1757.5 МБ** (`du -sh .next` → `1,8G`) |
| Из них `.next/cache` | **1.7 ГБ** (`eslint`, `swc`, `webpack` — кэш с 08.12) |
| `.next/server` / `.next/static` / `.next/types` | 32 МБ / 11 МБ / 885 КБ |
| `BUILD_ID` | `jovkaMS8WcfhrdrXOTiuK`, mtime **19.12.2026 23:28:57** |
| Запущенные `next dev|build|start` | **нет** (проверено `Get-CimInstance Win32_Process`; в системе только node.exe от context-mode/codex) |
| `distDir` в `next.config.ts` | не задан → `.next` в корне репозитория |

То есть в дереве лежит **прошлая сборка с 1.7 ГБ кэша**, к текущему `HEAD` она отношения
не имеет: после правок импортов её манифесты/чанки устарели.

## Что реально мешает локальной сборке

Это не один баг, а четыре известных сценария (все подтверждены в репозитории):

1. **Прерванная сборка оставляет битый `.next`.** Следующий `npx tsc --noEmit` падает с
   `TS6053 .next/types/... not found` — `docs/HANDOFF-MEDBIOHIM-PDFMENTOR-2026-11-21.md:350`
   («После прерванной сборки нужен `rm -rf .next`»).
2. **Две сборки в одном каталоге затирают манифесты** — `ENOENT … pages-manifest.json`;
   поэтому нельзя запускать `next build` и `tsc --noEmit` параллельно
   (`docs/PERF-ROUND2-2026-12-05.md:86`, `docs/HANDOFF-…:348`).
3. **Windows держит файлы `.next` открытыми**, пока жив `next dev`/`next build`:
   удаление падает с `EBUSY/EPERM`, а `dev` после правок иногда отдаёт старые модули
   (лечит `npm run dev:clean` — `scripts/dev-clean.mjs`, удаляет `.next` и стартует `next dev`).
4. **Гейт веса PWA читает именно `.next`** — `test/pwa-route-weight-budget.test.mjs` берёт
   `.next/app-build-manifest.json`. Нет файла — `t.skip`; неполный манифест (< 20 маршрутов) —
   тоже `t.skip`. Старый полный манифест молча измеряет **прошлую** сборку, поэтому перед
   замером нужен свежий `npm run build`.

Плюс отдельная ловушка прошлой попытки: в первой версии `scripts/free-next.mjs`
(untracked) процессы искались через `wmic`, которого на этой Windows 11 **нет**
(`command -v wmic` → `no-wmic`). Вызов молча падал в `catch`, и скрипт бодро писал
«Блокеров не видно» даже при запущенном `next dev`. Скрипт переписан.

## Что сделано

### `scripts/free-next.mjs` — проверка и безопасная очистка `.next`

```bash
node scripts/free-next.mjs           # проверка (по умолчанию): размер, возраст BUILD_ID, next-процессы; ничего не удаляет
node scripts/free-next.mjs --force   # удалить .next, ТОЛЬКО если next-процессов нет
node scripts/free-next.mjs --help    # справка
```

Гарантии:

- **не убивает процессы** — только печатает PID и просит закрыть терминал с dev/build;
- удаляет ровно `<корень репо>/.next` (корень считается от `import.meta.url`, запуск из любого каталога);
- `--force` отказывает (exit 1), если найден `next dev|build|start`, а также если `.next` —
  не обычный каталог (симлинк/файл);
- поиск процессов: PowerShell `Get-CimInstance Win32_Process` (фильтр `node.exe` + командная строка
  `next dev|build|start`), на не-Windows — `ps -eo pid=,args=`; если проверить нечем — честно
  предупреждает, а не делает вид, что блокеров нет;
- после `rmSync` (5 ретраев по 500 мс) проверяет, что `.next` действительно исчез, и печатает
  освобождённый объём.

Для dev-сервера остаётся `npm run dev:clean` (`scripts/dev-clean.mjs`).

### Проверка скрипта

Реальный репозиторий (режим проверки, ничего не меняет):

```
$ node scripts/free-next.mjs
Репозиторий: C:\Users\MISTACEN\Documents\deepseek-harness\default-workspace\medbiohim-main
.next: 1778 файлов, 1757.5 МБ; BUILD_ID jovkaMS8WcfhrdrXOTiuK… от 19.12.2026, 23:28:57 (возраст: 1.2 ч)
Запущенных next-процессов (dev/build/start) не найдено.
Для удаления .next запусти: node scripts/free-next.mjs --force
exit=0
```

Изолированная фикстура (копия скрипта + фейковый `.next` в `$TMPDIR/fix-612`), 5 сценариев — **ALL PASS**:

| Сценарий | Ожидание | Результат |
|---|---|---|
| check-mode | exit 0, `.next` на месте | PASS |
| `--force` без next-процессов | exit 0, `.next` удалён | PASS |
| `--force` при запущенном `next dev` | exit 1, `.next` сохранён, PID назван | PASS (PID 31820) |
| `.next` отсутствует | exit 0 | PASS |
| вместо `.next` файл | exit 1 (отказ) | PASS |

## Как чистить

```bash
# 1. Проверить блокеры (ничего не удаляет)
node scripts/free-next.mjs

# 2. Если next-процессов нет — удалить .next (освободит ~1.7 ГБ кэша)
node scripts/free-next.mjs --force

# 3. Собирать (не параллельно с tsc --noEmit!)
npm run build
```

Перед замером gzip-бюджета (`test/pwa-route-weight-budget.test.mjs`) и перед живым e2e-прогоном
на собранном `.next` — тоже сначала `npm run build`, а не старый кэш.

## Чужой файл (не менялся)

`package.json` — его правит pack-68. Для удобства туда просится строка в `"scripts"`:

```json
"free-next": "node scripts/free-next.mjs",
```

Пути `workers/api/src/index.ts` этот пак не затрагивает (новых маршрутов нет).
