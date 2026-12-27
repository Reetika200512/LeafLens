# LeafLens AI test record

## Field release verification

- Python suite with warnings treated as errors passed 66 tests. Coverage includes local releases, health screening, photo quality failures, guide entries, deterministic exclusions, forecast handling and verified example digests.
- TypeScript and Vite built the production bundle. `npm.cmd --prefix web run test:care` checks calculated volumes, elemental nutrient conversions, invalid inputs and twelve tissue ranges.
- `npm.cmd --prefix web run test:demo` exercises desktop and mobile Chrome layouts with a simulated camera, API uploads, a field sample, alternative matches, guide search, water and nutrient calculations, tissue entry, a print action, local vote interception, reset and plain-background uncertainty.
- [Field test reports](reports/field) document the two newly trained classifiers. The held-out test covers the same sources as training. Independent field validation remains open.

## Original PlantVillage verification on 26 December 2026, India time

| Check | Verified outcome |
| --- | --- |
| Python dependencies | `pip check` found no broken requirements. The original environment matched 55 pinned entries |
| Python suite | `pytest -q -W error` passed 34 tests, including real-release integration |
| ML runtime | CPU arithmetic and data conversion passed. No TensorFlow GPU was available |
| Frontend | TypeScript and Vite production build passed. `npm.cmd --prefix web ls --depth=0` resolved the pinned dependencies |
| Live HTTP | Local server responded on 127.0.0.1 port 8000. Health reported `model_ready` true and `tomato-cnn-v2`. The sample produced three real scores, headed by bacterial spot |
| Browser | Playwright Core 1.56.1 with local headless Chrome passed at 1280 × 760 and 390 × 844. Both layouts handled a simulated camera, corrupt file, preview, real prediction, heatmap, feedback UI, reset, low-score example and unavailable-model state |
| Independent evaluation | Test confusion totals and diagonal counts agree with the [published results](model-card.md) for both models and both external samples |

## Repeat locally

From the project root, start the [demo](../README.md) in one terminal. In another terminal run the following.

```powershell
$py = "$env:LOCALAPPDATA\LeafLensAI\venv\Scripts\python.exe"
& $py -m pip check
& $py -m pytest -q -W error
npm.cmd --prefix web run build
npm.cmd --prefix web run test:demo
Invoke-RestMethod http://127.0.0.1:8000/health
Invoke-RestMethod http://127.0.0.1:8000/classes
$photo = "$env:LOCALAPPDATA\LeafLensAI\releases\tomato-v1\sample.jpg"
curl.exe --silent --show-error --fail -F "file=@$photo;type=image/jpeg" http://127.0.0.1:8000/predict
```

`tests/test_training.py` covers audit failures, digest ordering, grouping and conflicting labels, reproducibility, training-only transforms, isolation of test rows, checkpoint integrity and metric calculations. `tests/test_evaluation.py` checks threshold ties, universal abstention and sampling consistency.

`tests/test_api.py` intentionally omits startup to check unavailable-model behavior. `tests/test_uploads.py` checks empty, duplicate, truncated, corrupt, oversized, non-multipart and mismatched uploads, including streamed requests without declared length. `tests/test_release.py` checks the trusted local artifact, tamper rejection, consistent label order, ranked scores, probability thresholds, PNG overlay and isolated feedback database. ML or release-dependent checks skip when the corresponding environment or release is absent. A run with skipped integration tests does not verify a trained model.

The browser script uses the installed Chrome executable. Set `LEAFLENS_CHROME` for another local Chromium path. It runs with a disposable profile and simulated camera. Desktop uses the sample button and mobile uses a file upload of the same validation photo. The second validation photo invoked the uncertainty path at approximately 51.3%, below the 56% cutoff. A browser interception handles test votes so they never pollute the student's counts. The actual feedback endpoint runs separately in pytest with a temporary database.

## Data and training checks

Rebuilding from all 18,160 original photos produced identical SHA-256 digests for the audit, pixel cache, manifest, class map, summary and similarity report. No shared known group, leaf key, source hash or decoded-pixel hash crossed training, validation and test. Some identities are estimates as explained in the [data workflow](data-workflow.md).

The verifier checks each source validation photo, pixel conversion, class order, normalized scores and checkpoint digest. The CNN and MobileNetV2 reproduced their training-time validation accuracies. MobileNetV2 initially differed by about 0.23 percentage points when eager and graph resize operations rounded differently. Using the same Keras prediction graph for verification, evaluation and serving restored agreement without changing the acceptance tolerance.

## Limitations

A simulated camera does not test a physical phone or webcam, real permission prompts or lens quality. The two viewport checks do not replace a full accessibility audit. CPU only was tested. No prospective local farm trial or public deployment was performed. External performance is poor.

## Environment

| Component | Observed |
| --- | --- |
| Workspace | Empty at inspection. Git initialized locally on `main` |
| Host | Windows 11 Home Single Language x64, build 26300, PowerShell 5.1 |
| Hardware | Core i3-1115G4, roughly 8 GB RAM, Intel UHD graphics, about 25.5 GiB disk free initially |
| System tools | Git 2.53.0.windows.2, Python 3.15.3, pip 26.3, Node 25.8.0, npm 11.11.0 |
| Isolated runtime | CPython 3.13.17 x64 and pip 26.2.2. Python 3.11 was absent |
| ML stack | TensorFlow 2.21.0, Keras 3.14.0, NumPy 2.4.4, Pillow 12.2.0, scikit-learn 1.8.0 |
| API and tests | FastAPI 0.139.0, Uvicorn 0.49.0, HTTPX 0.28.1, pytest 8.4.2 |
| Web | React 19.2.7, TypeScript 6.0.3, Vite 8.0.16 |

The isolated runtime comes from the [Python NuGet distribution](https://docs.python.org/3.13/using/windows.html#the-nuget-org-packages). See [deployment](deployment.md) for setup and [training](training.md) for the experiment commands.

## Live scanning and field v2

The server tests cover score boundaries, the independent health review, model loading and checking the live report API. The additional browser suite uses a simulated camera stream built from local, labeled reference images. It submits real frames to the local models. Run `npm.cmd --prefix web run test:camera` with the local server running and the field and multi-crop models installed.

Checks at 1280 and 390 pixels cover capture quality, repeated frames, changing the leaf during a scan, the action plan, pause and resume, release of camera tracks, denied access, recovery from a rescan and clearing observations. A simulated stream cannot establish autofocus or permission behavior on a specific physical device.

