"""Download a small, deterministic Bangladesh field sample for external evaluation."""

from concurrent.futures import ThreadPoolExecutor
import json
from time import sleep
from urllib.request import Request, urlopen

from leaflens.audit import HOME, save_json, sha256

ROOT = HOME / "data" / "bangladesh-v2"
DATASET = "jttrv2w27r"
API = f"https://data.mendeley.com/public-api/datasets/{DATASET}"
# The source folder spells Bacterial as Bacteiral. Confirmed using the
# dataset authors' description and the population counts in version 2.
FOLDERS = {
    "Bacteiral Spot": ("Tomato___Bacterial_spot", 117),
    "Early Blight": ("Tomato___Early_blight", 524),
    "Healthy": ("Tomato___healthy", 380),
    "Late Blight": ("Tomato___Late_blight", 112),
    "Yellow Leaf Curl Virus": ("Tomato___Tomato_Yellow_Leaf_Curl_Virus", 234),
}


def fetch_bytes(url, limit, accept="image/jpeg"):
    request = Request(url, headers={"Accept": accept, "User-Agent": "LeafLensAI/0.2"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=25) as response:
                return response.read(limit + 1)
        except OSError:
            if attempt == 2:
                raise
            sleep(2 ** attempt)


def metadata(path):
    raw = fetch_bytes(API + path, 2_000_000, "application/vnd.mendeley-public-dataset.1+json")
    return json.loads(raw)


def select(records, count=20):
    # Rank by seeded hash of public file IDs, independently of the images or model.
    return sorted(records, key=lambda row: sha256(("42:" + row["id"]).encode()))[:count]


def save_photo(row):
    dest = ROOT / row["label"] / (row["id"] + ".jpg")
    dest.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://data.mendeley.com/public-files/datasets/{DATASET}/files/{row['id']}/file_downloaded"
    data = dest.read_bytes() if dest.exists() else fetch_bytes(url, row["size"])
    if len(data) != row["size"] or sha256(data) != row["sha256"]:
        raise ValueError(f"Digest or size mismatch for {row['id']}")
    if not dest.exists():
        with dest.open("xb") as image:
            image.write(data)


def fetch_field():
    folders = {r["name"]: r["id"] for r in metadata("/folders/2")}
    chosen = []
    for source, (label, expected) in FOLDERS.items():
        files = metadata(f"/files?folder_id={folders[source]}&version=2")
        if len(files) != expected:
            raise ValueError(f"Unexpected population for {source}")
        for item in select(files):
            details = item["content_details"]
            chosen.append(dict(id=item["id"], label=label, source_folder=source,
                               filename=item["filename"], size=details["size"],
                               sha256=details["sha256_hash"]))
    total = sum(r["size"] for r in chosen)
    if len({r["id"] for r in chosen}) != 100 or total > 15_000_000:
        raise ValueError("Unexpected sample size")
    print("Selected 100 photos,", total, "bytes", flush=True)
    source = {
        "authors": "Nure Alam Siddiki Rachin and Nasim Mahmud Likhon (2025)",
        "source": "https://doi.org/10.17632/jttrv2w27r.2",
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "selection": "First 20 per shared label by SHA-256 of 42:ID. Renamed only.",
        "files": chosen,
    }
    receipt = ROOT / "source.json"
    if receipt.exists() and json.loads(receipt.read_bytes()) != source:
        raise ValueError("Source metadata differs from the saved sample")
    ROOT.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as workers:
        for i, _ in enumerate(workers.map(save_photo, chosen), start=1):
            if i % 20 == 0:
                print("Verified", i, flush=True)
    if not receipt.exists():
        save_json(receipt, source)


if __name__ == "__main__":
    fetch_field()
