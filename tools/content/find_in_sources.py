"""Поиск исходников по фразе внутри всех .docx/.txt в папке «вуз»."""
import sys, zipfile, re, pathlib, io

ROOT = pathlib.Path(r"C:\Users\MISTACEN\Desktop\вуз")
query = sys.argv[1] if len(sys.argv) > 1 else "Аглютиногены"
needle = query.lower()

def docx_text(path):
    try:
        with zipfile.ZipFile(path) as z:
            xml = z.read("word/document.xml").decode("utf-8", "ignore")
    except Exception:
        return ""
    xml = re.sub(r"</w:p>", "\n", xml)
    return re.sub(r"<[^>]+>", "", xml)

hits = []
scanned = 0
for path in ROOT.rglob("*"):
    if path.suffix.lower() not in (".docx", ".txt", ".md"):
        continue
    if path.stat().st_size > 8 * 1024 * 1024:
        continue
    scanned += 1
    text = path.read_text("utf-8", "ignore") if path.suffix.lower() in (".txt", ".md") else docx_text(path)
    if needle in text.lower():
        # покажем окно вокруг первого вхождения
        low = text.lower()
        at = low.find(needle)
        window = re.sub(r"\s+", " ", text[max(0, at - 200): at + 600])
        hits.append((str(path), window))

print(f"просмотрено файлов: {scanned}, совпадений: {len(hits)}")
for path, window in hits[:12]:
    print("\n—", path)
    print("  ", window[:500])
