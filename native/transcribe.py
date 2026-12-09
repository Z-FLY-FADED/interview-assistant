"""Offline JSON-lines worker. Never downloads models; raw audio is removed per request."""
import base64
import json
import os
import sys
import tempfile
import time
from pathlib import Path

sys.stdout.reconfigure(encoding="utf-8")
sys.stdin.reconfigure(encoding="utf-8")
os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
INTERIM_PROMPT = "普通话技术面试。Python, React, TypeScript, MATLAB, Simulink, SQL, API。"
FINAL_PROMPT = (
    "普通话技术面试。话题包括教育背景、工作经历、项目职责、技术方案、实施过程和项目成果。"
    "Python、React、TypeScript、MATLAB、Simulink、SQL、API。"
)
FINAL_HOTWORDS = "项目经历 项目经验 项目职责 工作经历 工作内容 技术方案 解决方案 项目成果"
for stale in Path(tempfile.gettempdir()).glob('interview-copilot-audio-*.wav'):
    try:
        if stale.stat().st_mtime < time.time()-600:
            stale.unlink()
    except OSError:
        pass

def emit(obj):
    print(json.dumps(obj, ensure_ascii=False), flush=True)

try:
    from faster_whisper import WhisperModel
    if not os.path.isdir(sys.argv[1]):
        raise RuntimeError("请先下载本地 Whisper 模型并在设置中选择模型文件夹")
    model = WhisperModel(sys.argv[1], device="cpu", compute_type="int8", local_files_only=True)
    emit({"ready": True})
except Exception as exc:
    emit({"fatal": str(exc)})
    sys.exit(1)

for line in sys.stdin:
    name = None
    try:
        job = json.loads(line)
        instance = sys.argv[2] if len(sys.argv) > 2 else 'direct'
        with tempfile.NamedTemporaryFile(prefix=f'interview-copilot-audio-{instance}-',suffix=".wav", delete=False) as wav:
            name = wav.name
            wav.write(base64.b64decode(job["audio"], validate=True))
        final = job.get("final", True)
        segments, info = model.transcribe(
            name,
            beam_size=5 if final else 1,
            vad_filter=True,
            condition_on_previous_text=False,
            initial_prompt=FINAL_PROMPT if final else INTERIM_PROMPT,
            hotwords=FINAL_HOTWORDS if final else None,
        )
        text = "".join(segment.text for segment in segments).strip()
        emit({"id": job["id"], "text": text, "language": info.language})
    except Exception as exc:
        emit({"id": job.get("id", "") if "job" in locals() else "", "error": str(exc)})
    finally:
        if name and os.path.exists(name):
            os.remove(name)
