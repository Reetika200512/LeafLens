"""Build a separate field corpus without changing the PlantVillage experiments."""
from collections import Counter, defaultdict
import csv
import json
import random

import numpy as np

from leaflens.audit import HOME, file_hash, inspect_image, save_json, sha256
from leaflens.external import DOC_TRAIN, EXTERNAL, REVISION
from leaflens.field_data import INVENTORY_DIGEST, ROOT
from leaflens.prepare import validate

OUT = HOME / "prepared" / "field-v1"
SIZE = 192


def sources():
    for directory, digest in (
        (ROOT, INVENTORY_DIGEST),
        (EXTERNAL, "26d9136d14352c1264a52547c4739f672dda18c644651440ee926977677dbc94"),
        (DOC_TRAIN, "13fc48466d5c2390cbda1fbd82f3aa336df1b7aea653c170051d3ddc545774ee"),
    ):
        source = directory / "source.json"
        photos = json.loads(source.read_bytes())["files"]
        if sha256(json.dumps(photos, sort_keys=True).encode()) != digest:
            raise ValueError(f"Inventory changed for {directory.name}")
        for item in photos:
            if directory == ROOT:
                name, label = item["id"] + ".jpg", item["label"]
                origin, test = "Bangladesh", item["test"]
            else:
                name, label = item["file"], item["file"].split("/")[0]
                origin, test = "PlantDoc", directory == EXTERNAL
            yield dict(path=directory.name + "/" + name, label=label, source=origin,
                       reserved=test, sha256=item["sha256"])


def assign(rows):
    """Exclude close neighbours, then stratify validation within each source and class."""
    seen, hashes = set(), []
    groups = defaultdict(list)
    for row in rows:
        fp = int(row["dhash"], 16)
        if row["pixel_hash"] in seen or any((fp ^ other).bit_count() <= 5 for other in hashes):
            row.update(split="excluded", reason="similar_photo")
        elif row["reserved"]:
            row["split"] = "test"
        else:
            groups[row["source"], row["label"]].append(row)
        # Compare against excluded photos too, so chains cannot bridge splits.
        seen.add(row["pixel_hash"])
        hashes.append(fp)
    rng = random.Random(42)
    for group in groups.values():
        rng.shuffle(group)
        for i, row in enumerate(group):
            row["split"] = "validation" if i < round(len(group) * 0.2) else "train"


def prepare():
    rows = sorted(sources(), key=lambda r: (not r["reserved"], r["source"], r["label"], r["path"]))
    labels = sorted({r["label"] for r in rows})
    OUT.mkdir(parents=True, exist_ok=False)
    cache = OUT / "pixels.npy"
    pixels = np.lib.format.open_memmap(cache, mode="w+", dtype=np.uint8, shape=(len(rows), SIZE, SIZE, 3))
    for i, row in enumerate(rows):
        data = (HOME / "data" / row["path"]).read_bytes()
        if sha256(data) != row["sha256"]:
            raise ValueError(f"Image changed: {row['path']}")
        info, pixels[i] = inspect_image(data, SIZE)
        row.update(info, row=i, group=i, leaf_key=info["pixel_hash"])
    pixels.flush()
    assign(rows)
    validate(rows, labels)
    with (OUT / "manifest.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=sorted(set().union(*(r.keys() for r in rows))))
        writer.writeheader()
        writer.writerows(rows)
    save_json(OUT / "classes.json", {"labels": labels, "indices": dict(zip(labels, range(len(labels))))})
    summary = {
        "dataset": "field-v1", "plantdoc_revision": REVISION, "seed": 42, "size": SIZE,
        "cache_sha256": file_hash(cache), "manifest_sha256": file_hash(OUT / "manifest.csv"),
        "classes_sha256": file_hash(OUT / "classes.json"), "photos": len(rows),
        "counts": Counter(r["split"] for r in rows),
        "by_source": {source: Counter(r["split"] for r in rows if r["source"] == source)
                      for source in ("Bangladesh", "PlantDoc")},
        "by_label": {label: Counter(r["split"] for r in rows if r["label"] == label)
                     for label in labels},
    }
    save_json(OUT / "summary.json", summary)
    print(summary["by_source"], flush=True)


if __name__ == "__main__":
    prepare()
