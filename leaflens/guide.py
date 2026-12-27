"""Display text only. Class order always comes from the trained release."""

UMN = "https://extension.umn.edu/agriculture/specialty-crops/vegetable-farming/"
DISEASE = UMN + "disease-management/"

# Key suffixes match the audited source folders. No treatment prescriptions.
GUIDE = {
    "Bacterial_spot": (
        "Bacterial spot", "Check for small dark spots on leaves and rough spots on fruit. Other bacterial problems can look similar.",
        "University of Minnesota Extension", UMN + "disease-and-insect-management/bacterial-spot-of-tomato-and-pepper"),
    "Early_blight": (
        "Early blight", "Look at older lower leaves for brown spots with rings inside them. Compare several leaves before drawing conclusions.",
        "University of Minnesota Extension", DISEASE + "early-blight-in-tomato-and-potato"),
    "Late_blight": (
        "Late blight", "Look for expanding dark patches and pale growth on the underside in humid weather. If symptoms spread rapidly, seek local expert advice promptly.",
        "University of Minnesota Extension", DISEASE + "late-blight"),
    "Leaf_Mold": (
        "Leaf mold", "Turn the leaf over. Olive or brown growth below a yellow patch is a useful clue.",
        "University of Minnesota Extension", DISEASE + "tomato-leaf-mold"),
    "Septoria_leaf_spot": (
        "Septoria leaf spot", "Check for tiny dark dots inside pale, dark-edged spots, especially on older leaves.",
        "University of Illinois Extension", "https://extension.illinois.edu/plant-problems/septoria-leaf-spot-tomato"),
    "Spider_mites Two-spotted_spider_mite": (
        "Two-spotted spider mite", "Check the underside with a magnifier for tiny mites or fine webbing. Feeding leaves many light speckles.",
        "University of Connecticut IPM", "https://ipm.cahnr.uconn.edu/tomato-spider-mites/"),
    "Target_Spot": (
        "Target spot", "Early blight and target spot can look alike. Check the fruit as well as the leaves and seek confirmation.",
        "University of Florida IFAS", "https://ask.ifas.ufl.edu/publication/pp351"),
    "Leaf_miner": (
        "Leaf miner damage", "Look for narrow, winding pale tunnels inside the leaf. Hold it up to light to check for larvae and a trail of dark specks.",
        "University of California IPM", "https://ipm.ucanr.edu/agriculture/tomato/leafminers/"),
    "Magnesium_deficiency": (
        "Possible magnesium deficiency", "Look for yellow tissue between green veins on older leaves first. Newer growth may still be green.",
        "Rutgers Cooperative Extension", "https://plant-pest-advisory.rutgers.edu/magnesium-deficiency-in-tomato/"),
    "Tomato_Yellow_Leaf_Curl_Virus": (
        "Tomato yellow leaf curl virus", "Check for small, curled young leaves, yellow edges and stunted growth. Other stresses can also cause curling.",
        "University of California IPM", "https://ipm.ucanr.edu/agriculture/tomato/tomato-yellow-leaf-curl/"),
    "Tomato_mosaic_virus": (
        "Tomato mosaic virus", "Light and dark green patches can suggest a mosaic virus. A photo cannot reliably distinguish one virus from another.",
        "University of Minnesota Extension", DISEASE + "tomato-viruses"),
    "healthy": (
        "Healthy", "This photo resembles healthy examples. Check the entire plant for new spots, curling or wilting. One photo cannot rule out disease.",
        "University of Minnesota Extension", "https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/growing-tomatoes"),
}

# Management is conditional on confirming the cause. Each entry uses the
# associated Extension/IPM source above. The model never selects a pesticide.
MANAGEMENT = {
    "Bacterial_spot": (
        "Xanthomonas bacteria can arrive on infected seed or transplants. Rain and handling wet plants spread them.",
        "When foliage is dry, remove affected leaves and disinfect pruning tools between plants.",
        "Clear crop debris after harvest and start with disease-free seed or transplants."),
    "Early_blight": (
        "Alternaria fungi survive on crop residue. Splashing water can carry spores onto lower leaves.",
        "Prune affected lower foliage sparingly when dry. Stake the plant to keep leaves off the soil.",
        "Mulch the bed, space plants for airflow and rotate away from tomatoes and peppers for two years."),
    "Late_blight": (
        "The water mold Phytophthora infestans spreads quickly in cool, wet conditions. Wind can carry spores to nearby crops.",
        "Contact a plant clinic today if patches are spreading. Ask how to contain and dispose of infected material before moving it.",
        "Inspect nearby tomatoes and potatoes. Start with healthy transplants and check local blight alerts."),
    "Leaf_Mold": (
        "The fungus Passalora fulva thrives in high humidity, especially under cover.",
        "Ventilate the growing space, space out crowded foliage and use drip irrigation to help leaves dry.",
        "Monitor humidity and check leaf undersides regularly. Clean supports and remove crop residue between plantings."),
    "Septoria_leaf_spot": (
        "The fungus Septoria lycopersici can spread from old tomato debris when water splashes onto lower leaves.",
        "Remove spotted lower leaves when dry. Stake the plant, mulch around it and direct water to the soil.",
        "Clear tomato debris at harvest and move tomatoes to a different bed next season."),
    "Spider_mites Two-spotted_spider_mite": (
        "Two-spotted spider mites feed on leaf cells. Populations can increase quickly in hot, dry weather.",
        "Inspect neighboring plants and separate infested pots. Ask a local adviser whether predatory mites suit your growing space.",
        "Check leaf undersides often during hot spells and avoid broad-spectrum sprays that kill natural enemies."),
    "Target_Spot": (
        "The fungus Corynespora cassiicola thrives on wet leaves inside a dense canopy and can also pit fruit.",
        "Check the inner canopy and fruit for lesions. Confirm the cause with a plant clinic before choosing controls.",
        "Increase airflow, reduce leaf wetness and remove infected crop debris after harvest."),
    "Tomato_Yellow_Leaf_Curl_Virus": (
        "Whiteflies spread this virus between plants. Infected seedlings can carry it before symptoms appear.",
        "Separate suspect transplants and avoid moving them. A confirmed viral infection has no cure. Ask about safe removal and whitefly management.",
        "Inspect seedlings for whiteflies, manage nearby weed hosts and choose resistant varieties where available."),
    "Tomato_mosaic_virus": (
        "Tomato mosaic virus can travel in plant sap on hands, clothing and pruning tools.",
        "Stop pruning suspect plants. Disinfect tools and wash hands. If confirmed, remove infected plants with guidance from a local adviser.",
        "Use clean seed and look for varieties with ToMV resistance. Fungicides cannot cure a virus."),
    "Leaf_miner": (
        "Fly larvae tunnel between the surfaces of a leaf, leaving visible mines.",
        "Check new leaves for active tunnels. Protect parasitic wasps by avoiding unnecessary broad-spectrum sprays.",
        "Inspect transplants before planting and clear old plants promptly after the last harvest."),
    "Magnesium_deficiency": (
        "Heavy rain or overwatering can leach magnesium from sandy soil. Other nutrients can also interfere with uptake.",
        "Compare older and younger leaves. Check drainage, soil pH and a leaf tissue test before adding magnesium.",
        "Review magnesium, potassium and calcium together with a local lab. Avoid routine supplements based on leaf colour alone."),
    "healthy": (
        "The visible leaf resembles healthy examples. Early infection or root stress can be invisible in a photo.",
        "Check both sides of several leaves as well as stems, fruit and recent growth. No treatment is indicated by this image alone.",
        "Keep soil moisture consistent, water at the base and recheck the same plant if new symptoms appear."),
}


def guide(label: str) -> dict:
    if not label.startswith("Tomato___"):
        raise ValueError("Unsupported crop")
    suffix = label.removeprefix("Tomato___")
    name, note, source, url = GUIDE[suffix]
    cause, manage, prevent = MANAGEMENT[suffix]
    return {"label": label, "name": name, "note": note, "source": source, "url": url,
            "cause": cause, "manage": manage, "prevent": prevent}
