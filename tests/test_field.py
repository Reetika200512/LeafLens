"""Safety and consistency checks for the new tomato screens."""
import pytest
from PIL import Image

from leaflens.api import conditions, example
from fastapi import HTTPException
from leaflens.report import build_report
from leaflens.uploads import PoorPhoto


def test_guide_covers_all_model_labels():
    items = conditions()
    assert len({item["label"] for item in items}) == 12
    for item in items:
        assert all(item[k] for k in ("cause", "manage", "prevent", "note", "source"))
        assert item["url"].startswith("https://")
        if item.get("example"):
            assert example(item["label"]).body.startswith(b"\xff\xd8")
        assert build_report(item["label"], True)["kind"] == "uncertain"
    with pytest.raises(HTTPException) as err:
        example("unlisted")
    assert err.value.status_code == 404
    for suffix, kind in [("Leaf_miner", "pest"), ("Magnesium_deficiency", "nutrition")]:
        report = build_report("Tomato___" + suffix, False)
        assert report["kind"] == kind
        assert report["nutrition"]["status"] == "unassessed"
        assert "infection is possible" not in report["infection"]


@pytest.mark.parametrize("side,colour", [(10, "green"), (100, "black"), (100, "white"), (96, "lime")])
def test_reject_featureless_photos(side, colour):
    np = pytest.importorskip("numpy")
    from leaflens.inference import check_photo
    image = Image.new("RGB", (side, side), colour)
    with pytest.raises(PoorPhoto):
        check_photo(image, np.asarray(image))


def test_reserved_neighbours_are_never_used_for_fit():
    pytest.importorskip("numpy")
    from leaflens.prepare_field import assign
    rows = [dict(dhash=h, pixel_hash=str(i), source="example", label="a", reserved=i == 0)
            for i, h in enumerate(("0", "1f", "3ff", "ffffffffffffffff"))]
    assign(rows)
    assert [row["split"] for row in rows] == ["test", "excluded", "excluded", "train"]
