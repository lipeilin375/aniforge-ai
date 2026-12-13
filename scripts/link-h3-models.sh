#!/usr/bin/env bash
set -Eeuo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <existing-model-source-root> <ComfyUI-directory>" >&2
  exit 2
fi

SOURCE_ROOT="$(realpath -e "$1")"
COMFYUI_DIR="$(realpath -e "$2")"
if [[ ! -d "$SOURCE_ROOT" || ! -d "$COMFYUI_DIR" ]]; then
  echo "Source root and ComfyUI directory must both exist." >&2
  exit 2
fi

link_model() {
  local filename="$1" subdir="$2"
  local source target
  source="$(find -L "$SOURCE_ROOT" -type f -name "$filename" -print -quit 2>/dev/null || true)"
  if [[ -z "$source" || ! -r "$source" ]]; then
    echo "MISSING  $filename"
    return 1
  fi

  target="$COMFYUI_DIR/models/$subdir/$filename"
  mkdir -p "$(dirname "$target")"
  if [[ -e "$target" || -L "$target" ]]; then
    if [[ -L "$target" && "$(readlink -f "$target" 2>/dev/null || true)" == "$(readlink -f "$source")" ]]; then
      echo "OK      $filename (already linked)"
      return 0
    fi
    echo "SKIPPED $target already exists; refusing to overwrite it." >&2
    return 1
  fi

  ln -s "$source" "$target"
  echo "LINKED  $filename -> $source"
}

failed=0
link_model minimax_h3_fl2va_pruned_int8_convrot.safetensors diffusion_models || failed=1
link_model minimax_h3_ref2va_pruned_int8_convrot.safetensors diffusion_models || failed=1
link_model qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors text_encoders || failed=1
link_model minimax_h3_video_vae_int8_convrot.safetensors vae || failed=1
link_model minimax_h3_audio_vae_fp32.safetensors vae || failed=1

echo
echo "Resolved H3 model links:"
find -L "$COMFYUI_DIR/models" -type l -print 2>/dev/null || true
if [[ "$failed" -ne 0 ]]; then
  echo "One or more model files were missing or could not be linked. No existing target was overwritten." >&2
  exit 1
fi
