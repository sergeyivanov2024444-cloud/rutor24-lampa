import gzip
import importlib.util
import unittest
from datetime import datetime, timezone
from pathlib import Path

spec = importlib.util.spec_from_file_location('live_tv', Path(__file__).parent.parent / 'scripts/build_live_tv.py')
live = importlib.util.module_from_spec(spec)
spec.loader.exec_module(live)

class LiveGuideTest(unittest.TestCase):
    def test_guide_uses_current_timed_programmes_and_channel_streams(self):
        live.CHANNELS = {'Тест': 'https://broadcaster.example/live.m3u8'}
        xml = b'''<tv><channel id="1"><display-name>\xd0\xa2\xd0\xb5\xd1\x81\xd1\x82</display-name><icon src="https://example.org/logo.png"/></channel><programme channel="1" start="20261211120000 +0300" stop="20261211130000 +0300"><title>News</title></programme></tv>'''
        result = live.build(gzip.compress(xml), datetime(2026,12,11,9,30,tzinfo=timezone.utc))
        item = result['channels'][0]
        self.assertEqual(item['stream'], 'https://broadcaster.example/live.m3u8')
        self.assertEqual(item['programmes'][0]['title'], 'News')
        self.assertEqual(item['programmes'][0]['end']-item['programmes'][0]['start'], 3600000)

    def test_incomplete_feed_does_not_replace_last_good_guide(self):
        live.CHANNELS = {'Тест': 'https://broadcaster.example/live.m3u8'}
        with self.assertRaises(ValueError):
            live.build(gzip.compress(b'<tv/>'), datetime(2026,12,11,9,30,tzinfo=timezone.utc))
