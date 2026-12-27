"""A second tomato classifier using the frozen, verified field embeddings."""
import json

import numpy as np

from leaflens.audit import HOME, file_hash, save_json
from leaflens.embeddings import DIGEST, ImageClassifier
from leaflens.inference import Predictor

VERSION = "tomato-kernel-v2"
DEST = HOME / "runs" / VERSION
BASE = HOME / "releases" / "field-v1"
RELEASE = HOME / "releases" / VERSION


def normalize(x):
    parts = x.reshape(len(x), 3, 384)
    norms = np.linalg.norm(parts, axis=-1, keepdims=True)
    return (parts / np.maximum(norms, 1e-9)).reshape(len(x), -1) / np.sqrt(3)


class Kernel:
    def __init__(self, params):
        self.params = params

    def predict_on_batch(self, features):
        p = self.params
        x = normalize((features - p["mean"]) / p["scale"])
        similarities = np.exp(p["gamma"] * (x @ p["train"].T - 1))
        logits = similarities @ p["weights"] / p["temperature"]
        exp = np.exp(logits - logits.max(axis=1, keepdims=True))
        return exp / exp.sum(axis=1, keepdims=True)


def read_params(path):
    with np.load(path, allow_pickle=False) as data:
        return {key: data[key] for key in data.files}


def restore(path, base=BASE):
    info = json.loads((path / "metrics.json").read_bytes())
    if file_hash(path / "kernel.npz") != info["hashes"]["kernel.npz"]:
        raise ValueError("Field model file changed")
    classes = json.loads((base / "classes.json").read_bytes())
    labels = classes["labels"]
    summary = json.loads((base / "data_summary.json").read_bytes())
    if (info["version"] != VERSION or file_hash(base / "classes.json") != info["classes_sha256"]
            or summary["manifest_sha256"] != info["manifest_sha256"] or summary["size"] != info["size"]
            or info["encoder_sha256"] != DIGEST or labels != info["validation"]["label_order"]):
        raise ValueError("Incompatible field release")
    model = ImageClassifier(base, Kernel(read_params(path / "kernel.npz")))
    return Predictor(model, labels, VERSION, info["size"],
                     info["validation"]["selective"]["threshold"], info["manifest_sha256"])


def health_stats(y, scores, healthy):
    # A separate broad call requires >=90% combined mass, independent of the top disease.
    h = scores[:, healthy]
    predicted = (h >= .9)
    keep = predicted | (h <= .1)
    actual = y == healthy
    return dict(n=len(y), reviewed=int((~keep).sum()), accepted=int(keep.sum()),
                correct=int(((actual == predicted) & keep).sum()),
                healthy_calls=int(predicted.sum()), missed_stress=int((predicted & ~actual).sum()),
                stress_calls=int((h <= .1).sum()), false_stress=int(((h <= .1) & actual).sum()))


def install():
    """Install a verified new run separately from the original field release."""
    import shutil

    restore(DEST)
    RELEASE.mkdir(parents=True, exist_ok=False)
    for filename in ("kernel.npz", "test.json", "metrics.json"):
        shutil.copyfile(DEST / filename, RELEASE / filename)
    shutil.copyfile(BASE / "SOURCE.txt", RELEASE / "SOURCE.txt")
    print("Installed", RELEASE)


def train(dest=DEST):
    from scipy.linalg import solve
    from scipy.optimize import minimize_scalar
    from scipy.special import softmax
    from sklearn.metrics import f1_score
    from leaflens.evaluate import calibrate
    from leaflens.prepare_field import OUT
    from leaflens.train import load_data
    from leaflens.verify import summarize

    summary, labels, pixels, rows = load_data(OUT)
    receipt = json.loads((OUT / "dinov2.json").read_bytes())
    if (file_hash(OUT / "dinov2.npy") != receipt["sha256"] or
            summary["manifest_sha256"] != receipt["manifest"] or
            file_hash(BASE / "classes.json") != summary["classes_sha256"] or
            file_hash(BASE / "encoder.onnx") != DIGEST):
        raise ValueError("Cache or release mismatch")
    dest.mkdir(parents=True, exist_ok=False)
    ids = {s: np.array([i for i, r in enumerate(rows) if r["split"] == s])
           for s in ("train", "validation", "test")}
    n = len(ids["train"])
    y = np.array([labels.index(row["label"]) for row in rows])
    val = y[ids["validation"]]
    x = np.load(OUT / "dinov2.npy", allow_pickle=False)[np.r_[ids["train"], ids["validation"]]]
    x = x.astype(np.float64)
    mean, scale = x[:n].mean(axis=0), x[:n].std(axis=0) + 1e-4
    normalized = normalize((x - mean) / scale)
    sim = normalized @ normalized[:n].T
    targets = np.eye(len(labels))[y[ids["train"]]]
    trials = []
    best_score = -1
    for gamma in (.25, .5, 1., 2.):
        kernel = np.exp(gamma * (sim - 1))
        for alpha in (.1, .5, 1.):
            weights = solve(kernel[:n] + alpha * np.eye(n), targets, assume_a="pos")
            logits = kernel[n:] @ weights
            score = f1_score(val, logits.argmax(axis=1), average="macro")
            trials.append(dict(gamma=gamma, alpha=alpha, macro_f1=float(score)))
            if score > best_score:
                best_score = score
                best = dict(gamma=gamma, alpha=alpha, weights=weights)
                selected = logits
    def loss(t):
        return -np.log(softmax(selected/t, axis=1)[np.arange(len(val)), val]).mean()
    temperature = float(minimize_scalar(loss, bounds=(.01, 2), method="bounded").x)
    np.savez(dest / "kernel.npz", **best, train=normalized[:n], mean=mean, scale=scale, temperature=temperature)
    restored = Kernel(read_params(dest / "kernel.npz"))
    scores = restored.predict_on_batch(x[n:])
    np.testing.assert_allclose(scores, softmax(selected / temperature, axis=1), atol=1e-6)
    healthy = labels.index("Tomato___healthy")
    validation = summarize(labels, val, scores)
    validation["selective"] = calibrate(val, scores)
    validation["health"] = health_stats(val, scores, healthy)
    report = dict(version=VERSION, size=summary["size"], validation=validation, grid=trials,
                  classes_sha256=summary["classes_sha256"], encoder_sha256=DIGEST, embedding_sha256=receipt["sha256"],
                  manifest_sha256=summary["manifest_sha256"], choice=max(trials,key=lambda t:t["macro_f1"]),
                  temperature=temperature, hashes={"kernel.npz":file_hash(dest / "kernel.npz")})
    save_json(dest / "metrics.json", report)
    print("Validation", validation["correct"], validation["selective"], validation["health"], flush=True)
    # Only now run held-out images through the reloaded classifier.
    classifier = restore(dest)
    test = ids["test"]
    test_scores = np.vstack([classifier.model.predict_on_batch(pixels[test[i:i+8]])
                             for i in range(0, len(test), 8)])
    test_report = summarize(labels, y[test], test_scores)
    test_report["split"] = "test"
    test_report["health"] = health_stats(y[test], test_scores, healthy)
    save_json(dest / "test.json", test_report)
    print("Test", test_report["correct"], test_report["macro_f1"], test_report["health"], flush=True)


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("--install", action="store_true")
    if parser.parse_args().install:
        install()
    else:
        train()
