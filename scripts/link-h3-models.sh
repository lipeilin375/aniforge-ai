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
  target="$COMFYUI_DIR/models/$subdir/$filename"
  if [[ -e "$target" ]]; then
    if [[ -L "$target" && "$(readlink -f "$target" 2>/dev/null || true)" == "$(readlink -f "$source")" ]]; then
      echo "OK      $filename (already linked)"
    else
      echo "EXISTS  $target (left untouched)"
    fi
    return 0
  fi
  if [[ -L "$target" ]]; then
    echo "BROKEN  $target is a broken symlink; refusing to replace it automatically." >&2
    return 1
  fi

  source="$(find -L "$SOURCE_ROOT" -type f -name "$filename" -print -quit 2>/dev/null || true)"
  if [[ -z "$source" || ! -r "$source" ]]; then
    echo "MISSING  $filename"
    return 1
  fi
  mkdir -p "$(dirname "$target")"
  ln -s "$source" "$target"
  echo "LINKED  $filename -> $source"
}

link_optional_model() {
  local filename="$1" subdir="$2"
  local source
  source="$(find -L "$SOURCE_ROOT" -type f -name "$filename" -print -quit 2>/dev/null || true)"
  if [[ -z "$source" || ! -r "$source" ]]; then
    echo "OPTIONAL $filename not present"
    return 0
  fi
  link_model "$filename" "$subdir"
}

link_variant_family() {
  local family="$1"
  local found=0 failed=0
  for quant in int8_convrot fp8_scaled w6a8; do
    local filename="minimax_h3_${family}_pruned_${quant}.safetensors"
    local target="$COMFYUI_DIR/models/diffusion_models/$filename"
    if [[ -r "$target" ]]; then
      found=1
      echo "EXISTS  $target (left untouched)"
    elif find -L "$SOURCE_ROOT" -type f -name "$filename" -print -quit 2>/dev/null | grep -q .; then
      found=1
      link_model "$filename" diffusion_models || failed=1
    fi
  done
  if [[ "$found" -eq 0 ]]; then
    echo "MISSING  no supported pruned diffusion model found for $family" >&2
    return 1
  fi
  [[ "$failed" -eq 0 ]]
}

failed=0
# Link all available quantized variants. The selected ComfyUI workflow must
# reference the filename compatible with the installed PyTorch/CUDA stack.
link_variant_family fl2va || failed=1
link_variant_family ref2va || failed=1
link_model qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors text_encoders || failed=1
link_model minimax_h3_video_vae_int8_convrot.safetensors vae || failed=1
link_model minimax_h3_audio_vae_fp32.safetensors vae || failed=1
link_optional_model minimax_h3_video_vae_fp16.safetensors vae || failed=1

echo
echo "Resolved H3 model links:"
find "$COMFYUI_DIR/models" -type l -print 2>/dev/null || true
if [[ "$failed" -ne 0 ]]; then
  echo "One or more required model files were missing or could not be linked. No existing target was overwritten." >&2
  exit 1
fi
