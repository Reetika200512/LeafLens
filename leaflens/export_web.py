"""Package only the public references and verified models for browser inference."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
from zipfile import ZipFile

import h5py
import numpy as np
import onnxruntime
from onnx import TensorProto, checker, helper, numpy_helper

from leaflens import api, crops, embeddings, field_kernel
from leaflens.audit import file_hash
from leaflens.report import build_report


def studio_model(checkpoint, size):
    """Convert the six CNN layers and dense classifier without a TensorFlow server."""
    with ZipFile(checkpoint) as archive:
        raw = archive.read("model.weights.h5")
    nodes, params = [], []
    def weight(name, x):
        params.append(numpy_helper.from_array(np.asarray(x, dtype=np.float32), name))
        return name

    def op(kind, inputs, output, **kw):
        nodes.append(helper.make_node(kind, inputs, [output], **kw))
        return output

    with h5py.File(BytesIO(raw), "r") as model:
        layers = model["layers"]
        x = op("Div", ["rgb", weight("scale", 255.)], "scaled")
        for i in range(6):
            suffix = f"_{i}" if i else ""
            kernel = layers[f"conv2d{suffix}/vars/0"][:].transpose(3, 2, 0, 1)
            step = 2 if not i else 1
            x = op("Conv", [x, weight(f"k{i}", kernel)], f"conv{i}", strides=[step, step],
                   auto_pad="SAME_UPPER")
            batch = layers[f"batch_normalization{suffix}/vars"]
            inputs = [weight(f"b{i}_{j}", batch[str(j)][:]) for j in range(4)]
            x = op("BatchNormalization", [x, *inputs], f"bn{i}", epsilon=.001)
            x = op("Relu", [x], f"relu{i}")
            if i in (0, 2, 4):
                x = op("MaxPool", [x], f"pool{i}", kernel_shape=[2, 2], strides=[2, 2])
        x = op("GlobalAveragePool", [x], "pooled")
        x = op("Flatten", [x], "features")
        x = op("Gemm", [x, weight("dense", layers["dense/vars/0"][:]),
                        weight("bias", layers["dense/vars/1"][:])], "logits")
        op("Softmax", [x], "probabilities", axis=1)
    graph = helper.make_graph(nodes, "leaflens_studio",
                              [helper.make_tensor_value_info("rgb", TensorProto.FLOAT, [1, 3, size, size])],
                              [helper.make_tensor_value_info("probabilities", TensorProto.FLOAT, [1, 10])],
                              params)
    model = helper.make_model(graph, opset_imports=[helper.make_opsetid("", 17)], ir_version=9)
    checker.check_model(model)
    return model.SerializeToString()


def pack(out):
    assets = out / "leaf"
    assets.mkdir(parents=True, exist_ok=False)
    sources = []
    def verified(path, expected):
        if file_hash(path) != expected:
            raise ValueError(f"Unexpected contents in {path.name}")
        return path.read_bytes()

    def asset(name, data):
        stem, ext = name.rsplit(".", 1)
        file = f"{stem}-{sha256(data).hexdigest()[:12]}.{ext}"
        (assets / file).write_bytes(data)
        return "/leaf/" + file

    guide = api.conditions()
    examples = json.loads(Path(api.__file__).with_name("examples.json").read_bytes()) | crops.REFERENCES
    images = {key: asset("ref.jpg", verified(api.HOME / "data" / row["file"], row["sha256"]))
              for key, row in examples.items()}
    reports = {entry["label"]: [build_report(entry["label"], False), build_report(entry["label"], True)]
               for entry in guide}
    samples = {}
    for name, folder in (("default", api.FIELD), ("studio", api.STUDIO)):
        meta = json.loads((folder / "sample.json").read_bytes())
        samples[name] = dict(label=meta["label"], url=asset("sample.jpg", verified(folder / "sample.jpg", meta["sha256"])))
        sources.append((folder / "SOURCE.txt").read_text(encoding="utf8"))
    data = field_kernel.RELEASE
    metrics = json.loads((data / "metrics.json").read_bytes())
    if metrics["version"] != field_kernel.VERSION:
        raise ValueError("Unsupported field release")
    base = field_kernel.BASE
    field_labels = json.loads(verified(base / "classes.json", metrics["classes_sha256"]))["labels"]
    if field_labels != metrics["validation"]["label_order"]:
        raise ValueError("Field label mismatch")
    head = verified(data / "kernel.npz", metrics["hashes"]["kernel.npz"])
    with np.load(BytesIO(head), allow_pickle=False) as arrays:
        weights = b"".join(arrays[key].astype("<f4").tobytes() for key in ("mean", "scale", "train", "weights"))
        field = dict(rows=len(arrays["train"]), gamma=float(arrays["gamma"]), temperature=float(arrays["temperature"]),
                     labels=field_labels, version=field_kernel.VERSION, size=metrics["size"],
                     threshold=metrics["validation"]["selective"]["threshold"], kernel=asset("field.bin", weights),
                     url=asset("encoder.onnx", verified(base / "encoder.onnx", embeddings.DIGEST)))
    release = json.loads((api.STUDIO / "release.json").read_bytes())
    studio_labels = json.loads(verified(api.STUDIO / "classes.json", release["hashes"]["classes.json"]))["labels"]
    checkpoint = api.STUDIO / "best.keras"
    if file_hash(checkpoint) != release["hashes"]["best.keras"]:
        raise ValueError("Studio checkpoint changed")
    studio = dict(labels=studio_labels, size=release["size"], version=release["version"], threshold=release["threshold"],
                  url=asset("studio.onnx", studio_model(checkpoint, release["size"])))
    model = asset("crops.onnx", verified(crops.WEIGHTS, crops.DIGEST))
    manifest = dict(catalog=dict(available=True, tomato=guide, labels=crops.LABELS, images=list(crops.REFERENCES)),
                    reports=reports, photos=images, samples=samples, field=field, studio=studio,
                    general=dict(url=model, version=crops.VERSION))
    (assets / "catalog.json").write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    sources += ["PlantVillage labels and photographs by Hughes and Salathé, CC BY-SA 3.0, "
                "https://github.com/spMohanty/PlantVillage-Dataset", "MobileNetV2 by linkanjarad, ONNX Community "
                "conversion https://huggingface.co/onnx-community/mobilenet_v2_1.0_224-plant-disease-identification-ONNX",
                "ONNX Runtime Web https://github.com/microsoft/onnxruntime"]
    sources.append(Path(onnxruntime.__file__).with_name("LICENSE").read_text(encoding="utf8"))
    (out / "notices.txt").write_text("\n\n".join(sources), encoding="utf8")
    print(f"Exported {len(images)} photos and three models to {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    pack(parser.parse_args().destination)
