"""Retrieve and verify the seven original folders, retaining the v2 sample IDs."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from time import sleep
from uuid import UUID

import httpx

from leaflens.audit import HOME, save_json, sha256
from leaflens.field_sample import DATASET, FOLDERS, metadata, select

ROOT = HOME / "data" / "tomato-field-v2"
INVENTORY_DIGEST = "265564438212e43d7fdcc80a403d58dabeccf957f9a1b0655537480cf9a6e78d"
CATEGORIES = {
    **FOLDERS,
    "Leaf Miner Flies": ("Tomato___Leaf_miner", 884),
    "Magnesium Deficiency": ("Tomato___Magnesium_deficiency", 744),
}


def inventory():
    folders = {r["name"]: r["id"] for r in metadata("/folders/2")}
    rows = []
    for name, (label, count) in CATEGORIES.items():
        photos = metadata(f"/files?folder_id={folders[name]}&version=2")
        if len(photos) != count:
            raise ValueError(f"Unexpected population for {name}")
        # Preserve all of the old 100-image sample. Reserve 20 from each new class too.
        for i, item in enumerate(select(photos, count)):
            details = item["content_details"]
            rows.append(dict(id=str(UUID(item["id"])), label=label, filename=item["filename"],
                             size=details["size"], sha256=details["sha256_hash"], test=i < 20))
    if len({r["id"] for r in rows}) != 2995 or sum(r["size"] for r in rows) > 300_000_000:
        raise ValueError("Unexpected data volume")
    return rows


def retrieve(client, row):
    path = ROOT / (row["id"] + ".jpg")
    if path.exists():
        if sha256(path.read_bytes()) != row["sha256"]:
            raise ValueError(f"Corrupt photo {path}")
        return
    url = f"https://data.mendeley.com/public-files/datasets/{DATASET}/files/{row['id']}/file_downloaded"
    for attempt in range(4):
        try:
            response = client.get(url)
            response.raise_for_status()
            data = response.content
            if len(data) != row["size"] or sha256(data) != row["sha256"]:
                raise ValueError("Unexpected file contents")
            path.with_suffix(".part").write_bytes(data)
            path.with_suffix(".part").replace(path)
            return
        except (httpx.HTTPError, ValueError):
            if attempt == 3:
                raise
            sleep(2 ** attempt)


def fetch():
    ROOT.mkdir(parents=True, exist_ok=True)
    receipt = ROOT / "source.json"
    if not receipt.exists():
        save_json(receipt, {
            "source": "https://doi.org/10.17632/jttrv2w27r.2",
            "authors": "Nure Alam Siddiki Rachin and Nasim Mahmud Likhon (2025)",
            "license": "https://creativecommons.org/licenses/by/4.0/",
            "files": inventory(),
        })
    rows = json.loads(receipt.read_bytes())["files"]
    if sha256(json.dumps(rows, sort_keys=True).encode()) != INVENTORY_DIGEST:
        raise ValueError("Field inventory changed")
    failed = []
    with httpx.Client(timeout=30, follow_redirects=True, headers={"User-Agent": "LeafLensAI/0.3"}) as client:
        with ThreadPoolExecutor(max_workers=6) as pool:
            jobs = {pool.submit(retrieve, client, r): r["id"] for r in rows}
            for i, job in enumerate(as_completed(jobs), start=1):
                if job.exception():
                    failed.append(jobs[job])
                    if len(failed) <= 3:
                        print(job.exception(), flush=True)
                if i % 100 == 0 or i == len(jobs):
                    print(i, "checked,", len(failed), "failed", flush=True)
    if failed:
        raise RuntimeError("Rerun to retry missing files")


if __name__ == "__main__":
    fetch()
