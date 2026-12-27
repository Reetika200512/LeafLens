"""Exercise the ML libraries without downloading data or fitting a model."""

import sys

import numpy as np
import PIL
from PIL import Image
import sklearn
from sklearn.preprocessing import LabelEncoder
import tensorflow as tf


def main() -> None:
    print(f"Python {sys.version.split()[0]} | {sys.executable}")
    print(f"TensorFlow {tf.__version__} | Keras {tf.keras.__version__}")
    print(f"NumPy {np.__version__} | Pillow {PIL.__version__} | scikit-learn {sklearn.__version__}")

    # A tiny synthetic grayscale ramp has known endpoints. This checks arithmetic
    # across libraries without using a real leaf, a class label or model weights.
    image = Image.frombytes("L", (2, 1), bytes([0, 255])).convert("RGB")
    pixels = np.asarray(image, dtype=np.float32)
    with tf.device("/CPU:0"):
        normalized = tf.keras.layers.Rescaling(1 / 255.0)(pixels)
    np.testing.assert_allclose(normalized.numpy(), [[[0, 0, 0], [1, 1, 1]]])
    np.testing.assert_array_equal(LabelEncoder().fit_transform([255, 0, 255]), [1, 0, 1])
    print("CPU checks passed. No classifier was trained or evaluated.")
    print("Visible GPU devices:", tf.config.list_physical_devices("GPU"))


if __name__ == "__main__":
    main()
