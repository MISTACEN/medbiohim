#!/usr/bin/env python3.13
"""Physiology bank fixes 10.12.2026 — residual duplicate links + explanation restore.

Idempotent. Always writes a full snapshot of the affected rows to
.tmp/phys-backup-2026-12-10/ before any write. SELECT/targeted UPDATE/DELETE only.

  python3.13 tools/physiology/apply_bank_fixes.py          # dry-run
  python3.13 tools/physiology/apply_bank_fixes.py --apply  # write
"""
import json, os, re, sys, datetime, difflib

from dbh import connect, SUBJECT

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
APPLY = "--apply" in sys.argv
TS = "2026-12-10"
BK = os.path.join(ROOT, ".tmp", f"phys-backup-{TS}")
os.makedirs(BK, exist_ok=True)

def nk(t):
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", "", str(t or "").lower())).strip()

# --- residual answer-suffix duplicates inside a single test ---
# The standard tool keys on text+media+answer+options, so it keeps copies whose
# answer differs only by the appended "Источник:/Текст эталона:" metadata block.
# Keep the copy WITH explanation; drop the rest.
RESIDUAL = [
    {"test_title": "Регуляция деятельности сердца",
     "keep": "f8936913-0838-4ebb-ae8d-8a44e7078e16",
     "drop": ["f3c9bf4d-e3b3-43f4-b6b4-a7b4167345df", "d5ad60bc-0b9a-4bf4-8a81-e3240fee0422"]},
    {"test_title": "Регуляция деятельности сердца",
     "keep": "e4a20367-ba40-4f0d-9f19-a94c3ea781b1",
     "drop": ["006332c6-fd31-4d6f-b7c1-7c7490662539"]},
]

# --- explanation restore: id -> (source file, json path) ---
EXPL = {
    "00967a33-8b38-4134-823a-dda7f14e40e1": ("pishchevarenie-obmen.json", ["banks", 0, "questions", 188]),
    "0a8911bf-4134-4ea2-b3f9-443eefb8e55b": ("pishchevarenie-obmen.json", ["banks", 0, "questions", 136]),
    "2fba4406-390d-4728-9ea7-829eec84c401": ("pishchevarenie-obmen.json", ["banks", 0, "questions", 232]),
    "306e98a8-4315-41bd-a1f8-ddb043927c1b": ("pishchevarenie-obmen.json", ["banks", 0, "questions", 34]),
    "5018a92a-28de-4ffe-be2c-b4c8f90cb80c": ("pishchevarenie-obmen.json", ["banks", 0, "questions", 19]),
    "af10deab-89dc-4e3e-94c8-bc7c671f478a": ("pishchevarenie-obmen.json", ["banks", 0, "questions", 247]),
    "9e055b18-7f52-4468-a700-8ab7d4ada5c6": ("pishchevarenie-obmen.json", ["banks", 0, "questions", 86]),
    "517ac004-58c6-409c-b293-077c9fddcbf3": ("serdce-sosudistaya.json", ["lessons", 3, "tests", 0, "questions", 239]),
    "2b18c500-6ba4-4d92-b41a-b8df49229a95": ("vozbudimye-sistemy.json", ["lessons", 0, "tests", 0, "questions", 0]),
}

def load_src(fname, path):
    d = json.load(open(os.path.join(ROOT, "public/content/physiology", fname), encoding="utf-8"))
    for k in path:
        d = d[k]
    return d

with connect() as c, c.cursor() as cur:
    # ---- backup ----
    cur.execute("select * from public.questions where subject_id=%s", (SUBJECT,))
    cols = [d[0] for d in cur.description]
    qrows = [dict(zip(cols, r)) for r in cur.fetchall()]
    cur.execute("""select tq.* from public.test_questions tq join public.tests t on t.id=tq.test_id
                   where t.subject_id=%s""", (SUBJECT,))
    lrows = [dict(zip([d[0] for d in cur.description], r)) for r in cur.fetchall()]
    with open(os.path.join(BK, "questions-before.json"), "w", encoding="utf-8") as fh:
        json.dump(qrows, fh, ensure_ascii=False, default=str)
    with open(os.path.join(BK, "test_questions-before.json"), "w", encoding="utf-8") as fh:
        json.dump(lrows, fh, ensure_ascii=False, default=str)
    print(f"backup: {len(qrows)} questions, {len(lrows)} links -> {BK}")

    # ---- residual duplicate links ----
    qtext = {r["id"]: r["text"] for r in qrows}
    removed = 0
    touched_tests = set()
    for grp in RESIDUAL:
        cur.execute("select id from public.tests where subject_id=%s and title=%s", (SUBJECT, grp["test_title"]))
        tids = [str(x[0]) for x in cur.fetchall()]
        if not tids:
            print("WARN test not found:", grp["test_title"]); continue
        for tid in tids:
            cur.execute("select question_id from public.test_questions where test_id=%s and question_id = any(%s)",
                        (tid, grp["drop"]))
            present = [str(x[0]) for x in cur.fetchall()]
            for qid in present:
                print(f"  remove link  test={grp['test_title'][:35]!r}  drop={qid[:8]}  keep={grp['keep'][:8]}")
                if APPLY:
                    cur.execute("delete from public.test_questions where test_id=%s and question_id=%s", (tid, qid))
                removed += 1
                touched_tests.add(tid)
    # renumber order_index without holes in the tests we touched
    for tid in touched_tests:
        cur.execute("select question_id from public.test_questions where test_id=%s order by order_index, question_id", (tid,))
        rest = cur.fetchall()
        if APPLY:
            for i, (qid,) in enumerate(rest):
                cur.execute("update public.test_questions set order_index=%s where test_id=%s and question_id=%s", (i, tid, qid))
    print("residual links to remove:", removed, "| tests renumbered:", len(touched_tests))

    # ---- explanation restore ----
    restored = 0
    for qid, (fname, path) in EXPL.items():
        src = load_src(fname, path)
        ex = str(src.get("explanation") or "").strip()
        cur.execute("select text, explanation, is_published, archived_at from public.questions where id=%s", (qid,))
        row = cur.fetchone()
        if not row:
            print("WARN question missing:", qid); continue
        db_text, db_expl, pub, arch = row
        a, b = nk(db_text), nk(src.get("text"))
        ratio = difflib.SequenceMatcher(None, a, b).ratio()
        if not (a in b or b in a or ratio >= 0.72):
            print(f"  SKIP {qid[:8]} text mismatch (ratio={ratio:.2f}): db={a[:40]!r} src={b[:40]!r}")
            continue
        if not ex:
            print(f"  SKIP {qid[:8]} source explanation empty"); continue
        if db_expl and str(db_expl).strip():
            print(f"  SKIP {qid[:8]} already has explanation"); continue
        print(f"  restore expl {qid[:8]}  ({fname} {'/'.join(map(str,path))})  len={len(ex)}  archived={bool(arch)}")
        if APPLY:
            cur.execute("update public.questions set explanation=%s where id=%s and (explanation is null or btrim(explanation)='')", (ex, qid))
        restored += 1
    print("explanations to restore:", restored)

    if APPLY:
        c.commit()
        print("COMMITTED")
    else:
        c.rollback()
        print("dry-run: rolled back, nothing written")
