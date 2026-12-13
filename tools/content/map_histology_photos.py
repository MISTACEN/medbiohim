"""Сопоставление фото-вопросов гистологии с картинками препаратов из лекций.

Вопросы «Какой препарат изображён на фотографии?» потеряли картинку при
переносе. Картинки есть в `public/content/portals/lectures-hist.json` —
внутри HTML `<img src alt>` с подписями вида «Препарат: спинномозговой
ганглий». Скрипт строит карту «подпись → файл» и печатает, какие вопросы
можно оживить, не угадывая.
"""
import json, re, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
lectures = json.loads((ROOT / "public/content/portals/lectures-hist.json").read_text(encoding="utf-8"))

def norm(text: str) -> str:
    text = text.lower().replace("ё", "е")
    text = re.sub(r"[^a-zа-я0-9 ]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()

figures = []  # (alt, src)
for item in lectures.get("items", []):
    body = item.get("html") or item.get("body") or item.get("content") or ""
    if not isinstance(body, str):
        continue
    for match in re.finditer(r'<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"', body):
        figures.append((match.group(2), match.group(1)))
    for match in re.finditer(r'<img[^>]*alt="([^"]*)"[^>]*src="([^"]+)"', body):
        figures.append((match.group(1), match.group(2)))

index = {}
for alt, src in figures:
    key = norm(re.sub(r"^препарат:\s*", "", alt))
    if key and key not in index:
        index[key] = src

print(f"картинок с подписями: {len(figures)}, уникальных подписей: {len(index)}")

questions = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8")) if len(sys.argv) > 1 else []
if questions:
    hit, miss = [], []
    for question in questions:
        answer = norm(question.get("answer") or "")
        best, score = None, 0.0
        for key, src in index.items():
            if answer and (answer in key or key in answer):
                candidate = 1.0
            else:
                a, b = set(answer.split()), set(key.split())
                if not a or not b:
                    continue
                candidate = len(a & b) / len(a | b)
            if candidate > score:
                best, score = (key, src), candidate
        (hit if score >= 0.6 else miss).append((question.get("answer"), score, best))
    print("совпало:", len(hit), "| без картинки:", len(miss))
    for answer, score, best in hit[:10]:
        print("  ·", answer, "→", best[1].split("/")[-1], round(score, 2))
    print("не нашли:", ", ".join(sorted({m[0] for m in miss}))[:400])
