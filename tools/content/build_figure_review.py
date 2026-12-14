"""Собирает страницу ручной сверки структур методички (B-277, остаток).

Проверка картинками автоматически невозможна: vision читает структурные
формулы недостоверно (на тесте назвал пять разных молекул одинаковыми), а
нечёткое сравнение текста даёт ложные пары. Поэтому для последних 44 пунктов
делаем страницу, где человек видит рядом текст вопроса, текст пункта книги и
саму картинку, ставит галочки и выгружает JSON — его применяет apply-скрипт.

    python3.13 tools/content/build_figure_review.py
    → tmp/figure-review/index.html  (+ figure-pairs.json для применения)
"""
from __future__ import annotations

import json
import re
import pathlib
import html

import psycopg

ROOT = pathlib.Path(__file__).resolve().parents[2]
ITEMS = ROOT / "data/chemistry/methodichka-2026-12-14.json"
WEBP = ROOT / "public/library/chem-methodichka"
OUT = ROOT / "tmp/figure-review"
SLUG = "chemistry_organic_physical"


def norm(value: str) -> str:
    text = str(value or "").lower().replace("ё", "е")
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", text)
    text = re.sub(r"`[^`]*`", " ", text)
    text = text.translate(str.maketrans("₀₁₂₃₄₅₆₇₈₉", "0123456789"))
    text = re.sub(r"[^a-zа-я0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def tokens(value: str) -> set[str]:
    return {word for word in norm(value).split() if len(word) > 4}


def load_env() -> dict[str, str]:
    env = {}
    for line in (ROOT / ".env.local").read_text(encoding="utf-8").splitlines():
        match = re.match(r"^([A-Za-z0-9_]+)=(.*)$", line.strip())
        if match:
            env[match.group(1)] = match.group(2).strip('"').strip("'")
    return env


def main() -> None:
    items = json.loads(ITEMS.read_text(encoding="utf-8"))
    env = load_env()
    conn = env["DB_URL"].replace("sslmode=require", "sslmode=disable")

    with psycopg.connect(conn, sslmode="require") as db:
        used = {
            row[0].rsplit("/", 1)[-1].replace(".webp", "")
            for row in db.execute(
                """select media->0->>'url' from public.questions q
                   join public.subjects s on s.id = q.subject_id
                   where s.slug = %s and q.archived_at is null and q.media::text like '%%chem-methodichka%%'""",
                (SLUG,),
            ).fetchall()
            if row[0]
        }
        questions = db.execute(
            """select q.id::text, q.source_key, q.text from public.questions q
               join public.subjects s on s.id = q.subject_id
               where s.slug = %s and q.archived_at is null and q.media = '[]'::jsonb""",
            (SLUG,),
        ).fetchall()

    pending = []
    for item in items:
        images = re.findall(r"!\[[^\]]*\]\(([^)]+)\)", item["text"])
        if not images:
            continue
        name = pathlib.Path(images[0]).stem
        if name in used:
            continue
        pending.append({
            "image": name,
            "number": item["nums"][0],
            "topic": item["topic"],
            "text": re.sub(r"!\[[^\]]*\]\([^)]*\)", "", item["text"]).strip(),
        })

    cards = []
    for entry in pending:
        target = tokens(entry["text"])
        scored = []
        for qid, source_key, text in questions:
            candidate = tokens(text)
            if not target or not candidate:
                continue
            scored.append((len(target & candidate) / len(target | candidate), qid, source_key, text))
        scored.sort(key=lambda row: -row[0])
        for score, qid, source_key, text in scored[:3]:
            cards.append({
                "image": entry["image"],
                "book_number": entry["number"],
                "book_topic": entry["topic"][5:],
                "book_text": entry["text"],
                "score": round(score, 2),
                "question_id": qid,
                "source_key": source_key,
                "question_text": text,
            })

    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "figure-pairs.json").write_text(json.dumps(cards, ensure_ascii=False, indent=1), encoding="utf-8")
    image_dir = "../../public/library/chem-methodichka"  # прямые слэши: file:// не понимает \\

    # Одна карточка = один пункт книги и три кандидата-вопроса: выбор радиокнопкой,
    # иначе легко отметить два и получить две картинки на один вопрос.
    grouped: dict[str, list] = {}
    for card in cards:
        grouped.setdefault(card["image"], []).append(card)

    rows = []
    for image, options in grouped.items():
        first = options[0]
        options_html = []
        for option in options:
            options_html.append(f"""
              <label class="option">
                <input type="radio" name="{image}" value="{option['question_id']}" />
                <span class="score">{int(option['score'] * 100)}%</span>
                <span>{html.escape(str(option['question_text']))}</span>
              </label>""")
        best = max(option["score"] for option in options)
        rows.append(f"""
        <article class="card" data-image="{image}" data-best="{best:.2f}">
          <header>
            <span class="num">книга №{first['book_number']} · {html.escape(str(first['book_topic']))}</span>
            <span class="book">{html.escape(str(first['book_text']))}</span>
          </header>
          <div class="grid">
            <div>
              <h3>Кандидаты в базе</h3>
              {''.join(options_html)}
            </div>
            <div>
              <h3>Картинка</h3>
              <img src="{image_dir}/{image}.webp" alt="структура к заданию {first['book_number']}" loading="lazy" />
            </div>
          </div>
        </article>""")

    page = f"""<!doctype html>
<html lang="ru"><head><meta charset="utf-8" /><title>Сверка структур — химия</title>
<style>
  :root {{ color-scheme: dark; }}
  body {{ margin:0; padding:24px; font:15px/1.5 system-ui, sans-serif; background:#0f172a; color:#e2e8f0; }}
  h1 {{ margin:0 0 6px; font-size:20px; }}
  .hint {{ color:#94a3b8; margin:0 0 18px; }}
  .card {{ border:1px solid #1e293b; border-radius:14px; padding:14px; margin-bottom:14px; background:#111c31; }}
  .card header {{ display:flex; gap:14px; align-items:center; flex-wrap:wrap; font-size:13px; color:#94a3b8; }}
  .card h3 {{ margin:0 0 6px; font-size:12px; text-transform:uppercase; letter-spacing:.06em; color:#7dd3fc; }}
  .grid {{ display:grid; grid-template-columns: 1fr 280px; gap:16px; margin-top:10px; }}
  .option {{ display:flex; gap:8px; align-items:flex-start; padding:6px 0; border-bottom:1px solid #1e293b; }}
  .option input {{ margin-top:3px; }}
  .book {{ color:#cbd5e1; }}
  p {{ margin:0 0 6px; }}
  small {{ color:#64748b; }}
  img {{ max-width:100%; background:#fff; border-radius:10px; padding:6px; }}
  .bar {{ position:sticky; top:0; background:#0f172a; padding:10px 0; z-index:2; }}
  button {{ background:#2563eb; color:#fff; border:0; border-radius:10px; padding:10px 16px; font-weight:600; cursor:pointer; }}
  textarea {{ width:100%; height:120px; margin-top:10px; background:#0b1220; color:#e2e8f0; border:1px solid #1e293b; border-radius:10px; padding:10px; font-family:ui-monospace, monospace; }}
</style></head>
<body>
  <h1>Сверка структур методички</h1>
  <p class="hint">{len(pending)} пунктов книги без картинки, по 3 кандидата. Отметь «подходит» и нажми «Собрать JSON» — получится файл для применения.</p>
  <div class="bar">
    <button id="collect">Собрать JSON</button>
    <label class="hint" style="margin-left:12px"><input type="checkbox" id="onlySure" /> только там, где есть кандидат ≥ 90 %</label>
    <button id="markSure" style="margin-left:12px;background:#0f766e">Отметить все ≥ 90 %</button>
    <span id="counter" class="hint" style="margin-left:12px"></span>
  </div>
  {''.join(rows)}
  <textarea id="out" readonly placeholder="Здесь появится JSON"></textarea>
<script>
  const cards = () => [...document.querySelectorAll('.card')];
  const sure = (card) => Number(card.dataset.best) >= 0.9;
  function refresh() {{
    cards().forEach((card) => {{
      card.style.display = (!document.getElementById('onlySure').checked || sure(card)) ? '' : 'none';
    }});
    const marked = cards().filter((c) => c.querySelector('input[type=radio]:checked')).length;
    document.getElementById('counter').textContent =
      'уверенных: ' + cards().filter(sure).length + ' из ' + cards().length + ' · отмечено: ' + marked;
  }}
  document.getElementById('onlySure').onchange = refresh;
  document.getElementById('markSure').onclick = () => {{
    cards().forEach((card) => {{
      if (!sure(card)) return;
      const radios = [...card.querySelectorAll('input[type=radio]')];
      const best = radios.reduce((acc, r) => {{
        const score = Number(r.closest('label').querySelector('.score').textContent.replace('%', ''));
        return score > acc.score ? {{ r, score }} : acc;
      }}, {{ r: null, score: -1 }});
      if (best.r) {{ best.r.checked = true; }}
    }});
    refresh();
  }};
  cards().forEach((card) => card.addEventListener('change', refresh));
  refresh();
  document.getElementById('collect').onclick = () => {{
    const picked = [...document.querySelectorAll('.card')].map((card) => {{
      const checked = card.querySelector('input[type=radio]:checked');
      return checked ? {{ image: card.dataset.image, question_id: checked.value }} : null;
    }}).filter(Boolean);
    document.getElementById('out').value = JSON.stringify(picked, null, 1);
    const blob = new Blob([JSON.stringify(picked, null, 1)], {{ type: 'application/json' }});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'figure-picks.json';
    link.click();
  }};
</script>
</body></html>"""
    (OUT / "index.html").write_text(page, encoding="utf-8")
    print(f"пунктов без картинки: {len(pending)} | карточек-кандидатов: {len(cards)}")
    print("страница:", OUT / "index.html")


if __name__ == "__main__":
    main()
