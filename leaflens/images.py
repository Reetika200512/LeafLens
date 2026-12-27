"""The same RGB conversion and resize are used for training and inference."""

from PIL import Image, ImageOps
import numpy as np


def rgb_pixels(image: Image.Image, size: int) -> np.ndarray:
    rgb = ImageOps.exif_transpose(image).convert("RGB")
    return np.asarray(rgb.resize((size, size), Image.Resampling.BILINEAR), dtype=np.uint8)
