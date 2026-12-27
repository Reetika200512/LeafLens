"""Train and export a regularized linear classifier on frozen field embeddings."""
import json
import shutil

import numpy as np
from scipy.optimize import minimize_scalar
from scipy.special import softmax
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import log_loss
from sklearn.preprocessing import StandardScaler

from leaflens.audit import HOME, file_hash, save_json
from leaflens.embeddings import DIGEST, URL, WEIGHTS
from leaflens.prepare_field import OUT
from leaflens.train import load_data
from leaflens.verify import summarize

RUN = HOME / "runs" / "tomato-dino-v1"


def fit():
    summary, labels, _, rows = load_data(OUT)
    receipt = json.loads((OUT / "dinov2.json").read_bytes())
    if (file_hash(OUT / "dinov2.npy") != receipt["sha256"]
            or receipt["manifest"] != summary["manifest_sha256"] or file_hash(WEIGHTS) != DIGEST):
        raise ValueError("Embedding cache mismatch")
    data = np.load(OUT / "dinov2.npy", allow_pickle=False)
    targets = np.array([labels.index(row["label"]) for row in rows])
    train, val = [np.array([row["split"] == s for row in rows]) for s in ("train", "validation")]
    scaler = StandardScaler().fit(data[train])
    x, y = scaler.transform(data[train]), targets[train]
    xv, yv = scaler.transform(data[val]), targets[val]
    trials = []
    for c in (0.001, 0.01, 0.1, 1.0):
        model = LogisticRegression(C=c, max_iter=800, tol=1e-5, random_state=42).fit(x, y)
        logits = model.decision_function(xv)
        result = summarize(labels, yv, softmax(logits, axis=1))
        trials.append((result["macro_f1"], c, model))
        print("C", c, "accuracy", result["accuracy"], "macro-F1", result["macro_f1"], flush=True)
    _, c, best = max(trials, key=lambda trial: trial[0])
    logits = best.decision_function(xv)
    optimum = minimize_scalar(lambda t: log_loss(yv, softmax(logits / t, axis=1)),
                              bounds=(0.2, 5.0), method="bounded")
    temperature = float(optimum.x)
    reference = softmax(logits / temperature, axis=1)

    import tensorflow as tf
    keras = tf.keras
    # Fold the fitted standardization and temperature into one portable Dense layer.
    w = best.coef_.T / scaler.scale_[:, None] / temperature
    b = best.intercept_ / temperature - scaler.mean_ @ w
    head = keras.Sequential([keras.Input(shape=(1152,)),
                             keras.layers.Dense(len(labels), activation="softmax")], name="leaflens_dino")
    head.layers[0].set_weights([w, b])
    RUN.mkdir(exist_ok=False, parents=True)
    shutil.copyfile(WEIGHTS, RUN / "encoder.onnx")
    shutil.copyfile(OUT / "classes.json", RUN / "classes.json")
    shutil.copyfile(OUT / "summary.json", RUN / "data_summary.json")
    (RUN / "SOURCE.txt").write_text(
        "Tomato Leaf Disease Classification Dataset v2. Nure Alam Siddiki Rachin and "
        "Nasim Mahmud Likhon (2025). https://doi.org/10.17632/jttrv2w27r.2\n"
        "PlantDoc, Singh et al. (2020). https://doi.org/10.1145/3371158.3371196\n"
        "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/\n"
        "Renamed, filtered and resized for local training. Frozen DINOv2-small, Meta AI, "
        "ONNX conversion by Xenova. https://huggingface.co/facebook/dinov2-small\n" + URL + "\n",
        encoding="utf-8")
    head.save(RUN / "best.keras")
    restored = keras.models.load_model(RUN / "best.keras", compile=False, safe_mode=True)
    scores = restored.predict_on_batch(data[val])
    np.testing.assert_allclose(scores, reference, atol=2e-5)
    report = summarize(labels, yv, scores)
    checkpoint = file_hash(RUN / "best.keras")
    report["checkpoint_sha256"] = checkpoint
    save_json(RUN / "validation.json", report)
    save_json(RUN / "verification.json", {
        "checkpoint_sha256": checkpoint, "validation_accuracy": report["accuracy"],
        "validation_count": len(yv), "validation_loss": float(optimum.fun),
    })
    save_json(RUN / "config.json", {
        "version": RUN.name, "architecture": head.name, "size": summary["size"],
        "classes_sha256": summary["classes_sha256"], "manifest_sha256": summary["manifest_sha256"],
        "encoder_sha256": DIGEST, "encoder_url": URL, "embedding_sha256": receipt["sha256"],
        "classifier": "standardized logistic regression", "temperature": temperature, "C": c,
        "validation_macro_f1_by_C": {str(p): f1 for f1, p, _ in trials},
        "input": "EXIF RGB 192 px bilinear, 224 px ImageNet normalization, CLS and patch mean/std",
    })
    print("Saved", RUN, report["accuracy"], report["macro_f1"])


if __name__ == "__main__":
    fit()
