import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from scripts.update import add_covers, ranking_rows, release_cover


class ReleaseCoverTest(unittest.TestCase):
    cover = "https://lostpix.com/img/2026-11/30/smzvt72uhgc1x1rck6dxopl4m.jpg"

    def test_selects_leading_cover_and_ignores_screenshots(self):
        logo = '<img src="https://lostpix.com/img/2026-11/30/logo.jpg">'
        body = f'<table id="details"><tr><td></td><td><br><img src="{self.cover}"><br>Название</td></tr></table>'
        self.assertEqual(release_cover(logo + body), self.cover)
        screenshot = '<img src="https://i129.fastpic.org/thumb/2026/1130/b9/123ab.jpg">'
        self.assertEqual(release_cover(f'<table id="details"><tr><td>{screenshot}<br>Описание</td></tr></table>'), "")

    def test_caches_cover_by_release_id_and_keeps_it_during_outage(self):
        row = dict(id="1", title="Одесса (2022) WEB-DL 1080p", category="/nashi_seriali")
        previous = [dict(row, cover=self.cover, coverCheckedAt="2026-12-03T11:00:00+00:00")]
        with patch("scripts.update.fetch", side_effect=OSError) as fetch:
            add_covers([row], previous, datetime(2026, 12, 4, tzinfo=timezone.utc))
            self.assertEqual(row["cover"], self.cover)
            fetch.assert_not_called()
            add_covers([row], previous, datetime(2026, 12, 8, tzinfo=timezone.utc))
            self.assertEqual(row["cover"], self.cover)
            self.assertEqual(fetch.call_count, 2)
        self.assertEqual(ranking_rows([row]), ranking_rows(previous))


if __name__ == "__main__":
    unittest.main()
