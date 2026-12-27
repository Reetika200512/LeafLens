# Train, compare and release the tomato classifiers on Windows

This document covers the original PlantVillage model. See [field training](field-training.md) for the current default.

Run PowerShell from the repository root. The existing environment contains the pinned versions in `requirements-ml.txt`. For a fresh installation see the [setup guide](deployment.md). Keep images and artifacts outside OneDrive.

## Check the existing result

```powershell
$homeDir = "$env:LOCALAPPDATA\LeafLensAI"
$py = "$homeDir\venv\Scripts\python.exe"
$run = "$homeDir\runs\tomato-cnn-v2"
& $py -m pytest -q -W error
& $py -m leaflens.verify --run $run
Get-Content "$run\validation.json"
```

The verifier runs on CPU. It checks the checkpoint and class-map hashes, reopens the original validation photos, checks the hashes and resized pixels against the cache, then measures accuracy using the reloaded model. This verifier does not read test photos. The original study already ran its test evaluation. Use only trusted local model files.

## Rebuild and retrain

Use a new output directory each time. The existing photos are under `$homeDir\data\PlantVillage\raw\color`. If moving to another computer, copy the original data directory and its sibling `leaf-map-7f7ecc7e.json`, or pass the matching paths with `--root` and `--leaf-map`. If the leaf map is absent, preparation retrieves the pinned 2.43 MB JSON and verifies its hash. CNN training is offline. MobileNetV2 fetches about 9.4 MB of pinned ImageNet weights only when missing. If using a new repository environment, substitute `$py = (Resolve-Path .\.venv\Scripts\python.exe).Path` for the local interpreter in each block.

```powershell
$homeDir = "$env:LOCALAPPDATA\LeafLensAI"
$py = "$homeDir\venv\Scripts\python.exe"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$data = "$homeDir\prepared\tomato-$stamp"
$run = "$homeDir\runs\tomato-cnn-$stamp"
$env:OMP_NUM_THREADS = "2"
$env:OPENBLAS_NUM_THREADS = "1"

& $py -m leaflens.audit --size 64 --out $data
if ($LASTEXITCODE) { throw "Image audit failed" }
& $py -m leaflens.prepare --out $data --seed 42
if ($LASTEXITCODE) { throw "Data preparation failed" }
& $py -m leaflens.train --prepared $data --run $run --epochs 12 --batch-size 64 --threads 2 --patience 4 --device cpu --seed 42
if ($LASTEXITCODE) { throw "Training or checkpoint verification failed" }
& $py -m leaflens.verify --prepared $data --run $run
if ($LASTEXITCODE) { throw "Source verification failed" }

# Second pass with smaller updates. Keep the original checkpoint intact.
$tuned = "$homeDir\runs\tomato-cnn-tuned-$stamp"
& $py -m leaflens.train --prepared $data --start-from $run --run $tuned --learning-rate 0.0005 --epochs 8 --batch-size 64 --threads 2 --patience 4 --device cpu --seed 42
if ($LASTEXITCODE) { throw "Fine-tuning failed" }
& $py -m leaflens.verify --prepared $data --run $tuned
```

To train again with the existing prepared set, skip the first two steps and set `$data = "$homeDir\prepared\tomato-v1"`. Choose a fresh run directory. A GPU can be requested using `--device gpu` on a compatible TensorFlow installation. This Windows machine uses the verified CPU path.

## Compare transfer learning on the same split

Continue in the same PowerShell session after both CNN passes. Keep your data, run and release paths separate. An existing output directory is never reused for a new model.

```powershell
if ($LASTEXITCODE) { throw "Fine-tuned checkpoint verification failed" }
$mobile = "$homeDir\runs\tomato-mobile-$stamp"
& $py -m leaflens.transfer --prepared $data --run $mobile --epochs 12 --batch-size 32 --threads 2 --patience 4 --device cpu --seed 42
if ($LASTEXITCODE) { throw "Transfer learning failed" }
& $py -m leaflens.verify --prepared $data --run $mobile
if ($LASTEXITCODE) { throw "Transfer verification failed" }
```

The [MobileNetV2](https://keras.io/api/applications/mobilenet/mobilenet_models/) backbone keeps its ImageNet features fixed. It consumes the same 64-pixel source as the CNN. Inside its graph it resizes to 128 pixels and scales to [−1, 1]. Upsampling cannot recover lost details. We cache features for each training image and one seeded transformation. A small head learns to translate these features to tomato classes. Validation uses the original images only. The run records the exact weights URL and SHA-256.

## Lock the decision and evaluate

Use validation to compare candidate runs. Run this final stage once per completed study. After seeing test scores, new model design decisions require a new untouched evaluation set for an independent estimate.

```powershell
$release = "$homeDir\releases\tomato-$stamp"
& $py -m leaflens.evaluate --prepared $data --runs $tuned $mobile --out $release
if ($LASTEXITCODE) { throw "Comparison failed" }
Get-Content "$release\release.json"
$env:LEAFLENS_RELEASE = $release
& $py -m uvicorn leaflens.api:app --host 127.0.0.1 --port 8000
```

Stop any previous demo before starting this server. The web build must already exist. Close the terminal or run `Remove-Item Env:LEAFLENS_RELEASE` after stopping to restore the default release in that shell. Selection uses validation macro-F1. The decision and score thresholds are written first, before any test scoring. The release contains the selected model, input settings, ordered class map, verification records, attribution, checksums, optional validation sample, and both test reports with confusion CSVs. A new run uses its folder name as the API model version.

## Independent photos

Use a new output file for each evaluation. The two study samples are already local. Only on a fresh installation, the optional `& $py -m leaflens.external --fetch-plantdoc` and `& $py -m leaflens.field_sample` commands fetch roughly 16.5 MB and 9.3 MB respectively. See the [sources and selection rules](data-workflow.md). To evaluate a new release, use the same `$data` and `$release` as above.

```powershell
& $py -m leaflens.external --prepared $data --release $release --root "$homeDir\data\plantdoc-six" --out "$homeDir\plantdoc-$stamp.json"
& $py -m leaflens.external --prepared $data --release $release --root "$homeDir\data\bangladesh-v2" --out "$homeDir\bangladesh-$stamp.json"
```

For a future local field study, create one folder per independently confirmed label with its exact name from `classes.json`. Place consented photos inside those folders and pass their parent as `--root` with a fresh `--out` path. Keep the original collection log separately, recording location, capture conditions, leaf identity, date and reference labelling method. Avoid multiple views of the same plant and any tuning on these images. Unknown folder labels cause an error. The report lists rejected images by reason and evaluates the remaining photos at the existing threshold.

## What each step teaches

1. **Audit** reads each original, records image hashes and creates an unaugmented, memory-mapped array of RGB pixels. Pillow corrects EXIF orientation and resizes with bilinear sampling. The network accepts 64 × 64 × 3 unsigned bytes and scales them by 1/255 internally.
2. **Prepare** groups related photos, sorts accepted folder names to make the class map and verifies that no known group or duplicate crosses splits. See the [data workflow](data-workflow.md) for the grouping limitations.
3. **Train** updates the convolution filters in batches of up to 64 images. One epoch visits every training example once. Training alone uses seeded reflections and transposes. Inverse square-root frequency weights reduce the effect of class imbalance. Adam starts at 0.002 with cosine decay to 0.0001. The seed controls initialization, shuffling and augmentation. Framework or hardware differences can still change numerical results.
4. **Select** by the smallest validation cross-entropy loss. Confident errors carry a large penalty. After four epochs without improvement, early stopping can end training. The training command reloads the best file, compares its output with the restored weights and checks validation accuracy.
5. **Verify** in a fresh Python process. Compare the result against the recorded validation score. Report the validation confusion matrix and per-class measures independently of the untouched test set.

The second run starts from the first run's best weights. A fresh Adam optimizer uses one quarter of the original learning rate, with the same cosine schedule scaled to eight epochs. It uses the same data and classes. We compare the two saved checkpoints using validation loss. The test set stays separate from this decision.

## Files to keep together

| Location | Contents |
| --- | --- |
| Prepared directory | `audit.json`, `pixels.npy`, `manifest.csv`, `similar_pairs.csv`, `summary.json`, `classes.json` |
| Run directory | `best.keras`, `classes.json`, `config.json`, `data_summary.json`, `history.csv`, `verification.json`, `validation.json`, `confusion-validation.csv` |

The CSV epoch column starts at zero. The model card and verification record count epochs from one. Keep the class map with the checkpoint so the score columns retain their meaning.
