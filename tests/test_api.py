"""The app must fail safely until there is a verified classifier."""

from collections.abc import AsyncIterator

import pytest
from httpx import ASGITransport, AsyncClient

from leaflens import __version__
from leaflens.api import app

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def client() -> AsyncIterator[AsyncClient]:
    # Send requests directly into the application without opening a network port.
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as http:
        yield http


async def test_health_distinguishes_server_from_model(client: AsyncClient) -> None:
    response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "app_version": __version__,
        "model_ready": False,
        "model_version": None,
    }


async def test_classes_does_not_invent_labels(client: AsyncClient) -> None:
    response = await client.get("/classes")
    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "model_not_ready"
    assert "classes" not in response.json()


@pytest.mark.parametrize("with_file", [True, False])
async def test_unavailable_model_returns_no_predictions(client: AsyncClient, with_file: bool) -> None:
    files = {"file": ("leaf.jpg", b"invalid", "image/jpeg")} if with_file else None
    response = await client.post("/predict", files=files)
    assert response.status_code == 503
    assert response.json() == {
        "detail": {
            "code": "model_not_ready",
            "message": "No verified model and class map are loaded.",
        }
    }
