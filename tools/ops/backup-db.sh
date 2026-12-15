#!/usr/bin/env bash
# Бэкап прод-БД MEDBIOHIM (схема public) + ПРОВЕРКА ВОССТАНОВЛЕНИЕМ.
#
#   tools/ops/backup-db.sh                 # дамп + восстановление на копии + сверка строк
#   tools/ops/backup-db.sh --dump-only     # только дамп (для расписания)
#   tools/ops/backup-db.sh --keep 14       # сколько дампов оставлять (по умолчанию 10)
#
# Зачем: бэкапов прод-базы не было вообще (У-771). Сделано так:
#   1. pg_dump схемы public в custom-формате (сжатый, ~16 МБ на 155 МБ базы);
#   2. восстановление в **временную базу на том же кластере** (локального сервера
#      Postgres на машине нет: в tools/pg17 только клиент, без share/postgres.bki);
#      перед восстановлением в копию кладутся заглушки схем `auth`/`private`/`storage`,
#      на которые ссылаются prod-вьюхи, — иначе копия не создаётся;
#   3. сверка **точного** числа строк по всем таблицам public (`tools/ops/db_compare.py`);
#      расхождение = провал, дамп не считается бэкапом;
#   4. временная база гасится (`allow_connections false`, terminate) и удаляется —
#      иначе пулер Supabase держит сессию и DROP не проходит;
#   5. ротация: остаются последние N дампов.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# python и нативные бинарники не понимают MSYS-пути (/c/...), поэтому нужен вид C:/...
# Раньше здесь был cygpath: если его нет в PATH, путь оставался /c/Users/…, python
# получал «C:\c\Users\…» и сверка молча падала — бэкап объявлялся негодным.
REPO_ROOT_WIN="$(cygpath -m "$REPO_ROOT" 2>/dev/null || printf '%s' "$REPO_ROOT" | sed -e 's|^/\([a-zA-Z]\)/|\1:/|')"
case "$REPO_ROOT_WIN" in
  [a-zA-Z]:/*) : ;;
  *) echo "не смог привести путь к виду C:/…: $REPO_ROOT_WIN" >&2; exit 2 ;;
esac

# python3 в этой системе — заглушка WindowsApps, которая не открывает файлы по
# путям из bash. Ищем интерпретатор, который действительно работает.
PY=""
for candidate in python3.13 py python3 python; do
  if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c "import sys" >/dev/null 2>&1; then
    PY="$candidate"
    break
  fi
done
[ -n "$PY" ] || { echo "нет рабочего python (пробовал python3.13, py, python3, python)" >&2; exit 2; }
PG_BIN="${PG_BIN:-C:/Users/MISTACEN/tools/pg17/bin}"
DEST_DIR="${DEST_DIR:-C:/Users/MISTACEN/Documents/medbioDMfiles/backups/db}"
SCRATCH="${SCRATCH:-C:/Users/MISTACEN/Documents/medbioDMfiles/backups/db/_work}"
KEEP=10
DUMP_ONLY=0

while [ $# -gt 0 ]; do
  case "$1" in
    --dump-only) DUMP_ONLY=1 ;;
    --keep) KEEP="$2"; shift ;;
    *) echo "неизвестный аргумент: $1" >&2; exit 2 ;;
  esac
  shift
done

URL="$(cd "$REPO_ROOT" && "$PY" - <<'PY'
import re
txt = open(".env.local", encoding="utf-8").read()
m = re.search(r"^DB_URL=(.+)$", txt, re.M)
u = m.group(1).strip().strip('"').strip("'")
print(u if "sslmode" in u else u + ("&" if "?" in u else "?") + "sslmode=require")
PY
)"
[ -n "$URL" ] || { echo "нет DB_URL в .env.local" >&2; exit 2; }

mkdir -p "$DEST_DIR" "$SCRATCH"
STAMP="$(date +%Y%m%d-%H%M)"
OUT="$DEST_DIR/medbiohim-public-$STAMP.dump"

echo "== дамп схем public + private прод-БД -> $OUT"
PGCONNECT_TIMEOUT=60 "$PG_BIN/pg_dump.exe" "$URL" \
  --schema=public --schema=private --format=custom --compress=6 \
  --no-owner --no-privileges --file "$OUT"
SIZE="$(stat -c %s "$OUT" 2>/dev/null || wc -c < "$OUT")"
echo "   размер дампа: $SIZE байт"
[ "$SIZE" -gt 1000000 ] || { echo "дамп подозрительно мал — прерываю" >&2; exit 1; }

if [ "$DUMP_ONLY" = "1" ]; then
  echo "== только дамп (проверка восстановлением пропущена)"
  ls -1 "$DEST_DIR"/medbiohim-public-*.dump 2>/dev/null | sort | head -n -"$KEEP" | xargs -r rm -f
  # У-817: копия вне машины — дамп уходит в приватный бакет Supabase Storage
  "$PY" "$REPO_ROOT_WIN/tools/ops/upload_db_backup.py" --keep 7 | tail -3
  exit 0
fi

TDB="restore_check_$(date +%H%M%S)"
COPY_URL="$("$PY" - "$URL" "$TDB" <<'PY'
import sys
from urllib.parse import urlsplit, urlunsplit
u = urlsplit(sys.argv[1])
print(urlunsplit((u.scheme, u.netloc, "/" + sys.argv[2], u.query, "")))
PY
)"

cleanup_copy () {
  "$PG_BIN/psql.exe" "$URL" -q -c "alter database \"$TDB\" allow_connections false;" >/dev/null 2>&1 || true
  "$PG_BIN/psql.exe" "$URL" -q -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$TDB';" >/dev/null 2>&1 || true
  "$PG_BIN/psql.exe" "$URL" -q -c "drop database if exists \"$TDB\";" >/dev/null 2>&1 || true
}
trap cleanup_copy EXIT

echo "== копия: create database $TDB"
"$PG_BIN/psql.exe" "$URL" -q -c "drop database if exists \"$TDB\";" -c "create database \"$TDB\";"

STUB="$SCRATCH/stubs-$STAMP.sql"
cat > "$STUB" <<'SQL'
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as 'select null::uuid';
create or replace function auth.role() returns text language sql stable as 'select null::text';
create or replace function auth.email() returns text language sql stable as 'select null::text';
create or replace function auth.jwt() returns jsonb language sql stable as 'select ''{}''::jsonb';
create schema if not exists storage;
create or replace function storage.foldername(name text) returns text[] language sql stable as 'select string_to_array(name, ''/'')';
create or replace function storage.filename(name text) returns text language sql stable as 'select split_part(name, ''/'', 1)';
SQL
"$PG_BIN/psql.exe" "$COPY_URL" -q -v ON_ERROR_STOP=1 -f "$STUB"

echo "== pg_restore -> копия (ошибки объектов, зависящих от схем Supabase, допустимы и считаются)"
LOG="$SCRATCH/restore-$STAMP.log"
set +e
"$PG_BIN/pg_restore.exe" -d "$COPY_URL" --no-owner --no-privileges --jobs=4 "$OUT" > "$LOG" 2>&1
RC=$?
set -e
ERRS="$(grep -c 'error:' "$LOG" 2>/dev/null || true)"
echo "   pg_restore exit=$RC, ошибок в логе: ${ERRS:-0} (лог: $LOG)"

TABLES_COPY="$("$PG_BIN/psql.exe" "$COPY_URL" -A -t -c "select count(*) from pg_tables where schemaname='public';" | tr -d '[:space:]')"
TABLES_PROD="$("$PG_BIN/psql.exe" "$URL" -A -t -c "select count(*) from pg_tables where schemaname='public';" | tr -d '[:space:]')"
echo "   таблиц: прод=$TABLES_PROD, копия=$TABLES_COPY"
[ "$TABLES_COPY" = "$TABLES_PROD" ] || { echo "в копии не все таблицы — бэкап не подтверждён" >&2; exit 1; }

echo "== сверка точного числа строк (все таблицы public)"
set +e
"$PY" "$REPO_ROOT_WIN/tools/ops/db_compare.py" "$URL" "$COPY_URL" \
  --report "$DEST_DIR/restore-check-$STAMP.log"
CMP=$?
set -e
if [ "$CMP" = "2" ]; then
  echo "сверку не удалось запустить (python: $PY) — бэкап не подтверждён" >&2
  exit 1
fi
[ "$CMP" = "0" ] || { echo "копия разошлась с прод-базой — бэкап не подтверждён" >&2; exit 1; }
echo "   отчёт: $DEST_DIR/restore-check-$STAMP.log"

echo "== ротация: оставляю последние $KEEP дампов"
ls -1 "$DEST_DIR"/medbiohim-public-*.dump 2>/dev/null | sort | head -n -"$KEEP" | xargs -r rm -f
ls -1 "$DEST_DIR"/medbiohim-public-*.dump | tail -3
# У-817: копия вне машины (приватный бакет) — иначе бэкап умирает вместе с диском
"$PY" "$REPO_ROOT_WIN/tools/ops/upload_db_backup.py" --keep 7 | tail -3
echo "== готово: $OUT ($SIZE байт), восстановление сверено построчно"
