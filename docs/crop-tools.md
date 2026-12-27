# Crop tools

## Installation

Use the Python 3.13 environment in [deployment](deployment.md), including the packages in `requirements-ml.txt`. The tomato training instructions remain in [field training](field-training.md) and [training](training.md). The additional crop model is a pretrained [ONNX MobileNetV2 release](https://huggingface.co/onnx-community/mobilenet_v2_1.0_224-plant-disease-identification-ONNX) based on [linkanjarad's classifier](https://huggingface.co/linkanjarad/mobilenet_v2_1.0_224-plant-disease-identification). Its model card lists the license as “other”. Review the terms before redistribution or commercial use.

From the project directory, run the installer once with network access. It skips files whose SHA-256 digests already match.

```powershell
$py = "$env:LOCALAPPDATA\LeafLensAI\venv\Scripts\python.exe"
& $py -m leaflens.crops
npm.cmd --prefix web run build
.\scripts\start.ps1
```

The installer downloads a pinned model and 28 original [PlantVillage](https://github.com/spMohanty/PlantVillage-Dataset) images from Hughes and Salathé. The reference URLs and checksums are in `leaflens/crop_examples.json`. These examples were selected from the first JPEG in each non-tomato class at revision `7f7ecc7e1eaca78107e3affe7cb5abd9427e139a`. They may overlap training data. The original twelve tomato guide entries use local PlantVillage and [Rachin and Likhon](https://doi.org/10.17632/jttrv2w27r.2) images.

## What the scores mean

`GET /catalog` reports multi-crop availability, the ordered labels and available references. `POST /identify` takes one JPG or PNG under the same upload limits as `/predict`. The server checks basic image quality, applies the crop model's RGB preprocessing and ranks 38 labels. To suggest a crop it sums softmax scores across that crop's labels. Crops with different numbers of labels may be scored unevenly. Every prediction is limited to known classes. A high score cannot establish a diagnosis or rule out an unfamiliar plant or a non-leaf photo.

The UI asks for confirmation before showing a match. It withholds a result if the selected crop disagrees, has only one class, has a summed score below 0.65 or has no individual label scoring at least 0.50. These are display rules, not calibrated probabilities. Reference examples remain available.

| Coverage | Crops |
| --- | --- |
| Healthy and at least one affected class | Apple, cherry, maize, grape, peach, bell pepper, potato, strawberry, tomato |
| Healthy class only | Blueberry, raspberry, soybean |
| One disease class only | Orange, squash |

Run `& $py -m leaflens.evaluate_crops` with the local field test manifest to reproduce the general model check. On 193 tomato field photos, it suggested tomato 149 times and matched 37 exact labels. Only 153 photos had labels supported by the general model. This evaluation counts raw model output before UI review and includes unsupported labels in the denominator. It cannot estimate accuracy on the other crops. The updated [tomato field model](model-card.md) matched 116 of the 193. The models can confuse disease, pest and nutrient symptoms.

## Planning and alerts

- A town search requests [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api). Selecting a result sends rounded town coordinates to [Open-Meteo forecasts](https://open-meteo.com/en/docs). A forecast covers seven local calendar days and is kept in memory. Search again to refresh it. Weather data are attributed to Open-Meteo under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and location data to GeoNames.
- The potato late blight watch applies the [AHDB Hutton criteria](https://potatoes.ahdb.org.uk/knowledge-library/late-blight-disease-and-its-management-in-potatoes) to forecast minima and hourly relative humidity. A flag marks the second of two consecutive days each reaching at least 10°C minimum and six or more hours at 90% humidity or higher. This UK risk rule has no local disease validation here. [IMD district bulletins](https://mausam.imd.gov.in/responsive/agromet_adv_ser_district_current_en.php) open separately.
- Water demand uses [FAO Table 8](https://www.fao.org/4/s2022e/s2022e07.htm) stage factors for tomato, potato, grain maize, bell pepper, squash and soybean. Supply a local coefficient for other crops. Enter rain that reached the roots. The app shows net bed deficit, so check soil moisture, losses and irrigation timing separately.
- The planner links regional NPK references for five crops. Soil lab rates drive the calculation. For a single product the limiting total weight is the smallest of the remaining N, phosphate and potash gram budgets divided by the corresponding nonzero label fractions. The result is rounded down to 0.01 g. Other ingredients, permitted application rates and crop timing need a local check.
- Only the tomato field model has a magnesium deficiency class. The other nutrient suggestions use manually reported symptoms or lab values. The observation checklist for aphids, thrips and whiteflies is separate from image classification.

## Privacy and scope

Leaf photos are processed on the loopback server. The app persists the language and opt-in named history, model labels, timestamps and notes in browser storage. Use the same browser and origin to reopen history. Local discussion posts go to `community.sqlite3` in the LeafLensAI folder. The latest 100 threads and their replies are visible to anyone using that server. The board has no authenticated experts or remote publishing. Keep the app on loopback.

LeafLens has no Plantix service credentials. No photos or case records are sent to Plantix. [Plantix API access](https://www.plantix.net/en/imprint/api-terms-and-conditions/) requires a separate product key and agreement. The English, Hindi and Telugu views use local translations. External resources, scientific names and some technical labels may be in English.
