"""Frozen DINOv2 image features shared by the field trainer and prediction API."""
from pathlib import Path
from urllib.request import urlopen

import numpy as np
from PIL import Image

from leaflens.audit import HOME, file_hash, sha256

WEIGHTS = HOME / "weights" / "dinov2-small-q8.onnx"
URL = "https://huggingface.co/Xenova/dinov2-small/resolve/c2bb04a51fab207c420665f1946016107bffc701/onnx/model_quantized.onnx"
DIGEST = "3afdc8bc63b50558d6e5770f5b799bb82455c2311183a2de43803f343a29d917"
MEAN = np.array([0.485, 0.456, 0.406], np.float32)
STD = np.array([0.229, 0.224, 0.225], np.float32)


def encoder(path: Path):
    import onnxruntime as ort
    if file_hash(path) != DIGEST:
        raise ValueError("Changed image encoder")
    cfg = ort.SessionOptions()
    cfg.intra_op_num_threads = 2
    cfg.inter_op_num_threads = 1
    cfg.add_session_config_entry("session.intra_op.allow_spinning", "0")
    return ort.InferenceSession(str(path), sess_options=cfg, providers=["CPUExecutionProvider"])


def embed(model, pixels):
    resized = Image.fromarray(pixels).resize((224, 224), Image.Resampling.BILINEAR)
    x = (np.asarray(resized, np.float32) / 255 - MEAN) / STD
    tokens = model.run(None, {"pixel_values": x.transpose(2, 0, 1)[None]})[0][0]
    patches = tokens[1:]
    return np.concatenate([tokens[0], patches.mean(axis=0), patches.std(axis=0)])


class ImageClassifier:
    name = "leaflens_dino"

    def __init__(self, folder, head):
        self.extractor = encoder(folder / "encoder.onnx")
        self.head = head

    def predict_on_batch(self, batch):
        features = np.stack([embed(self.extractor, image) for image in batch])
        return self.head.predict_on_batch(features)


def extract():
    from leaflens.prepare_field import OUT
    from leaflens.train import load_data

    if not WEIGHTS.exists():
        with urlopen(URL, timeout=90) as f:
            data = f.read(24_451_944)
        if sha256(data) != DIGEST:
            raise ValueError("Unexpected DINOv2 weights")
        WEIGHTS.parent.mkdir(exist_ok=True, parents=True)
        WEIGHTS.write_bytes(data)
    model = encoder(WEIGHTS)
    summary, _, pixels, rows = load_data(OUT)
    dest = OUT / "dinov2.npy"
    features = np.lib.format.open_memmap(dest, mode="w+", dtype=np.float32, shape=(len(rows), 1152))
    indices = [i for i, row in enumerate(rows) if row["split"] in ("train", "validation")]
    for n, i in enumerate(indices, start=1):
        features[i] = embed(model, pixels[i])
        if n % 200 == 0:
            print(n, "/", len(indices), flush=True)
    features.flush()
    from leaflens.audit import save_json
    save_json(OUT / "dinov2.json", {"sha256": file_hash(dest), "manifest": summary["manifest_sha256"]})


if __name__ == "__main__":
    extract()
