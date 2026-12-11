"""Build a small, free-to-air guide from the public weekly XMLTV feed."""
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.request import urlopen
import gzip, json, xml.etree.ElementTree as ET

GUIDE = 'https://epg.today/free/rucis.xml.gz'
CHANNELS = {
    'Россия 1': 'https://live.smotrim.ru/vgtrk/0/russia1-hd/index.m3u8',
    'Россия Культура': 'https://stream.smotrim.ru/hls2/russia_k/playlist_5.m3u8',
    'Россия 24': 'https://stream.smotrim.ru/hls2/russia_24/playlist_3.m3u8',
    'НТВ': 'https://cdn-dvr.ntv.ru/ntv0_hd/index.m3u8',
}

def build(data, now=None):
    now = now or datetime.now(timezone.utc)
    root = ET.fromstring(gzip.decompress(data))
    channels = {}
    for node in root.findall('channel'):
        name = node.findtext('display-name', '')
        if name in CHANNELS:
            icon = node.find('icon')
            channels[node.get('id')] = {'name': name, 'stream': CHANNELS[name], 'logo': icon.get('src', '') if icon is not None else '', 'programmes': []}
    for node in root.findall('programme'):
        item = channels.get(node.get('channel'))
        if not item:
            continue
        try:
            start = datetime.strptime(node.get('start'), '%Y%m%d%H%M%S %z')
            end = datetime.strptime(node.get('stop'), '%Y%m%d%H%M%S %z')
        except (ValueError, TypeError):
            continue
        if end > now - timedelta(hours=4) and start < now + timedelta(hours=30) and start < end:
            item['programmes'].append({'title': node.findtext('title', ''), 'start': int(start.timestamp()*1000), 'end': int(end.timestamp()*1000)})
    items = [item for name in CHANNELS for item in channels.values() if item['name'] == name and item['programmes']]
    if len(items) != len(CHANNELS) or not all(any(p['start'] <= now.timestamp()*1000 < p['end'] for p in item['programmes']) for item in items):
        raise ValueError('The current guide is incomplete; refusing to publish it')
    return {'generated': int(now.timestamp()*1000), 'channels': items, 'source': GUIDE}

if __name__ == '__main__':
    with urlopen(GUIDE, timeout=30) as response:
        data = response.read(12*1024*1024)
    result = build(data)
    Path('site/live-tv.json').write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')))
    print('Guide prepared:', ', '.join(x['name'] for x in result['channels']))
