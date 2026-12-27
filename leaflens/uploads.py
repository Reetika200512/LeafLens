"""Bound multipart bodies before decoding pixels. Keep every upload in RAM."""

from collections.abc import AsyncIterator
import io
from typing import NoReturn

from fastapi import HTTPException, Request
from PIL import Image
from python_multipart.exceptions import MultipartParseError
from starlette.datastructures import UploadFile
from starlette.formparsers import MultiPartException, MultiPartParser

MAX_BYTES = 8 * 1024 * 1024
MAX_BODY = MAX_BYTES + 64 * 1024
MAX_PIXELS = 16_000_000
ALLOWED = {"image/jpeg": "JPEG", "image/png": "PNG"}


class PoorPhoto(ValueError):
    """Decoded photo lacks enough detail for visual screening."""


def fail(status: int, code: str, message: str) -> NoReturn:
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


class MemoryParser(MultiPartParser):
    # Starlette normally spools after 1 MiB. Our body limit is lower than this
    # threshold, including requests with no Content-Length.
    spool_max_size = MAX_BODY + 1
    complete = False

    def on_end(self) -> None:
        self.complete = True


async def bounded(request: Request) -> AsyncIterator[bytes]:
    length = request.headers.get("content-length")
    if length is not None and (not length.isdecimal() or len(length) > 12):
        fail(400, "invalid_length", "Invalid content length.")
    if length and int(length) > MAX_BODY:
        fail(413, "too_large", "Choose a photo up to 8 MiB.")
    size = 0
    async for block in request.stream():
        size += len(block)
        if size > MAX_BODY:
            fail(413, "too_large", "Choose a photo up to 8 MiB.")
        yield block


async def read_upload(request: Request) -> tuple[bytes, str]:
    if request.headers.get("content-type", "").split(";")[0].strip().lower() != "multipart/form-data":
        fail(415, "multipart_required", "Send one multipart image in the file field.")
    parser = MemoryParser(request.headers, bounded(request), max_files=1, max_fields=0)
    try:
        form = await parser.parse()
        file = form.get("file")
        if not parser.complete or not isinstance(file, UploadFile) or not file.filename:
            fail(400, "invalid_upload", "Choose one photo using the file field.")
        mime = file.content_type or ""
        if mime not in ALLOWED:
            fail(415, "unsupported_type", "Choose a JPG or PNG photo.")
        data = await file.read(MAX_BYTES + 1)
        if not data:
            fail(400, "empty_photo", "The selected photo is empty.")
        if len(data) > MAX_BYTES:
            fail(413, "too_large", "Choose a photo up to 8 MiB.")
        return data, mime
    except (MultiPartException, MultipartParseError, LookupError, ValueError):
        fail(400, "invalid_upload", "Expected one complete multipart file.")
    finally:
        # Include partial files if the client disconnects before the last boundary.
        for stream in parser._files_to_close_on_error:
            stream.close()


def decode(data: bytes, mime: str) -> Image.Image:
    try:
        with Image.open(io.BytesIO(data), formats=["JPEG", "PNG"]) as image:
            if image.format != ALLOWED[mime]:
                fail(415, "format_mismatch", "The file contents and reported image type disagree.")
            if image.width * image.height > MAX_PIXELS:
                fail(413, "too_many_pixels", "Choose a photo of 16 megapixels or less.")
            if getattr(image, "is_animated", False):
                fail(415, "animated_image", "Choose a single still photo.")
            image.verify()
        with Image.open(io.BytesIO(data), formats=["JPEG", "PNG"]) as image:
            image.load()
            return image.copy()
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        fail(413, "too_many_pixels", "Choose a photo of 16 megapixels or less.")
    except (OSError, ValueError, SyntaxError, OverflowError):
        fail(422, "invalid_image", "Cannot decode this photo. Try a different JPG or PNG.")
