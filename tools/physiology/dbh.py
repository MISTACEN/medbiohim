"""Shared DB helper for physiology bank maintenance (10.12.2026).
Reads .env.local (DB_URL) without printing secrets. SELECT/targeted UPDATE only.
Usage: from dbh import conn
"""
import os, re, sys
try:
    import psycopg
except Exception:
    import psycopg2 as psycopg  # fallback

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

def _read_env(path):
    env = {}
    with open(path, "r", encoding="utf-8") as fh:
        for line in fh:
            m = re.match(r"^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$", line)
            if not m:
                continue
            v = m.group(2)
            if (v.startswith('"') and v.endswith('"')) or (v.startswith("'") and v.endswith("'")):
                v = v[1:-1]
            env[m.group(1)] = v
    return env

ENV = _read_env(os.path.join(ROOT, ".env.local"))
DB_URL = ENV.get("DB_URL")
if not DB_URL:
    sys.exit("DB_URL not found in .env.local")

def connect():
    cs = re.sub(r"([?&])sslmode=[^&]*", r"\1", DB_URL or "").rstrip("?&")
    sep = "&" if "?" in cs else "?"
    return psycopg.connect(cs + sep + "sslmode=require")

SUBJECT = "6957e370-029e-4a9d-a6d2-fedf645328a9"

if __name__ == "__main__":
    with connect() as c, c.cursor() as cur:
        cur.execute("select id, title from public.subjects where id = %s", (SUBJECT,))
        print("subject:", cur.fetchone())
