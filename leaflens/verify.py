"""Reopen a trained checkpoint and score only validation photos from source."""

import argparse
import csv
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix

from leaflens.audit import DEFAULT_DATA, DEFAULT_OUTPUT, HOME, save_json, sha256
from leaflens.images import rgb_pixels
from leaflens.train import checked_checkpoint, load_data


def summarize(labels, truth, scores):
    if scores.shape != (len(truth), len(labels)) or not np.isfinite(scores).all():
        raise ValueError("Scores must be finite with one column per label")
    if np.any(scores < 0) or np.any(scores > 1) or not np.allclose(scores.sum(axis=1), 1.0):
        raise ValueError("Invalid softmax outputs")
    predicted = scores.argmax(axis=1)
    order = np.arange(len(labels))
    report = classification_report(truth, predicted, labels=order, target_names=labels,
                                   output_dict=True, zero_division=0)
    return {
        "split": "validation", "count": len(truth),
        "correct": int(np.sum(truth == predicted)),
        "accuracy": accuracy_score(truth, predicted),
        "macro_f1": report["macro avg"]["f1-score"],
        "per_class": {name: report[name] for name in labels},
        "label_order": labels,
        "confusion_matrix_true_by_predicted": confusion_matrix(truth, predicted, labels=order).tolist(),
    }


def verify(root: Path, prepared: Path, run: Path):
    config = json.loads((run / "config.json").read_bytes())
    summary, labels, cache, rows = load_data(prepared)
    checks = checked_checkpoint(run, summary)

    import tensorflow as tf
    tf.config.set_visible_devices([], "GPU")
    tf.config.threading.set_intra_op_parallelism_threads(2)
    tf.config.threading.set_inter_op_parallelism_threads(1)
    model = tf.keras.models.load_model(run / "best.keras", compile=False, safe_mode=True)
    validation = [r for r in rows if r["split"] == "validation"]
    truth = np.array([labels.index(r["label"]) for r in validation])
    batches = []
    for start in range(0, len(validation), config["batch_size"]):
        inputs = []
        for row in validation[start:start + config["batch_size"]]:
            raw = (root / row["path"]).read_bytes()
            if sha256(raw) != row["sha256"]:
                raise ValueError("The source file changed: " + row["path"])
            with Image.open(io.BytesIO(raw)) as im:
                image = rgb_pixels(im, config["size"])
            if not np.array_equal(image, cache[int(row["row"])]):
                raise ValueError("Source preprocessing differs from the cache")
            inputs.append(image)
        # Use Keras' inference graph, as in feature extraction and production.
        batches.append(model.predict_on_batch(np.stack(inputs)))

    result = summarize(labels, truth, np.concatenate(batches))
    np.testing.assert_allclose(result["accuracy"], checks["validation_accuracy"], atol=1e-5)
    result["checkpoint_sha256"] = checks["checkpoint_sha256"]
    save_json(run / "validation.json", result)
    with (run / "confusion-validation.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream)
        writer.writerow(["true / predicted", *labels])
        for name, counts in zip(labels, result["confusion_matrix_true_by_predicted"]):
            writer.writerow([name, *counts])
    print(f"Verified {result['correct']}/{result['count']} validation predictions")
    print(f"Accuracy {result['accuracy']:.4f}, macro-F1 {result['macro_f1']:.4f}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--prepared", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--run", type=Path, default=HOME / "runs" / "tomato-cnn-v1")
    args = parser.parse_args()
    verify(args.root, args.prepared, args.run)
