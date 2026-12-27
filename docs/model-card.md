# LeafLens AI model card

## Tomato field model v2

The current field classifier uses DINOv2 with a kernel ridge classifier trained on 2,444 field photos. The frozen encoder supplies three 384-element blocks. Each block is standardized with training statistics and normalized to unit length before concatenation. The classifier uses a radial basis kernel with gamma 0.5 and regularization 0.1. These settings gave the highest [validation macro-F1](reports/kernel/metrics.json) among the 12 recorded combinations. Temperature scaling used validation images only.

The model matched 414 of 611 validation labels and [116 of 193 test labels](reports/kernel/test.json). Test macro-F1 rose from 0.538 to 0.576. These are the same holdouts used in earlier comparisons. The change needs confirmation on independent farms. The original exact-label acceptance rule still flags all field results for review.

The API reports a separate `health_screen` on field v2. A healthy score of at least 0.90 yields `healthy_like`. A healthy score of at most 0.10 yields `possible_stress`. Other images require review. This groups the existing model scores without making a second disease prediction.

| Split | Healthy calls | Stress calls | Review | Correct among calls |
| --- | ---: | ---: | ---: | ---: |
| Validation | 15 | 497 | 99 | 508/512 |
| Test | 8 | 156 | 29 | 164/164 |

Only eight test images received a healthy call. The observed agreement gives no guarantee on new plants. Live scan checks three consecutive views of the same subject and keeps the last frame. This is a consistency check only. It never boosts the score. For the field camera the leading score must reach 0.35 with a 0.10 margin for automatic capture. This controls when the camera pauses and leaves the disease acceptance rule unchanged.

To reproduce, complete the original [field training](field-training.md) and retain its cache, verified encoder and release. Use a clean run directory for the following steps.

```powershell
& $py -m leaflens.field_kernel
& $py -m leaflens.field_kernel --install
```

Restart the server after installation. The new release is stored separately. Set `LEAFLENS_RELEASE` to the original field release directory to select v1 explicitly.

## Original field model

**`tomato-dino-v1` always requires review.** The field classifier compares ten visual patterns. No score cutoff reached the validation target of at least 95% accepted accuracy at 20% coverage. The saved 1.01 threshold flags all results. Users can compare the top three possibilities and consult the linked management guidance. The system cannot identify species, reliably detect mixed symptoms or measure disease severity.

| Candidate | Validation accuracy | Validation macro-F1 | All test images | Bangladesh | PlantDoc |
| --- | ---: | ---: | ---: | ---: | ---: |
| [DINOv2 + linear head](reports/field/test-tomato-dino-v1.json) | 65.14% | 0.6193 | 108/193 (55.96%) | 78/138 | 30/55 |
| [Multiscale MobileNetV2](reports/field/test-tomato-field-v1.json) | 59.74% | 0.5385 | 103/193 (53.37%) | 81/138 | 22/55 |

The [validation comparison](reports/field/selection.json) selected DINOv2 by macro-F1. The [test confusion matrix](reports/field/test-tomato-dino-v1.csv) gives the following breakdown when the ten predictions are grouped into healthy and all other labels. This is a summary of the same model's predictions. There is no separately trained health model.

| Source label | Predicted healthy | Predicted other |
| --- | ---: | ---: |
| Healthy | 19 | 1 |
| Other condition | 4 | 169 |

Only 20 examples were labeled healthy. Four of the 23 healthy predictions missed problems. All healthy test examples came from the Bangladesh dataset. The model matched 17/20 magnesium deficiency labels but identified only 5/29 bacterial spot labels. It confused 12 late blight photos with early blight. The built-in validation example is labeled bacterial spot but the model ranks leaf miner damage first. The app displays this discrepancy.

The [field workflow](field-training.md) reserved examples before training, but both sources also contribute training images. Neither source serves as an independent test of unseen farms. The five original Bangladesh labels now have 98 eligible test images, with 49 correct. Different exclusion rules, training sources and labels limit comparison with the previous experiment. Reported accuracies are before the app's capture checks, which rejected none of the 193 test photos. These numbers are unsuitable as guarantees of diagnosis.

## PlantVillage model ? optional mode

**Version `tomato-cnn-v2`** was selected on PlantVillage validation data. Both the custom CNN and the MobileNetV2 classifier were trained, saved and verified on CPU. This prototype supports classroom exploration of ten tomato leaf classes. **It performed poorly on external photos, including many with high scores.** Do not use it to diagnose plants, choose treatments or rule out disease.

## Held-out and external results

| Model and set | Correct | Accuracy | Macro-F1 | Score cutoff | Coverage | Accuracy above cutoff |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [CNN, PlantVillage test](reports/test-tomato-cnn-v2.json) | 2,476 / 2,653 | 93.33% | 0.9237 | 0.56 | 94.61% | 95.78% |
| [MobileNetV2, PlantVillage test](reports/test-tomato-mobile-v1.json) | 2,388 / 2,653 | 90.01% | 0.8733 | 0.86 | 82.59% | 96.39% |
| [CNN, Bangladesh field sample](reports/bangladesh-results.json) | 17 / 99 | 17.17% | 0.0782 | 0.56 | 94.95% | 18.09% |
| [CNN, PlantDoc web sample](reports/plantdoc-results.json) | 11 / 55 | 20.00% | 0.0990 | 0.56 | 89.09% | 22.45% |

Each accuracy includes all eligible images, including uncertain ones. Macro-F1 averages the F1 of each class represented in the reference labels. Predictions can use all ten outputs on every set. The external samples cover five and six classes respectively, with different class mixes, so their macro-F1 values have different denominators.

**Coverage** is the fraction with a top score at or above the cutoff. On validation, we searched 0.50 through 0.99 in 0.01 increments for the lowest cutoff with at least 95% accepted accuracy and at least 20% coverage. If none qualify, the policy flags all results. [Selection and cutoffs](reports/selection.json) were recorded before opening the test split. The CNN flagged 143 of 2,653 test predictions, MobileNetV2 flagged 462. The UI still displays ranked candidates when uncertain. Softmax scores are uncalibrated.

### What failed outside PlantVillage

On the [Bangladesh collection](https://data.mendeley.com/datasets/jttrv2w27r/2), 100 photos were selected by a seeded rule. A possible near-duplicate was excluded. The CNN chose late blight on 67 of the remaining 99 photos. It recognized 17 of 20 true late blight photos and **none of the 79 other photos**. Of 94 results above the cutoff, only 17 were correct. On the [PlantDoc](https://github.com/pratikkayal/PlantDoc-Dataset) sample the CNN chose late blight 38 times and correctly classified only 11 of the 49 above-cutoff cases. The cutoff often misses unfamiliar inputs.

These tests use public source labels. We did not independently confirm them or perform a prospective local farm trial. Background, lighting, camera, image resolution, mixed symptoms and label definitions can vary. The data do not establish which difference caused each failure. A future study should reserve newly collected sites and plants for testing, include unrelated inputs, and verify reference labels independently. The present model always ranks one of its ten classes, even for another crop. Grad-CAM provides a coarse view of score sensitivity and cannot identify lesion boundaries.

## Selecting the checkpoint

| Run | Completed epochs | Selected epoch | Validation loss | Accuracy | Macro-F1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Initial CNN | 7 of 12 | 3 | 0.4137 | 85.83% | 0.8269 |
| Fine-tuned CNN | 8 of 8 | 8 | 0.2112 | 92.75% | 0.9130 |
| Frozen MobileNetV2 with trained head | 12 of 12 | 10 | 0.3474 | 89.84% | 0.8750 |

Early stopping ended the first run after four epochs without a lower validation loss. The second started from epoch 3 with a fresh optimizer at one quarter of the initial learning rate. Epoch 6 in the second run had slightly higher accuracy, but epoch 8 had the lowest loss, our selection criterion.

![Training and validation accuracy by epoch with selected checkpoints marked](training-curves.svg)


Within each run the lowest validation loss selected the checkpoint. Between the two final candidates we selected the highest validation macro-F1, which gives equal weight to each class. Validation had 2,647 images. The CNN classified 2,455 correctly and MobileNetV2 classified 2,378 correctly.

## CNN results by class on the PlantVillage test split

Rows follow the saved class order. Precision asks how often a prediction of this class was right. Recall asks how many true examples the model recognized. Support is the number of reference photos.

| Index | Class | Support | Precision | Recall | F1 |
| ---: | --- | ---: | ---: | ---: | ---: |
| 0 | Bacterial spot | 319 | 0.943 | 0.934 | 0.939 |
| 1 | Early blight | 148 | 0.774 | 0.858 | 0.814 |
| 2 | Late blight | 277 | 0.872 | 0.884 | 0.878 |
| 3 | Leaf mold | 144 | 0.944 | 0.944 | 0.944 |
| 4 | Septoria leaf spot | 252 | 0.950 | 0.905 | 0.927 |
| 5 | Two-spotted spider mite | 252 | 0.948 | 0.944 | 0.946 |
| 6 | Target spot | 208 | 0.870 | 0.933 | 0.900 |
| 7 | Tomato yellow leaf curl virus | 764 | 0.984 | 0.945 | 0.964 |
| 8 | Tomato mosaic virus | 52 | 0.881 | 1.000 | 0.937 |
| 9 | Healthy | 237 | 0.979 | 0.996 | 0.987 |

Early blight had the lowest F1. The CNN confused 20 late blight photos with early blight. Open the [CNN confusion matrix](reports/test-tomato-cnn-v2.csv) or [MobileNetV2 confusion matrix](reports/test-tomato-mobile-v1.csv) with actual classes in rows and predictions in columns. All reports include class-wise scores, counts and label order. Small supports and incomplete physical-leaf IDs limit generalization claims.

## Reproducibility and credit

- Train on 12,409 [PlantVillage tomato colour photos](data-workflow.md). Both models use seed 42, batch order controlled by a seeded generator, TensorFlow 2.21.0 and Keras 3.14.0 on CPU.
- CNN has six convolution layers, 125,274 parameters and batches of 64. It rescales 64 × 64 RGB bytes by 1/255. Initial training ran for 168.4 seconds and fine-tuning for 158.6 seconds on this laptop.
- MobileNetV2 uses a frozen ImageNet encoder and trainable classification head. It has 2,593,610 parameters, 333,066 trainable. The 64 × 64 RGB input is internally resized to 128 × 128 and scaled to [−1, 1]. It used batches of 32 and ran for 293.6 seconds including feature extraction.
- The release directory is `%LOCALAPPDATA%\LeafLensAI\releases\tomato-v1`. Its CNN checkpoint SHA-256 is `b371ac6ee9c6e5294b847519b72af9fd6dbabdd03ddc58ef01ed6f374e95b24b`. Keep the matching map, verification and selection records together.
- See the [training guide](training.md) and [source terms](data-workflow.md). Credit PlantVillage, Hughes and Salathé, and Mohanty et al. Retain the [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) terms and attribution with the derived model.
