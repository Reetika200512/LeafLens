"""Exercise real inference if the student has built a local release."""

from base64 import b64decode
from io import BytesIO
import json
from pathlib import Path
import shutil
import sqlite3

from httpx import ASGITransport, AsyncClient
from PIL import Image
import pytest

from leaflens import api


pytestmark = pytest.mark.skipif(
    not (api.RELEASE / "release.json").exists(), reason="No local trained release"
)


@pytest.fixture
def anyio_backend():
    return "asyncio"


def test_broken_class_map_is_rejected(tmp_path: Path):
    pytest.importorskip("numpy")
    from leaflens.inference import load_release

    for name in ("release.json", "best.keras"):
        shutil.copyfile(api.RELEASE / name, tmp_path / name)
    (tmp_path / "classes.json").write_bytes(b"{}")
    with pytest.raises(ValueError, match="Changed release file classes.json"):
        load_release(tmp_path)


@pytest.mark.anyio
async def test_real_release(monkeypatch, tmp_path: Path):
    pytest.importorskip("tensorflow")
    monkeypatch.setattr(api, "FEEDBACK", tmp_path / "aggregate.db")
    async with api.app.router.lifespan_context(api.app), AsyncClient(
        transport=ASGITransport(app=api.app), base_url="http://test"
    ) as client:
        health = (await client.get("/health")).json()
        assert health["model_ready"]
        classifier = api.app.state.predictor
        classes = (await client.get("/classes")).json()
        labels = json.loads((api.RELEASE / "classes.json").read_bytes())["labels"]
        assert [c["label"] for c in classes["classes"]] == labels
        assert all(c["url"].startswith("https://") for c in classes["classes"])
        sample = await client.get("/sample")
        assert sample.status_code == 200 and sample.headers["x-sample-label"] in labels
        files = {"file": ("sample.jpg", sample.content, "image/jpeg")}
        plain = (await client.post("/predict", files=files)).json()
        assert "heatmap" not in plain
        reply = await client.post("/predict?explain=true", files=files)
        assert reply.status_code == 200
        body = reply.json()
        heatmap = body.pop("heatmap")
        assert body == plain
        assert body["model_version"] == health["model_version"]
        assert api.app.state.predictor is classifier
        candidates = body["candidates"]
        assert len(set(c["label"] for c in candidates)) == 3
        assert all(c["label"] in labels for c in candidates)
        scores = [c["score"] for c in candidates]
        assert 1 >= scores[0] >= scores[1] >= scores[2] >= 0
        assert body["uncertain"] == (scores[0] < classes["threshold"])
        assert body["report"]["nutrition"]["status"] == "unassessed"
        assert all(c["cause"] and c["manage"] and c["prevent"] for c in candidates)
        if health["field"]:
            assert "Tomato___Magnesium_deficiency" in labels
            assert "Tomato___Leaf_miner" in labels
        if health["studio"]:
            old_sample = await client.get("/sample?mode=studio")
            old_result = await client.post("/predict?mode=studio&explain=true",
                                           files={"file": ("studio.jpg", old_sample.content, "image/jpeg")})
            assert old_result.status_code == 200
            assert old_result.json()["model_version"] == "tomato-cnn-v2"
            assert old_result.json()["heatmap"].startswith("data:image/png;base64,")
        blank = BytesIO()
        Image.new("RGB", (256, 256), "white").save(blank, format="PNG")
        rejected = await client.post("/predict", files={"file": ("blank.png", blank.getvalue(), "image/png")})
        assert rejected.status_code == 422
        assert rejected.json()["detail"]["code"] == "poor_photo"
        if health["model_version"] == "tomato-cnn-v2":
            assert body["report"]["kind"] == "bacterial"
            assert body["report"]["inspection"] == candidates[0]["note"]
        with Image.open(BytesIO(sample.content)) as image:
            direct = classifier.predict(image)
        assert [c["score"] for c in direct["candidates"]] == scores
        if classifier.model.name == "leaflens_cnn":
            assert heatmap.startswith("data:image/png;base64,")
            with Image.open(BytesIO(b64decode(heatmap.split(",")[1]))) as mask:
                assert mask.mode == "RGBA"
                low, high = mask.getchannel("A").getextrema()
                assert high > low
        # Exercise abstention with the actual scores and a stricter test-only policy.
        with monkeypatch.context() as patch:
            patch.setattr(classifier, "threshold", 1.01)
            abstained = (await client.post("/predict", files=files)).json()
            assert abstained["uncertain"]
            assert abstained["report"]["kind"] == "uncertain"
            assert abstained["report"]["action"] != body["report"]["action"] or body["uncertain"]
        assert not list(tmp_path.iterdir())
        vote = dict(label=candidates[0]["label"], model_version=body["model_version"], helpful=True)
        assert (await client.post("/feedback", json={**vote, "photo": "x"})).status_code == 422
        assert (await client.post("/feedback", json={**vote, "label": "unknown"})).status_code == 409
        for _ in range(2):
            assert (await client.post("/feedback", json=vote)).json() == {"recorded": True}
        db = sqlite3.connect(api.FEEDBACK)
        try:
            assert db.execute("SELECT * FROM votes").fetchall() == [
                (body["model_version"], candidates[0]["label"], 1, 2)]
        finally:
            db.close()
    assert api.app.state.predictor is None
