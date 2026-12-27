"""Load one verified local release per process and rank actual model outputs."""

from dataclasses import dataclass
from functools import cached_property
import json
from pathlib import Path

import numpy as np

from leaflens.audit import file_hash
from leaflens.images import rgb_pixels
from leaflens.uploads import PoorPhoto


def check_photo(image, pixels):
    """Reject obvious capture failures. This is not crop or species recognition."""
    if min(image.size) < 64:
        raise PoorPhoto("Choose a larger photo with both sides at least 64 pixels.")
    r, g, b = pixels.astype(np.float32).transpose(2, 0, 1)
    gray = 0.299 * r + 0.587 * g + 0.114 * b
    if gray.std() < 9 or gray.mean() < 18 or gray.mean() > 246:
        raise PoorPhoto("Too little contrast. Try again in even daylight with the leaf in focus.")
    if ((g > b + 7) & (g > 0.8 * r) & (g > 25)).mean() < 0.025:
        raise PoorPhoto("Too little green or yellow foliage is visible. Fill the frame with a leaf in daylight.")


@dataclass
class Predictor:
    model: object
    labels: list[str]
    version: str
    size: int
    threshold: float
    manifest: str

    @cached_property
    def explainer(self):
        from leaflens.explain import GradCAM, Occlusion
        if self.model.name == "leaflens_dino":
            return Occlusion(self.model)
        return GradCAM(self.model) if self.model.name in ("leaflens_cnn", "leaflens_field") else None

    def predict(self, image, explain=False):
        pixels = rgb_pixels(image, self.size)
        check_photo(image, pixels)
        pixels = pixels[None, ...]
        scores = np.asarray(self.model.predict_on_batch(pixels))
        if (scores.shape != (1, len(self.labels)) or not np.isfinite(scores).all()
                or np.any(scores < 0) or np.any(scores > 1) or not np.isclose(scores.sum(), 1.0)):
            raise ValueError("Invalid output")
        indices = np.argsort(-scores[0], kind="stable")[:3]
        ranked = [{"label": self.labels[i], "score": float(scores[0, i])} for i in indices]
        result = {
            "model_version": self.version, "candidates": ranked,
            "uncertain": ranked[0]["score"] < self.threshold,
            "threshold": self.threshold,
        }
        if self.version == "tomato-kernel-v2":
            # The healthy-vs-stressed screen is distinct from naming a disease.
            healthy = float(scores[0, self.labels.index("Tomato___healthy")])
            result["health_screen"] = (
                "healthy_like" if healthy >= .90 else "possible_stress" if healthy <= .10 else "review"
            )
        if explain:
            result["heatmap"] = None
            try:
                if self.explainer:
                    result["heatmap"] = self.explainer.overlay(pixels, indices[0], image)
            except Exception:
                # A failed optional visualization must not mask a valid ranking.
                import logging
                logging.getLogger(__name__).warning("Heatmap unavailable")
        return result


def load_classifier(path, config, labels):
    import tensorflow as tf
    model = tf.keras.models.load_model(path / "best.keras", compile=False, safe_mode=True)
    if model.output_shape != (None, len(labels)) or model.name != config["architecture"]:
        raise ValueError("Invalid model contract")
    if model.name == "leaflens_dino":
        from leaflens.embeddings import DIGEST, ImageClassifier
        if (model.input_shape != (None, 1152) or model.inputs[0].dtype != "float32"
                or config["encoder_sha256"] != DIGEST):
            raise ValueError("Invalid field head")
        return ImageClassifier(path, model)
    if (model.input_shape != (None, config["size"], config["size"], 3)
            or model.inputs[0].dtype != "uint8"):
        raise ValueError("Invalid model contract")
    return model


def load_release(path: Path) -> Predictor:
    def read(name):
        return json.loads((path / name).read_bytes())

    release = read("release.json")
    for filename in ("best.keras", "classes.json", "config.json", "verification.json",
                     "selection.json", "data_summary.json"):
        if file_hash(path / filename) != release["hashes"][filename]:
            raise ValueError(f"Changed release file {filename}")
    classes = read("classes.json")
    labels = classes["labels"]
    config, summary = read("config.json"), read("data_summary.json")
    decision, verification = read("selection.json"), read("verification.json")
    version = release["version"]
    validation = decision["validation"][version]
    threshold = float(release["threshold"])
    if (len(labels) < 3 or labels != sorted(set(labels))
            or classes["indices"] != {s: i for i, s in enumerate(labels)}
            or validation["label_order"] != labels
            or config["version"] != version or decision["selected"] != version
            or not 0.0 <= threshold <= 1.01 or threshold != validation["selective"]["threshold"]
            or config["size"] != summary["size"] or release["size"] != config["size"]
            or not (config["manifest_sha256"] == summary["manifest_sha256"] == decision["manifest_sha256"])
            or not (config["classes_sha256"] == summary["classes_sha256"] == release["hashes"]["classes.json"])
            or verification["checkpoint_sha256"] != release["hashes"]["best.keras"]
            or verification["validation_count"] != validation["count"]
            or not np.isclose(verification["validation_accuracy"], validation["accuracy"])):
        raise ValueError("Inconsistent release metadata")

    model = load_classifier(path, config, labels)
    return Predictor(model, labels, version, config["size"], threshold, config["manifest_sha256"])
