"""
M3 专家门诊 - 视频处理工具
- 1 fps 抽帧(可调)
- 视频上限 30 秒(超出截断)
- 异步抽帧(线程池,不阻塞事件循环)
- 音频抽帧 → 16kHz mono WAV(给 Whisper)
- 返回视频元信息(duration / width / height / frames_count)
"""
import os
import io
import base64
import shutil
import asyncio
import logging
import subprocess
from typing import List, Dict, Any, Tuple
from dataclasses import dataclass, asdict

logger = logging.getLogger("m3-video")

# 抽帧参数
DEFAULT_FPS = 1.0           # 1 帧/秒
MAX_DURATION_SEC = 30.0     # 视频最长 30 秒(超出截断)
MAX_FRAMES_HARD = 30        # 帧数硬上限(防 30s 视频抽 30 帧爆 token)
FRAME_MAX_DIM = 1024        # 帧最长边
JPEG_QUALITY = 85           # 帧 JPEG 质量
MAX_VIDEO_BYTES = 80 * 1024 * 1024  # 80MB


@dataclass
class VideoMeta:
    duration: float        # 秒(原始)
    effective_duration: float  # 实际使用时长(<=30s)
    width: int
    height: int
    fps_source: float      # 源视频 fps
    frames_count: int      # 实际抽帧数
    has_audio: bool        # 是否含音轨
    truncated: bool        # 是否被 30s 截断


def _ffmpeg_bin() -> str:
    """找 ffmpeg 可执行文件"""
    p = shutil.which("ffmpeg")
    if not p:
        raise RuntimeError("未找到 ffmpeg,请先安装 ffmpeg 并加入 PATH")
    return p


def _ffprobe_meta(video_path: str) -> Dict[str, Any]:
    """用 ffprobe 拿元数据(优先用 ffprobe,没有就退化到 cv2)"""
    ffprobe = shutil.which("ffprobe")
    if ffprobe:
        try:
            out = subprocess.run(
                [ffprobe, "-v", "error", "-print_format", "json",
                 "-show_format", "-show_streams", video_path],
                capture_output=True, text=True, timeout=15,
            )
            if out.returncode == 0:
                import json
                return json.loads(out.stdout)
        except Exception as e:
            logger.warning(f"ffprobe 失败: {e}")

    # 兜底:cv2
    import cv2
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return {}
    info = {
        "streams": [{
            "codec_type": "video",
            "width": int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)),
            "height": int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)),
            "duration": str(cap.get(cv2.CAP_PROP_FRAME_COUNT) / max(1e-3, cap.get(cv2.CAP_PROP_FPS))),
        }],
    }
    cap.release()
    return info


def _has_audio_stream(meta: Dict[str, Any]) -> bool:
    for s in meta.get("streams", []) or []:
        if s.get("codec_type") == "audio":
            return True
    return False


def _duration_from_meta(meta: Dict[str, Any]) -> float:
    fmt = meta.get("format", {}) or {}
    dur = fmt.get("duration")
    if dur:
        try:
            return float(dur)
        except Exception:
            pass
    # 兜底:用视频流
    for s in meta.get("streams", []) or []:
        if s.get("codec_type") == "video" and s.get("duration"):
            try:
                return float(s["duration"])
            except Exception:
                pass
    return 0.0


def _video_stream_size(meta: Dict[str, Any]) -> Tuple[int, int, float]:
    """从 meta 拿 (width, height, fps)"""
    w, h, fps = 0, 0, 25.0
    for s in meta.get("streams", []) or []:
        if s.get("codec_type") == "video":
            try:
                w = int(s.get("width", 0))
                h = int(s.get("height", 0))
                rate = s.get("avg_frame_rate") or s.get("r_frame_rate") or "0/1"
                if "/" in rate:
                    a, b = rate.split("/")
                    if float(b) > 0:
                        fps = float(a) / float(b)
            except Exception:
                pass
            break
    return w, h, fps


def _extract_frames_sync(
    video_path: str,
    effective_duration: float,
    fps: float,
) -> List[Tuple[float, bytes]]:
    """
    同步抽帧(在调用方在线程池跑)。
    均匀采样(从 0 开始,不再跳过),最多 MAX_FRAMES_HARD 帧。
    返回: [(时间戳秒, jpeg 字节), ...]
    """
    import cv2

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        cap.release()
        raise RuntimeError(f"无法打开视频: {video_path}")

    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 25.0

    # 帧数:不超 30 帧(防止 30s 视频抽 30 帧爆 token)
    target_count = min(MAX_FRAMES_HARD, max(1, int(effective_duration * fps)))
    # 时间戳:均匀分布,落在 [0, effective_duration) 区间(避开最后一帧越界)
    if target_count == 1:
        timestamps = [0.0]
    else:
        # 用 step = dur / count,采样点 = i * step  (i = 0..count-1)
        step = effective_duration / target_count
        timestamps = [step * i for i in range(target_count)]

    frames: List[Tuple[float, bytes]] = []
    for ts in timestamps:
        cap.set(cv2.CAP_PROP_POS_MSEC, ts * 1000)
        ret, frame = cap.read()
        if not ret or frame is None:
            logger.warning(f"抽帧失败: ts={ts:.2f}s")
            continue
        h, w = frame.shape[:2]
        if max(h, w) > FRAME_MAX_DIM:
            scale = FRAME_MAX_DIM / max(h, w)
            frame = cv2.resize(
                frame, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA
            )
        ok, buf = cv2.imencode(
            ".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), JPEG_QUALITY]
        )
        if ok:
            frames.append((ts, buf.tobytes()))

    cap.release()
    logger.info(
        f"抽帧: 源 fps={src_fps:.2f}, target={target_count} 帧, 实际={len(frames)} 帧, "
        f"时长窗口=0~{effective_duration:.1f}s"
    )
    return frames


def _extract_audio_sync(video_path: str, max_duration: float) -> bytes:
    """
    抽音轨 → 16kHz mono WAV(Whisper 最稳的输入格式)。
    截断到 max_duration 秒。
    """
    ffmpeg = _ffmpeg_bin()
    cmd = [
        ffmpeg, "-y", "-i", video_path,
        "-t", str(max_duration),
        "-vn",                       # 不要视频
        "-acodec", "pcm_s16le",      # 16-bit PCM
        "-ar", "16000",              # 16kHz (Whisper 标准)
        "-ac", "1",                  # mono
        "-f", "wav",
        "pipe:1",
    ]
    try:
        proc = subprocess.run(cmd, capture_output=True, timeout=60)
        if proc.returncode != 0:
            err = proc.stderr.decode("utf-8", errors="replace")[:300]
            logger.warning(f"音频抽取失败: {err}")
            return b""
        return proc.stdout
    except Exception as e:
        logger.warning(f"音频抽取异常: {e}")
        return b""


async def extract_video(
    video_path: str,
    fps: float = DEFAULT_FPS,
    max_duration: float = MAX_DURATION_SEC,
) -> Dict[str, Any]:
    """
    主入口:抽视频 + 抽音频 + 元信息,全部异步。
    返回: {
      "frames": [ {ts, data_url}, ... ],
      "frames_count": int,
      "audio_wav": bytes (空表示无音轨或失败),
      "meta": VideoMeta(asdict),
    }
    """
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"视频文件不存在: {video_path}")
    size = os.path.getsize(video_path)
    if size > MAX_VIDEO_BYTES:
        raise ValueError(f"视频超过 {MAX_VIDEO_BYTES // 1024 // 1024}MB")

    # 1) 元信息(用 ffprobe,快,小开销,放主线程)
    meta = await asyncio.to_thread(_ffprobe_meta, video_path)
    duration = _duration_from_meta(meta)
    if duration <= 0:
        raise RuntimeError("无法读取视频时长(可能格式不支持或文件损坏)")

    width, height, src_fps = _video_stream_size(meta)
    has_audio = _has_audio_stream(meta)
    truncated = duration > max_duration
    effective_duration = min(duration, max_duration)

    # 2) 抽帧(线程池,避免阻塞)
    raw_frames = await asyncio.to_thread(
        _extract_frames_sync, video_path, effective_duration, fps
    )
    frames_out = [
        {"ts": round(ts, 2), "data_url": f"data:image/jpeg;base64,{base64.b64encode(b).decode('ascii')}"}
        for ts, b in raw_frames
    ]

    # 3) 抽音频(线程池)
    audio_wav = b""
    if has_audio:
        audio_wav = await asyncio.to_thread(_extract_audio_sync, video_path, effective_duration)

    video_meta = VideoMeta(
        duration=duration,
        effective_duration=effective_duration,
        width=width,
        height=height,
        fps_source=src_fps,
        frames_count=len(frames_out),
        has_audio=has_audio and len(audio_wav) > 0,
        truncated=truncated,
    )
    return {
        "frames": frames_out,
        "frames_count": len(frames_out),
        "audio_wav": audio_wav,
        "meta": asdict(video_meta),
    }


# 兼容旧 API
def video_to_data_urls(video_path: str, max_frames: int = MAX_FRAMES_HARD, fps: float = DEFAULT_FPS) -> List[str]:
    """兼容旧调用:同步、只返回图片 data URL 列表"""
    raw = _extract_frames_sync(video_path, MAX_DURATION_SEC, fps)[:max_frames]
    return [f"data:image/jpeg;base64,{base64.b64encode(b).decode('ascii')}" for _, b in raw]
