"""Regression tests for parse_methodichka_md (stdlib unittest only)."""
from __future__ import annotations

import importlib.util
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("content") / "parse_methodichka_md.py"
SPEC = importlib.util.spec_from_file_location("parse_methodichka_md", SCRIPT)
assert SPEC and SPEC.loader
PARSER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PARSER)


class MatchHeaderTests(unittest.TestCase):
    def test_single_number_bold_only(self):
        self.assertEqual(
            PARSER.match_header("**44.** Название соединения"),
            {"nums": [44], "text": "Название соединения"},
        )

    def test_single_number_whole_heading_bold(self):
        self.assertEqual(
            PARSER.match_header("**44. Название соединения**"),
            {"nums": [44], "text": "Название соединения"},
        )

    def test_range_whole_heading_bold(self):
        self.assertEqual(
            PARSER.match_header("**50-51. Установите соответствие.**"),
            {"nums": [50, 51], "text": "Установите соответствие."},
        )

    def test_range_other_dashes_and_extra_spaces(self):
        for line in (
            "**49–51. Установите соответствие.**",
            "**49 — 51.  Установите соответствие.**",
        ):
            with self.subTest(line=line):
                self.assertEqual(
                    PARSER.match_header(line),
                    {"nums": [49, 51], "text": "Установите соответствие."},
                )

    def test_range_bold_only_number(self):
        self.assertEqual(
            PARSER.match_header("**7-8.** Установите соответствие"),
            {"nums": [7, 8], "text": "Установите соответствие"},
        )

    def test_not_a_header(self):
        self.assertIsNone(PARSER.match_header("**Просто жирная строка**"))
        self.assertIsNone(PARSER.match_header("44. Без жирного"))


class ParseTopicTests(unittest.TestCase):
    def test_range_heading_starts_new_item_and_does_not_steal_table(self):
        markdown = "\n".join(
            [
                "# Тема 1.1",
                "",
                "**44.** Название соединения",
                "1) вариант а",
                "2) вариант б",
                "",
                "**50-51. Установите соответствие.**",
                "",
                "| Формула | Название |",
                "| --- | --- |",
                "| CH4 | метан |",
                "| C2H6 | этан |",
                "",
                "**52.** Следующий вопрос",
                "1) да",
                "",
                "| Формула | Название |",
                "| --- | --- |",
                "| C3H8 | пропан |",
            ]
        )
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "tema-1-1.md"
            path.write_text(markdown, encoding="utf-8")
            items = PARSER.parse_topic(path, "1.1")

        self.assertEqual([item["nums"] for item in items], [[44], [50, 51], [52]])
        self.assertEqual(items[0]["text"], "Название соединения")
        self.assertEqual(items[0]["options"], ["вариант а", "вариант б"])
        self.assertEqual(items[0]["table"], [])
        self.assertEqual(items[1]["text"], "Установите соответствие.")
        self.assertEqual(items[1]["table"], [["CH4", "метан"], ["C2H6", "этан"]])
        self.assertEqual(items[2]["text"], "Следующий вопрос")
        self.assertEqual(items[2]["table"], [["C3H8", "пропан"]])


if __name__ == "__main__":
    unittest.main()
