"""Render coarse sensitivity overlays for the selected tomato model."""

import base64
from io import BytesIO

import numpy as np
from PIL import Image


class Occlusion:
    """Measure the score change when masking one of 16 areas at a time."""

    def __init__(self, model):
        self.model = model

    def overlay(self, pixels, index, image):
        original = pixels[0]
        step = len(original) // 4
        batch = np.repeat(pixels, 17, axis=0)
        neutral = original.mean(axis=(0, 1))
        for i, masked in enumerate(batch[1:]):
            y, x = divmod(i, 4)
            masked[y*step:(y+1)*step, x*step:(x+1)*step] = neutral
        scores = self.model.predict_on_batch(batch)[:, index]
        relevance = np.maximum(0, scores[0] - scores[1:]).reshape(4, 4)
        return render(relevance, image)


class GradCAM:
    def __init__(self, model):
        import tensorflow as tf

        self.field = model.name == "leaflens_field"
        if self.field:
            # Replay the pooling and head with explicitly watched frozen features.
            self.head = model.get_layer("tomato_head")
            self.dense = self.head.layers[-1]
            names = ("block_6_expand_relu", "block_12_expand_relu", "block_16_expand_relu", "out_relu")
            self.features = tf.keras.Model(model.inputs[0], [model.get_layer(n).output for n in names])
        else:
            pool = next(layer for layer in model.layers
                        if isinstance(layer, tf.keras.layers.GlobalAveragePooling2D))
            self.dense = model.get_layer("scores")
            self.features = tf.keras.Model(model.inputs[0], [pool.input, self.dense.input])

    def overlay(self, pixels, index, image):
        import tensorflow as tf

        with tf.GradientTape() as tape:
            if self.field:
                maps = self.features(pixels, training=False)
                features = maps[-1]
                tape.watch(features)
                vector = tf.concat([tf.reduce_mean(m, axis=(1, 2)) for m in maps], axis=-1)
                for layer in self.head.layers[:-1]:
                    vector = layer(vector, training=False)
            else:
                features, vector = self.features(pixels, training=False)
            logits = tf.matmul(vector, self.dense.kernel) + self.dense.bias
            target = logits[0, int(index)]
        gradient = tape.gradient(target, features)
        weights = tf.reduce_mean(gradient, axis=(1, 2), keepdims=True)
        relevance = tf.nn.relu(tf.reduce_sum(features * weights, axis=-1))[0].numpy()
        return render(relevance, image)


def render(relevance, image):
    peak = relevance.max()
    if not np.isfinite(relevance).all() or peak <= 0:
        return None

    # Match the browser's oriented photo without copying any photo pixels.
    w, h = image.size
    if image.getexif().get(274) in (5, 6, 7, 8):
        w, h = h, w
    scale = 512 / max(w, h)
    shape = max(1, round(w * scale)), max(1, round(h * scale))
    mask = Image.fromarray(relevance / peak).resize(shape, Image.Resampling.BILINEAR)
    strength = np.asarray(mask)
    rgba = np.zeros((*strength.shape, 4), dtype=np.uint8)
    rgba[..., 0] = 255
    rgba[..., 1] = 242 - 194 * strength
    rgba[..., 2] = 16
    rgba[..., 3] = 185 * strength
    output = BytesIO()
    Image.fromarray(rgba).save(output, format="PNG")
    return "data:image/png;base64," + base64.b64encode(output.getvalue()).decode("ascii")
