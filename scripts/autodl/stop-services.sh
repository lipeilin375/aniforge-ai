#!/usr/bin/env bash
set -Eeuo pipefail
DATA_DIR="${H3_DATA_DIR:-/root/autodl-tmp/h3}"
PID_DIR="$DATA_DIR/deploy/pids"

stop_process() {
  local name="$1" pidfile="$2"
  if [[ ! -f "$pidfile" ]]; then echo "$name is not running (no PID file)."; return; fi
  local pid
  pid="$(cat "$pidfile")"
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid"
    for _ in $(seq 1 20); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    if kill -0 "$pid" 2>/dev/null; then kill -9 "$pid"; fi
    echo "Stopped $name (PID $pid)."
  else
    echo "$name process was not running."
  fi
  rm -f "$pidfile"
}
stop_process "AniForge H3 Gateway" "$PID_DIR/gateway.pid"
stop_process "ComfyUI" "$PID_DIR/comfyui.pid"
