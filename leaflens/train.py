"""Train a compact CNN from scratch. No pretrained weights or network access."""

import argparse
import csv
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import platform
import shutil
import time

import numpy as np

from leaflens.audit import DEFAULT_OUTPUT, HOME, file_hash, save_json
from leaflens.prepare import validate


def write_source(run: Path, summary: dict, weights_url: str = ""):
    """Keep attribution with every new model even when the data is elsewhere."""
    details = [
        "PlantVillage tomato colour images by David P. Hughes and Marcel Salathe (2015)",
        "https://arxiv.org/abs/1511.08060",
        "Image repository by Sharada P. Mohanty, David P. Hughes and Marcel Salathe (2016)",
        "https://doi.org/10.3389/fpls.2016.01419",
        f"https://github.com/spMohanty/PlantVillage-Dataset/tree/{summary['revision']}/raw/color",
        f"Source SHA-256 {summary['source_sha256']}",
        f"Locally trained classifier using {summary['size']} px RGB images and training-only augmentation.",
        "PlantVillage and derived model CC BY-SA 3.0 Unported",
        "https://creativecommons.org/licenses/by-sa/3.0/",
    ]
    if weights_url:
        details += [
            "Frozen Keras MobileNetV2, ImageNet weights, no classification top.",
            "https://keras.io/api/applications/mobilenet/mobilenet_models/", weights_url,
        ]
    with (run / "SOURCE.txt").open("x", encoding="utf-8") as out:
        out.write("\n".join(details) + "\n")


def load_data(prepared: Path):
    summary = json.loads((prepared / "summary.json").read_bytes())
    for filename, key in (("classes.json", "classes"), ("manifest.csv", "manifest"),
                          ("pixels.npy", "cache")):
        if file_hash(prepared / filename) != summary[key + "_sha256"]:
            raise ValueError(f"Input changed: {filename}")
    class_map = json.loads((prepared / "classes.json").read_bytes())
    labels = class_map["labels"]
    if class_map["indices"] != {s: i for i, s in enumerate(labels)}:
        raise ValueError("Invalid label order")
    with (prepared / "manifest.csv").open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    validate(rows, labels)
    pixels = np.load(prepared / "pixels.npy", mmap_mode="r")
    if pixels.shape != (len(rows), summary["size"], summary["size"], 3):
        raise ValueError("Pixel cache does not match manifest")
    if any(int(r["row"]) != i for i, r in enumerate(rows)):
        raise ValueError("Rows must be in cache order")
    return summary, labels, pixels, rows


def augment(images: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Flip and rotate a private batch. The disk cache stays unchanged."""
    result = images.copy()
    for axis in (1, 2):
        mask = rng.random(len(result)) < 0.5
        result[mask] = np.flip(result[mask], axis=axis)
    mask = rng.random(len(result)) < 0.5
    result[mask] = result[mask].transpose(0, 2, 1, 3)
    return result


def make_dataset(tf, pixels, rows, labels, part, batch_size, seed):
    if part not in ("train", "validation"):
        raise ValueError("Training cannot access the test split")
    ids = np.array([int(r["row"]) for r in rows if r["split"] == part])
    targets = np.array([labels.index(rows[i]["label"]) for i in ids], dtype=np.int32)
    training = part == "train"
    rng = np.random.default_rng(seed)

    def batches():
        order = rng.permutation(len(ids)) if training else np.arange(len(ids))
        for start in range(0, len(order), batch_size):
            positions = order[start:start + batch_size]
            images = pixels[ids[positions]]
            yield (augment(images, rng) if training else images), targets[positions]

    ds = tf.data.Dataset.from_generator(batches, output_signature=(
        tf.TensorSpec((None, *pixels.shape[1:]), tf.uint8),
        tf.TensorSpec((None,), tf.int32),
    ))
    ds = ds.apply(tf.data.experimental.assert_cardinality(math.ceil(len(ids) / batch_size)))
    options = tf.data.Options()
    options.threading.private_threadpool_size = 1
    options.deterministic = True
    return ds.with_options(options).prefetch(1), targets


def build_cnn(keras, size: int, classes: int):
    layers = keras.layers
    inputs = keras.Input((size, size, 3), dtype="uint8", name="rgb")
    x = layers.Rescaling(1 / 255.0)(inputs)
    for i, filters in enumerate((16, 24, 40, 48, 72, 96)):
        x = layers.Conv2D(filters, 3, strides=2 if i == 0 else 1, padding="same",
                          use_bias=False, kernel_initializer="he_normal")(x)
        x = layers.BatchNormalization(momentum=0.92)(x)
        x = layers.ReLU()(x)
        if i in (0, 2, 4):
            x = layers.MaxPooling2D()(x)
    x = layers.GlobalAveragePooling2D()(x)
    x = layers.Dropout(0.25)(x)
    scores = layers.Dense(classes, activation="softmax", name="scores")(x)
    return keras.Model(inputs, scores, name="leaflens_cnn")


def checked_checkpoint(run: Path, summary: dict) -> dict:
    """A checkpoint can only be reused with its original split and class order."""
    checks = json.loads((run / "verification.json").read_bytes())
    config = json.loads((run / "config.json").read_bytes())
    if file_hash(run / "best.keras") != checks["checkpoint_sha256"]:
        raise ValueError("Checkpoint has changed since training")
    if (config["manifest_sha256"] != summary["manifest_sha256"]
            or config["classes_sha256"] != summary["classes_sha256"]
            or file_hash(run / "classes.json") != summary["classes_sha256"]
            or config["size"] != summary["size"]):
        raise ValueError("Checkpoint, split, input size or class map mismatch")
    return checks


def train(args):
    print("Checking inputs and starting TensorFlow...", flush=True)
    summary, labels, pixels, rows = load_data(args.prepared)
    import tensorflow as tf
    from tensorflow import keras

    if args.device == "cpu":
        tf.config.set_visible_devices([], "GPU")
    elif not tf.config.list_physical_devices("GPU"):
        raise RuntimeError("GPU requested but unavailable. Use --device cpu.")
    tf.config.threading.set_inter_op_parallelism_threads(1)
    tf.config.threading.set_intra_op_parallelism_threads(args.threads)
    keras.utils.set_random_seed(args.seed)
    tf.config.experimental.enable_op_determinism()
    training, y_train = make_dataset(tf, pixels, rows, labels, "train", args.batch_size, args.seed)
    validation, y_val = make_dataset(tf, pixels, rows, labels, "validation", args.batch_size, args.seed)

    # Moderate the impact of more common classes without repeating rare images.
    counts = np.bincount(y_train)
    weights = 1 / np.sqrt(counts)
    weights /= np.average(weights, weights=counts)
    parent = None
    if args.start_from:
        checks = checked_checkpoint(args.start_from, summary)
        parent = {"run": args.start_from.name, "sha256": checks["checkpoint_sha256"]}
        model = keras.models.load_model(args.start_from / "best.keras", compile=False, safe_mode=True)
    else:
        model = build_cnn(keras, summary["size"], len(labels))
    schedule = keras.optimizers.schedules.CosineDecay(
        args.learning_rate, decay_steps=args.epochs * len(training), alpha=0.05)
    model.compile(optimizer=keras.optimizers.Adam(schedule),
                  loss="sparse_categorical_crossentropy", metrics=["accuracy"])
    run = args.run
    run.mkdir(parents=True, exist_ok=False)
    shutil.copyfile(args.prepared / "classes.json", run / "classes.json")
    shutil.copyfile(args.prepared / "summary.json", run / "data_summary.json")
    write_source(run, summary)
    config = {
        "version": run.name, "architecture": model.name, "parameters": model.count_params(),
        "started_utc": datetime.now(timezone.utc).isoformat(), "python": platform.python_version(),
        "tensorflow": tf.__version__, "keras": keras.__version__, "numpy": np.__version__,
        "device": args.device, "threads": args.threads, "epochs": args.epochs,
        "initial_learning_rate": args.learning_rate, "parent": parent,
        "batch_size": args.batch_size, "seed": args.seed, "patience": args.patience,
        "class_weights": weights.tolist(), "classes_sha256": summary["classes_sha256"],
        "manifest_sha256": summary["manifest_sha256"], "size": summary["size"],
        "input": "EXIF transpose, RGB, Pillow bilinear square resize, uint8. Rescaling inside model.",
        "augmentation": "train only: seeded flips and transposes", "selection": "min val_loss",
    }
    save_json(run / "config.json", config)
    print("Run", run, "parameters", model.count_params(), "batches per epoch", len(training), flush=True)

    class Progress(keras.callbacks.Callback):
        def on_train_batch_end(self, batch, logs=None):
            if (batch + 1) % 50 == 0:
                print(f"  batch {batch+1}/{len(training)} accuracy={logs['accuracy']:.4f}", flush=True)

    start = time.monotonic()
    history = model.fit(
        training, validation_data=validation, epochs=args.epochs, verbose=2,
        class_weight=dict(enumerate(weights.tolist())),
        callbacks=[
            Progress(), keras.callbacks.TerminateOnNaN(),
            keras.callbacks.ModelCheckpoint(str(run / "best.keras"), monitor="val_loss",
                                            save_best_only=True, mode="min"),
            keras.callbacks.CSVLogger(str(run / "history.csv")),
            keras.callbacks.EarlyStopping(monitor="val_loss", patience=args.patience,
                                          restore_best_weights=True, mode="min"),
        ],
    ).history
    if not np.isfinite(history["val_loss"]).all():
        raise RuntimeError("Non-finite validation loss")
    best_epoch = int(np.argmin(history["val_loss"]))
    reloaded = keras.models.load_model(run / "best.keras", compile=False)
    sample = next(iter(validation))[0]
    np.testing.assert_allclose(model(sample, training=False), reloaded(sample, training=False),
                               rtol=1e-5, atol=1e-6)
    scores = reloaded.predict(validation, verbose=0)
    if scores.shape != (len(y_val), len(labels)) or not np.isfinite(scores).all():
        raise ValueError("Invalid prediction output")
    np.testing.assert_allclose(scores.sum(axis=1), 1.0, atol=1e-5)
    accuracy = float((scores.argmax(axis=1) == y_val).mean())
    np.testing.assert_allclose(accuracy, history["val_accuracy"][best_epoch], atol=1e-5)
    result = {
        "checkpoint_sha256": file_hash(run / "best.keras"),
        "epochs_completed": len(history["loss"]), "best_epoch": best_epoch + 1,
        "validation_loss": history["val_loss"][best_epoch], "validation_accuracy": accuracy,
        "validation_count": len(y_val), "elapsed_seconds": round(time.monotonic() - start, 1),
    }
    save_json(run / "verification.json", result)
    print("Verified", json.dumps(result, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--run", type=Path, default=HOME / "runs" / "tomato-cnn-v1")
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--start-from", type=Path, help="Verified run to fine-tune with a fresh Adam optimizer")
    parser.add_argument("--learning-rate", type=float, default=0.002)
    parser.add_argument("--patience", type=int, default=4)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--device", choices=("cpu", "gpu"), default="cpu")
    args = parser.parse_args()
    if not math.isfinite(args.learning_rate) or args.learning_rate <= 0:
        parser.error("Learning rate must be finite and positive")
    if min(args.epochs, args.batch_size, args.threads, args.patience) < 1:
        parser.error("epochs, batch size, threads and patience must be positive")
    if args.run.exists():
        parser.error("Choose an unused --run directory to keep existing checkpoints safe")
    train(args)
