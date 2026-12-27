"""Evaluate a labelled external folder or retrieve the small PlantDoc comparison set."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
import json
from pathlib import Path
from urllib.parse import quote
from urllib.request import urlopen

import numpy as np
from PIL import Image

from leaflens.audit import DEFAULT_OUTPUT, HOME, file_hash, inspect_image, save_json, sha256
from leaflens.evaluate import DEFAULT_RELEASE, selective
from leaflens.verify import summarize

REVISION = "5467f6012d78d1c446145d5f582da6096f852ae8"
SOURCE = "pratikkayal/PlantDoc-Dataset"
EXTERNAL = HOME / "data" / "plantdoc-six"
DOC_TRAIN = HOME / "data" / "plantdoc-train-six"
# Explicit translations of unambiguous test folder labels, checked against the learned map.
MATCHES = {
    "Tomato Early blight leaf": "Tomato___Early_blight",
    "Tomato Septoria leaf spot": "Tomato___Septoria_leaf_spot",
    "Tomato leaf bacterial spot": "Tomato___Bacterial_spot",
    "Tomato leaf late blight": "Tomato___Late_blight",
    "Tomato leaf mosaic virus": "Tomato___Tomato_mosaic_virus",
    "Tomato mold leaf": "Tomato___Leaf_Mold",
}


def fetch(training=False):
    import hashlib
    root, split, expected, limit = ((DOC_TRAIN, "train", 550, 165_000_000) if training
                                    else (EXTERNAL, "test", 55, 17_000_000))
    url = f"https://api.github.com/repos/{SOURCE}/git/trees/{REVISION}?recursive=1"
    with urlopen(url, timeout=25) as resp:
        tree = json.load(resp)
    photos = [v for v in tree["tree"] if v["type"] == "blob" and
              v["path"].rsplit("/", 1)[0] in {split + "/" + k for k in MATCHES}]
    if tree["truncated"] or len(photos) != expected or sum(p["size"] for p in photos) > limit:
        raise ValueError("Unexpected PlantDoc selection")
    root.mkdir(parents=True, exist_ok=True)

    def download(item):
        label = MATCHES[item["path"].split("/")[1]]
        filename = f"{label}/{item['sha']}.jpg"
        dest = root / filename
        dest.parent.mkdir(exist_ok=True)
        if dest.is_file():
            data = dest.read_bytes()
        else:
            raw = f"https://raw.githubusercontent.com/{SOURCE}/{REVISION}/{quote(item['path'])}"
            with urlopen(raw, timeout=30) as response:
                data = response.read(item["size"] + 1)
        if hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest() != item["sha"]:
            raise ValueError(f"Download mismatch for {item['path']}")
        if not dest.exists():
            with dest.open("xb") as stream:
                stream.write(data)
        return {"source": item["path"], "file": filename, "sha256": sha256(data)}

    with ThreadPoolExecutor(max_workers=4) as workers:
        inventory = list(workers.map(download, photos))
    save_json(root / "source.json", {
        "attribution": "Singh et al. PlantDoc (2020). https://doi.org/10.1145/3371158.3371196",
        "source": f"https://github.com/{SOURCE}/tree/{REVISION}",
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "selection": f"Six {split} folders. Renamed only. Web images, not a prospective field trial.",
        "files": inventory,
    })
    print("Downloaded", len(photos), "source records")


def evaluate_external(root: Path, release: Path, prepared: Path, output: Path):
    from leaflens.inference import load_release
    if output.exists():
        raise FileExistsError("Use a new --out file to preserve previous results")
    predictor = load_release(release)
    names = predictor.labels
    with (prepared / "manifest.csv").open(newline="", encoding="utf-8") as f:
        source_rows = list(csv.DictReader(f))
    if file_hash(prepared / "manifest.csv") != predictor.manifest:
        raise ValueError("Evaluation split mismatch")
    seen = {r["pixel_hash"] for r in source_rows if r["pixel_hash"]}
    source_fingerprints = [int(r["dhash"], 16) for r in source_rows if r["dhash"]]
    truth, images, rejected = [], [], []
    for folder in sorted(p for p in root.iterdir() if p.is_dir()):
        if folder.name not in names:
            raise ValueError(f"Unknown field label {folder.name}")
        for path in sorted(folder.iterdir()):
            if not path.is_file():
                continue
            reason = None
            try:
                info, image = inspect_image(path.read_bytes(), predictor.size)
                fp = int(info["dhash"], 16)
                if info["pixel_hash"] in seen:
                    reason = "overlap or duplicate"
                elif any((fp ^ other).bit_count() <= 3 for other in source_fingerprints):
                    reason = "potential near duplicate"
            except (ValueError, SyntaxError, OSError, Image.DecompressionBombError, Image.DecompressionBombWarning):
                reason = "decode failure"
            if reason:
                rejected.append(reason)
                continue
            truth.append(names.index(folder.name))
            seen.add(info["pixel_hash"])
            source_fingerprints.append(fp)
            images.append(image)
    if not images:
        raise ValueError("No eligible labelled images")
    scores = np.concatenate([predictor.model.predict_on_batch(np.stack(images[i:i+32]))
                             for i in range(0, len(truth), 32)])
    truth = np.array(truth)
    report = summarize(names, truth, scores)
    # Compute the macro average over supported external classes only.
    report["macro_f1"] = float(np.mean([s["f1-score"] for s in report["per_class"].values()
                                       if s["support"]]))
    report.update(split="external", version=predictor.version, rejected=rejected,
                  selective=selective(truth, scores, predictor.threshold))
    save_json(output, report)
    print("External", report["correct"], "/", len(truth), report["selective"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch-plantdoc", action="store_true", help="Download ~16.5 MB and exit")
    parser.add_argument("--fetch-training", action="store_true", help="Download ~165 MB and exit")
    parser.add_argument("--root", type=Path, default=EXTERNAL)
    parser.add_argument("--release", type=Path, default=DEFAULT_RELEASE)
    parser.add_argument("--prepared", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--out", type=Path, default=HOME / "plantdoc-results.json")
    args = parser.parse_args()
    if args.fetch_plantdoc or args.fetch_training:
        fetch(args.fetch_training)
    else:
        evaluate_external(args.root, args.release, args.prepared, args.out)
