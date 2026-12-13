from __future__ import annotations

import asyncio
import json
import math
import mimetypes
import os
import secrets
import sqlite3
import uuid
from datetime import datetime, timezone
from contextlib import contextmanager
from pathlib import Path
from typing import Any

import httpx
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

DATA_DIR = Path(os.getenv("H3_DATA_DIR", "/root/autodl-tmp/h3"))
INPUT_DIR = DATA_DIR / "input"
OUTPUT_DIR = DATA_DIR / "output"
WORKFLOW_DIR = DATA_DIR / "workflows"
DB_PATH = DATA_DIR / "jobs.sqlite3"
COMFY_URL = os.getenv("COMFYUI_URL", "http://127.0.0.1:8188").rstrip("/")
API_TOKEN = os.getenv("ANIFORGE_VIDEO_API_TOKEN", "")
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "100"))
MAX_TOTAL_UPLOAD_MB = int(os.getenv("MAX_TOTAL_UPLOAD_MB", "300"))
MAX_CONCURRENT_JOBS = max(1, int(os.getenv("MAX_CONCURRENT_JOBS", "1")))
INPUT_MAP = json.loads(os.getenv("H3_INPUT_MAP", "{}"))
app = FastAPI(title="AniForge MiniMax H3 Gateway", version="0.1.0")
cors_origins = [x.strip() for x in os.getenv("ANIFORGE_CORS_ORIGINS", "tauri://localhost,http://tauri.localhost,https://tauri.localhost,http://localhost:1420").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=cors_origins, allow_methods=["GET", "POST", "OPTIONS"], allow_headers=["Authorization", "Content-Type"])
semaphore = asyncio.Semaphore(MAX_CONCURRENT_JOBS)
tasks: dict[str, asyncio.Task] = {}
staged_uploads: dict[str, list[Path]] = {}


def utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def db():
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with db() as conn:
        conn.execute("""
        CREATE TABLE IF NOT EXISTS jobs (
            job_id TEXT PRIMARY KEY, project_id TEXT, storyboard_id TEXT,
            workflow TEXT NOT NULL, status TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0,
            stage TEXT NOT NULL DEFAULT 'queued', prompt TEXT NOT NULL, negative_prompt TEXT NOT NULL,
            seed INTEGER, prompt_id TEXT, video_path TEXT, video_name TEXT,
            error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )
        """)
        conn.execute("UPDATE jobs SET status='failed', stage='gateway_restarted', error='Gateway restarted while job was running', updated_at=? WHERE status IN ('queued','running')", (utcnow(),))


@app.on_event("startup")
async def startup() -> None:
    init_db()


async def auth(authorization: str | None = Header(default=None)) -> None:
    if not API_TOKEN:
        raise HTTPException(503, "Gateway token is not configured")
    if not secrets.compare_digest(authorization or "", f"Bearer {API_TOKEN}"):
        raise HTTPException(401, "Invalid API token")


class JobRequest(BaseModel):
    workflow: str = Field(pattern="^(fl2va|ref2va)$")
    prompt: str = Field(min_length=3, max_length=12000)
    negative_prompt: str = Field(default="", max_length=6000)
    duration_seconds: int = Field(default=5, ge=4, le=15)
    aspect_ratio: str = Field(default="16:9", pattern="^(16:9|9:16|1:1|4:3|3:4)$")
    seed: int = Field(default=-1, ge=-1, le=2147483647)
    project_id: str = Field(default="", max_length=128)
    storyboard_id: str = Field(default="", max_length=128)


def update_job(job_id: str, **values: Any) -> None:
    if not values:
        return
    allowed = {"status", "progress", "stage", "prompt_id", "video_path", "video_name", "error", "seed"}
    fields = {k: v for k, v in values.items() if k in allowed}
    fields["updated_at"] = utcnow()
    assignments = ", ".join(f"{k}=?" for k in fields)
    with db() as conn:
        conn.execute(f"UPDATE jobs SET {assignments} WHERE job_id=?", (*fields.values(), job_id))


def get_job(job_id: str) -> sqlite3.Row | None:
    with db() as conn:
        return conn.execute("SELECT * FROM jobs WHERE job_id=?", (job_id,)).fetchone()


def set_path(root: dict, path: Any, value: Any) -> None:
    # A simple [node_id, input_name] path assigns one value. A list of paths
    # distributes a list of uploaded reference filenames across several Load* nodes.
    if isinstance(path, list) and path and isinstance(path[0], list):
        if not isinstance(value, list):
            raise ValueError("Multi-node workflow mapping requires a list value")
        if len(value) > len(path):
            raise ValueError("More uploaded references than mapped workflow inputs")
        for target, item in zip(path, value):
            set_path(root, target, item)
        return
    if not isinstance(path, list) or len(path) != 2:
        raise ValueError("Workflow input map path must be [node_id, input_name] or a list of such paths")
    node_id, input_name = path
    if node_id not in root or "inputs" not in root[node_id] or input_name not in root[node_id]["inputs"]:
        raise ValueError(f"Workflow node input not found: {node_id}.{input_name}")
    root[node_id]["inputs"][input_name] = value


async def upload_to_comfy(file: Path, client: httpx.AsyncClient) -> dict:
    suffix = file.suffix.lower()
    allowed = {".png", ".jpg", ".jpeg", ".webp", ".mp4", ".mov", ".webm", ".mkv", ".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus"}
    if suffix not in allowed:
        raise HTTPException(415, f"Unsupported upload extension: {suffix}")
    data = file.read_bytes()
    safe_name = f"{uuid.uuid4().hex}{suffix}"
    response = await client.post(
        f"{COMFY_URL}/upload/image",
        files={"image": (safe_name, data, "application/octet-stream")},
        data={"type": "input", "overwrite": "true"},
    )
    response.raise_for_status()
    return response.json()


async def process_job(job_id: str, payload: JobRequest, first_frame: Path | None, last_frame: Path | None,
                      reference_images: list[Path], reference_videos: list[Path], reference_audios: list[Path]) -> None:
    async with semaphore:
        try:
            update_job(job_id, status="running", stage="preparing", progress=3)
            workflow_file = WORKFLOW_DIR / f"h3-{payload.workflow}-api.json"
            if not workflow_file.exists():
                raise RuntimeError(f"Workflow file missing: {workflow_file}")
            workflow = json.loads(workflow_file.read_text(encoding="utf-8"))
            mapping = INPUT_MAP.get(payload.workflow, {})
            if "prompt" not in mapping:
                raise RuntimeError(f"H3_INPUT_MAP is missing the required prompt input for {payload.workflow}")
            async with httpx.AsyncClient(timeout=httpx.Timeout(120, connect=20)) as client:
                values: dict[str, Any] = {
                    "prompt": payload.prompt,
                    "negative_prompt": payload.negative_prompt,
                    "seed": payload.seed if payload.seed >= 0 else int(uuid.uuid4().int % 2147483647),
                    "duration_seconds": payload.duration_seconds,
                    "aspect_ratio": payload.aspect_ratio,
                    "width": {"16:9": 1344, "9:16": 768, "1:1": 768, "4:3": 1024, "3:4": 768}[payload.aspect_ratio],
                    "height": {"16:9": 768, "9:16": 1344, "1:1": 768, "4:3": 768, "3:4": 1024}[payload.aspect_ratio],
                    "duration_frames": 17 * math.ceil((payload.duration_seconds * 24 - 5) / 17) + 5,
                }
                if first_frame:
                    values["first_frame"] = await upload_to_comfy(first_frame, client)
                if last_frame:
                    values["last_frame"] = await upload_to_comfy(last_frame, client)
                if reference_images:
                    values["reference_images"] = [await upload_to_comfy(f, client) for f in reference_images]
                if reference_videos:
                    values["reference_videos"] = [await upload_to_comfy(f, client) for f in reference_videos]
                if reference_audios:
                    values["reference_audios"] = [await upload_to_comfy(f, client) for f in reference_audios]

                update_job(job_id, seed=values["seed"])
                for media_key in ("first_frame", "last_frame", "reference_images", "reference_videos", "reference_audios"):
                    if values.get(media_key) and media_key not in mapping:
                        raise RuntimeError(f"H3_INPUT_MAP is missing the {media_key} input for {payload.workflow}")
                for key, path in mapping.items():
                    if key in values:
                        value = values[key]
                        if key in {"first_frame", "last_frame"} and isinstance(value, dict):
                            value = value.get("name", "")
                        elif key in {"reference_images", "reference_videos", "reference_audios"}:
                            value = [item.get("name", "") for item in value]
                        set_path(workflow, path, value)

                update_job(job_id, stage="submitting", progress=8)
                queued = await client.post(f"{COMFY_URL}/prompt", json={"prompt": workflow, "client_id": job_id})
                queued.raise_for_status()
                prompt_id = queued.json().get("prompt_id")
                if not prompt_id:
                    raise RuntimeError(f"ComfyUI did not return prompt_id: {queued.text[:1000]}")
                update_job(job_id, prompt_id=prompt_id, stage="sampling", progress=12)

                for attempt in range(3600):
                    await asyncio.sleep(2)
                    history_response = await client.get(f"{COMFY_URL}/history/{prompt_id}")
                    if history_response.status_code != 200:
                        continue
                    history = history_response.json().get(prompt_id)
                    if not history:
                        continue
                    status_info = history.get("status", {})
                    if status_info.get("status_str") == "error" or status_info.get("completed") is False and status_info.get("messages", []) and any("execution_error" in str(m) for m in status_info.get("messages", [])):
                        raise RuntimeError("ComfyUI workflow execution failed; inspect ComfyUI logs")
                    outputs = history.get("outputs", {})
                    # Prefer actual video outputs; image previews must not be mistaken for the final clip.
                    media = []
                    for node in outputs.values():
                        media.extend(node.get("videos", []))
                        media.extend(node.get("gifs", []))
                    if media:
                        update_job(job_id, stage="collecting", progress=92)
                        item = media[0]
                        params = {"filename": item.get("filename", ""), "subfolder": item.get("subfolder", ""), "type": item.get("type", "output")}
                        video_response = await client.get(f"{COMFY_URL}/view", params=params)
                        video_response.raise_for_status()
                        ext = Path(params["filename"]).suffix.lower() or ".mp4"
                        if ext not in {".mp4", ".webm", ".mov", ".mkv"}:
                            raise RuntimeError(f"Workflow output is not a video: {ext}")
                        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
                        target = OUTPUT_DIR / f"{job_id}{ext}"
                        target.write_bytes(video_response.content)
                        update_job(job_id, status="succeeded", stage="complete", progress=100, video_path=str(target), video_name=target.name)
                        return
                    if status_info.get("status_str") == "error":
                        raise RuntimeError("ComfyUI reported an execution error")
                raise TimeoutError("ComfyUI job timed out after 2 hours")
        except Exception as exc:
            update_job(job_id, status="failed", stage="failed", error=str(exc)[:2000])
        finally:
            for staged in staged_uploads.pop(job_id, [first_frame, last_frame, *reference_images, *reference_videos, *reference_audios]):
                if staged:
                    staged.unlink(missing_ok=True)
            tasks.pop(job_id, None)


@app.get("/health")
async def health() -> dict:
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(5, connect=2)) as client:
            response = await client.get(f"{COMFY_URL}/system_stats")
            response.raise_for_status()
            stats = response.json()
        return {"ok": True, "service": "aniforge-h3-gateway", "comfyui": "online", "devices": stats.get("devices", [])}
    except Exception as exc:
        return {"ok": True, "service": "aniforge-h3-gateway", "comfyui": "offline", "detail": str(exc)[:300]}


@app.post("/api/v1/video/jobs", dependencies=[Depends(auth)])
async def create_job(
    request_json: str = Form(...),
    first_frame: UploadFile | None = File(default=None),
    last_frame: UploadFile | None = File(default=None),
    reference_images: list[UploadFile] = File(default=[]),
    reference_videos: list[UploadFile] = File(default=[]),
    reference_audios: list[UploadFile] = File(default=[]),
) -> dict:
    try:
        payload = JobRequest.model_validate_json(request_json)
    except Exception as exc:
        raise HTTPException(422, f"Invalid request_json: {exc}") from exc
    if payload.workflow == "fl2va" and (reference_images or reference_videos or reference_audios):
        raise HTTPException(422, "FL2VA accepts first_frame/last_frame only; use ref2va for reference media")
    if payload.workflow == "ref2va" and first_frame:
        raise HTTPException(422, "Use reference_images for Ref2VA inputs")
    if len(reference_images) > 9 or len(reference_videos) > 3 or len(reference_audios) > 3:
        raise HTTPException(422, "Ref2VA accepts at most 9 images, 3 videos, and 3 audio clips")
    total_upload_bytes = 0
    staged_paths: list[Path] = []

    async def stage_upload(file: UploadFile | None) -> Path | None:
        nonlocal total_upload_bytes
        if file is None:
            return None
        suffix = Path(file.filename or "upload.bin").suffix.lower()
        allowed = {".png", ".jpg", ".jpeg", ".webp", ".mp4", ".mov", ".wav", ".mp3", ".flac"}
        if suffix not in allowed:
            raise HTTPException(415, f"Unsupported upload extension: {suffix}")
        data = await file.read(MAX_UPLOAD_MB * 1024 * 1024 + 1)
        if len(data) > MAX_UPLOAD_MB * 1024 * 1024:
            raise HTTPException(413, "Upload exceeds per-file size limit")
        total_upload_bytes += len(data)
        if total_upload_bytes > MAX_TOTAL_UPLOAD_MB * 1024 * 1024:
            raise HTTPException(413, "Combined uploads exceed configured request size limit")
        INPUT_DIR.mkdir(parents=True, exist_ok=True)
        path = INPUT_DIR / (uuid.uuid4().hex + suffix)
        path.write_bytes(data)
        staged_paths.append(path)
        return path

    try:
        staged_first = await stage_upload(first_frame)
        staged_last = await stage_upload(last_frame)
        staged_images = [p for p in [await stage_upload(f) for f in reference_images] if p]
        staged_videos = [p for p in [await stage_upload(f) for f in reference_videos] if p]
        staged_audios = [p for p in [await stage_upload(f) for f in reference_audios] if p]
    except Exception:
        for staged in staged_paths:
            staged.unlink(missing_ok=True)
        raise

    job_id = uuid.uuid4().hex
    now = utcnow()
    with db() as conn:
        conn.execute(
            "INSERT INTO jobs(job_id,project_id,storyboard_id,workflow,status,progress,stage,prompt,negative_prompt,seed,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
            (job_id, payload.project_id, payload.storyboard_id, payload.workflow, "queued", 0, "queued", payload.prompt, payload.negative_prompt, payload.seed, now, now),
        )
    staged_uploads[job_id] = staged_paths
    task = asyncio.create_task(process_job(job_id, payload, staged_first, staged_last, staged_images, staged_videos, staged_audios))
    tasks[job_id] = task
    return {"job_id": job_id, "status": "queued", "workflow": payload.workflow, "created_at": now}


@app.get("/api/v1/video/jobs/{job_id}", dependencies=[Depends(auth)])
async def job_status(job_id: str) -> dict:
    row = get_job(job_id)
    if not row:
        raise HTTPException(404, "Job not found")
    video = None
    if row["status"] == "succeeded" and row["video_path"] and Path(row["video_path"]).is_file():
        video = {"filename": row["video_name"], "mime_type": mimetypes.guess_type(row["video_name"])[0] or "application/octet-stream", "download_url": f"/api/v1/video/jobs/{job_id}/download"}
    return {
        "job_id": row["job_id"], "status": row["status"], "progress": row["progress"], "stage": row["stage"],
        "workflow": row["workflow"], "seed": row["seed"], "error": row["error"], "video": video,
        "created_at": row["created_at"], "updated_at": row["updated_at"],
    }


@app.get("/api/v1/video/jobs/{job_id}/download", dependencies=[Depends(auth)])
async def download_video(job_id: str):
    row = get_job(job_id)
    if not row or row["status"] != "succeeded" or not row["video_path"]:
        raise HTTPException(404, "Video is not ready")
    path = Path(row["video_path"]).resolve()
    if OUTPUT_DIR.resolve() not in path.parents or not path.is_file():
        raise HTTPException(404, "Video file not found")
    return FileResponse(path, media_type=mimetypes.guess_type(path.name)[0] or "application/octet-stream", filename=row["video_name"])


@app.post("/api/v1/video/jobs/{job_id}/cancel", dependencies=[Depends(auth)])
async def cancel_job(job_id: str) -> dict:
    row = get_job(job_id)
    if not row:
        raise HTTPException(404, "Job not found")
    if row["status"] in {"succeeded", "failed", "cancelled"}:
        return {"job_id": job_id, "status": row["status"]}
    task = tasks.get(job_id)
    if task and row["status"] == "queued":
        task.cancel()
        # A task waiting on the semaphore has not entered process_job's inner
        # finally block yet, so the cancel endpoint owns this staged-file cleanup.
        for staged in staged_uploads.pop(job_id, []):
            staged.unlink(missing_ok=True)
        tasks.pop(job_id, None)
        update_job(job_id, status="cancelled", stage="cancelled", error="Cancelled by user")
        return {"job_id": job_id, "status": "cancelled"}
    raise HTTPException(409, "Job is already running; ComfyUI interruption is global and is not triggered to avoid cancelling other users' jobs")

# ---------------------------------------------------------------------------
# FFmpeg timeline rendering
# ---------------------------------------------------------------------------

RENDER_DIR = DATA_DIR / "renders"
MAX_RENDER_CLIPS = max(1, int(os.getenv("MAX_RENDER_CLIPS", "80")))
MAX_RENDER_SECONDS = max(60, int(os.getenv("MAX_RENDER_SECONDS", "1800")))
MAX_CONCURRENT_RENDERS = max(1, int(os.getenv("MAX_CONCURRENT_RENDERS", "1")))
render_semaphore = asyncio.Semaphore(MAX_CONCURRENT_RENDERS)
FFMPEG_BIN = os.getenv("FFMPEG_BIN", "ffmpeg")
FFPROBE_BIN = os.getenv("FFPROBE_BIN", "ffprobe")


class RenderClip(BaseModel):
    job_id: str = Field(min_length=8, max_length=128)
    in_point: float = Field(default=0, ge=0)
    out_point: float = Field(gt=0)


class RenderAudioTrack(BaseModel):
    asset_id: str = Field(min_length=32, max_length=32, pattern="^[a-f0-9]{32}$")
    start: float = Field(default=0, ge=0)
    source_in: float = Field(default=0, ge=0)
    duration: float = Field(gt=0, le=1800)
    volume: float = Field(default=1, ge=0, le=2)
    fade_in: float = Field(default=0, ge=0, le=30)
    fade_out: float = Field(default=0, ge=0, le=30)
    duck_under_voice: bool = False

class RenderSubtitle(BaseModel):
    start: float = Field(ge=0)
    end: float = Field(gt=0)
    text: str = Field(min_length=1, max_length=2000)


class RenderRequest(BaseModel):
    clips: list[RenderClip] = Field(min_length=1, max_length=MAX_RENDER_CLIPS)
    subtitles: list[RenderSubtitle] = Field(default=[], max_length=2000)
    audio_tracks: list[RenderAudioTrack] = Field(default=[], max_length=32)
    aspect_ratio: str = Field(default="9:16", pattern="^(16:9|9:16|1:1|4:3|3:4)$")
    fps: int = Field(default=24, ge=12, le=60)
    burn_subtitles: bool = False


AUDIO_ASSET_DIR = DATA_DIR / "audio-assets"
MAX_AUDIO_ASSET_MB = max(1, int(os.getenv("MAX_AUDIO_ASSET_MB", "100")))
ALLOWED_AUDIO_EXTENSIONS = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus"}

@app.post("/api/v1/audio/assets", dependencies=[Depends(auth)])
async def upload_audio_asset(file: UploadFile = File(...)) -> dict:
    suffix = Path(file.filename or "").suffix.lower()
    if suffix not in ALLOWED_AUDIO_EXTENSIONS:
        raise HTTPException(415, "Supported audio formats: WAV, MP3, M4A, AAC, FLAC, OGG, OPUS")
    data = await file.read(MAX_AUDIO_ASSET_MB * 1024 * 1024 + 1)
    if not data:
        raise HTTPException(422, "Audio file is empty")
    if len(data) > MAX_AUDIO_ASSET_MB * 1024 * 1024:
        raise HTTPException(413, f"Audio file exceeds {MAX_AUDIO_ASSET_MB} MB")
    asset_id = uuid.uuid4().hex
    AUDIO_ASSET_DIR.mkdir(parents=True, exist_ok=True)
    path = AUDIO_ASSET_DIR / f"{asset_id}{suffix}"
    path.write_bytes(data)
    return {"asset_id": asset_id, "filename": Path(file.filename or path.name).name, "size_bytes": len(data), "mime_type": mimetypes.guess_type(path.name)[0] or "application/octet-stream"}

def init_render_db() -> None:
    with db() as conn:
        conn.execute("""
        CREATE TABLE IF NOT EXISTS render_jobs (
            render_id TEXT PRIMARY KEY, status TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0,
            stage TEXT NOT NULL DEFAULT 'queued', request_json TEXT NOT NULL,
            output_path TEXT, output_name TEXT, error TEXT,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )
        """)
        conn.execute(
            "UPDATE render_jobs SET status='failed',stage='gateway_restarted',error='Gateway restarted while rendering',updated_at=? WHERE status IN ('queued','running')",
            (utcnow(),),
        )


@app.on_event("startup")
async def startup_render_db() -> None:
    init_render_db()


def update_render(render_id: str, **values: Any) -> None:
    allowed = {"status", "progress", "stage", "output_path", "output_name", "error"}
    fields = {k: v for k, v in values.items() if k in allowed}
    if not fields:
        return
    fields["updated_at"] = utcnow()
    assignments = ", ".join(f"{key}=?" for key in fields)
    with db() as conn:
        conn.execute(f"UPDATE render_jobs SET {assignments} WHERE render_id=?", (*fields.values(), render_id))


def get_render(render_id: str) -> sqlite3.Row | None:
    with db() as conn:
        return conn.execute("SELECT * FROM render_jobs WHERE render_id=?", (render_id,)).fetchone()


def srt_timestamp(seconds: float) -> str:
    millis = max(0, round(seconds * 1000))
    hours, millis = divmod(millis, 3_600_000)
    minutes, millis = divmod(millis, 60_000)
    secs, millis = divmod(millis, 1000)
    return f"{hours:02}:{minutes:02}:{secs:02},{millis:03}"


def ffconcat_manifest(paths: list[Path]) -> str:
    # These paths are generated inside a UUID-scoped render directory.
    return "".join(f"file '{path.as_posix()}'\n" for path in paths)


def build_srt(subtitles: list[RenderSubtitle]) -> str:
    blocks = []
    for index, item in enumerate(subtitles, 1):
        text = item.text.replace(chr(13), "").strip()
        blocks.append(f"{index}\n{srt_timestamp(item.start)} --> {srt_timestamp(item.end)}\n{text}")
    return "\n\n".join(blocks) + ("\n" if blocks else "")


async def run_ffmpeg(args: list[str], timeout: int = 7200) -> None:
    try:
        process = await asyncio.create_subprocess_exec(
            FFMPEG_BIN, "-hide_banner", "-loglevel", "error", "-y", *args,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=timeout)
    except FileNotFoundError as exc:
        raise RuntimeError("FFmpeg is not installed. Install it on the AutoDL gateway host and ensure FFMPEG_BIN is on PATH.") from exc
    except asyncio.TimeoutError:
        process.kill()
        await process.wait()
        raise TimeoutError("FFmpeg render timed out")
    if process.returncode != 0:
        detail = stderr.decode("utf-8", errors="replace")[-4000:]
        raise RuntimeError(f"FFmpeg failed ({process.returncode}): {detail}")


async def process_render(render_id: str, payload: RenderRequest) -> None:
    work_dir = RENDER_DIR / render_id
    try:
        update_render(render_id, status="running", stage="validating", progress=2)
        if not await asyncio.to_thread(lambda: __import__("shutil").which(FFMPEG_BIN) is not None):
            raise RuntimeError(f"FFmpeg executable not found: {FFMPEG_BIN}")
        RENDER_DIR.mkdir(parents=True, exist_ok=True)
        work_dir.mkdir(parents=True, exist_ok=True)
        sources: list[Path] = []
        durations: list[float] = []
        for clip in payload.clips:
            row = get_job(clip.job_id)
            if not row or row["status"] != "succeeded" or not row["video_path"]:
                raise RuntimeError(f"Source video job is not complete: {clip.job_id}")
            source = Path(row["video_path"]).resolve()
            if OUTPUT_DIR.resolve() not in source.parents or not source.is_file():
                raise RuntimeError(f"Source video file is missing: {clip.job_id}")
            duration = clip.out_point - clip.in_point
            if duration <= 0:
                raise RuntimeError("Each clip out_point must be greater than in_point")
            sources.append(source)
            durations.append(duration)
        total_duration = sum(durations)
        if total_duration > MAX_RENDER_SECONDS:
            raise RuntimeError(f"Timeline exceeds MAX_RENDER_SECONDS ({MAX_RENDER_SECONDS})")
        dimensions = {
            "16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1080, 1080),
            "4:3": (1440, 1080), "3:4": (1080, 1440),
        }
        width, height = dimensions[payload.aspect_ratio]
        normalized: list[Path] = []
        for index, (clip, source, duration) in enumerate(zip(payload.clips, sources, durations)):
            update_render(render_id, stage=f"normalizing_{index + 1}_of_{len(sources)}", progress=5 + int(65 * index / len(sources)))
            target = work_dir / f"clip-{index:03d}.mp4"
            await run_ffmpeg([
                "-ss", str(clip.in_point), "-i", str(source), "-t", str(duration),
                "-map", "0:v:0", "-vf",
                f"scale={width}:{height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps={payload.fps},format=yuv420p",
                "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
                "-movflags", "+faststart", str(target),
            ])
            normalized.append(target)
        update_render(render_id, stage="concatenating", progress=75)
        concat_file = work_dir / "concat.txt"
        concat_file.write_text(ffconcat_manifest(normalized), encoding="utf-8")
        merged = work_dir / "merged.mp4"
        await run_ffmpeg(["-f", "concat", "-safe", "0", "-i", str(concat_file), "-c", "copy", "-movflags", "+faststart", str(merged)])
        audio_tracks = [track for track in payload.audio_tracks if track.duration > 0 and track.volume > 0 and track.start < total_duration]
        audio_ready = merged
        if audio_tracks:
            update_render(render_id, stage="mixing_audio", progress=84)
            ffmpeg_args = ["-i", str(merged)]
            filters = []
            all_labels = []
            voice_labels = []
            music_labels = []
            for index, track in enumerate(audio_tracks):
                matches = list(AUDIO_ASSET_DIR.glob(f"{track.asset_id}.*"))
                if len(matches) != 1 or not matches[0].is_file() or matches[0].suffix.lower() not in ALLOWED_AUDIO_EXTENSIONS:
                    raise RuntimeError(f"Audio asset not found or invalid: {track.asset_id}")
                ffmpeg_args.extend(["-i", str(matches[0])])
                delay_ms = max(0, round(track.start * 1000))
                label = f"a{index}"
                chain = (
                    f"[{index + 1}:a]atrim=start={track.source_in}:duration={track.duration},"
                    f"asetpts=PTS-STARTPTS,volume={track.volume}"
                )
                fade_in = min(track.fade_in, track.duration)
                fade_out = min(track.fade_out, track.duration)
                if fade_in > 0:
                    chain += f",afade=t=in:st=0:d={fade_in}"
                if fade_out > 0:
                    fade_start = max(0, track.duration - fade_out)
                    chain += f",afade=t=out:st={fade_start}:d={fade_out}"
                chain += f",adelay={delay_ms}|{delay_ms},apad=whole_dur={total_duration}[{label}]"
                filters.append(chain)
                all_labels.append(f"[{label}]")
                (music_labels if track.duck_under_voice else voice_labels).append(f"[{label}]")

            if music_labels and voice_labels:
                filters.append(
                    "".join(music_labels) + f"amix=inputs={len(music_labels)}:duration=longest:dropout_transition=0[musicbus]"
                )
                filters.append(
                    "".join(voice_labels) + f"amix=inputs={len(voice_labels)}:duration=longest:dropout_transition=0[voicebus]"
                )
                filters.append(
                    "[musicbus][voicebus]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=350[duckedmusic]"
                )
                filters.append(
                    "[voicebus][duckedmusic]amix=inputs=2:duration=longest:dropout_transition=0,"
                    f"atrim=duration={total_duration},asetpts=PTS-STARTPTS[aout]"
                )
            else:
                filters.append(
                    "".join(all_labels) + f"amix=inputs={len(all_labels)}:duration=longest:dropout_transition=0,"
                    f"atrim=duration={total_duration},asetpts=PTS-STARTPTS[aout]"
                )
            audio_ready = work_dir / "with-audio.mp4"
            ffmpeg_args.extend([
                "-filter_complex", ";".join(filters), "-map", "0:v:0", "-map", "[aout]",
                "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest",
                "-movflags", "+faststart", str(audio_ready)
            ])
            await run_ffmpeg(ffmpeg_args)
        output = RENDER_DIR / f"{render_id}.mp4"
        valid_subtitles = [s for s in payload.subtitles if s.end > s.start and s.text.strip()]
        if valid_subtitles:
            update_render(render_id, stage="muxing_subtitles", progress=90)
            srt = work_dir / "subtitles.srt"
            srt.write_text(build_srt(valid_subtitles), encoding="utf-8")
            await run_ffmpeg(["-i", str(audio_ready), "-i", str(srt), "-map", "0:v:0", "-map", "0:a?", "-map", "1:0", "-c:v", "copy", "-c:a", "copy", "-c:s", "mov_text", "-metadata:s:s:0", "language=chi", "-movflags", "+faststart", str(output)])
        else:
            audio_ready.replace(output)
        update_render(render_id, status="succeeded", stage="complete", progress=100, output_path=str(output), output_name=f"aniforge-{render_id[:8]}.mp4")
    except Exception as exc:
        update_render(render_id, status="failed", stage="failed", error=str(exc)[:3000])
    finally:
        import shutil
        shutil.rmtree(work_dir, ignore_errors=True)
        tasks.pop(f"render:{render_id}", None)


@app.post("/api/v1/render/jobs", dependencies=[Depends(auth)])
async def create_render_job(payload: RenderRequest) -> dict:
    if not payload.clips:
        raise HTTPException(422, "At least one clip is required")
    if not await asyncio.to_thread(lambda: __import__("shutil").which(FFMPEG_BIN) is not None):
        raise HTTPException(503, "FFmpeg is not installed on the gateway host")
    duration = sum(clip.out_point - clip.in_point for clip in payload.clips)
    if any(clip.out_point <= clip.in_point for clip in payload.clips) or duration > MAX_RENDER_SECONDS:
        raise HTTPException(422, "Invalid clip trim range or timeline duration limit exceeded")
    render_id = uuid.uuid4().hex
    now = utcnow()
    with db() as conn:
        conn.execute(
            "INSERT INTO render_jobs(render_id,status,progress,stage,request_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
            (render_id, "queued", 0, "queued", payload.model_dump_json(), now, now),
        )
    async def limited_render() -> None:
        async with render_semaphore:
            await process_render(render_id, payload)
    task = asyncio.create_task(limited_render())
    tasks[f"render:{render_id}"] = task
    return {"render_id": render_id, "status": "queued", "created_at": now}


@app.get("/api/v1/render/jobs/{render_id}", dependencies=[Depends(auth)])
async def render_status(render_id: str) -> dict:
    row = get_render(render_id)
    if not row:
        raise HTTPException(404, "Render job not found")
    output = None
    if row["status"] == "succeeded":
        output = {"filename": row["output_name"], "download_url": f"/api/v1/render/jobs/{render_id}/download"}
    return {"render_id": row["render_id"], "status": row["status"], "progress": row["progress"], "stage": row["stage"], "error": row["error"], "output": output, "created_at": row["created_at"], "updated_at": row["updated_at"]}


@app.get("/api/v1/render/jobs/{render_id}/download", dependencies=[Depends(auth)])
async def download_render(render_id: str):
    row = get_render(render_id)
    if not row or row["status"] != "succeeded" or not row["output_path"]:
        raise HTTPException(404, "Rendered video is not ready")
    path = Path(row["output_path"]).resolve()
    if RENDER_DIR.resolve() not in path.parents or not path.is_file():
        raise HTTPException(404, "Rendered output file not found")
    return FileResponse(path, media_type="video/mp4", filename=row["output_name"] or path.name)
