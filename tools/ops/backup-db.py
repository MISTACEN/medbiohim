"""Backup PostgreSQL database utility.

Usage:
  python3.13 backup-db.py [--dry-run] [--out DIR] [--tables tbl1,tbl2,...]

Options:
  --dry-run        List tables and sizes without writing files.
  --out DIR        Directory to write schema.sql and data/ CSVs.
  --tables LIST    Comma‑separated list of tables to export (default: all).

Secrets (e.g., DB connection URL) are read from environment variables:
  PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE.

The script never prints secret values.
"""
import os, sys, json, hashlib, gzip, argparse, csv
from pathlib import Path

def load_env_local():
    """Берёт DB_URL из .env.local рядом с репозиторием, если её нет в окружении.

    Секрет не печатается: функция только возвращает строку подключения.
    """
    if os.getenv('DB_URL'):
        return os.getenv('DB_URL')
    for candidate in (Path.cwd() / '.env.local', Path(__file__).resolve().parents[2] / '.env.local'):
        if not candidate.exists():
            continue
        for line in candidate.read_text(encoding='utf-8').splitlines():
            line = line.strip()
            if line.startswith('DB_URL=') and not line.startswith('#'):
                return line.split('=', 1)[1].strip().strip('"').strip("'")
    return None


def get_conn():
    import psycopg
    url = load_env_local()
    if url:
        return psycopg.connect(url, connect_timeout=20)
    return psycopg.connect(
        host=os.getenv('PGHOST', 'localhost'),
        port=os.getenv('PGPORT', 5432),
        user=os.getenv('PGUSER'),
        password=os.getenv('PGPASSWORD'),
        dbname=os.getenv('PGDATABASE'),
        connect_timeout=20,
    )

def list_tables(conn):
    with conn.cursor() as cur:
        cur.execute("""
            SELECT table_schema, table_name, pg_total_relation_size(quote_ident(table_schema)||'.'||quote_ident(table_name))
            FROM information_schema.tables
            WHERE table_type='BASE TABLE' AND table_schema NOT IN ('pg_catalog','information_schema');
        """)
        return [(row[0], row[1], row[2]) for row in cur.fetchall()]

def dump_schema(conn, out_path):
    # simple schema dump using information_schema
    with conn.cursor() as cur, open(out_path, 'w', encoding='utf-8') as f:
        cur.execute("SELECT table_schema, table_name FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema NOT IN ('pg_catalog','information_schema');")
        for schema, table in cur.fetchall():
            cur.execute(f"SELECT column_name, data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema=%s AND table_name=%s ORDER BY ordinal_position;", (schema, table))
            cols = cur.fetchall()
            f.write(f"CREATE TABLE {schema}.{table} (\n")
            col_defs = []
            for col_name, data_type, is_nullable, col_default in cols:
                null_str = '' if is_nullable == 'YES' else ' NOT NULL'
                default_str = f" DEFAULT {col_default}" if col_default else ''
                col_defs.append(f"  {col_name} {data_type}{null_str}{default_str}")
            f.write(',\n'.join(col_defs))
            f.write("\n);\n\n")

def dump_table_data(conn, schema, table, out_dir):
    with conn.cursor() as cur:
        cur.execute(f"SELECT * FROM {schema}.{table};")
        rows = cur.fetchall()
        col_names = [desc[0] for desc in cur.description]
        out_file = out_dir / f"{schema}_{table}.csv.gz"
        with gzip.open(out_file, 'wt', encoding='utf-8', newline='') as gz:
            writer = csv.writer(gz)
            writer.writerow(col_names)
            for row in rows:
                writer.writerow(['' if value is None else value for value in row])
        digest = hashlib.sha256()
        with open(out_file, 'rb') as binary:
            for chunk in iter(lambda: binary.read(8192), b''):
                digest.update(chunk)
        return digest.hexdigest(), len(rows)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--out', type=str)
    parser.add_argument('--tables', type=str)
    args = parser.parse_args()
    conn = get_conn()
    tables = list_tables(conn)
    if args.dry_run:
        print('Tables (schema.table) and sizes (bytes):')
        for sch, tbl, size in tables:
            print(f'{sch}.{tbl}\t{size}')
        sys.exit(0)
    out_dir = Path(args.out) if args.out else Path('backup')
    out_dir.mkdir(parents=True, exist_ok=True)
    data_dir = out_dir / 'data'
    data_dir.mkdir(exist_ok=True)
    selected = set()
    if args.tables:
        for t in args.tables.split(','):
            selected.add(t.strip())
    else:
        selected = {f'{sch}.{tbl}' for sch, tbl, _ in tables}
    # schema dump
    schema_path = out_dir / 'schema.sql'
    dump_schema(conn, schema_path)
    manifest = []
    for sch, tbl, _ in tables:
        full = f'{sch}.{tbl}'
        if full not in selected:
            continue
        hash_val, rowcount = dump_table_data(conn, sch, tbl, data_dir)
        manifest.append({
            'table': full,
            'rows': rowcount,
            'sha256': hash_val,
            'file': str(data_dir / f'{sch}_{tbl}.csv.gz')
        })
    with open(out_dir / 'manifest.json', 'w', encoding='utf-8') as mf:
        json.dump(manifest, mf, indent=2)
    print('Backup written to', out_dir)

if __name__ == '__main__':
    main()
