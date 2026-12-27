# LeafLens AI architecture

The app runs as one local FastAPI process and a browser. Offline training, online inference and feedback are separate. Nothing retrains while a student uses the app.

```mermaid
flowchart TD
  A[PlantVillage tomato colour photos] --> B[Audit and grouped manifest]
  B --> C[Training photos and training-only augmentation]
  C --> D[CNN and frozen MobileNetV2 features]
  D --> E[Best checkpoint by validation loss]
  B -->|Validation| F[Verify, compare macro-F1 and set cutoffs]
  E --> F
  F --> G[Locked selection]
  B -->|Held-out test| H[Final reports]
  G --> H
  G --> I[Verified local release]
  I --> J[Cached predictor in FastAPI]
  K[External labelled samples] --> L[Separate evaluation]
  I --> L
  M[React photo preview] -->|Analyze| N[Multipart checks and Pillow decode]
  N --> J
  J --> O[Top three scores, uncertainty and optional Grad-CAM]
  O --> M
  M -->|Optional vote| P[SQLite counts only]
```

The diagram shows the original PlantVillage workflow. The [field workflow](field-training.md) adds verified Bangladesh and PlantDoc data, a multiscale MobileNetV2 model and a DINOv2 classifier. The field model receives 192 px RGB. The selected DINOv2 encoder is pinned by SHA-256, then a trained Keras head ranks ten outputs. A 4 ? 4 occlusion map measures the score drop from replacing each tile with the average RGB colour. The browser computes water and nutrients locally.

## Why one image pipeline matters

A photo becomes a grid of numbers. A network can give a very different answer if one code path swaps colour channels or scales the numbers twice. `leaflens.images.rgb_pixels` reads orientation, converts to RGB and bilinearly resizes to the configured square. Both original PlantVillage models receive 64 × 64 × 3 unsigned bytes. CNN scaling and the extra MobileNetV2 resize and scaling live inside their respective models. Verification reopens all validation originals, compares their hashes and pixel arrays with the cache and scores with `predict_on_batch`. The API and external evaluator use that same inference graph.

The learned scores have meaning only in the saved class order. `leaflens.inference.load_release` checks model, class map, configuration, data summary, selection and verification hashes against `release.json`. It checks label indices, shapes, dtype, version, checkpoint identity, validation count, accuracy and threshold. These checks detect accidental mismatch. They do not authenticate a maliciously replaced release. Load only trusted local files.

## HTTP contract

FastAPI loads the default release and, when available alongside Field, the original CNN. The model-dependent routes use the default unless the query includes `mode=studio`. Its lifespan keeps the model alive across requests. A missing or inconsistent bundle leaves the server available for preview. Model-dependent routes return `503` with `detail.code` equal to `model_not_ready`.

| Method and path | Input | Result |
| --- | --- | --- |
| GET `/health` | None | API status, app version, model readiness and version |
| GET `/guide` | None | All twelve notes, links, cause, management, prevention and available reference photo sources |
| GET `/example/{label}` | Listed class ID | A digest-checked public validation image or 404 |
| GET `/classes` | None | Ordered entries with index, source label, readable name, note, citation, plus threshold and model version |
| GET `/sample` | None | Verified validation JPEG with `X-Sample-Label` or 404 |
| POST `/predict` | One multipart `file` field. Optional query `explain=true` | Version, health_pattern (healthy_like or possible_stress), report, top three candidates with scores and source links, uncertainty and threshold. Optional transparent PNG data URL in `heatmap` |
| POST `/feedback` | JSON with `model_version`, `label` and Boolean `helpful` | Increment one aggregate count. Reject unknown fields and mismatched classes or versions |

The live [OpenAPI page](http://127.0.0.1:8000/docs) describes request inputs. The [guide](../leaflens/guide.py) maps source identifiers to educational notes with links to extension publications. It does not select or reorder the classes.

## Limits, privacy and failures

- One analysis runs at a time to bound peak CPU and RAM. A worker thread decodes and predicts. The browser can cancel its wait. A running CPU calculation may complete after cancellation.
- Both declared and streamed sizes are limited. A file can be at most 8 MiB and its multipart envelope has 64 KiB extra. The parser keeps the body in RAM. It closes partial files on failure. Pillow accepts a single still JPEG or PNG, checks the claimed MIME type and enforces 16 million pixels. It verifies the file and reopens it for a full decode.
- Invalid form, empty or truncated upload gives 400. Excess bytes or pixels gives 413. Unsupported or mismatched type gives 415. Decode errors and basic capture-quality failures give 422. An inference failure gives 503 without predictions. Custom upload errors contain `detail.code` and a readable `detail.message`.
- The browser releases temporary preview URLs and stops camera tracks when the camera closes. Photos are sent only to the loopback server on explicit analysis. The app writes no original uploads or prediction history. The optional vote records model version, class, helpful flag and count in `%LOCALAPPDATA%\LeafLensAI\feedback.sqlite3`.
- Grad-CAM differentiates the top class logit against the CNN's last spatial activation and averages gradients over spatial positions to weight the channels. The positive weighted sum is a coarse 4 × 4 grid. The transparent overlay is stretched back to the oriented photo ratio. Zero or unsupported maps return null. No uploaded pixels are encoded in the overlay.

See [training](training.md), [evaluation](model-card.md), [tests](testing.md) and [deployment](deployment.md).
