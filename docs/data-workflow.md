# Data workflow

This document covers the original PlantVillage model. See [field training](field-training.md) for the current default.

**Run tomato-v1** uses 18,160 original PlantVillage tomato colour photos downloaded on 24 December 2026. The source images remain unchanged. [Reproduce the preparation and training](training.md).

## Source and terms

The [PlantVillage collection](https://arxiv.org/abs/1511.08060) is credited to David P. Hughes and Marcel Salathé. We used the [colour folders](https://github.com/spMohanty/PlantVillage-Dataset/tree/7f7ecc7e1eaca78107e3affe7cb5abd9427e139a/raw/color) and [leaf mapping](https://github.com/spMohanty/PlantVillage-Dataset/blob/7f7ecc7e1eaca78107e3affe7cb5abd9427e139a/leaf_grouping/leaf-map.json) associated with [Mohanty, Hughes and Salathé (2016)](https://doi.org/10.3389/fpls.2016.01419).

The [dataset card](https://huggingface.co/datasets/mohanty/PlantVillage) lists [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Credit the authors, link the license, identify changes and preserve ShareAlike terms when distributing adaptations. The original authors also specify the same license for algorithms trained on this data. Keep that notice with any shared model.

The dataset directory contains the acquisition receipt in `SOURCE.txt`. The revision is `7f7ecc7e1eaca78107e3affe7cb5abd9427e139a`. Preparation verifies the receipt's aggregate SHA-256 over source paths and file digests. The receipt refers to selected files from a sparse Git checkout, so there is no ZIP archive.

Keep originals read-only and outside the OneDrive workspace. Git ignore rules affect Git only. They do not turn off file synchronization.

## Recorded audit and split

All images decoded. The split retained 17,709 records in 3,841 groups and excluded 451. Exclusions include 14 repeated pixel copies, 4 records with conflicting labels in their groups, 4 with insufficient grouping information and 429 capture-sequence boundary frames. No source files were removed.

| Partition | Images | Use |
| --- | ---: | --- |
| Training | 12,409 | Update weights, with random flips and transposes |
| Validation | 2,647 | Choose the checkpoint by loss and verify the saved result |
| Test | 2,653 | Scored once for both models after selection and threshold locking |

The training, validation and test partitions have 2,340, 751 and 750 groups respectively. Large capture-sequence blocks tend to enter training early under this assignment rule. Training contains 3,781 sequence-grouped images, validation 38 and test 53. These partitions balance class counts approximately, but their capture sources differ.

Of the retained images, 11,411 match a published leaf ID directly. Another 1,404 target-spot photos match after converting the filename prefix `com.g_tgs_fl` to the published `com.g_fl`. We grouped 1,022 by numbered leaf and 3,872 by capture sequence. The latter two rules are estimates. A physical leaf may still appear in multiple groups, especially in the mosaic virus class, which has no published leaf IDs here.

For capture sequences, assign the numeric frame to a block of 40 within its series and exclude offsets 0 through 3 as a buffer. For numbered leaves, group related views and days by the integer leaf number. Compare decoded images by SHA-256. Link similar pairs at 64-bit difference-hash distance at most 3 and mean absolute RGB difference at most 12 on the resized arrays. This found four candidate pairs. Similarity checks cannot identify every related pair.

Merge links transitively. Within each label, shuffle groups with seed 42, process the largest first and assign each to the split with the largest remaining image deficit against targets of 70%, 15% and 15%. Check all 10 classes are represented in every split. The manifest includes excluded rows and reasons.

## Checklist for a future revision

1. Select only the tomato portion of the verified colour release. Do not combine other representations of the same image.
2. Record relative source path, source label, file checksum, dimensions, decode result and any supplied physical-leaf identifier. Record skipped files and reasons. Preserve originals.
3. Compare file hashes and decoded pixels. Review near-duplicates and conflicting labels. A different filename does not imply an independent sample.
4. Join all related records into one group. If reliable leaf identifiers are missing, document the limits of any grouping proxy. Do not claim physical-leaf separation without evidence.
5. Sort the accepted original labels deterministically. Assign contiguous indices from zero, save both directions and test a round-trip. Never infer label order from a filesystem listing.

## Split and verify

Use a fixed seed to assign whole groups to train, validation or test, preserving class representation where possible. Save the split for every accepted file. Fail if a file, duplicate group or known leaf spans splits. Report class counts, group counts, exclusions and any coverage gaps. A repeat run over the same input must reproduce the map and manifest.

**Why groups matter.** Two photographs of the same leaf can share a distinctive edge or spot. If one appears in training and the other in testing, a model can recognize that leaf without learning to generalize. Keep them together.

Train on the training portion only. Random augmentations belong there. Use deterministic validation data to choose checkpoints and the uncertainty policy. Reserve test data for final reporting. Keep independent, permissioned and labelled field photos separate from all three partitions.

## Reacquiring the original PlantVillage photos

The local copy already exists. For a fresh machine, copying the verified local `data\PlantVillage` folder preserves the original receipt. An alternative is a sparse checkout of the pinned public repository with Git. The tomato photographs alone contain 287,949,515 bytes. Git transfer and disk usage vary. Only run the following after allowing a large download. No unrelated directory is reused.

```powershell
$destination = "$env:LOCALAPPDATA\LeafLensAI\data\PlantVillage"
if (Test-Path -LiteralPath $destination) { throw "Data folder already exists" }
git clone --filter=blob:none --no-checkout --single-branch https://github.com/spMohanty/PlantVillage-Dataset.git $destination
if ($LASTEXITCODE) { throw "Clone failed" }
git -C $destination sparse-checkout set --no-cone '/raw/color/Tomato___*/'
if ($LASTEXITCODE) { throw "Sparse checkout setup failed" }
git -C $destination checkout --detach 7f7ecc7e1eaca78107e3affe7cb5abd9427e139a
if ($LASTEXITCODE) { throw "Pinned checkout failed" }
```

Follow [training](training.md) to audit and prepare. Preparation verifies the pinned source digest `afa815a0c0d99f15bce7d4217bc25b265d9e88db40c1f7fa2ea0c83f6fa9ff0e`. The extras `SOURCE.txt` and `sample.jpg` are packaged separately from model inputs. Keep source credits with any copy.

## External evaluation sources

Both checks were performed after locking the original CNN, class order and threshold. No external photos entered training or threshold selection. Download commands and instructions for independent user-labelled folders are in the [training guide](training.md).

- **Bangladesh field sample.** Nure Alam Siddiki Rachin and Nasim Mahmud Likhon, [Tomato Leaf Disease Classification Dataset, version 2](https://doi.org/10.17632/jttrv2w27r.2), 2025, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The authors describe photos captured in agricultural regions of Bangladesh in March 2025. We matched bacterial spot, early blight, late blight, healthy and yellow leaf curl virus using the published names and counts. The bacterial spot folder has a spelling error on the source. We excluded leaf miner and magnesium deficiency as unsupported classes. Within each matching class, order by SHA-256 of `42:` followed by the public file ID, and take the first 20. All 100 originals matched the published SHA-256 values, totaling 9,288,343 bytes. One possible near-duplicate was rejected before scoring. The files were renamed by ID and placed in folders matching the class map.
- **PlantDoc web photos.** Singh et al., [PlantDoc](https://doi.org/10.1145/3371158.3371196), [repository snapshot](https://github.com/pratikkayal/PlantDoc-Dataset/tree/5467f6012d78d1c446145d5f582da6096f852ae8), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We selected every test image in the six tomato folders matching bacterial spot, early blight, late blight, leaf mold, Septoria leaf spot and tomato mosaic virus. All 55 matched their Git blob IDs. The files were renamed and reorganized without editing the image contents. Web sourcing and uncertain collection conditions limit interpretation.
- **Checks.** Each sample has a `source.json` receipt outside the repository. `leaflens.external` accepts exact class folders only, decodes each file, rejects decoded-pixel duplicates and excludes possible near-duplicates at 64-bit difference-hash distance ≤3 against the PlantVillage manifest and previously accepted external images in that run. This conservative heuristic can exclude distinct images or miss related photos. The two external sets are reported separately. Their shared-label scope cannot measure unknown-class rejection.

The [model card](model-card.md) reports all eligible cases, including those flagged uncertain. The authors' labels are used as supplied. These retrospective samples cannot establish performance on a particular farm.
