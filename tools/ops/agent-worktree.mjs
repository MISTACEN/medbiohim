#!/usr/bin/env node
/**
 * Пак 28 / У-644: помощник для отдельных worktree параллельных агентов.
 *
 * Зачем: две сессии в одной рабочей копии затирают друг другу правки и ломают
 * гейты (git status показывает чужие файлы). AGENTS.md требует отдельную
 * рабочую копию на верхнеуровневого агента. Этот скрипт создаёт, показывает и
 * убирает такие копии в `.agents/worktrees/<имя>` (каталог в .gitignore).
 *
 * Команды:
 *   list                                     — все worktree: агент, ветка, HEAD, грязь
 *   create <имя> [--base <ref>] [--with-env] — создать worktree и ветку agent/<имя>
 *   status <имя>                             — git status этого worktree
 *   path <имя>                               — напечатать путь (для cd в скриптах)
 *   remove <имя> [--force] [--delete-branch] — убрать worktree (грязный — только с --force)
 *   --help
 *
 * Имя агента: 2–31 символ, строчная латиница/цифры/дефис, начинается с буквы/цифры.
 * Скрипт не делает commit/push и не трогает основную рабочую копию.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "../..",
);
const NAME_RE = /^[a-z0-9][a-z0-9-]{1,30}$/;
const RESERVED = new Set(["main", "list", "create", "status", "path", "remove", "help"]);
const USAGE = `Помощник worktree для параллельных агентов (У-644)

  node tools/ops/agent-worktree.mjs list
  node tools/ops/agent-worktree.mjs create <имя> [--base <ref>] [--with-env]
  node tools/ops/agent-worktree.mjs status <имя>
  node tools/ops/agent-worktree.mjs path <имя>
  node tools/ops/agent-worktree.mjs remove <имя> [--force] [--delete-branch]

  worktree: .agents/worktrees/<имя>   ветка: agent/<имя>
  --base <ref>     от чего ветвиться (по умолчанию HEAD основной копии)
  --with-env       скопировать .env.local основной копии в worktree (локально, gitignored)
  --delete-branch  вместе с worktree удалить ветку agent/<имя> (только при remove)
`;

function git(args, cwd = ROOT) {
  return execFileSync("git", ["-C", cwd.replace(/\\/g, "/"), ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
function tryGit(args, cwd = ROOT) {
  try {
    return git(args, cwd);
  } catch {
    return "";
  }
}
function fail(message) {
  console.error(`✖ ${message}`);
  process.exit(1);
}
function mainRoot() {
  const common = tryGit(["rev-parse", "--git-common-dir"]) || ".git";
  const resolved = path.resolve(ROOT, common);
  return path.dirname(resolved);
}
const MAIN = mainRoot();
const WORKTREES_DIR = path.join(MAIN, ".agents", "worktrees");
const worktreePath = (name) => path.join(WORKTREES_DIR, name);
const branchName = (name) => `agent/${name}`;

function validateName(name) {
  if (!name) fail("не указано имя агента; см. --help");
  if (RESERVED.has(name)) fail(`«${name}» — служебное слово, выберите другое имя`);
  if (!NAME_RE.test(name)) fail(`имя «${name}» не подходит: 2–31 символ, [a-z0-9-], начинается с буквы или цифры`);
}

function listWorktrees() {
  const raw = tryGit(["worktree", "list", "--porcelain"]);
  const rows = [];
  let current = null;
  for (const line of raw.split(/\r?\n/)) {
    if (!line.trim()) {
      if (current) rows.push(current);
      current = null;
      continue;
    }
    const [key, ...rest] = line.split(" ");
    const value = rest.join(" ");
    if (key === "worktree") current = { path: value, head: "", branch: "", bare: false };
    else if (current && key === "HEAD") current.head = value;
    else if (current && key === "branch") current.branch = value.replace(/^refs\/heads\//, "");
    else if (current && key === "bare") current.bare = true;
  }
  if (current) rows.push(current);
  return rows;
}

function ensureWorktreesDir() {
  mkdirSync(WORKTREES_DIR, { recursive: true });
  const ignoreFile = path.join(WORKTREES_DIR, ".gitignore");
  if (!existsSync(ignoreFile)) writeFileSync(ignoreFile, "*\n", "utf8");
}

function cmdList() {
  const rows = listWorktrees();
  console.log(`Основная копия: ${MAIN.replace(/\\/g, "/")}`);
  for (const row of rows) {
    const isMain = path.resolve(row.path) === path.resolve(MAIN);
    const dir = path.resolve(row.path);
    const inside = dir.toLowerCase().startsWith(path.resolve(WORKTREES_DIR).toLowerCase());
    const name = inside ? path.basename(dir) : isMain ? "(основная)" : "(вне .agents/worktrees)";
    const dirty = existsSync(dir) ? tryGit(["status", "--porcelain"], dir) : "";
    const dirtyCount = dirty ? dirty.split(/\r?\n/).filter(Boolean).length : 0;
    console.log(
      `  ${name.padEnd(24)} ветка ${(row.branch || "—").padEnd(28)} HEAD ${(row.head || "—").slice(0, 8)} ` +
        (dirtyCount ? `изменено файлов: ${dirtyCount}` : "чисто"),
    );
  }
  const agents = rows.filter((row) => path.resolve(row.path).toLowerCase().startsWith(path.resolve(WORKTREES_DIR).toLowerCase()));
  console.log(`\nWorktree агентов: ${agents.length}`);
}

function cmdCreate(name, flags) {
  validateName(name);
  const target = worktreePath(name);
  if (existsSync(target)) fail(`worktree «${name}» уже есть: ${target.replace(/\\/g, "/")}`);
  const branch = branchName(name);
  if (tryGit(["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])) {
    fail(`ветка ${branch} уже существует; удалите её (git branch -D ${branch}) или возьмите другое имя`);
  }
  const base = flags.base || "HEAD";
  if (base !== "HEAD" && !tryGit(["rev-parse", "--verify", "--quiet", `${base}^{commit}`])) {
    fail(`база «${base}» не найдена`);
  }
  ensureWorktreesDir();
  try {
    git(["worktree", "add", "-b", branch, target.replace(/\\/g, "/"), base], MAIN);
  } catch (error) {
    fail(`git worktree add не сработал: ${String(error?.stderr || error?.message || error).trim().split(/\r?\n/)[0]}`);
  }
  if (flags.withEnv) {
    const source = path.join(MAIN, ".env.local");
    if (existsSync(source)) {
      copyFileSync(source, path.join(target, ".env.local"));
      console.log("✔ .env.local скопирован в worktree (файл в .gitignore, не коммитится)");
    } else {
      console.log("○ .env.local в основной копии не найден — копировать нечего");
    }
  }
  const head = tryGit(["rev-parse", "--short", "HEAD"], target);
  console.log(`✔ worktree «${name}» создан: ${target.replace(/\\/g, "/")}`);
  console.log(`  ветка: ${branch} (от ${base}); HEAD ${head}`);
  console.log("  дальше:");
  console.log(`    cd "${target.replace(/\\/g, "/")}"`);
  console.log("    npm ci            # node_modules в worktree не переносятся");
  console.log("  убрать после работы:");
  console.log(`    node tools/ops/agent-worktree.mjs remove ${name} --force --delete-branch`);
}

function existing(name) {
  validateName(name);
  const target = worktreePath(name);
  const row = listWorktrees().find((item) => path.resolve(item.path) === path.resolve(target));
  if (!row) fail(`worktree «${name}» не найден; список: node tools/ops/agent-worktree.mjs list`);
  return { target, row };
}

function cmdStatus(name) {
  const { target, row } = existing(name);
  console.log(`«${name}»: ${target.replace(/\\/g, "/")}`);
  console.log(`  ветка ${row.branch || "—"}, HEAD ${(row.head || "—").slice(0, 8)}`);
  const status = tryGit(["status", "--short"], target);
  console.log(status ? status.split(/\r?\n/).map((line) => `  ${line}`).join("\n") : "  рабочая копия чистая");
}

function cmdRemove(name, flags) {
  const { target } = existing(name);
  const status = tryGit(["status", "--porcelain"], target);
  if (status && !flags.force) {
    fail(`в worktree «${name}» есть незакоммиченные изменения — сохраните их или повторите с --force`);
  }
  try {
    git(["worktree", "remove", ...(flags.force ? ["--force"] : []), target.replace(/\\/g, "/")], MAIN);
  } catch (error) {
    fail(`git worktree remove не сработал: ${String(error?.stderr || error?.message || error).trim().split(/\r?\n/)[0]}`);
  }
  console.log(`✔ worktree «${name}» удалён`);
  if (flags.deleteBranch) {
    const branch = branchName(name);
    try {
      git(["branch", "-D", branch], MAIN);
      console.log(`✔ ветка ${branch} удалена`);
    } catch {
      console.log(`○ ветка ${branch} не удалена (нет или уже удалена)`);
    }
  } else {
    console.log(`  ветка ${branchName(name)} осталась; удалить: git branch -D ${branchName(name)}`);
  }
}

const argv = process.argv.slice(2);
const command = argv[0] || "help";
if (command === "help" || command === "--help" || command === "-h") {
  console.log(USAGE);
  process.exit(0);
}
const flags = {
  base: argv.includes("--base") ? argv[argv.indexOf("--base") + 1] : "",
  withEnv: argv.includes("--with-env"),
  force: argv.includes("--force"),
  deleteBranch: argv.includes("--delete-branch"),
};
const positional = argv.slice(1).filter((value, index, all) => !value.startsWith("--") && all[index - 1] !== "--base");
const name = positional[0] || "";

if (command === "list") cmdList();
else if (command === "create") cmdCreate(name, flags);
else if (command === "status") cmdStatus(name);
else if (command === "path") {
  const { target } = existing(name);
  console.log(target.replace(/\\/g, "/"));
} else if (command === "remove") cmdRemove(name, flags);
else fail(`неизвестная команда «${command}»; см. --help`);
