"""Local PlantVillage classifier and optional installer. Run python -m leaflens.crops."""
import hashlib
import json
import os
from pathlib import Path
from urllib.request import urlopen

HOME = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "LeafLensAI"
WEIGHTS = HOME / "weights" / "crops-v1.onnx"
URL = ("https://huggingface.co/onnx-community/mobilenet_v2_1.0_224-plant-disease-identification-ONNX/"
       "resolve/95110a1ffcc188d1b5a36524d52e303e40c2403d/onnx/model.onnx")
DIGEST = "c209f96f0a87a265b0ff6765c2e84d48038a7d8b8692d7629445b4513c344eb7"
LABELS = json.loads(Path(__file__).with_name("crop_labels.json").read_bytes())
REFERENCES = json.loads(Path(__file__).with_name("crop_examples.json").read_bytes())
VERSION = "plantvillage-mobilenet-v2-95110a1"


def install(path, url, digest):
    if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
        return
    with urlopen(url, timeout=60) as response:
        raw = response.read(10_000_000)
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(f"Unexpected data from {url}")
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_bytes(raw)


def load():
    if not WEIGHTS.exists():
        return None
    import onnxruntime as ort
    raw = WEIGHTS.read_bytes()
    if hashlib.sha256(raw).hexdigest() != DIGEST:
        raise ValueError("Incorrect crop model digest")
    cfg = ort.SessionOptions()
    cfg.intra_op_num_threads = 2
    cfg.add_session_config_entry("session.intra_op.allow_spinning", "0")
    session = ort.InferenceSession(raw, cfg, providers=["CPUExecutionProvider"])
    if session.get_outputs()[0].shape[-1] != len(LABELS) or session.get_inputs()[0].shape[1:] != [3, 224, 224]:
        raise ValueError("Unexpected crop model signature")
    return session


def identify(session, image):
    import numpy as np
    from PIL import Image, ImageOps
    from leaflens.inference import check_photo
    # Hugging Face MobileNetV2ImageProcessor: shortest side 256, centre crop 224.
    oriented = ImageOps.exif_transpose(image)
    resized = ImageOps.fit(oriented.convert("RGB"), (256, 256), method=Image.Resampling.BILINEAR)
    pixels = np.asarray(resized.crop((16, 16, 240, 240)))
    check_photo(image, pixels)
    normalized = pixels.astype(np.float32) / 127.5 - 1
    tensor = normalized.transpose(2, 0, 1)[None]
    logits = session.run(None, {session.get_inputs()[0].name: tensor})[0][0]
    if not np.isfinite(logits).all():
        raise ValueError("Invalid model output")
    weights = np.exp(logits - logits.max())
    scores = weights / weights.sum()
    totals = {}
    items = []
    for i in np.argsort(-scores):
        label = LABELS[i]
        crop = label.split("___")[0]
        score = float(scores[i])
        totals[crop] = totals.get(crop, 0) + score
        items.append(dict(label=label, score=score))
    return dict(model_version=VERSION, candidates=items, crops=totals, suggestion=max(totals, key=totals.get))


if __name__ == "__main__":
    install(WEIGHTS, URL, DIGEST)
    for entry in REFERENCES.values():
        install(HOME / "data" / entry["file"], entry["url"], entry["sha256"])
    print("Verified crop model and", len(REFERENCES), "additional reference images.")
