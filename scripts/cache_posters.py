"""Publish small, validated copies of available release posters."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from shutil import copyfile
from time import time
from urllib.request import HTTPRedirectHandler, Request, build_opener
import json
import re

from PIL import Image, ImageOps

from update import COVER

STORE = Path(".poster-cache")
OUTPUT = Path("dist/posters")
MAX_BYTES = 5 * 1024 * 1024
MAX_AGE = 30 * 86400
KINOPOISK = {
    "1116877": "4853493", "1116979": "15352505",
    "1117599": "4853493", "1114873": "10434169",
}
Image.MAX_IMAGE_PIXELS = 12_000_000


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def thumbnail(url, release_id):
    digest = sha256(url.encode()).hexdigest()[:16]
    path = STORE / f"{release_id}-{digest}.jpg"
    if path.is_file() and path.stat().st_size:
        return path
    opener = build_opener(NoRedirect())
    with opener.open(Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=5) as response:
        payload = response.read(MAX_BYTES + 1)
    if len(payload) > MAX_BYTES:
        raise ValueError("image too large")
    with Image.open(BytesIO(payload), formats=("JPEG", "PNG", "WEBP")) as source:
        if not (120 <= source.width <= source.height * 0.94 and source.height >= 160):
            raise ValueError("not a poster")
        image = ImageOps.exif_transpose(source)
        image.thumbnail((360, 540), Image.Resampling.LANCZOS)
        temporary = path.with_suffix(".tmp")
        image.convert("RGB").save(temporary, format="JPEG", quality=83, optimize=True)
        temporary.replace(path)
    return path


def prepare(row):
    release_id = row["id"]
    cover = row.get("cover", "")
    kinopoisk = row.get("coverKinopoisk") or KINOPOISK.get(release_id, "")
    urls = [cover] if COVER.fullmatch(cover) else []
    if re.fullmatch(r"\d{1,10}", kinopoisk):
        urls.append(f"https://st.kp.yandex.net/images/film_iphone/iphone360_{kinopoisk}.jpg")
    for url in urls:
        try:
            return release_id, thumbnail(url, release_id)
        except (OSError, ValueError, Image.DecompressionBombError):
            continue
    return release_id, None


def main():
    STORE.mkdir(exist_ok=True)
    OUTPUT.mkdir(exist_ok=True)
    rating = Path("dist/rating.json")
    data = json.loads(rating.read_text())
    with ThreadPoolExecutor(max_workers=8) as pool:
        copies = dict(pool.map(prepare, data["rows"]))
    retained = set()
    for row in data["rows"]:
        path = copies[row["id"]]
        if path is None:
            # Preserve the last successful image when an upstream host is temporarily down.
            path = max(STORE.glob(f'{row["id"]}-*.jpg'),
                       key=lambda cached: cached.stat().st_mtime, default=None)
        if path:
            row["cachedCover"] = path.name
            retained.add(path)
    # Keep URLs in older snapshots usable while they expire from devices.
    now = time()
    for path in STORE.glob("*.jpg"):
        if path in retained or now - path.stat().st_mtime < MAX_AGE:
            copyfile(path, OUTPUT / path.name)
        else:
            path.unlink()
    rating.write_text(json.dumps(data, ensure_ascii=False))
    print(f"Cached posters: {len(retained)} of {len(data['rows'])}")


if __name__ == "__main__":
    main()
