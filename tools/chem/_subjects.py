import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools", "chem"))
import methodichki_gaps as mg  # noqa: E402
import psycopg  # noqa: E402

env = {}
for line in mg.read(os.path.join(mg.ROOT, ".env.local")).split("\n"):
    line = line.strip()
    if line and not line.startswith("#") and "=" in line:
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip('"').strip("'")

with psycopg.connect(env["DB_URL"], connect_timeout=20) as conn, conn.cursor() as cur:
    cur.execute("select id::text, slug, title from public.subjects where is_active is not false order by title")
    for row in cur.fetchall():
        print(row)
