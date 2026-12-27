"""Separate the model's visual match from advice and user-observed signs."""

from leaflens.guide import guide

# These are educational prompts, never additional model outputs.
DEFICIENCY_SOURCE = {
    "source": "Missouri Botanical Garden",
    "url": ("https://www.missouribotanicalgarden.org/gardens-gardening/your-garden/"
            "help-for-the-home-gardener/advice-tips-resources/insects-pests-and-problems/"
            "environmental/nutrient-deficiencies-in-tomatoes"),
}
NUTRITION = {
    "status": "unassessed",
    "reason": "A photo can suggest a pattern, but only testing can establish nutrient levels. Check the whole plant for these signs.",
    "checks": [
        {
            "id": "older-yellow", "group": "deficiency",
            "sign": "Older leaves turn evenly yellow first",
            "possibility": "Low nitrogen",
            "action": "Check whether growth has slowed. Review past feeding and ask whether a nitrogen test is appropriate.",
            **DEFICIENCY_SOURCE,
        },
        {
            "id": "older-veins", "group": "deficiency",
            "sign": "Older leaves turn yellow between green veins",
            "possibility": "Low magnesium",
            "action": "Compare lower leaves with fresh growth. Ask for a magnesium and pH check before adding supplements.",
            **DEFICIENCY_SOURCE,
        },
        {
            "id": "young-veins", "group": "deficiency",
            "sign": "New leaves turn yellow between green veins",
            "possibility": "Poor iron availability",
            "action": "Check soil pH. Alkaline soil can make iron harder for roots to take up. Get advice before adjusting pH.",
            **DEFICIENCY_SOURCE,
        },
        {
            "id": "purple", "group": "deficiency",
            "sign": "Older leaves look purple and growth has slowed",
            "possibility": "Limited phosphorus uptake",
            "action": "Check for cold soil and root stress. Ask for a soil phosphorus test before feeding.",
            "source": "University of Connecticut IPM",
            "url": "https://ipm.cahnr.uconn.edu/tomato-phosphorous-deficiency/",
        },
        {
            "id": "margins", "group": "deficiency",
            "sign": "Edges of older leaves yellow and then scorch",
            "possibility": "Low potassium",
            "action": "Check for water or salt stress and ask the lab to compare leaf potassium and magnesium.",
            "source": "University of Florida IFAS",
            "url": "https://ask.ifas.ufl.edu/publication/ep081",
        },
        {
            "id": "leafy", "group": "excess",
            "sign": "Lots of leafy growth but little fruit at fruiting time",
            "possibility": "Excess nitrogen",
            "action": "Review recent nitrogen applications. Hold off on extra feeding until you have checked the soil and growing conditions.",
            "source": "South Dakota State University Extension",
            "url": "https://extension.sdstate.edu/tomato-how-grow-it",
        },
        {
            "id": "scorch", "group": "excess",
            "sign": "Leaf edges turned brown after fertilizing",
            "possibility": "Fertilizer burn or salt stress",
            "action": "Check the timing of feeding, heat and dry soil. Pause extra fertilizer and ask about testing soluble salts.",
            "source": "University of Maryland Extension",
            "url": "https://www.extension.umd.edu/resource/fertilizer-or-pesticide-burn-vegetable-leaves",
        },
    ],
    "confirmation": ("Check soil moisture and drainage. Ask a local soil lab about pH and nutrient tests. "
                     "If symptoms persist, ask whether a leaf tissue test would help before changing fertilizer."),
    "source": "University of Florida IFAS",
    "url": "https://ask.ifas.ufl.edu/publication/EP081",
}

# Each row is looked up using the saved model label. Never derive model indices here.
CARE = {
    "Leaf_miner": ("pest", "Possible pest damage",
                   "Check nearby leaves for fresh tunnels and live larvae before deciding whether control is needed."),
    "Magnesium_deficiency": ("nutrition", "Possible nutrient stress",
                             "Review drainage and recent feeding. Confirm with soil and tissue tests before supplementing."),
    "Bacterial_spot": ("bacterial", "Possible bacterial infection",
                       "Water the soil directly and avoid handling wet foliage. Check nearby plants for similar spots."),
    "Early_blight": ("fungal", "Possible fungal infection",
                     "Keep splashing soil off the lower leaves with mulch. Water near the roots and allow air to circulate."),
    "Late_blight": ("blight", "Possible infection by a water mold",
                    "If patches are expanding quickly, contact a local plant clinic promptly. Avoid moving affected foliage between plants."),
    "Leaf_Mold": ("fungal", "Possible fungal infection",
                  "Improve airflow around the plant. If it is in a greenhouse, check ventilation and reduce persistent humidity."),
    "Septoria_leaf_spot": ("fungal", "Possible fungal infection",
                           "Water at the base and use mulch to limit soil splash. Compare the spots on several lower leaves."),
    "Target_Spot": ("fungal", "Possible fungal infection",
                    "Check lower leaves and fruit for spots. Improve airflow and ask a plant clinic to distinguish target spot from early blight."),
    "Tomato_Yellow_Leaf_Curl_Virus": ("viral", "Possible viral infection",
                                      "Look under leaves for whiteflies. Photograph young growth and ask a local crop adviser to confirm the cause."),
    "Tomato_mosaic_virus": ("viral", "Possible viral infection",
                            "Wash hands and clean tools before handling another plant. Seek confirmation because several viruses cause similar patterns."),
    "Spider_mites Two-spotted_spider_mite": ("pest", "Possible pest damage",
                                            "Inspect nearby plants for mites and webbing. Confirm mites with a magnifier before choosing pest controls."),
    "healthy": ("healthy_like", "Resembles healthy examples",
                "Keep watering consistently and monitor new growth. Take a fresh photo if new spots, curling or wilting appear."),
}


def build_report(label: str, uncertain: bool) -> dict:
    """Use the existing abstention policy. Never infer nutrition from a class."""
    candidate = guide(label)
    kind, condition, action = CARE[label.removeprefix("Tomato___")]
    infection = "An infection is possible. A photo alone cannot confirm the cause."
    inspection = candidate["note"]
    if uncertain:
        kind, condition = "uncertain", "Uncertain result"
        infection = "The model cannot tell whether infection, pests or another stress explain this photo."
        inspection = "Compare both sides of affected and unaffected leaves. Note whether older or newer leaves changed first."
        action = "Take a clear photo in even daylight and another of the whole plant. Seek local advice if symptoms spread."
    elif kind == "pest":
        infection = "Feeding damage can mimic disease. This result cannot establish whether an infection is also present."
    elif kind == "nutrition":
        infection = "This pattern can have several causes. A photo cannot measure magnesium or rule out infection."
    elif kind == "healthy_like":
        infection = "The closest match is healthy. This cannot rule out early infection, pests or nutrient problems."

    return {
        "kind": kind, "condition": condition, "infection": infection,
        "inspection": inspection, "action": action, "nutrition": NUTRITION,
    }
