"""Inspect PlantVillage photos and build a small, unaugmented on-disk pixel cache."""

import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import urllib.request
import warnings

import numpy as np
from PIL import Image, ImageOps

from leaflens.images import rgb_pixels

HOME = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "LeafLensAI"
REVISION = "7f7ecc7e1eaca78107e3affe7cb5abd9427e139a"
MAP_URL = f"https://raw.githubusercontent.com/spMohanty/PlantVillage-Dataset/{REVISION}/leaf_grouping/leaf-map.json"
MAP_HASH = "3b4b253683c6911744959a3870a92509b1faa1ee34e9f8585e21d0fe6337a25b"
DEFAULT_MAP = HOME / "data" / f"leaf-map-{REVISION[:8]}.json"
DEFAULT_DATA = HOME / "data" / "PlantVillage" / "raw" / "color"
DEFAULT_OUTPUT = HOME / "prepared" / "tomato-v1"


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_hash(path: Path) -> str:
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def save_json(path: Path, value: object) -> None:
    path.write_text(json.dumps(value, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def read_leaf_map(path: Path) -> dict:
    if not path.exists():
        with urllib.request.urlopen(MAP_URL, timeout=30) as response:
            raw = response.read(2_500_000)
        if sha256(raw) != MAP_HASH:
            raise ValueError("Unexpected source leaf map")
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("xb") as stream:
            stream.write(raw)
    if file_hash(path) != MAP_HASH:
        raise ValueError("Leaf map does not match the pinned PlantVillage revision")
    return json.loads(path.read_bytes())


def inspect_image(raw: bytes, size: int) -> tuple[dict, np.ndarray]:
    with warnings.catch_warnings():
        warnings.simplefilter("error", Image.DecompressionBombWarning)
        with Image.open(io.BytesIO(raw)) as check:
            check.verify()
        with Image.open(io.BytesIO(raw)) as image:
            rgb = ImageOps.exif_transpose(image).convert("RGB")
            rgb.load()
    # Comparing neighbouring brightness values gives a compact similarity signal.
    small = np.asarray(rgb.convert("L").resize((9, 8), Image.Resampling.LANCZOS))
    fingerprint = np.packbits(small[:, 1:] > small[:, :-1]).tobytes().hex()
    info = {
        "width": rgb.width, "height": rgb.height,
        "pixel_hash": sha256(str(rgb.size).encode() + rgb.tobytes()),
        "dhash": fingerprint,
    }
    return info, rgb_pixels(rgb, size)


def source_digest(rows: list[dict]) -> str:
    # Reproduce the original download receipt using case-sensitive source paths.
    digest = hashlib.sha256()
    for row in sorted(rows, key=lambda r: r["path"]):
        digest.update(("raw/color/" + row["path"] + "\0").encode() + bytes.fromhex(row["sha256"]))
    return digest.hexdigest()


def audit(root: Path, out: Path, size: int) -> None:
    photos = sorted((p for d in root.glob("Tomato___*") if d.is_dir()
                     for p in d.iterdir() if p.is_file()), key=lambda p: p.as_posix().lower())
    if not photos or size < 32:
        raise ValueError("Expected tomato folders and a target size of at least 32 pixels")
    out.mkdir(parents=True, exist_ok=False)
    pixels = np.lib.format.open_memmap(out / "pixels.npy", mode="w+", dtype=np.uint8,
                                       shape=(len(photos), size, size, 3))
    rows = []
    for index, path in enumerate(photos):
        name = path.relative_to(root).as_posix()
        raw = path.read_bytes()
        digest = sha256(raw)
        row = {"path": name, "row": index, "label": path.parent.name, "sha256": digest}
        try:
            info, pixels[index] = inspect_image(raw, size)
            row.update(info)
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError,
                Image.DecompressionBombWarning) as exc:
            row["error"] = str(exc)
        rows.append(row)
        if (index + 1) % 3000 == 0:
            print(f"Decoded {index + 1:,} / {len(photos):,} photos", flush=True)
    pixels.flush()
    save_json(out / "audit.json", {
        "rows": rows, "source_sha256": source_digest(rows),
        "size": size, "cache_sha256": file_hash(out / "pixels.npy"),
    })
    print("Images inspected", len(rows), "decode errors", sum("error" in r for r in rows))
    print("Source checksum", source_digest(rows))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--size", type=int, default=64)
    args = parser.parse_args()
    audit(args.root, args.out, args.size)
