# Software requirements specification

LeafLens AI is an educational prototype for a student or demonstrator exploring twelve tomato leaf conditions across two ten-class releases. It runs locally on Windows. A ranking carries no diagnostic or treatment authority. Users should be able to see when the model is unavailable, how images are handled and why high scores may be misleading.

## Functional requirements and acceptance evidence

| ID | Requirement | Acceptance check |
| --- | --- | --- |
| F1 | Attribute a pinned tomato colour collection, derive class order from accepted folders, and detect unreadable or duplicate images | Audit, saved class map, exclusions, source digests and deterministic manifest. See [data workflow](data-workflow.md) |
| F2 | Keep related photos together and augment training only | Validate known leaf keys, groups and hashes across partitions. Document missing leaf IDs |
| F3 | Support CNN and MobileNetV2 training with seeds, configurable epochs, early stopping and best checkpoints | Reopen saved models in separate processes and reproduce validation results. [Training](training.md) |
| F4 | Select using validation and report held-out and field-sample performance | [Model card](model-card.md) includes accuracy, class precision and recall, macro-F1, confusion matrices, uncertainty and coverage |
| F5 | Serve health, ordered classes and real multipart predictions from a cached verified release | The same image yields identical ranked scores directly and over the API. Missing artifacts yield a clear 503 without guesses |
| F6 | Provide local JPG/PNG preview, camera, change, removal, explicit analysis, loading, cancellation and retry | Run the [browser checks](testing.md) and verify rejection of invalid input. No user image submitted during preview |
| F7 | Explain outputs responsibly | Display three scores, uncertainty, version, external failure warning, optional Grad-CAM and cited notes without pesticide dosage |
| F8 | Gather optional feedback without image collection | Yes or No increments only a versioned class counter. Reject extra fields. Feedback does not change the classifier |
| F9 | Compare signs, causes, prevention and conditional management | Search the field guide, switch visual matches and compare source labels |
| F10 | Keep measured care inputs separate from model scores | Verify water balance, area conversion, elemental quantities and tissue thresholds using `web/tests/care.mjs` |
| F11 | Train on verified real-world examples and preserve previous test IDs | See [field training](field-training.md) and [selection](reports/field/selection.json) |

## Nonfunctional requirements

- **Privacy and reliability**. Bind only to loopback. Keep uploaded images in memory. Limit request size, formats, pixel count and concurrent inference. See [HTTP contract](architecture.md).
- **Usability**. Provide text status in addition to colour, keyboard-operable buttons, focus indicators, labelled dialogs and responsive controls. Provide an upload option when camera permission is unavailable.
- **Reproducibility**. Keep tested Python and Node dependencies pinned, use isolated environments, record hashes and expose PowerShell setup and experiment instructions.
- **Hardware**. Run on the tested Windows CPU laptop. Support explicit GPU selection on a compatible runtime. Fail clearly when a requested GPU is unavailable.

## Boundaries

Supported classes are defined by `classes.json`. Mixed infections, non-tomato images, unknown conditions and photographs from unseen settings can produce misleading scores. Published field data provide a retrospective test. A prospective local field study, GPU validation, physical mobile-camera testing and public production deployment remain outside the verified results.
