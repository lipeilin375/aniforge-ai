#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMFYUI_DIR="${COMFYUI_DIR:-/opt/ComfyUI}"
DATA_DIR="${H3_DATA_DIR:-/root/autodl-tmp/h3}"
PYTHON_BIN="${PYTHON_BIN:-}"
COMFYUI_REF="${COMFYUI_REF:-master}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Run this script as root on an AutoDL GPU instance." >&2
  exit 1
fi

# AutoDL's PyTorch images often activate Conda from .bashrc. Reuse that
# Python/Torch installation inside venvs rather than downloading another CUDA stack.
if [[ -f /root/.bashrc ]]; then
  # shellcheck disable=SC1091
  set +u
  source /root/.bashrc || true
  set -u
fi
if [[ -z "$PYTHON_BIN" ]]; then
  PYTHON_BIN="$(command -v python || command -v python3 || true)"
fi
if [[ -z "$PYTHON_BIN" ]]; then
  echo "Python was not found. Select an AutoDL PyTorch image with Python 3.10+." >&2
  exit 1
fi

echo "[1/7] Installing host utilities..."
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y git curl ffmpeg openssl build-essential python3-venv python3-dev pkg-config libgl1 libglib2.0-0
command -v nvidia-smi >/dev/null || { echo "nvidia-smi is unavailable; use a GPU-enabled AutoDL instance." >&2; exit 1; }
nvidia-smi

echo "[2/7] Checking the preinstalled PyTorch/CUDA runtime..."
"$PYTHON_BIN" - <<'PY'
import sys
try:
    import torch
except Exception as exc:
    raise SystemExit(f"Cannot import the AutoDL image's PyTorch: {exc}")
print("Python:", sys.version)
print("PyTorch:", torch.__version__)
print("Torch CUDA:", torch.version.cuda)
print("CUDA available:", torch.cuda.is_available())
if not torch.cuda.is_available():
    raise SystemExit("PyTorch cannot access the GPU. Fix the base AutoDL image before continuing.")
print("GPU:", torch.cuda.get_device_name(0))
PY

TORCH_CUDA_VERSION="$("$PYTHON_BIN" -c 'import torch; print(torch.version.cuda or "none")')"
if [[ "$TORCH_CUDA_VERSION" != 13.* ]]; then
  echo "The current ComfyUI NVIDIA runtime expects CUDA 13.0+ PyTorch. Detected torch CUDA: $TORCH_CUDA_VERSION"
  echo "Installing the official CUDA 13.0 PyTorch wheels into the AutoDL base Python environment..."
  "$PYTHON_BIN" -m pip install --upgrade torch torchvision torchaudio --extra-index-url https://download.pytorch.org/whl/cu130
fi
"$PYTHON_BIN" - <<'PY'
import torch
print("Selected PyTorch:", torch.__version__)
print("Selected Torch CUDA:", torch.version.cuda)
if not torch.cuda.is_available():
    raise SystemExit("CUDA is not available after installing the supported PyTorch runtime.")
if not (torch.version.cuda or "").startswith("13."):
    raise SystemExit("Current ComfyUI NVIDIA support expects PyTorch built with CUDA 13.0 or newer.")
PY

echo "[3/7] Preparing persistent data-disk directories..."
mkdir -p "$DATA_DIR"/{cache/huggingface,cache/pip,cache/torch,input,output,workflows,deploy,logs,tmp,models/comfyui-models,audio-assets,renders}

echo "[4/7] Installing ComfyUI on the system disk..."
if [[ ! -d "$COMFYUI_DIR/.git" ]]; then
  git clone --depth 1 --branch "$COMFYUI_REF" https://github.com/Comfy-Org/ComfyUI.git "$COMFYUI_DIR"
else
  git -C "$COMFYUI_DIR" fetch --depth 1 origin "$COMFYUI_REF"
  git -C "$COMFYUI_DIR" checkout "$COMFYUI_REF"
  git -C "$COMFYUI_DIR" reset --hard "origin/$COMFYUI_REF"
fi

COMFY_VENV="$COMFYUI_DIR/.venv"
if [[ ! -x "$COMFY_VENV/bin/python" ]]; then
  "$PYTHON_BIN" -m venv --system-site-packages "$COMFY_VENV"
fi
"$COMFY_VENV/bin/python" -m pip install --upgrade pip
# ComfyUI requirements.txt currently lists torch / torchvision / torchaudio.
# Keep the already-validated CUDA 13 PyTorch from the AutoDL base environment.
grep -Ev '^(torch|torchvision|torchaudio)([<=>~!;[:space:]]|$)' "$COMFYUI_DIR/requirements.txt" > "$DATA_DIR/deploy/comfyui-requirements-no-torch.txt"
"$COMFY_VENV/bin/python" -m pip install -r "$DATA_DIR/deploy/comfyui-requirements-no-torch.txt"
"$COMFY_VENV/bin/python" - <<'PY'
import torch
print("ComfyUI Python sees PyTorch", torch.__version__, "CUDA", torch.version.cuda)
if not torch.cuda.is_available():
    raise SystemExit("ComfyUI venv cannot access CUDA; check the AutoDL base image and venv inheritance.")
PY

# Keep the ComfyUI code and Python environment in the image's system disk,
# while moving its model directory to AutoDL's persistent data disk.
MODEL_ROOT="$DATA_DIR/models/comfyui-models"
mkdir -p "$MODEL_ROOT"
if [[ -d "$COMFYUI_DIR/models" && ! -L "$COMFYUI_DIR/models" ]]; then
  cp -a "$COMFYUI_DIR/models/." "$MODEL_ROOT/"
  rm -rf "$COMFYUI_DIR/models"
fi
if [[ -L "$COMFYUI_DIR/models" ]]; then
  CURRENT_TARGET="$(readlink -f "$COMFYUI_DIR/models" || true)"
  EXPECTED_TARGET="$(readlink -f "$MODEL_ROOT")"
  if [[ "$CURRENT_TARGET" != "$EXPECTED_TARGET" ]]; then
    echo "ComfyUI models is already linked to $CURRENT_TARGET; refusing to replace it." >&2
    exit 1
  fi
elif [[ -e "$COMFYUI_DIR/models" ]]; then
  echo "Unexpected ComfyUI models path; refusing to replace it." >&2
  exit 1
else
  ln -s "$MODEL_ROOT" "$COMFYUI_DIR/models"
fi

echo "[5/7] Installing the AniForge gateway on the system disk..."
GW_VENV="$APP_ROOT/.venv-gateway"
if [[ ! -x "$GW_VENV/bin/python" ]]; then
  "$PYTHON_BIN" -m venv --system-site-packages "$GW_VENV"
fi
"$GW_VENV/bin/python" -m pip install --upgrade pip
"$GW_VENV/bin/python" -m pip install -r "$APP_ROOT/services/h3-gateway/requirements.txt"

echo "[6/7] Preparing private gateway configuration..."
ENV_FILE="$DATA_DIR/.env"
if [[ ! -f "$ENV_FILE" ]]; then
  cp "$APP_ROOT/services/h3-gateway/.env.example" "$ENV_FILE"
fi
if grep -q '^ANIFORGE_VIDEO_API_TOKEN=replace-with-a-long-random-token$' "$ENV_FILE"; then
  TOKEN="$(openssl rand -hex 32)"
  sed -i "s/^ANIFORGE_VIDEO_API_TOKEN=.*/ANIFORGE_VIDEO_API_TOKEN=$TOKEN/" "$ENV_FILE"
fi
chmod 600 "$ENV_FILE"
if ! grep -q '^H3_DATA_DIR=' "$ENV_FILE"; then
  echo "H3_DATA_DIR=$DATA_DIR" >> "$ENV_FILE"
fi
sed -i "s|^H3_DATA_DIR=.*|H3_DATA_DIR=$DATA_DIR|" "$ENV_FILE"

cat > "$DATA_DIR/deploy/versions.txt" <<EOF
AniForge repository: $(git -C "$APP_ROOT" rev-parse HEAD 2>/dev/null || echo unknown)
ComfyUI commit: $(git -C "$COMFYUI_DIR" rev-parse HEAD)
Python: $("$PYTHON_BIN" --version 2>&1)
Torch: $("$COMFY_VENV/bin/python" -c 'import torch; print(torch.__version__)')
Torch CUDA: $("$COMFY_VENV/bin/python" -c 'import torch; print(torch.version.cuda)')
EOF

echo "[7/7] Installation complete."
echo "ComfyUI: $COMFYUI_DIR"
echo "AniForge gateway: $APP_ROOT/services/h3-gateway"
echo "Persistent data: $DATA_DIR"
echo "Private config: $ENV_FILE (permissions 0600)"
echo
echo "Next:"
echo "  1. Put H3 weights in $MODEL_ROOT or link existing weights with scripts/link-h3-models.sh."
echo "  2. Export ComfyUI Save (API Format) workflows to $DATA_DIR/workflows/"
echo "  3. Edit H3_INPUT_MAP in $ENV_FILE to match the exported workflow node IDs."
echo "  4. Start services: bash $APP_ROOT/scripts/autodl/start-services.sh"
echo "  5. Verify: bash $APP_ROOT/scripts/autodl/verify-install.sh"
