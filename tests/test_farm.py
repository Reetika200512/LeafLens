"""Local farm tools. Keep tests offline and isolate all discussion data."""
import json

import pytest
from httpx import ASGITransport, AsyncClient

from leaflens import api, crops, farm


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client():
    async with AsyncClient(transport=ASGITransport(app=api.app), base_url="http://test") as http:
        yield http


def forecast_data():
    dates = [f"2026-02-0{i}" for i in range(1, 8)]
    return {"daily": {"time": dates, "temperature_2m_min": [10, 10, 9, 11, 10, 10, 10],
                      "temperature_2m_max": [21] * 7, "precipitation_sum": [1] * 7,
                      "et0_fao_evapotranspiration": [2.5] * 7},
            "hourly": {"time": [f"{day}T{h:02}:00" for day in dates for h in range(24)],
                       "relative_humidity_2m": ([90] * 6 + [89] * 18) * 7}}


@pytest.mark.anyio
async def test_weather_boundaries(monkeypatch, client):
    data = forecast_data()
    data["hourly"]["relative_humidity_2m"][24 * 4] = 89
    monkeypatch.setattr(farm, "meteo", lambda url, **params: data)
    location = {"latitude": 17.384, "longitude": 78.456}
    response = await client.post("/forecast", json=location)
    assert response.status_code == 200
    assert [d["hutton"] for d in response.json()] == [False, True, False, False, False, False, True]
    assert response.json()[4]["humid_hours"] == 5
    data["daily"]["precipitation_sum"][1] = None
    assert (await client.post("/forecast", json=location)).status_code == 502
    assert (await client.post("/forecast", json={**location, "latitude": 91})).status_code == 422


@pytest.mark.anyio
async def test_places(monkeypatch, client):
    def lookup(url, **params):
        assert params["name"] == "Pune"
        return {"results": [{"name": "Pune", "admin2": "Pune", "admin1": "Maharashtra",
                             "country": "India", "latitude": 18.52, "longitude": 73.86}]}
    monkeypatch.setattr(farm, "meteo", lookup)
    response = await client.post("/places", json={"name": "Pune"})
    assert response.json()[0]["name"] == "Pune, Maharashtra, India"


@pytest.mark.anyio
async def test_discussion_and_replies(client, tmp_path, monkeypatch):
    monkeypatch.setattr(farm, "BOARD", tmp_path / "test.sqlite3")
    post = {"author": "Grower", "text": "What should I check?"}
    assert (await client.get("/community")).json() == []
    assert (await client.post("/community", json={**post, "text": "   "})).status_code == 422
    assert (await client.post("/community", json={**post, "parent": 1})).status_code == 404
    assert (await client.post("/community", json=post)).status_code == 201
    assert (await client.post("/community", json={**post, "parent": 1})).status_code == 201
    assert (await client.post("/community", json={**post, "parent": 2})).status_code == 404
    assert [p["parent"] for p in (await client.get("/community")).json()] == [1, None]


def test_class_order_and_examples():
    assert len(set(crops.LABELS)) == 38
    assert len(set(label.split("___")[0] for label in crops.LABELS)) == 14
    assert set(crops.LABELS[:28]) == set(crops.REFERENCES)
    assert set(crops.LABELS[28:]) <= {record["label"] for record in api.conditions()}
    for label, entry in crops.REFERENCES.items():
        if (crops.HOME / "data" / entry["file"]).exists():
            assert api.example(label).body.startswith(b"\xff\xd8")


@pytest.mark.anyio
async def test_missing_crop_release(client, monkeypatch):
    monkeypatch.setattr(api.app.state, "crops", None)
    assert not (await client.get("/catalog")).json()["available"]
    assert (await client.post("/identify")).status_code == 503


@pytest.mark.anyio
@pytest.mark.skipif(not crops.WEIGHTS.exists(), reason="Local multi-crop release not installed")
async def test_real_classifier(client, monkeypatch):
    pytest.importorskip("onnxruntime")
    monkeypatch.setattr(api.app.state, "crops", crops.load())
    assert (await client.get("/catalog")).json()["available"]
    for i in (0, 8, 11, 20):
        label = crops.LABELS[i]
        raw = api.example(label).body
        result = await client.post("/identify", files={"file": ("leaf.jpg", raw, "image/jpeg")})
        assert result.status_code == 200
        analysis = result.json()
        assert analysis["suggestion"] == label.split("___")[0]
        assert analysis["candidates"][0]["label"] == label
        assert len(analysis["candidates"]) == 38
        assert sum(analysis["crops"].values()) == pytest.approx(1)
        assert "image" not in json.dumps(analysis)
    bad = await client.post("/identify", files={"file": ("bad.jpg", b"not a photo", "image/jpeg")})
    assert 400 <= bad.status_code < 500
