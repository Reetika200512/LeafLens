"""Check educational wording and that uncertainty overrides class-specific advice."""

import pytest

from leaflens.guide import GUIDE
from leaflens.report import CARE, build_report


def test_report_covers_the_guide_without_adding_classes():
    assert set(CARE) == set(GUIDE)
    with pytest.raises(ValueError):
        build_report("Other___healthy", False)


@pytest.mark.parametrize("suffix", sorted(GUIDE))
def test_report_does_not_claim_nutrient_diagnoses(suffix):
    label = "Tomato___" + suffix
    report = build_report(label, False)
    unknown = build_report(label, True)
    assert report["condition"] and report["action"]
    assert unknown["kind"] == "uncertain"
    assert unknown == build_report("Tomato___healthy", True)
    assert report["nutrition"] == unknown["nutrition"]
    assert report["nutrition"]["status"] == "unassessed"
    checks = report["nutrition"]["checks"]
    assert {c["group"] for c in checks} == {"excess", "deficiency"}
    assert len({c["id"] for c in checks}) == len(checks)
    assert all(c["url"].startswith("https://") and c["action"] and c["sign"] for c in checks)


def test_healthy_and_pest_results_do_not_establish_infection():
    healthy = build_report("Tomato___healthy", False)
    mites = build_report("Tomato___Spider_mites Two-spotted_spider_mite", False)
    assert healthy["kind"] == "healthy_like" and "cannot rule out" in healthy["infection"]
    assert mites["kind"] == "pest" and "pest damage" in mites["condition"]
    assert "cannot establish" in mites["infection"]
