"""Поиск по .doc (antiword) и .docx/.txt в папке «вуз»: где есть фраза и α/β рядом."""
import re, pathlib, subprocess, zipfile, sys

ROOT = pathlib.Path(r"C:\Users\MISTACEN\Desktop\вуз")
needle = (sys.argv[1] if len(sys.argv) > 1 else "аглютиноген").lower()

def docx_text(path):
    try:
        with zipfile.ZipFile(path) as z:
            xml = z.read("word/document.xml").decode("utf-8", "ignore")
    except Exception:
        return ""
    return re.sub(r"<[^>]+>", "", re.sub(r"</w:p>", "\n", xml))

def doc_text(path):
    try:
        out = subprocess.run(["antiword", "-m", "UTF-8.txt", str(path)], capture_output=True, timeout=60)
        return out.stdout.decode("utf-8", "ignore")
    except Exception:
        return ""

files = [p for p in ROOT.rglob("*") if p.suffix.lower() in (".doc", ".docx", ".txt", ".md") and p.stat().st_size < 20 * 1024 * 1024]
print("файлов к просмотру:", len(files))

for path in files:
    suffix = path.suffix.lower()
    text = path.read_text("utf-8", "ignore") if suffix in (".txt", ".md") else (docx_text(path) if suffix == ".docx" else doc_text(path))
    low = text.lower()
    if needle not in low:
        continue
    at = low.find(needle)
    window = re.sub(r"[ \t]+", " ", text[max(0, at - 120): at + 700])
    greek = re.findall(r"[αβγΑΒΓ]", window)
    print(f"\n— {path}\n   греческих букв рядом: {len(greek)}\n   {window[:520]}")
