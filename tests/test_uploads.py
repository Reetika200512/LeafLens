"""Validate uploads and failure modes without a TensorFlow installation."""

from io import BytesIO

from httpx import ASGITransport, AsyncClient
from PIL import Image
import pytest

from leaflens import uploads
from leaflens.api import app


def png():
    data = BytesIO()
    Image.new("RGB", (7, 5), "green").save(data, format="PNG")
    return data.getvalue()


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def client(monkeypatch):
    # A sentinel with no predict method. It can never produce a prediction.
    monkeypatch.setattr(app.state, "predictor", object())
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        yield http


@pytest.mark.anyio
@pytest.mark.parametrize("files, status, code", [
    (None, 415, "multipart_required"),
    ({"other": ("x.jpg", b"x", "image/jpeg")}, 400, "invalid_upload"),
    ({"file": ("x.jpg", b"", "image/jpeg")}, 400, "empty_photo"),
    ({"file": ("x.jpg", b"broken", "image/jpeg")}, 422, "invalid_image"),
    ({"file": ("x.jpg", png(), "image/jpeg")}, 415, "format_mismatch"),
    ({"file": ("x.txt", b"text", "text/plain")}, 415, "unsupported_type"),
    ([("file", ("a.png", png())), ("file", ("b.png", png()))], 400, "invalid_upload"),
    ({"file": ("x.png", png(), "image/png")}, 503, "inference_unavailable"),
])
async def test_reject_or_fail_closed(client, files, status, code):
    response = await client.post("/predict", files=files)
    assert response.status_code == status
    assert response.json()["detail"]["code"] == code
    assert "candidates" not in response.json()


@pytest.mark.anyio
@pytest.mark.parametrize("limit,code", [
    ("MAX_PIXELS", "too_many_pixels"), ("MAX_BYTES", "too_large"), ("MAX_BODY", "too_large")
])
async def test_limits(client, monkeypatch, limit, code):
    monkeypatch.setattr(uploads, limit, 30)
    response = await client.post("/predict", files={"file": ("x.png", png(), "image/png")})
    assert response.status_code == 413
    assert response.json()["detail"]["code"] == code


@pytest.mark.anyio
async def test_incomplete_and_chunked(client, monkeypatch):
    headers = {"content-type": "multipart/form-data; boundary=boundary"}
    part = b'--boundary\r\nContent-Disposition: form-data; name="file"; filename="img.jpg"\r\n\r\n'
    incomplete = await client.post("/predict", headers=headers, content=part + b"test")
    assert incomplete.status_code == 400

    async def chunks():
        yield part
        yield b"x" * 100

    monkeypatch.setattr(uploads, "MAX_BODY", len(part) + 10)
    response = await client.post("/predict", headers=headers, content=chunks())
    assert response.status_code == 413
    assert "content-length" not in response.request.headers
