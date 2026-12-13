"""Печать раздела «Тема 1.1» из сборника тестов по органической химии."""
import re, zipfile, pathlib

path = pathlib.Path(r"C:\Users\MISTACEN\Desktop\вуз\04_Химия\Тесты\Органическая и физическая химия. Сборник тестовых заданий. Часть I.docx")
with zipfile.ZipFile(path) as z:
    xml = z.read("word/document.xml").decode("utf-8", "ignore")
xml = re.sub(r"</w:p>", "\n", xml)
text = re.sub(r"<[^>]+>", "", xml)
text = text.replace("\u00a0", " ")

start = text.find("Тема 1.1")
end = text.find("Тема 1.2")
block = text[start:end]
block = re.sub(r"\n{3,}", "\n\n", block)
print(block[:4000])
