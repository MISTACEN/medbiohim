"""Тесты извлечения дословных эталонов для пустых вопросов гистологии.

Проверяем на синтетическом источнике: ответ засчитывается только за маркером
«Ответ:» сразу после текста вопроса; вопрос без маркера остаётся без источника.

    python -m unittest tools/histology/test_extract_missing_answers.py
"""
import sys
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO / "tools" / "histology"))

import extract_missing_answers as ext  # noqa: E402


class VerbatimAnswerTest(unittest.TestCase):
    def test_берет_ответ_за_маркером(self):
        question = "Головка сперматозоида содержит"
        source = ["2. Головка сперматозоида содержит ядро и акросому.", "Ответ: ядро, акросому, центриоль."]
        index = [ext.Document("сборник.doc", source)]
        gap = {"id": "x:0:2", "text": question}
        found = ext.find_verbatim(gap, index)
        self.assertIsNotNone(found)
        self.assertIn("ядро, акросому", found["answer"])
        self.assertEqual(found["confidence"], "verbatim")

    def test_вопрос_без_маркера_не_заполняется(self):
        question = "Головка сперматозоида содержит"
        source = ["2. Головка сперматозоида содержит ядро и акросому.", "3. Следующий вопрос."]
        index = [ext.Document("сборник.doc", source)]
        gap = {"id": "x:0:2", "text": question}
        self.assertIsNone(ext.find_verbatim(gap, index))

    def test_дословный_дубль_из_другого_банка(self):
        gap = {"id": "b:1:7", "text": "Эпителий кожи — это"}
        answered = {ext.norm("Эпителий кожи — это"): {"id": "a:0:1", "text": "Эпителий кожи — это", "answer": "многослойный плоский ороговевающий"}}
        found = ext.answered_duplicate(gap, answered)
        self.assertEqual(found["confidence"], "duplicate")
        self.assertIn("ороговевающий", found["answer"])


if __name__ == "__main__":
    unittest.main()
