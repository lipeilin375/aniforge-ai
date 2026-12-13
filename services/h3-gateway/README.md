# AniForge MiniMax H3 Gateway

FastAPI gateway for an AutoDL-hosted ComfyUI MiniMax H3 instance. It provides authenticated asynchronous jobs and never exposes ComfyUI directly to the public network.

## Install

The following example clones the feature branch containing this gateway. After the PR is merged, replace the branch name with main.

```bash
sudo apt-get update && sudo apt-get install -y ffmpeg
ffmpeg -version
cd /root/autodl-tmp
git clone --depth 1 --branch feature/ai-image-studio https://github.com/lipeilin375/aniforge-ai.git
cd /root/autodl-tmp/h3
python -m venv .venv
source .venv/bin/activate
pip install -r /root/autodl-tmp/aniforge-ai/services/h3-gateway/requirements.txt
cp /root/autodl-tmp/aniforge-ai/services/h3-gateway/app.py ./app.py
cp /root/autodl-tmp/aniforge-ai/services/h3-gateway/.env.example ./.env
# Edit .env: generate a long random token and map node IDs to your actual API workflow.
set -a; source .env; set +a
uvicorn app:app --host 127.0.0.1 --port 8090
```

Keep ComfyUI bound to 127.0.0.1:8188. Put h3-fl2va-api.json and h3-ref2va-api.json in the data disk workflows/ directory. Workflow JSON must be ComfyUI **API format** and the node IDs in H3_INPUT_MAP must be checked against those exact files. The sample node IDs are placeholders, not universal IDs. The sample negative_prompt node is also illustrative. Set ANIFORGE_CORS_ORIGINS to the actual Tauri origins used by your build; never solve CORS by exposing the ComfyUI port.

## API

- `GET /health` health check (no secret data returned).
- `POST /api/v1/video/jobs` authenticated multipart form: `request_json` plus optional `first_frame`, `last_frame`, `reference_images`, `reference_videos`, `reference_audios`.
- `GET /api/v1/video/jobs/{job_id}` authenticated status/progress.
- `GET /api/v1/video/jobs/{job_id}/download` authenticated MP4 download.
- `POST /api/v1/video/jobs/{job_id}/cancel` authenticated cancellation for queued jobs.
- `POST /api/v1/audio/assets` uploads a WAV/MP3/M4A/AAC/FLAC/OGG audio asset (authenticated multipart field `file`).
- `POST /api/v1/render/jobs` creates an asynchronous FFmpeg render from completed H3 job IDs, trim ranges, aspect ratio, frame rate, optional SRT subtitles, and optional audio tracks.
- `GET /api/v1/render/jobs/{render_id}` returns render progress; `GET /api/v1/render/jobs/{render_id}/download` downloads the MP4 with an optional soft subtitle track.

The render worker requires FFmpeg with the `libx264` encoder and MP4 `mov_text` subtitle support. Install it on the same host as the gateway (`apt-get install ffmpeg` on Debian/Ubuntu). Configure `MAX_RENDER_CLIPS` (default 80), `MAX_RENDER_SECONDS` (default 1800), and `MAX_CONCURRENT_RENDERS` (default 1) in `.env` to control resource use. Rendering normalizes every shot to the selected canvas and requested frame rate, then concatenates the clips. Uploaded audio tracks can be trimmed, positioned on the full timeline, volume-adjusted (0–2), and mixed into AAC audio. The audio track request fields are `asset_id`, `start`, `source_in`, `duration`, and `volume`. Audio assets are stored under `H3_DATA_DIR/audio-assets`; their upload limit defaults to 100 MB (`MAX_AUDIO_ASSET_MB`). Subtitles are muxed as a selectable MP4 text track, not burned into pixels. Automatic TTS generation, transitions, and audio fades are not included yet. Running-job interruption is deliberately not sent to ComfyUI because its interrupt endpoint is global and could stop another user's task.

`request_json` fields: `workflow` (`fl2va` or `ref2va`), `prompt`, `negative_prompt`, `duration_seconds` (4–15), `aspect_ratio`, `seed` (-1 for random), `project_id`, `storyboard_id`.

Ref2VA accepts up to 9 images, 3 videos and 3 audio clips. The selected ComfyUI workflow must expose corresponding input nodes and `H3_INPUT_MAP` entries before those files can be consumed. A map entry can target one `[node_id, input_name]` pair, or a list of such pairs to distribute multiple reference files across multiple Load* nodes. The gateway uploads media to ComfyUI and injects the returned input filename(s). Per-file upload size defaults to 100 MB and combined upload size defaults to 300 MB.

## Security and operations

- Set `ANIFORGE_VIDEO_API_TOKEN` to a unique random secret and configure the same token in AniForge Settings.
- Keep ComfyUI and this gateway bound to loopback. Expose only the gateway through an HTTPS reverse proxy or authenticated tunnel.
- Put `H3_DATA_DIR` on AutoDL's persistent data disk. Back up `jobs.sqlite3`, workflow JSON, and output files.
- The gateway serializes H3 jobs by default. Increase `MAX_CONCURRENT_JOBS` only after validating VRAM and model offload behaviour.
- This is a single-instance gateway. For multi-worker deployments, replace in-memory task scheduling with a durable queue/worker service.
- ComfyUI output node must save a video (for example an MP4 Video Combine node) into the output history. The gateway prefers `videos` outputs from ComfyUI history and accepts MP4/WebM/MOV/MKV file extensions. Ensure the selected workflow writes an actual video output.
- This implementation is a starter service. Validate workflow input mapping, actual output extension, upload limits, and restart behaviour with your specific ComfyUI build before production use.
