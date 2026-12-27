"""Lock model and threshold on validation before looking at test results."""

import argparse
import csv
import json
from pathlib import Path
import shutil

import numpy as np

from leaflens.audit import DEFAULT_DATA, DEFAULT_OUTPUT, HOME, file_hash, save_json
from leaflens.inference import load_classifier
from leaflens.train import checked_checkpoint, load_data
from leaflens.verify import summarize

DEFAULT_RELEASE = HOME / "releases" / "tomato-v1"


def selective(truth, scores, threshold):
    keep = scores.max(axis=1) >= threshold
    correct = scores.argmax(axis=1) == truth
    return {"threshold": threshold, "accepted": int(keep.sum()), "uncertain": int((~keep).sum()),
            "coverage": float(keep.mean()),
            "accepted_accuracy": float(correct[keep].mean()) if keep.any() else None}


def calibrate(truth, scores):
    # Prespecified grid. Prefer the greatest coverage that reaches our
    # development target. If none qualify, flag every result as uncertain.
    points = [selective(truth, scores, n / 100) for n in range(50, 100)]
    for point in points:
        if (point["accepted_accuracy"] or 0) >= 0.95 and point["coverage"] >= 0.20:
            return point
    return selective(truth, scores, 1.01)


def score_split(model, pixels, rows, labels, split, threshold=None, subsets=None):
    chosen = [r for r in rows if r["split"] == split]
    indices = np.array([int(r["row"]) for r in chosen])
    truth = np.array([labels.index(r["label"]) for r in chosen])
    scores = np.concatenate([model.predict_on_batch(pixels[indices[i:i+32]])
                             for i in range(0, len(indices), 32)])
    result = summarize(labels, truth, scores)
    result["split"] = split
    result["selective"] = (calibrate(truth, scores) if threshold is None
                           else selective(truth, scores, threshold))
    if subsets:
        result["subsets"] = {}
        for name, predicate in subsets.items():
            mask = np.array([predicate(r) for r in chosen])
            part = summarize(labels, truth[mask], scores[mask])
            part["split"] = split
            part["selective"] = selective(truth[mask], scores[mask], threshold)
            part["macro_f1"] = float(np.mean([x["f1-score"] for x in part["per_class"].values()
                                               if x["support"]]))
            result["subsets"][name] = part
            print(name, part["correct"], "/", part["count"], part["selective"], flush=True)
    return result


def evaluate(prepared: Path, runs: list[Path], out: Path):
    import tensorflow as tf
    tf.config.set_visible_devices([], "GPU")
    tf.config.threading.set_intra_op_parallelism_threads(2)
    tf.config.threading.set_inter_op_parallelism_threads(1)
    summary, labels, pixels, rows = load_data(prepared)
    if len({p.name for p in runs}) != len(runs):
        raise ValueError("Each candidate needs a unique name")
    out.mkdir(parents=True, exist_ok=False)
    models, results = {}, {}
    for path in runs:
        check = checked_checkpoint(path, summary)
        prior = json.loads((path / "validation.json").read_bytes())
        if prior["checkpoint_sha256"] != check["checkpoint_sha256"]:
            raise ValueError("Reverify the original validation images before comparison")
        model = load_classifier(path, json.loads((path / "config.json").read_bytes()), labels)
        result = score_split(model, pixels, rows, labels, "validation")
        if result["confusion_matrix_true_by_predicted"] != prior["confusion_matrix_true_by_predicted"]:
            raise ValueError("Validation did not reproduce")
        models[path.name] = model
        results[path.name] = result
    winner = max(runs, key=lambda p: results[p.name]["macro_f1"])
    decision = {
        "criterion": "highest validation macro-F1", "selected": winner.name,
        "policy": "lowest 0.50..0.99 step 0.01 with >=95% accepted validation accuracy and >=20% coverage",
        "validation": results, "manifest_sha256": summary["manifest_sha256"],
    }
    save_json(out / "selection.json", decision)
    print("Locked from validation:", winner.name, results[winner.name]["selective"], flush=True)
    for name, model in models.items():
        threshold = results[name]["selective"]["threshold"]
        parts = None
        if summary.get("dataset") == "field-v1":
            from leaflens.field_sample import FOLDERS
            original = {label for label, count in FOLDERS.values()}
            parts = {
                "Bangladesh": lambda r: r["source"] == "Bangladesh",
                "PlantDoc": lambda r: r["source"] == "PlantDoc",
                "Bangladesh_original_labels": lambda r: r["source"] == "Bangladesh" and r["label"] in original,
            }
        report = score_split(model, pixels, rows, labels, "test", threshold, parts)
        report["checkpoint_sha256"] = file_hash(next(p for p in runs if p.name == name) / "best.keras")
        save_json(out / f"test-{name}.json", report)
        with (out / f"test-{name}.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow(["actual / predicted", *labels])
            writer.writerows([[label, *row] for label, row in
                              zip(labels, report["confusion_matrix_true_by_predicted"])])
        print(name, report["accuracy"], report["macro_f1"], report["selective"], flush=True)

    for name in ["classes.json", "best.keras", "config.json", "verification.json", "data_summary.json"]:
        shutil.copyfile(winner / name, out / name)
    if (winner / "SOURCE.txt").exists():
        shutil.copyfile(winner / "SOURCE.txt", out / "SOURCE.txt")
    if (winner / "encoder.onnx").exists():
        shutil.copyfile(winner / "encoder.onnx", out / "encoder.onnx")
    root = HOME / "data" if summary.get("dataset") == "field-v1" else DEFAULT_DATA
    sample = next(r for r in rows if r["split"] == "validation")
    if (root / sample["path"]).is_file() and file_hash(root / sample["path"]) == sample["sha256"]:
        shutil.copyfile(root / sample["path"], out / "sample.jpg")
        save_json(out / "sample.json", {k: sample[k] for k in ("label", "path", "sha256")})
    save_json(out / "release.json", {
        "version": winner.name, "size": summary["size"],
        "threshold": results[winner.name]["selective"]["threshold"],
        "hashes": {name: file_hash(out / name) for name in (
            "best.keras", "classes.json", "config.json", "verification.json",
            "selection.json", "data_summary.json")},
    })


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--runs", type=Path, nargs="+", default=[
        HOME / "runs" / "tomato-cnn-v2", HOME / "runs" / "tomato-mobile-v1"])
    parser.add_argument("--out", type=Path, default=DEFAULT_RELEASE)
    args = parser.parse_args()
    evaluate(args.prepared, args.runs, args.out)
