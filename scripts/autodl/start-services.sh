#!/usr/bin/env bash
set -Eeuo pipefail
APP_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
COMFYUI_DIR="${COMFYUI_DIR:-/opt/ComfyUI}"
DATA_DIR="${H3_DATA_DIR:-/root/autodl-tmp/h3}"
COMFY_VENV="$COMFYUI_DIR/.venv"
GW_VENV="$APP_ROOT/.venv-gateway"
PID_DIR="$DATA_DIR/deploy/pids"
LOG_DIR="$DATA_DIR/logs"

mkdir -p "$PID_DIR" "$LOG_DIR" "$DATA_DIR/cache/huggingface" "$DATA_DIR/cache/torch" "$DATA_DIR/tmp"
for file in "$DATA_DIR/.env"; do
  [[ -f "$file" ]] || { echo "Missing private config: $file. Run setup-autodl.sh first." >&2; exit 1; }
done
set -a
# shellcheck disable=SC1091
source "$DATA_DIR/.env"
set +a
export HF_HOME="$DATA_DIR/cache/huggingface"
export HUGGINGFACE_HUB_CACHE="$DATA_DIR/cache/huggingface/hub"
export TORCH_HOME="$DATA_DIR/cache/torch"
export TMPDIR="$DATA_DIR/tmp"

start_process() {
  local name="$1" pidfile="$2" logfile="$3"
  shift 3
  if [[ -f "$pidfile" ]] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
    echo "$name already running (PID $(cat "$pidfile"))."
    return
  fi
  rm -f "$pidfile"
  nohup "$@" >> "$logfile" 2>&1 < /dev/null &
  echo $! > "$pidfile"
  echo "Started $name (PID $(cat "$pidfile")); log: $logfile"
}

if [[ ! -x "$COMFY_VENV/bin/python" || ! -x "$GW_VENV/bin/uvicorn" ]]; then
  echo "Runtime environments are missing. Run scripts/autodl/setup-autodl.sh first." >&2
  exit 1
fi

start_process "ComfyUI" "$PID_DIR/comfyui.pid" "$LOG_DIR/comfyui.log" \
  bash -lc "cd '$COMFYUI_DIR' && export HF_HOME='$HF_HOME' HUGGINGFACE_HUB_CACHE='$HUGGINGFACE_HUB_CACHE' TORCH_HOME='$TORCH_HOME' TMPDIR='$TMPDIR' && exec '$COMFY_VENV/bin/python' main.py --listen 127.0.0.1 --port 8188 --disable-auto-launch"

echo "Waiting up to 120 seconds for ComfyUI API..."
for _ in $(seq 1 60); do
  if curl -fsS --max-time 2 http://127.0.0.1:8188/system_stats >/dev/null; then
    echo "ComfyUI API is ready."
    break
  fi
  sleep 2
done

# Gateway is deliberately loopback-only. Put an HTTPS reverse proxy or an
# authenticated tunnel in front of 127.0.0.1:8090; never expose ComfyUI:8188.
start_process "AniForge H3 Gateway" "$PID_DIR/gateway.pid" "$LOG_DIR/gateway.log" \
  bash -lc "cd '$APP_ROOT/services/h3-gateway' && set -a && source '$DATA_DIR/.env' && set +a && exec '$GW_VENV/bin/uvicorn' app:app --host 127.0.0.1 --port 8090 --workers 1"
