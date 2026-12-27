"""Serve the local demo. No uploaded photos or prediction history are saved."""

import asyncio
import hashlib
from contextlib import asynccontextmanager, closing
import json
import logging
import os
from pathlib import Path
import sqlite3
from typing import Literal

from fastapi import Depends, FastAPI, Request
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from leaflens import __version__
from leaflens import crops, farm
from leaflens.guide import GUIDE, guide
from leaflens.report import build_report
from leaflens.uploads import PoorPhoto, decode, fail, read_upload

HOME = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "LeafLensAI"
FIELD = HOME / "releases" / "field-v1"
STUDIO = HOME / "releases" / "tomato-v1"
RELEASE = Path(os.environ.get("LEAFLENS_RELEASE", FIELD if (FIELD / "release.json").is_file() else STUDIO))
FEEDBACK = HOME / "feedback.sqlite3"
logger = logging.getLogger(__name__)


def load_predictor(folder):
    if not (folder / "release.json").is_file():
        return None
    if folder == FIELD and not os.environ.get("LEAFLENS_RELEASE"):
        try:
            from leaflens import field_kernel
            if (field_kernel.RELEASE / "metrics.json").is_file():
                predictor = field_kernel.restore(field_kernel.RELEASE, folder)
                for label in predictor.labels:
                    build_report(label, uncertain=False)
                return predictor
        except Exception:
            logger.exception("Kernel field classifier unavailable, loading original field release")
    try:
        from leaflens.inference import load_release
        predictor = load_release(folder)
        for label in predictor.labels:
            build_report(label, uncertain=False)
        return predictor
    except Exception:
        logger.exception("Invalid or unavailable LeafLens release")
        return None


@asynccontextmanager
async def lifespan(application):
    try:
        application.state.crops = await run_in_threadpool(crops.load)
    except Exception:
        logger.exception("Crop identification unavailable")
        application.state.crops = None
    application.state.predictor = await run_in_threadpool(load_predictor, RELEASE)
    if RELEASE == FIELD:
        application.state.studio = await run_in_threadpool(load_predictor, STUDIO)
    try:
        yield
    finally:
        application.state.crops = None
        application.state.predictor = application.state.studio = None


app = FastAPI(title="LeafLens AI", version=__version__, lifespan=lifespan)
app.include_router(farm.router)
app.state.crops = None
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "test", "testserver"])
app.state.predictor = None
app.state.studio = None
# Serialize decode and inference to limit peak RAM on a student laptop.
capacity = asyncio.Semaphore(1)


async def ready(request: Request, mode: Literal["default", "studio"] = "default"):
    predictor = request.app.state.studio if mode == "studio" else request.app.state.predictor
    if predictor is None:
        fail(503, "model_not_ready", "No verified model and class map are loaded.")
    return predictor


@app.get("/health")
def health(request: Request) -> dict:
    predictor = request.app.state.predictor
    result = {"status": "ok", "app_version": __version__, "model_ready": predictor is not None,
              "model_version": predictor.version if predictor else None}
    if predictor:
        result.update(field=predictor.model.name in ("leaflens_field", "leaflens_dino"),
                      studio=request.app.state.studio is not None)
    return result


@app.get("/guide")
def conditions():
    examples = json.loads(Path(__file__).with_name("examples.json").read_bytes())
    entries = []
    for suffix in GUIDE:
        entry = guide("Tomato___" + suffix)
        record = examples.get(entry["label"])
        if record and (HOME / "data" / record["file"]).is_file():
            entry["example"] = record["source"]
        entries.append(entry)
    return entries


@app.get("/example/{label}")
def example(label: str):
    """Serve only a pinned public reference photograph, never a user-supplied path."""
    examples = json.loads(Path(__file__).with_name("examples.json").read_bytes())
    record = examples.get(label) or crops.REFERENCES.get(label)
    if record:
        try:
            data = (HOME / "data" / record["file"]).read_bytes()
            if hashlib.sha256(data).hexdigest() == record["sha256"]:
                return Response(data, media_type="image/jpeg")
        except OSError:
            pass
    fail(404, "no_example", "Reference image unavailable.")


@app.get("/classes")
def classes(predictor=Depends(ready)):
    return {"model_version": predictor.version, "threshold": predictor.threshold,
            "classes": [dict(index=i, **guide(label)) for i, label in enumerate(predictor.labels)]}


@app.get("/sample")
def sample(request: Request, predictor=Depends(ready)):
    """A pinned validation image from the selected release."""
    release = STUDIO if predictor is request.app.state.studio else RELEASE
    try:
        record = json.loads((release / "sample.json").read_bytes())
        data = (release / "sample.jpg").read_bytes()
        if record["label"] in predictor.labels and hashlib.sha256(data).hexdigest() == record["sha256"]:
            return Response(data, media_type="image/jpeg", headers={"X-Sample-Label": record["label"]})
    except (OSError, ValueError, KeyError):
        pass
    fail(404, "no_sample", "The example photo is unavailable. Choose your own photo.")


def analyze(predictor, data, mime, explain):
    with decode(data, mime) as image:
        try:
            answer = predictor.predict(image, explain=explain)
        except PoorPhoto as error:
            fail(422, "poor_photo", str(error))
        except Exception:
            # Never log the input, filename, image bytes or predictions.
            fail(503, "inference_unavailable", "Analysis failed. Please retry later.")
        for candidate in answer["candidates"]:
            candidate.update(guide(candidate["label"]))
        top = answer["candidates"][0]["label"]
        answer["health_pattern"] = "healthy_like" if top == "Tomato___healthy" else "possible_stress"
        answer["report"] = build_report(top, answer["uncertain"])
        return answer


UPLOAD_SCHEMA = {"requestBody": {"required": True, "content": {"multipart/form-data": {
    "schema": {"type": "object", "required": ["file"],
               "properties": {"file": {"type": "string", "format": "binary"}}}}}}}


@app.get("/catalog")
def catalog(request: Request):
    return {"available": request.app.state.crops is not None, "labels": crops.LABELS,
            "images": [k for k, v in crops.REFERENCES.items() if (HOME / "data" / v["file"]).is_file()],
            "tomato": conditions()}


def identify_image(session, data, mime):
    with decode(data, mime) as image:
        try:
            return crops.identify(session, image)
        except PoorPhoto as error:
            fail(422, "poor_photo", str(error))
        except Exception:
            fail(503, "inference_unavailable", "Crop analysis failed.")


@app.post("/identify", openapi_extra=UPLOAD_SCHEMA)
async def identify(request: Request):
    if request.app.state.crops is None:
        fail(503, "model_not_ready", "Crop model unavailable.")
    async with capacity:
        data, mime = await read_upload(request)
        return await run_in_threadpool(identify_image, request.app.state.crops, data, mime)


@app.post("/predict", openapi_extra=UPLOAD_SCHEMA)
async def predict(request: Request, explain: bool = False, predictor=Depends(ready)):
    async with capacity:
        data, mime = await read_upload(request)
        return await run_in_threadpool(analyze, predictor, data, mime, explain)


class Feedback(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model_version: str = Field(max_length=100)
    label: str = Field(max_length=100)
    helpful: StrictBool


@app.post("/feedback")
def feedback(vote: Feedback, predictor=Depends(ready)):
    if vote.label not in predictor.labels or vote.model_version != predictor.version:
        fail(409, "invalid_feedback", "Feedback must match the current model and class.")
    FEEDBACK.parent.mkdir(exist_ok=True, parents=True)
    with closing(sqlite3.connect(FEEDBACK)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS votes (
          version TEXT, label TEXT, helpful INTEGER, total INTEGER,
          PRIMARY KEY(version, label, helpful))""")
        db.execute("""INSERT INTO votes VALUES (?, ?, ?, 1)
          ON CONFLICT(version, label, helpful) DO UPDATE SET total=total+1""",
                   (vote.model_version, vote.label, vote.helpful))
    return {"recorded": True}


web_build = Path(__file__).resolve().parents[1] / "web" / "dist"
if (web_build / "index.html").is_file():
    app.mount("/", StaticFiles(directory=web_build, html=True), name="web")
