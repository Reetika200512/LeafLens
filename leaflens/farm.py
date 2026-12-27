"""Opt-in Open-Meteo forecasts and a discussion board on this LeafLens instance."""
from contextlib import closing
from datetime import date, timedelta
import json
from math import isfinite
import sqlite3
from urllib.parse import urlencode
from urllib.request import urlopen

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field

from leaflens.crops import HOME
from leaflens.uploads import fail

router = APIRouter()
BOARD = HOME / "community.sqlite3"


class Search(BaseModel):
    name: str = Field(min_length=2, max_length=80)


class Place(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


def meteo(url, **params):
    with urlopen(url + "?" + urlencode(params), timeout=10) as response:
        return json.loads(response.read(500_000))


@router.post("/places")
def places(search: Search):
    try:
        data = meteo("https://geocoding-api.open-meteo.com/v1/search", name=search.name.strip(), count=8)
        return [dict(name=", ".join(dict.fromkeys(row[k] for k in ("name", "admin2", "admin1", "country")
                                                  if row.get(k))),
                     latitude=round(row["latitude"], 3), longitude=round(row["longitude"], 3))
                for row in data.get("results", [])]
    except (OSError, KeyError, TypeError, ValueError):
        fail(502, "search_failed", "Location service unavailable.")


def summarize(data):
    daily = data["daily"]
    hourly = data["hourly"]
    days = []
    for i, day in enumerate(daily["time"]):
        if i and date.fromisoformat(day) != date.fromisoformat(days[-1]["date"]) + timedelta(days=1):
            raise ValueError("Non-contiguous forecast")
        high, low, rain, et = (daily[k][i] for k in ("temperature_2m_max", "temperature_2m_min",
                                                      "precipitation_sum", "et0_fao_evapotranspiration"))
        humidity = [h for t, h in zip(hourly["time"], hourly["relative_humidity_2m"], strict=True)
                    if t[:10] == day]
        if len(humidity) < 23 or not all(isfinite(x) for x in (high, low, rain, et, *humidity)):
            raise ValueError("Missing observations")
        # AHDB Hutton criteria for potato blight. Weather risk only.
        humid_hours = sum(h >= 90 for h in humidity)
        risk = low >= 10 and humid_hours >= 6
        days.append(dict(date=day, high=high, low=low, rain=rain, et=et, humid_hours=humid_hours,
                         conducive=risk, hutton=bool(risk and i and days[-1]["conducive"])))
    if len(days) != 7:
        raise ValueError("Incomplete forecast")
    return days


@router.post("/forecast")
def forecast(place: Place):
    try:
        return summarize(meteo("https://api.open-meteo.com/v1/forecast", **place.model_dump(),
                               daily="temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration",
                               hourly="relative_humidity_2m", timezone="auto", forecast_days=7))
    except (OSError, KeyError, IndexError, TypeError, ValueError):
        fail(502, "forecast_failed", "Forecast unavailable or incomplete.")


class Post(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")
    author: str = Field(min_length=1, max_length=40)
    text: str = Field(min_length=1, max_length=900)
    parent: int | None = Field(default=None, gt=0, lt=2**63)


def board():
    BOARD.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(BOARD)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("""CREATE TABLE IF NOT EXISTS posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT, author TEXT, text TEXT,
        parent INTEGER REFERENCES posts(id) ON DELETE CASCADE,
        created TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')))""")
    return db


@router.get("/community")
def discussion():
    with closing(board()) as db:
        return [dict(row) for row in db.execute("""SELECT * FROM posts WHERE coalesce(parent,id) IN
            (SELECT id FROM posts WHERE parent IS NULL ORDER BY id DESC LIMIT 100) ORDER BY id DESC""")]


@router.post("/community", status_code=201)
def post(item: Post):
    with closing(board()) as db, db:
        db.execute("BEGIN IMMEDIATE")
        if item.parent and not db.execute("SELECT id FROM posts WHERE id=? AND parent IS NULL",
                                          (item.parent,)).fetchone():
            fail(404, "missing_thread", "Question unavailable.")
        row = db.execute("INSERT INTO posts (author,text,parent) VALUES (?,?,?)",
                         (item.author, item.text, item.parent))
        return {"id": row.lastrowid}
