"""Carry forward the previous desk's public catalogue and released reviews."""

import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen


def fetch(url, **kwargs):
    with urlopen(
        Request(
            url,
            headers={
                "User-Agent": "Xeroth-Atlas-Migration",
                **kwargs.pop("headers", {}),
            },
            **kwargs,
        ),
        timeout=40,
    ) as res:
        return json.load(res)


def pages(url, origin):
    rows, seen = [], set()
    while url:
        address = urlsplit(url)
        if (
            address.scheme != "https"
            or address.netloc != "aether.xeroth.ai"
            or url in seen
        ):
            raise ValueError("Invalid legacy pagination")
        seen.add(url)
        data = fetch(
            origin
            + "/history"
            + address.path
            + ("?" + address.query if address.query else "")
        )
        rows.extend(data["items"])
        url = data["next"]
    return rows


def collect(origin):
    old = "https://aether.xeroth.ai"
    catalogue = pages(old + "/api/catalogue", origin)
    tasks = pages(old + "/api/work", origin)
    reviews = {t["id"]: pages(t["reviews_url"], origin) for t in tasks}
    if not tasks or not catalogue:
        raise ValueError("Empty legacy catalogue or work directory")
    return dict(catalogue=catalogue, reviews=reviews)


def sync(origin, key):
    return fetch(
        origin.rstrip("/") + "/internal/work-history",
        data=json.dumps(collect(origin)).encode(),
        headers={
            "Authorization": "Bearer " + Path(key).read_text().strip(),
            "Content-Type": "application/json",
        },
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--key", required=True)
    p.add_argument("--origin", default="https://atlas.xeroth.ai")
    args = p.parse_args()
    print(json.dumps(sync(args.origin, args.key)))
