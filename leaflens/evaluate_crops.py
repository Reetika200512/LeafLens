"""Evaluate the frozen multi-crop model on the existing tomato field test partition."""
from collections import Counter
import csv
import hashlib
import json

from PIL import Image

from leaflens.crops import HOME, LABELS, VERSION, identify, load
from leaflens.uploads import PoorPhoto


def evaluate():
    counts = Counter()
    session = load()
    if session is None:
        raise FileNotFoundError("Run python -m leaflens.crops first.")
    with (HOME / "prepared/field-v1/manifest.csv").open(encoding="utf8", newline="") as file:
        rows = [row for row in csv.DictReader(file) if row["split"] == "test"]
    for row in rows:
        path = HOME / "data" / row["path"]
        if hashlib.sha256(path.read_bytes()).hexdigest() != row["sha256"]:
            raise ValueError("Changed test image")
        counts["total"] += 1
        counts["supported"] += row["label"] in LABELS
        try:
            with Image.open(path) as image:
                result = identify(session, image)
        except PoorPhoto:
            counts["rejected"] += 1
            continue
        counts["tomato_suggestions"] += result["suggestion"] == "Tomato"
        counts["top_label_matches"] += result["candidates"][0]["label"] == row["label"]
    return dict(model=VERSION, split="field-v1/test", **counts)


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
