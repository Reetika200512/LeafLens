"""Build deterministic, group-aware splits without moving any source photos."""

import argparse
from collections import Counter, defaultdict
import csv
import json
from pathlib import Path
import random
import re

import numpy as np

from leaflens.audit import (DEFAULT_MAP, DEFAULT_OUTPUT, MAP_HASH, MAP_URL, REVISION,
                            file_hash, read_leaf_map, save_json)

SOURCE_HASH = "afa815a0c0d99f15bce7d4217bc25b265d9e88db40c1f7fa2ea0c83f6fa9ff0e"
SPLITS = ("train", "validation", "test")


def leaf_key(path: str, mapping: dict) -> tuple[str, str]:
    label, filename = path.split("/")
    name = Path(filename).stem.split("___", 1)[-1].strip().lower()
    # The published target-spot table omits "TgS" in its capture filenames.
    key = name.replace("com.g_tgs_fl ", "com.g_fl ")
    ids = {v for v in mapping.get(key, []) if v.startswith(label + ":::")}
    if len(ids) == 1:
        return ids.pop(), "published" if key == name else "prefix_match"
    if len(ids) > 1:
        return "", "ambiguous"

    # Keep all views and days of the same numbered leaf together.
    match = re.fullmatch(r"(gh_hl|ghlb(?:_ps)?|ghlb2(?:es)?) leaf (\d{1,3})(?:\.\d+)?(?: day \d+)?", name)
    if match:
        series = match[1].removesuffix("_ps").removesuffix("es")
        return f"{series}:{match[2]}", "filename"
    match = re.fullmatch(r"(.+) (\d+)", name)
    if match and match[1] in {"ghlb2 leaf", "ghlb2es leaf", "jr_sept.l.s",
                               "keller.st_cg", "uf.grc_ylcv_lab", "psu_cg"}:
        # A sequence block is only a proxy for leaf identity. Discard four
        # boundary frames to reduce the risk of splitting a burst of photos.
        block, position = divmod(int(match[2]), 40)
        return f"{match[1]}:block{block}", "guard" if position < 4 else "sequence"
    return "", "unknown"


class Groups:
    """Connect leaf keys and duplicate links, including indirect matches."""

    def __init__(self, count: int):
        self.parent = list(range(count))

    def find(self, index: int) -> int:
        while index != self.parent[index]:
            self.parent[index] = self.parent[self.parent[index]]
            index = self.parent[index]
        return index

    def join(self, left: int, right: int) -> None:
        a, b = self.find(left), self.find(right)
        self.parent[max(a, b)] = min(a, b)


def group_rows(rows: list[dict], mapping: dict, pixels: np.ndarray) -> list[tuple]:
    groups = Groups(len(rows))
    leaves, exact = {}, {}
    buckets = defaultdict(list)
    near = []
    for i, row in enumerate(rows):
        if "error" in row:
            row["reason"] = "decode_error"
            continue
        key, kind = leaf_key(row["path"], mapping)
        row.update(leaf_key=key, evidence=kind)
        if key:
            groups.join(i, leaves.setdefault(key, i))
        if kind in {"unknown", "ambiguous", "guard"}:
            row["reason"] = kind
        original = exact.setdefault(row["pixel_hash"], i)
        if original != i:
            groups.join(i, original)
            row["reason"] = "duplicate_pixels"
            row["duplicate_of"] = rows[original]["path"]
            continue

        # If at most three of 64 bits differ, at least one 16-bit part matches.
        fingerprint = int(row["dhash"], 16)
        candidates = set()
        for shift in range(0, 64, 16):
            bucket = buckets[shift, (fingerprint >> shift) & 0xffff]
            candidates.update(bucket)
            bucket.append(i)
        for j in sorted(candidates):
            distance = (fingerprint ^ int(rows[j]["dhash"], 16)).bit_count()
            if distance <= 3:
                diff = np.abs(pixels[i].astype(np.int16) - pixels[j]).mean()
                if diff <= 12:
                    groups.join(i, j)
                    near.append((j, i, distance, round(float(diff), 3)))

    labels = defaultdict(set)
    for i, row in enumerate(rows):
        row["group"] = groups.find(i)
        labels[row["group"]].add(row["label"])
    for row in rows:
        if len(labels[row["group"]]) > 1:
            row["reason"] = "conflicting_labels"
    return near


def split_rows(rows: list[dict], seed: int) -> list[str]:
    by_label = defaultdict(lambda: defaultdict(list))
    for row in rows:
        if row.get("reason"):
            row["split"] = "excluded"
        else:
            by_label[row["label"]][row["group"]].append(row)
    labels = sorted(by_label)
    rng = random.Random(seed)
    for label in labels:
        batches = list(by_label[label].values())
        if len(batches) < 3:
            raise ValueError(f"Too few independent groups for {label}")
        rng.shuffle(batches)
        batches.sort(key=len, reverse=True)
        count = sum(map(len, batches))
        remaining = dict(zip(SPLITS, (0.70 * count, 0.15 * count, 0.15 * count)))
        for batch in batches:
            split = max(remaining, key=remaining.get)
            for row in batch:
                row["split"] = split
            remaining[split] -= len(batch)
    return labels


def validate(rows: list[dict], labels: list[str]) -> None:
    if not labels or labels != sorted(set(labels)):
        raise ValueError("Expected sorted, unique labels")
    seen = {}
    for row in rows:
        part = row["split"]
        if part == "excluded":
            continue
        if part not in SPLITS or row["label"] not in labels or row.get("reason"):
            raise ValueError("Invalid manifest entry")
        for field in ("group", "sha256", "pixel_hash", "leaf_key", "path", "row"):
            key = (field, row[field])
            if row[field] == "" or seen.setdefault(key, part) != part:
                raise ValueError(f"Missing key or cross-split leakage in {field}")
    for part in SPLITS:
        if {r["label"] for r in rows if r["split"] == part} != set(labels):
            raise ValueError(f"Missing class in {part}")


def prepare(out: Path, seed: int, map_path: Path) -> None:
    audit = json.loads((out / "audit.json").read_bytes())
    rows = audit["rows"]
    if audit["source_sha256"] != SOURCE_HASH:
        raise ValueError("Source photos differ from the pinned download. Review the audit.")
    pixels = np.load(out / "pixels.npy", mmap_mode="r")
    if file_hash(out / "pixels.npy") != audit["cache_sha256"]:
        raise ValueError("Image cache changed")
    near = group_rows(rows, read_leaf_map(map_path), pixels)
    labels = split_rows(rows, seed)
    validate(rows, labels)
    with (out / "manifest.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=sorted(set().union(*(r.keys() for r in rows))))
        writer.writeheader()
        writer.writerows(rows)
    with (out / "similar_pairs.csv").open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["row_a", "row_b", "hamming_distance", "mean_absolute_difference"])
        writer.writerows(near)
    save_json(out / "classes.json", {"labels": labels, "indices": dict(zip(labels, range(len(labels))))})
    kept = [r for r in rows if r["split"] in SPLITS]
    summary = {
        "revision": REVISION, "source_sha256": SOURCE_HASH, "leaf_map_url": MAP_URL,
        "leaf_map_sha256": MAP_HASH, "seed": seed, "size": audit["size"],
        "cache_sha256": audit["cache_sha256"], "manifest_sha256": file_hash(out / "manifest.csv"),
        "classes_sha256": file_hash(out / "classes.json"), "photos": len(rows),
        "decode_errors": sum("error" in r for r in rows),
        "repeated_files": len(rows) - len({r["sha256"] for r in rows}),
        "repeated_pixels": sum("duplicate_of" in r for r in rows), "similar_pairs": len(near),
        "excluded": Counter(r["reason"] for r in rows if "reason" in r),
        "groups": len({r["group"] for r in kept}),
        "evidence": Counter(r["evidence"] for r in kept),
        "counts": Counter(r["split"] for r in rows),
        "by_label": {label: Counter(r["split"] for r in rows if r["label"] == label)
                     for label in labels},
    }
    save_json(out / "summary.json", summary)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--leaf-map", type=Path, default=DEFAULT_MAP)
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    prepare(args.out, args.seed, args.leaf_map)
