"""Train a MobileNetV2 classifier with a frozen ImageNet feature extractor."""

import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import platform
import shutil
import time
import urllib.request

import numpy as np

from leaflens.audit import DEFAULT_OUTPUT, HOME, file_hash, save_json, sha256
from leaflens.train import augment, load_data, write_source

WEIGHTS = "mobilenet_v2_weights_tf_dim_ordering_tf_kernels_1.0_128_no_top.h5"
WEIGHTS_URL = "https://storage.googleapis.com/tensorflow/keras-applications/mobilenet_v2/" + WEIGHTS
WEIGHTS_DIGEST = "31150c34687a0e3f78a2bd0a8009ac321b966d10f3b184be4ff34c752f9dbe7f"


def weights_path() -> Path:
    path = HOME / "weights" / WEIGHTS
    if not path.exists():
        with urllib.request.urlopen(WEIGHTS_URL, timeout=60) as response:
            raw = response.read(9_406_465)
        if sha256(raw) != WEIGHTS_DIGEST:
            raise ValueError("Unexpected MobileNetV2 weights")
        path.parent.mkdir(exist_ok=True, parents=True)
        with path.open("xb") as f:
            f.write(raw)
    if file_hash(path) != WEIGHTS_DIGEST:
        raise ValueError("Local weights differ from the pinned artifact")
    return path


def build_extractor(keras, size, field=False):
    # Keep the field images at their native cache resolution for small lesions.
    inputs = keras.Input((size, size, 3), dtype="uint8", name="rgb")
    side = size if field else 128
    resized = inputs if field else keras.layers.Resizing(side, side, interpolation="bilinear")(inputs)
    scaled = keras.layers.Rescaling(1 / 127.5, offset=-1)(resized)
    backbone = keras.applications.MobileNetV2(
        input_tensor=scaled, input_shape=(side, side, 3), alpha=1.0,
        include_top=False, weights=str(weights_path()))
    backbone.trainable = False
    pooled = keras.layers.GlobalAveragePooling2D(name="features")(backbone.output)
    if field:
        # Retain texture information from earlier layers along with the final embedding.
        textures = [keras.layers.GlobalAveragePooling2D()(backbone.get_layer(name).output)
                    for name in ("block_6_expand_relu", "block_12_expand_relu", "block_16_expand_relu")]
        pooled = keras.layers.Concatenate(name="combined")([*textures, pooled])
    return keras.Model(inputs, pooled, name="extractor")


def extract(encoder, pixels, ids, batch, rng=None):
    data = np.empty((len(ids), encoder.output_shape[-1]), dtype=np.float32)
    for start in range(0, len(ids), batch):
        images = pixels[ids[start:start + batch]]
        if rng is not None:
            images = augment(images, rng)
        data[start:start + len(images)] = encoder.predict_on_batch(images)
        if start % (batch * 60) == 0:
            print(f"Extracted {start + len(images)} / {len(ids)}", flush=True)
    return data


def train(args):
    summary, labels, pixels, rows = load_data(args.prepared)
    import tensorflow as tf
    from tensorflow import keras

    if args.device == "cpu":
        tf.config.set_visible_devices([], "GPU")
    elif not tf.config.list_physical_devices("GPU"):
        raise RuntimeError("No GPU detected")
    tf.config.threading.set_intra_op_parallelism_threads(args.threads)
    tf.config.threading.set_inter_op_parallelism_threads(1)
    keras.utils.set_random_seed(args.seed)
    tf.config.experimental.enable_op_determinism()
    rng = np.random.default_rng(args.seed)
    field = summary.get("dataset") == "field-v1"
    encoder = build_extractor(keras, summary["size"], field)
    run = args.run
    run.mkdir(exist_ok=False, parents=True)
    shutil.copyfile(args.prepared / "classes.json", run / "classes.json")
    shutil.copyfile(args.prepared / "summary.json", run / "data_summary.json")
    if field:
        (run / "SOURCE.txt").write_text(
            "Tomato Leaf Disease Classification Dataset, v2. Nure Alam Siddiki Rachin and "
            "Nasim Mahmud Likhon (2025). https://doi.org/10.17632/jttrv2w27r.2\n"
            "PlantDoc, Singh et al. (2020). https://doi.org/10.1145/3371158.3371196\n"
            "CC BY 4.0 https://creativecommons.org/licenses/by/4.0/\n"
            "Renamed, filtered, resized, augmented for local training.\n"
            "Frozen MobileNetV2 ImageNet features. " + WEIGHTS_URL + "\n", encoding="utf-8")
    else:
        write_source(run, summary, WEIGHTS_URL)
    start = time.monotonic()
    train_ids, val_ids = [
        np.array([int(row["row"]) for row in rows if row["split"] == split])
        for split in ("train", "validation")
    ]
    y_train, y_val = [
        np.array([labels.index(rows[i]["label"]) for i in ids], dtype=np.int32)
        for ids in (train_ids, val_ids)
    ]
    print("Frozen MobileNetV2. Extracting training features...", flush=True)
    original = extract(encoder, pixels, train_ids, args.batch_size)
    print("Augmented training view...", flush=True)
    extra = extract(encoder, pixels, train_ids, args.batch_size, rng)
    print("Unaugmented validation view...", flush=True)
    validation = extract(encoder, pixels, val_ids, args.batch_size)
    # Retain both views in memory. Only the small classification head changes.
    def batches():
        for_batch = rng.permutation(2 * len(train_ids))
        for pos in range(0, len(for_batch), args.batch_size):
            idx = for_batch[pos:pos + args.batch_size]
            source = idx % len(train_ids)
            yield np.where((idx < len(train_ids))[:, None], original[source], extra[source]), y_train[source]

    ds = tf.data.Dataset.from_generator(batches, output_signature=(
        tf.TensorSpec((None, original.shape[1]), tf.float32), tf.TensorSpec((None,), tf.int32)))
    steps = (2 * len(train_ids) + args.batch_size - 1) // args.batch_size
    ds = ds.apply(tf.data.experimental.assert_cardinality(steps))
    val = tf.data.Dataset.from_tensor_slices((validation, y_val)).batch(args.batch_size)
    options = tf.data.Options()
    options.threading.private_threadpool_size = 1
    head = keras.Sequential([
        keras.Input((original.shape[1],)),
        keras.layers.BatchNormalization(),
        keras.layers.Dropout(0.20),
        keras.layers.Dense(256, activation="relu"),
        keras.layers.Dropout(0.35),
        keras.layers.Dense(len(labels), activation="softmax"),
    ], name="tomato_head")
    counts = np.bincount(y_train)
    weights = 1 / np.sqrt(counts)
    weights /= np.average(weights, weights=counts)
    rate = keras.optimizers.schedules.CosineDecay(0.001, steps * args.epochs, alpha=0.05)
    head.compile(keras.optimizers.Adam(rate), loss="sparse_categorical_crossentropy", metrics=["accuracy"])
    history = head.fit(ds.with_options(options), validation_data=val.with_options(options),
                       class_weight=dict(enumerate(weights.tolist())), epochs=args.epochs, verbose=2,
                       callbacks=[
                           keras.callbacks.TerminateOnNaN(),
                           keras.callbacks.CSVLogger(str(run / "history.csv")),
                           keras.callbacks.ModelCheckpoint(str(run / "head.keras"), monitor="val_loss",
                                                           save_best_only=True, mode="min"),
                           keras.callbacks.EarlyStopping(monitor="val_loss", patience=args.patience,
                                                         restore_best_weights=True, mode="min"),
                       ]).history
    if not np.isfinite(history["val_loss"]).all():
        raise ValueError("Non-finite validation loss")
    best = int(np.argmin(history["val_loss"]))
    model = keras.Model(encoder.input, head(encoder.output),
                        name="leaflens_field" if field else "leaflens_mobilenetv2")
    model.save(run / "best.keras")
    config = {
        "version": run.name, "architecture": model.name, "size": summary["size"],
        "parameters": model.count_params(), "trainable": int(sum(np.prod(w.shape) for w in head.trainable_weights)),
        "device": args.device, "threads": args.threads, "seed": args.seed, "epochs": args.epochs,
        "patience": args.patience, "batch_size": args.batch_size, "class_weights": weights.tolist(),
        "keras": keras.__version__, "tensorflow": tf.__version__, "python": platform.python_version(),
        "numpy": np.__version__, "created_utc": datetime.now(timezone.utc).isoformat(),
        "input": (f"EXIF transpose, RGB, {summary['size']} px Pillow bilinear. "
                  + ("Embedded [-1,1] scaling." if field else "Embedded 128 px resize and [-1,1] scaling.")),
        "augmentation": "Original + one seeded transform per training image only",
        "weights_url": WEIGHTS_URL, "weights_sha256": WEIGHTS_DIGEST,
        "classes_sha256": summary["classes_sha256"], "manifest_sha256": summary["manifest_sha256"],
    }
    save_json(run / "config.json", config)
    restored = keras.models.load_model(run / "best.keras", compile=False, safe_mode=True)
    scores = extract(restored, pixels, val_ids, args.batch_size)
    np.testing.assert_allclose(scores.sum(axis=1), 1, atol=1e-5)
    accuracy = float(np.mean(scores.argmax(axis=1) == y_val))
    np.testing.assert_allclose(accuracy, history["val_accuracy"][best], atol=1e-5)
    result = {
        "checkpoint_sha256": file_hash(run / "best.keras"), "epochs_completed": len(history["loss"]),
        "best_epoch": best + 1, "validation_accuracy": accuracy, "validation_count": len(y_val),
        "validation_loss": history["val_loss"][best], "elapsed_seconds": round(time.monotonic() - start, 1),
    }
    save_json(run / "verification.json", result)
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prepared", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--run", type=Path, default=HOME / "runs" / "tomato-mobile-v1")
    parser.add_argument("--device", choices=("cpu", "gpu"), default="cpu")
    parser.add_argument("--threads", type=int, default=2)
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--patience", type=int, default=4)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--batch-size", type=int, default=32)
    args = parser.parse_args()
    if min(args.threads, args.epochs, args.patience, args.batch_size) < 1 or args.run.exists():
        parser.error("Use positive counts and a new run directory")
    train(args)
