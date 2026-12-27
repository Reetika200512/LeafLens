"""Exercise evaluation logic on small numerical examples."""

import pytest

np = pytest.importorskip("numpy")
from leaflens.evaluate import calibrate, selective
from leaflens.field_sample import select


def test_threshold_is_lowest_qualifying_grid_point():
    truth = np.zeros(10, dtype=int)
    scores = np.array([[.2, .8]] + [[.9, .1]] * 9)
    point = calibrate(truth, scores)
    assert point["threshold"] == .81
    assert point["accepted_accuracy"] == 1
    assert point["coverage"] == .9
    assert selective(truth, scores, .8)["accepted"] == 10


def test_no_qualifying_threshold():
    scores = np.array([[.1, .9], [.2, .8]])
    point = calibrate(np.zeros(2, dtype=int), scores)
    assert point["threshold"] > 1
    assert point["accepted_accuracy"] is None
    assert point["uncertain"] == 2 and point["coverage"] == 0


def test_field_sample_ignores_listing_order():
    candidates = [{"id": str(i)} for i in range(50)]
    assert len(select(candidates)) == 20
    assert select(candidates) == select(reversed(candidates))
