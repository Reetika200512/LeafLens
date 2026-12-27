# Windows PowerShell setup and local deployment

## Existing installation

The repository is under OneDrive. The Python runtime, isolated package environment and local wheel cache live under `%LOCALAPPDATA%\LeafLensAI`, outside the synced source folder. They are separate from system Python. The [README](../README.md) has the start command for this computer.

## Fresh checkout

For the 14-crop dashboard, follow [multi-crop installation](crop-tools.md) after installing the ML requirements. Keep both tomato releases for field and studio modes. The [updated field model](model-card.md) uses the original verified encoder and the new `tomato-kernel-v2` weights.

Use Windows x64, Python 3.13, Git, Node and npm. The tested versions are in the [test record](testing.md). For a new Node installation use a supported [Node LTS release](https://nodejs.org/en/about/previous-releases), such as 24.x. The existing Node 25 installation passed the local build but is end of life. Check the [Vite engine requirements](https://vite.dev/guide/) before changing versions.

1. Start PowerShell in the project root and check the tools.

```powershell
py -0p
git --version
node --version
npm.cmd --version
```

2. Choose a compatible interpreter. If `py -3.13` is available, run the first block. If this machine has only the separate runtime from milestone 1, run the second block instead. Use a fresh folder for a new environment. Do not reuse an unrelated `.venv`.

```powershell
py -3.13 -m venv .venv
```

```powershell
& "$env:LOCALAPPDATA\LeafLensAI\python-3.13.17\tools\python.exe" -m venv .venv
```

If neither is available, obtain a standard 64-bit Python 3.13 runtime from [Python for Windows](https://www.python.org/downloads/windows/). With the Python install manager, `pymanager install 3.13` installs it. Avoid creating the environment with Python 3.15. The selected [TensorFlow release](https://pypi.org/project/tensorflow/2.21.0/#files) has a Windows wheel for 3.13.

3. Install the preview and test dependencies. The smaller lock runs the UI and unavailable-model tests. For predictions, also complete the full environment and release steps below before starting the server. The following commands use package registries on a cold cache. The Python lock files contain hashes for Windows x64 wheels. A different platform needs its own tested lock file.

```powershell
$py = (Resolve-Path .\.venv\Scripts\python.exe).Path
& $py -m pip install --only-binary=:all: --require-hashes -r requirements.txt
& $py -m pip check
npm.cmd --prefix web ci --ignore-scripts --no-audit --no-fund
npm.cmd --prefix web run build
& $py -m pytest -q -W error
```

4. Run the static frontend and API on the same local port. No global Python package installation, execution policy change or environment activation is needed. In PowerShell, `&` runs the executable stored in `$py`.

```powershell
& $py -m uvicorn leaflens.api:app --host 127.0.0.1 --port 8000
```

Open [the app](http://127.0.0.1:8000/). If the home page returns 404 while [health](http://127.0.0.1:8000/health) works, build the web folder and restart the server. FastAPI checks for the built site at startup. If port 8000 is busy, check whether the app is already running before starting another copy.

## Full environment for training and prediction

The full lock includes the smaller lock. The TensorFlow wheel alone is about 351 MB. The full environment is already installed for this project. To repeat the install from this machine's cache with no downloads, set `$py` to the target virtual environment and run the following.

```powershell
$wheels = "$env:LOCALAPPDATA\LeafLensAI\wheel-cache"
& $py -m pip install --no-index --find-links $wheels --require-hashes -r requirements-ml.txt
& $py -m pip check
& $py .\scripts\check_ml.py
```

On a fresh machine, only after agreeing to the large download, run `& $py -m pip install --only-binary=:all: --require-hashes -r requirements-ml.txt` and repeat the checks. No pretrained weights or dataset are installed by these commands.

The tested path runs on CPU. For optional NVIDIA acceleration, a separate Linux or WSL2 environment with compatible hardware and drivers will need validation. See [TensorFlow's installation guide](https://www.tensorflow.org/install/pip). The Windows lock cannot install Linux binaries.

## Install or switch the local release

The default package is `%LOCALAPPDATA%\LeafLensAI\releases\field-v1`. See [field training](field-training.md) to reproduce it. Keep the original `tomato-v1` alongside it to enable plain-background mode. If field-v1 is absent, the app uses tomato-v1. For a new machine, either copy each entire folder from a trusted source including `SOURCE.txt`, or produce a new package with the [field steps](field-training.md) and [original training steps](training.md). The data and checkpoints are deliberately excluded from Git. Prediction requires the full ML environment. Inference works without the original training photos or the prepared pixel cache. Guide photos are optional and load from the original local datasets when available.

Use the existing release by default. To choose another trusted release, set `$env:LEAFLENS_RELEASE` to its absolute folder path before starting Uvicorn. A release is loaded once at startup. Stop the previous server with Ctrl+C and start it again after switching. The following uses the default package.

```powershell
$env:LEAFLENS_RELEASE = "$env:LOCALAPPDATA\LeafLensAI\releases\field-v1"
Get-Content "$env:LEAFLENS_RELEASE\release.json"
& $py -m uvicorn leaflens.api:app --host 127.0.0.1 --port 8000
```

In another terminal run `Invoke-RestMethod http://127.0.0.1:8000/health`. Expect `model_ready` true. Check the startup terminal if it is false. Verify the interpreter contains TensorFlow, that the path points to the directory containing `release.json`, and that all files belong to the same release. Restore a trusted package if files changed. Do not edit checksums to force acceptance.

The shortcut `.\scripts\start.ps1` chooses the existing LeafLensAI virtual environment first, then the repository's `.venv`. It builds missing web assets with already-installed packages. It does not install tools or download weights. If local scripts are restricted, run the Uvicorn command directly.

## Editing the frontend

With FastAPI running on 8000, use `npm.cmd --prefix web run dev` in a second terminal and open [Vite](http://127.0.0.1:5173/). The proxy forwards API routes to FastAPI. After editing, rebuild the web bundle and refresh the local app. Keep both services bound to the loopback address. Public deployment and remote storage are outside this milestone.

## Deployment limits

Use one local process to avoid loading multiple TensorFlow copies. The camera is requested only on user action on the loopback origin. The local server does not implement user authentication, remote rate limiting or HTTPS. Do not expose it to a public network. The external evidence in the [model card](model-card.md) also rules out using this release for operational diagnosis.
