#!/usr/bin/env bash
set -Eeuo pipefail
DATA_DIR="${H3_DATA_DIR:-/root/autodl-tmp/h3}"
PID_DIR="$DATA_DIR/deploy/pids"

check_pid() {
  local name="$1" pidfile="$2"
  if [[ -f "$pidfile" ]] && kill -0 "$(cat "$pidfile")" 2>/dev/null; then
    echo "RUNNING  $name (PID $(cat "$pidfile"))"
  else
    echo "STOPPED  $name"
  fi
}
check_pid "ComfyUI" "$PID_DIR/comfyui.pid"
check_pid "AniForge H3 Gateway" "$PID_DIR/gateway.pid"

echo
echo "ComfyUI API:"
curl -sS --max-time 3 http://127.0.0.1:8188/system_stats | head -c 500 || true
echo
echo "Gateway health:"
curl -sS --max-time 5 http://127.0.0.1:8090/health || true
echo
