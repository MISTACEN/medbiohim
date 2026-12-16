# Отдельные worktree для параллельных агентов (У-644)

Правило `AGENTS.md`: верхнеуровневый агент работает в **своей** рабочей копии,
общий каталог с одновременной записью запрещён. Этот документ — как это делать
руками и через помощника `tools/ops/agent-worktree.mjs`.

## Зачем

Две сессии в одной рабочей копии `medbiohim-main`:

- затирают файлы друг друга (`git checkout`/`stash` одной сессии уносит правки
  другой);
- ломают гейты: `git status` показывает чужие файлы, `npm run typecheck` падает
  на чужом незакоммиченном файле (так было в паке 27 — `materialVersions.ts`);
- путают кому какой diff забирать в отчёт.

Worktree — это отдельный каталог с собственной рабочей копией и своей веткой,
но с общим `.git` (история, ветки, stash видны из обоих). Коммиты в `main`
по-прежнему делает только интегратор.

## Куда кладём

`<корень репозитория>/.agents/worktrees/<имя-агента>/`

Каталог уже в `.gitignore` (`.agents/worktrees/.gitignore` содержит `*`),
поэтому worktree не попадает в `git status` основной копии. Ветка —
`agent/<имя-агента>`; она локальная и в `main` не пушится.

## Помощник

```bash
# кто сейчас работает
node tools/ops/agent-worktree.mjs list

# создать свою копию (от HEAD основной копии; --base <ref> — от другой точки)
node tools/ops/agent-worktree.mjs create pack-28
node tools/ops/agent-worktree.mjs create pack-28 --base 1fee4fbe --with-env

# перейти в неё (путь печатает путь, пригодный для cd)
cd "$(node tools/ops/agent-worktree.mjs path pack-28)"
npm ci                     # node_modules в worktree не переносятся

# что наработано
node tools/ops/agent-worktree.mjs status pack-28

# убрать после сдачи patch/diff и отчёта
node tools/ops/agent-worktree.mjs remove pack-28 --force --delete-branch
```

| Команда | Что делает |
|---|---|
| `list` | все worktree: основная копия и агенты; ветка, HEAD, число изменённых файлов |
| `create <имя> [--base <ref>] [--with-env]` | `git worktree add -b agent/<имя> .agents/worktrees/<имя> <ref>`; `--with-env` копирует `.env.local` основной копии (локально, gitignored), чтобы работали `tools/ops/*` и `tsc` с ключами |
| `status <имя>` | `git status --short` этой копии, ветка и HEAD |
| `path <имя>` | печатает путь одной строкой |
| `remove <имя> [--force] [--delete-branch]` | `git worktree remove`; с незакоммиченными файлами откажет без `--force`; `--delete-branch` удаляет `agent/<имя>` |

Имя: 2–31 символ, строчная латиница/цифры/дефис. Служебные слова (`main`,
`list`, `create`, `status`, `path`, `remove`, `help`) не принимаются.
Скрипт не делает `commit`, `push` и не трогает основную рабочую копию.

## Правила работы в worktree

1. Взял задачу — сразу создай копию (`create <своё-имя>`), не правь основную.
2. `--with-env` — только если тебе нужны секреты для live-проверок. Файл
   `.env.local` остаётся локальным и в git не попадает.
3. `node_modules` нет: `npm ci` (или один раз `npm ci` в основной копии и
   запуск тестов из неё для конфигураций, которым нужен `node_modules`).
   Для `node --test` и `tools/ops/*.mjs` зависимостей проекта почти не нужно —
   они читают файлы репозитория.
4. Работай в своей ветке `agent/<имя>`; результат — `git diff` (patch) +
   отчёт. Не коммить в `main`, не пушь, не создавай PR.
5. После сдачи копия удаляется с `--force --delete-branch`, чтобы не копить
   каталоги и ветки (старый `pending-sets-work` от 29.11 так и висит).
6. Гейты (`npm run typecheck`, `vitest`, `node --test test/...`, `tsc` в
   `workers/api`) запускай **в своей копии** — чужого там не будет.

## Windows-тонкости

- Пути для `git -C` — с прямыми слэшами (`C:/...`); скрипт сам их нормализует.
- Если worktree удаляют из проводника при запущенном `npm run dev`/`node`, файлы
  могут блокироваться — закрой процессы, затем `remove --force`.
- `npm ci` в worktree занимает ~1–2 минуты; повторный вызов в том же каталоге
  не нужен.

## Проверка помощника (реальный прогон 17.12.2026)

```
node tools/ops/agent-worktree.mjs list          # 0 worktree агентов
node tools/ops/agent-worktree.mjs create wtest-28 --with-env
  ✔ ветка agent/wtest-28, HEAD 1fee4fbe, .env.local скопирован
node tools/ops/agent-worktree.mjs list          # wtest-28 / agent/wtest-28 / чисто
node tools/ops/agent-worktree.mjs path wtest-28 # путь .agents/worktrees/wtest-28
node tools/ops/agent-worktree.mjs status wtest-28
node tools/ops/agent-worktree.mjs create "Bad Name!"  # ✖ exit 1 (валидация имени)
echo x > .agents/worktrees/wtest-28/_dirty_probe.txt
node tools/ops/agent-worktree.mjs remove wtest-28     # ✖ exit 1 (грязный worktree)
node tools/ops/agent-worktree.mjs remove wtest-28 --force --delete-branch
  ✔ worktree удалён, ✔ ветка агента удалена; list → 0
```
