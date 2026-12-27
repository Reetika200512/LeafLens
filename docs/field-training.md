# Field training and care calculations

The local releases have different purposes. Field is the default when installed. PlantVillage remains selectable for a single tomato leaf photographed against a plain background. Each model has ten possible outputs. Eight overlap. Only Field includes leaf miner damage and magnesium deficiency patterns. Only PlantVillage includes spider mites and target spot. Neither model identifies plant species, rules out other conditions or measures nutrient concentrations.

## Data and split

- [Rachin and Likhon, version 2, 2025](https://doi.org/10.17632/jttrv2w27r.2). All 2,995 tomato images from Bangladesh. The downloader checks the size and SHA-256 supplied by the authors. Each original has a UUID filename locally. The receipt maps it to its source label.
- [PlantDoc, Singh et al.](https://doi.org/10.1145/3371158.3371196) at [revision 5467f60](https://github.com/pratikkayal/PlantDoc-Dataset/tree/5467f6012d78d1c446145d5f582da6096f852ae8). The six unambiguous tomato folders contribute 550 train and 55 test web images. The loader checks Git blob IDs, then records SHA-256. Both datasets are credited under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Local changes include renaming, screening for similar images, resizing and model training.
- Each Bangladesh label reserves the first 20 files ranked by SHA-256 of `42:<file ID>`. This includes all 100 photos used for the earlier five-label comparison. All PlantDoc test images are reserved. Sort reserved rows first, then exclude later identical RGB photos or photos within five bits of a previous 64-bit difference hash. This removes 352 images, including two reserved Bangladesh photos. The old study used a different duplicate rule.
- Reserve about 20% of the remainder for validation within each class and source, with seed 42. Totals are 2,444 training, 611 validation and 193 test. These are **same-source holdouts**. The sources lack reliable plant and farm IDs. Backgrounds, capture sessions or related views may leak across splits. A high score does not establish performance in another setting. Labels were not independently confirmed by a plant pathologist.

## Rebuild on Windows

Use the pinned Python environment in [deployment](deployment.md). These commands create a fresh cache, run directories and release outside the checkout. The image downloaders can resume. Do not reuse completed experiment directories. Back up any previous experiments before starting a clean reproduction.

```powershell
$base = "$env:LOCALAPPDATA\LeafLensAI"
$py = "$base\venv\Scripts\python.exe"
$prep = "$base\prepared\field-v1"
$run = "$base\runs\tomato-field-v1"
$env:TF_NUM_INTRAOP_THREADS = "2"
$env:TF_NUM_INTEROP_THREADS = "1"
$env:OMP_NUM_THREADS = "2"
$env:OPENBLAS_NUM_THREADS = "1"
& $py -m leaflens.field_data
& $py -m leaflens.external --fetch-plantdoc
& $py -m leaflens.external --fetch-training
& $py -m leaflens.prepare_field
& $py -m leaflens.transfer --prepared "$prep" --run "$run" --epochs 20 --patience 5 --batch-size 24
& $py -m leaflens.verify --prepared "$prep" --run "$run" --root "$base\data"
& $py -m leaflens.embeddings
& $py -m leaflens.field_head
& $py -m leaflens.evaluate --prepared "$prep" --runs "$run" "$base\runs\tomato-dino-v1" --out "$base\releases\field-v1"
```

The cache uses 192 px RGB with EXIF correction and bilinear resize. The first candidate combines four scales of frozen MobileNetV2 features with a trained neural head. Only training images receive a second transformed view. The second candidate resizes to 224 px and normalizes with ImageNet channel means and standard deviations. It combines the class token and the per-channel mean and standard deviation of patch tokens from [DINOv2-small](https://huggingface.co/facebook/dinov2-small) using [Xenova's quantized ONNX export](https://huggingface.co/Xenova/dinov2-small). The encoder is frozen. Logistic regression uses training-only standardized features. Validation selects regularization by macro-F1 and fits a temperature by log loss. The exported linear head incorporates scaling and temperature.

Evaluation reruns both classifiers from pixels and checks validation confusion matrices against training records. It selects the higher validation macro-F1 before computing any test predictions. The pre-existing cutoff rule requires 95% accepted accuracy on at least 20% of validation photos. If no cutoff qualifies, all results require review. Test scores cover all eligible photos before the app's separate capture-quality check. The check rejects tiny, low-contrast, poorly exposed or insufficiently green/yellow photos. It can reject real leaves and accept unrelated objects. A heatmap shows sensitivity to masking regions for DINOv2 or gradients for the CNN. Neither indicates lesion boundaries.

## How estimates work

All calculations run in the browser. They use published agronomy tables and user measurements. The image labels contain no irrigation or fertilizer dose targets.

- **Water** applies to in-ground tomato beds. Choose the [Minnesota home garden baseline](https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/growing-tomatoes) of 25.4 mm/week or use [FAO Table 8](https://www.fao.org/4/s2022e/s2022e07.htm) under moderate humidity and wind. Multiply average daily reference ET₀ by 7 and the stage coefficient (0.45, 0.75, 1.15 or 0.8). Subtract effective rain in mm, multiply by bed area in m² and subtract net irrigation in litres. Floor at zero. The result is a weekly water balance. Check actual soil moisture before irrigating. The calculation omits stored soil water, runoff losses and local stresses.
- **Elements** require the remaining lab-recommended N, P₂O₅ and K₂O rates in kg/ha. Multiply each by bed area / 10 for grams per bed. Use [Penn State conversions](https://extension.psu.edu/how-much-phosphorus-and-potassium-are-really-in-your-fertilizer) of 0.44 and 0.83 for elemental P and K. Product weight and application timing require the fertilizer label and local guidance.
- **Leaf tests** compare user-entered concentrations against [University of Missouri tomato tissue ranges](https://ipm.missouri.edu/mpg/2022/2/tomatoTissueSampling-PB/). The six macronutrients use percent and the six trace elements use ppm. Missing values remain unknown. Follow the sampling protocol and ranges supplied by the testing lab.
- **Condition guide** entries link to the specific university extension or integrated pest management source. Symptoms can overlap. Confirm before removing a plant, changing fertilizer or using a pesticide.
