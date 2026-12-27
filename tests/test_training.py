"""Exercise the offline pipeline without private data or training a network."""

import copy
import io

import pytest

np = pytest.importorskip("numpy")
from PIL import Image, UnidentifiedImageError

from leaflens.audit import file_hash, inspect_image, save_json, source_digest
from leaflens.prepare import group_rows, leaf_key, split_rows, validate
from leaflens.train import augment, checked_checkpoint, make_dataset
from leaflens.verify import summarize


def test_audit_handles_content_and_corruption():
    stream = io.BytesIO()
    Image.new("L", (17, 20), 63).save(stream, format="PNG")
    info, pixels = inspect_image(stream.getvalue(), 32)
    assert info["width"] == 17 and info["height"] == 20
    assert pixels.shape == (32, 32, 3) and pixels.dtype == np.uint8
    assert np.all(pixels == 63)
    with pytest.raises(UnidentifiedImageError):
        inspect_image(b"unreadable", 32)


def test_digest_independent_of_windows_sort_order():
    rows = [{"path": "Z", "sha256": "00"}, {"path": "a", "sha256": "ab"}]
    assert source_digest(rows) == source_digest(rows[::-1])


def test_leaf_id_is_scoped_and_all_views_stay_together():
    table = {"rs_hl 0001": ["Other:::9", "Tomato___healthy:::1"]}
    assert leaf_key("Tomato___healthy/uuid___RS_HL 0001.JPG", table) == (
        "Tomato___healthy:::1", "published")
    a = leaf_key("A/uuid___GHLB_PS Leaf 3.2 Day 3.JPG", {})
    b = leaf_key("A/uuid___GHLB Leaf 3 Day 5.JPG", {})
    assert a == b
    assert leaf_key("A/uuid___PSU_CG 2080.JPG", {})[1] == "guard"
    assert leaf_key("A/uuid___PSU_CG 2085.JPG", {})[1] == "sequence"
    assert leaf_key("A/uuid___unlisted.JPG", {}) == ("", "unknown")


def test_duplicate_links_merge_physical_groups_transitively():
    rows = [
        {"path": f"A/{i}___GH_HL Leaf {leaf}.JPG", "label": "A",
         "pixel_hash": digest, "dhash": fingerprint}
        for i, (leaf, digest, fingerprint) in enumerate([
            (1, "x", "0"), (2, "x", "0"), (2, "y", "ffffffffffffffff"),
            (3, "z", "fffffffffffffffe"),
        ])
    ]
    pairs = group_rows(rows, {}, np.zeros((4, 4, 4, 3), np.uint8))
    assert len(pairs) == 1
    assert rows[1]["reason"] == "duplicate_pixels"
    assert len({r["group"] for r in rows}) == 1


def test_conflicting_identical_images_excluded():
    rows = [{"path": f"{label}/uuid___GH_HL Leaf 5.JPG", "label": label,
             "pixel_hash": "same", "dhash": "0"} for label in ["A", "B"]]
    group_rows(rows, {}, np.zeros((2, 2, 2, 3), np.uint8))
    assert all(r["reason"] == "conflicting_labels" for r in rows)


def test_split_is_repeatable_and_rejects_group_leakage():
    rows = [
        {"label": str(i // 40), "group": i // 2, "leaf_key": str(i // 2),
         "row": i, "path": str(i), "sha256": str(i), "pixel_hash": str(i)}
        for i in range(80)
    ]
    again = copy.deepcopy(rows)
    labels = split_rows(rows, seed=42)
    split_rows(again, seed=42)
    assert rows == again
    assert labels == ["0", "1"]
    validate(rows, labels)
    rows[0]["split"] = "test" if rows[1]["split"] != "test" else "train"
    with pytest.raises(ValueError, match="leakage"):
        validate(rows, labels)


def test_train_augmentation_is_seeded_and_does_not_mutate_cache():
    pixels = np.arange(24 * 4 * 4 * 3).reshape(24, 4, 4, 3)
    before = pixels.copy()
    x = augment(pixels, np.random.default_rng(42))
    np.testing.assert_array_equal(x, augment(pixels, np.random.default_rng(42)))
    np.testing.assert_array_equal(before, pixels)
    assert not np.array_equal(x, pixels)


def test_training_pipeline_refuses_test_data():
    with pytest.raises(ValueError, match="test split"):
        make_dataset(None, None, [], [], "test", 64, 42)


def test_checkpoint_rejects_modified_weights_and_labels(tmp_path):
    model = tmp_path / "best.keras"
    model.write_bytes(b"fixture")
    classes = tmp_path / "classes.json"
    save_json(classes, {"labels": ["A", "B"]})
    summary = {"manifest_sha256": "split-id", "size": 64, "classes_sha256": file_hash(classes)}
    save_json(tmp_path / "config.json", summary)
    save_json(tmp_path / "verification.json", {"checkpoint_sha256": file_hash(model)})
    checked_checkpoint(tmp_path, summary)
    with pytest.raises(ValueError, match="mismatch"):
        checked_checkpoint(tmp_path, {**summary, "manifest_sha256": "different"})
    save_json(classes, {"labels": ["B", "A"]})
    with pytest.raises(ValueError, match="mismatch"):
        checked_checkpoint(tmp_path, summary)
    model.write_bytes(b"changed")
    with pytest.raises(ValueError, match="Checkpoint has changed"):
        checked_checkpoint(tmp_path, summary)


def test_validation_metrics_use_true_classes_as_rows():
    scores = np.array([[0.9, 0.1], [0.4, 0.6], [0.3, 0.7]])
    report = summarize(["A", "B"], np.array([0, 0, 1]), scores)
    assert report["confusion_matrix_true_by_predicted"] == [[1, 1], [0, 1]]
    assert report["accuracy"] == pytest.approx(2 / 3)
    assert report["per_class"]["A"]["recall"] == 0.5
    assert report["per_class"]["B"]["precision"] == 0.5
    assert report["macro_f1"] == pytest.approx(2 / 3)


@pytest.mark.parametrize("scores", [[[0.1, 0.2]], [[1.2, -0.2]], [[np.nan, 0]]])
def test_invalid_model_scores_are_rejected(scores):
    with pytest.raises(ValueError):
        summarize(["A", "B"], np.array([0]), np.array(scores))
