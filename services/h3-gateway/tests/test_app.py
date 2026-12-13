from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import app as gateway


def test_ffconcat_manifest_uses_real_line_breaks():
    manifest = gateway.ffconcat_manifest([Path("/tmp/clip-000.mp4"), Path("/tmp/clip-001.mp4")])
    assert manifest.splitlines() == [
        "file '/tmp/clip-000.mp4'",
        "file '/tmp/clip-001.mp4'",
    ]
    assert "\\n" not in manifest


def test_srt_builder_uses_real_line_breaks():
    items = [
        gateway.RenderSubtitle(start=0, end=1.25, text="第一句"),
        gateway.RenderSubtitle(start=1.25, end=2.5, text="第二句"),
    ]
    result = gateway.build_srt(items)
    assert result.splitlines() == [
        "1",
        "00:00:00,000 --> 00:00:01,250",
        "第一句",
        "",
        "2",
        "00:00:01,250 --> 00:00:02,500",
        "第二句",
    ]


def test_set_path_supports_single_and_distributed_inputs():
    workflow = {
        "1": {"inputs": {"text": ""}},
        "2": {"inputs": {"image": ""}},
        "3": {"inputs": {"image": ""}},
    }
    gateway.set_path(workflow, ["1", "text"], "a prompt")
    gateway.set_path(workflow, [["2", "image"], ["3", "image"]], ["ref-a.png", "ref-b.png"])
    assert workflow["1"]["inputs"]["text"] == "a prompt"
    assert workflow["2"]["inputs"]["image"] == "ref-a.png"
    assert workflow["3"]["inputs"]["image"] == "ref-b.png"


def test_job_request_rejects_unsupported_duration_and_workflow():
    base = {"workflow": "fl2va", "prompt": "a sufficiently detailed prompt"}
    assert gateway.JobRequest.model_validate({**base, "duration_seconds": 4}).duration_seconds == 4
    try:
        gateway.JobRequest.model_validate({**base, "duration_seconds": 16})
    except Exception:
        pass
    else:
        raise AssertionError("duration > 15 should be rejected")
    try:
        gateway.JobRequest.model_validate({**base, "workflow": "unknown"})
    except Exception:
        pass
    else:
        raise AssertionError("unknown workflow should be rejected")
