"""Verify the broader screen remains independent of the exact disease label."""
import pytest
from PIL import Image

np = pytest.importorskip("numpy")
from leaflens.field_kernel import VERSION, health_stats, normalize
from leaflens.inference import Predictor


@pytest.mark.parametrize("score,expected", [
    (.05, "possible_stress"), (.2, "review"), (.85, "review"), (.92, "healthy_like"),
])
def test_health_review(score, expected):
    class Model:
        @staticmethod
        def predict_on_batch(batch):
            return np.array([[(1-score)*.6, (1-score)*.4, score]])
    image = Image.new("RGB", (96, 96), "#459117")
    image.paste("#26624A", (0, 0, 48, 96))
    predictor = Predictor(Model(), ["a", "b", "Tomato___healthy"], VERSION, 96, 1.01, "")
    answer = predictor.predict(image)
    assert answer["health_screen"] == expected
    assert answer["uncertain"]
    assert len(answer["candidates"]) == 3


def test_health_summary_includes_errors_and_unknowns():
    scores = np.array([[.03, .97], [.91, .09], [.95, .05], [.02, .98], [.4, .6]])
    report = health_stats(np.array([0, 0, 1, 1, 1]), scores, 1)
    assert report == dict(n=5, accepted=4, reviewed=1, correct=2, missed_stress=1,
                          healthy_calls=2, stress_calls=2, false_stress=1)


def test_kernel_vectors_normalized_by_block():
    features = np.ones((2, 1152))
    features[0, :384] *= 12
    features[1] = 0
    result = normalize(features)
    assert np.isfinite(result).all()
    assert np.linalg.norm(result[0]) == pytest.approx(1.)
    assert np.isclose(result[0, 2], result[0, 500])
    assert np.linalg.norm(result[1]) == 0
