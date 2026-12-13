#!/usr/bin/env bash
set -Eeuo pipefail
APP_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMFYUI_DIR="${COMFYUI_DIR:-/opt/ComfyUI}"
DATA_DIR="${H3_DATA_DIR:-/root/autodl-tmp/h3}"
fail=0

check_file() {
  if [[ -r "$1" ]]; then echo "OK      $1"; else echo "MISSING $1"; fail=1; fi
}
check_any() {
  local label="$1"; shift
  local found=0
  for f in "$@"; do [[ -r "$f" ]] && found=1; done
  if [[ "$found" -eq 1 ]]; then echo "OK      $label"; else echo "MISSING $label"; fail=1; fi
}

echo "[1] GPU and CUDA"
nvidia-smi >/dev/null 2>&1 && echo "OK      nvidia-smi" || { echo "MISSING GPU runtime"; fail=1; }
"$COMFYUI_DIR/.venv/bin/python" - <<'PY' || fail=1
import torch
print("PyTorch:", torch.__version__, "CUDA:", torch.version.cuda)
assert torch.cuda.is_available(), "CUDA is not available"
print("GPU:", torch.cuda.get_device_name(0))
PY

echo "[2] Runtime tools"
command -v ffmpeg >/dev/null && echo "OK      ffmpeg" || { echo "MISSING ffmpeg"; fail=1; }
ffmpeg -hide_banner -encoders 2>/dev/null | grep -q 'libx264' && echo "OK      libx264 encoder" || { echo "MISSING libx264 encoder"; fail=1; }
check_file "$COMFYUI_DIR/main.py"
check_file "$APP_ROOT/services/h3-gateway/app.py"
check_file "$DATA_DIR/.env"
if grep -q '^ANIFORGE_VIDEO_API_TOKEN=replace-with-a-long-random-token

echo "[3] H3 model files"
MODEL_DIR="$COMFYUI_DIR/models"
check_any "FL2VA diffusion model" "$MODEL_DIR/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors" "$MODEL_DIR/diffusion_models/minimax_h3_fl2va_pruned_fp8_scaled.safetensors" "$MODEL_DIR/diffusion_models/minimax_h3_fl2va_pruned_w6a8.safetensors"
check_any "Ref2VA diffusion model" "$MODEL_DIR/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors" "$MODEL_DIR/diffusion_models/minimax_h3_ref2va_pruned_fp8_scaled.safetensors" "$MODEL_DIR/diffusion_models/minimax_h3_ref2va_pruned_w6a8.safetensors"
check_file "$MODEL_DIR/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
check_file "$MODEL_DIR/vae/minimax_h3_video_vae_int8_convrot.safetensors"
check_file "$MODEL_DIR/vae/minimax_h3_audio_vae_fp32.safetensors"

echo "[4] Services"
curl -fsS --max-time 5 http://127.0.0.1:8188/system_stats >/dev/null && echo "OK      ComfyUI API" || { echo "NOT READY ComfyUI API"; fail=1; }
curl -fsS --max-time 8 http://127.0.0.1:8090/health | grep -q '"comfyui":"online"' && echo "OK      AniForge gateway + ComfyUI" || { echo "NOT READY gateway health"; fail=1; }

if [[ "$fail" -ne 0 ]]; then
  echo "Verification failed. Review missing items and logs under $DATA_DIR/logs." >&2
  exit 1
fi
echo "All local deployment checks passed. Run one real FL2VA and one Ref2VA smoke test before saving the AutoDL image."
 "$DATA_DIR/.env" 2>/dev/null; then
  echo "MISSING gateway token: replace the example token in $DATA_DIR/.env"
  fail=1
fi
check_file "$DATA_DIR/workflows/h3-fl2va-api.json"
check_file "$DATA_DIR/workflows/h3-ref2va-api.json"
python - <<PY || fail=1
import json
from pathlib import Path
for name in ("h3-fl2va-api.json", "h3-ref2va-api.json"):
    path = Path("$DATA_DIR") / "workflows" / name
    json.loads(path.read_text(encoding="utf-8"))
    print("OK      valid JSON:", path)
PY

echo "[3] H3 model files"
MODEL_DIR="$COMFYUI_DIR/models"
check_any "FL2VA diffusion model" "$MODEL_DIR/diffusion_models/minimax_h3_fl2va_pruned_int8_convrot.safetensors" "$MODEL_DIR/diffusion_models/minimax_h3_fl2va_pruned_fp8_scaled.safetensors" "$MODEL_DIR/diffusion_models/minimax_h3_fl2va_pruned_w6a8.safetensors"
check_any "Ref2VA diffusion model" "$MODEL_DIR/diffusion_models/minimax_h3_ref2va_pruned_int8_convrot.safetensors" "$MODEL_DIR/diffusion_models/minimax_h3_ref2va_pruned_fp8_scaled.safetensors" "$MODEL_DIR/diffusion_models/minimax_h3_ref2va_pruned_w6a8.safetensors"
check_file "$MODEL_DIR/text_encoders/qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors"
check_file "$MODEL_DIR/vae/minimax_h3_video_vae_int8_convrot.safetensors"
check_file "$MODEL_DIR/vae/minimax_h3_audio_vae_fp32.safetensors"

echo "[4] Services"
curl -fsS --max-time 5 http://127.0.0.1:8188/system_stats >/dev/null && echo "OK      ComfyUI API" || { echo "NOT READY ComfyUI API"; fail=1; }
curl -fsS --max-time 8 http://127.0.0.1:8090/health | grep -q '"comfyui":"online"' && echo "OK      AniForge gateway + ComfyUI" || { echo "NOT READY gateway health"; fail=1; }

if [[ "$fail" -ne 0 ]]; then
  echo "Verification failed. Review missing items and logs under $DATA_DIR/logs." >&2
  exit 1
fi
echo "All local deployment checks passed. Run one real FL2VA and one Ref2VA smoke test before saving the AutoDL image."
