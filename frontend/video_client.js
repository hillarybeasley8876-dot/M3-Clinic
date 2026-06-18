/* ============================================
   M3 - Canvas 视频抽帧(纯前端,替代后端 ffmpeg)
   能力: 抽 1 fps · 30s 截断 · 1024px 缩放 · JPEG 85%
   局限: 不能抽音轨(浏览器无 ASR API,需用 Web Speech API 用户主动开麦)
   ============================================ */

window.M3VideoClient = (function () {
  const MAX_DURATION = 30;
  const TARGET_FPS = 1.0;
  const FRAME_MAX_DIM = 1024;
  const JPEG_QUALITY = 0.85;
  const MAX_FRAMES = 30;

  /**
   * 抽帧
   * @param {File|Blob} file
   * @param {(progress: {phase: string, current: number, total: number}) => void} onProgress
   * @returns {Promise<{frames: string[], meta: {duration, effective_duration, width, height, frames_count, truncated, has_audio}}>}
   */
  async function extract(file, onProgress) {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";
    video.src = url;

    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve;
      video.onerror = () => reject(new Error("视频解码失败"));
      setTimeout(() => reject(new Error("视频元数据超时")), 15000);
    });

    const duration = isFinite(video.duration) ? video.duration : 0;
    if (duration <= 0) {
      URL.revokeObjectURL(url);
      throw new Error("无法读取视频时长(可能是 codec 不支持)");
    }

    const effective = Math.min(duration, MAX_DURATION);
    const truncated = duration > MAX_DURATION;
    const w0 = video.videoWidth, h0 = video.videoHeight;
    const scale = Math.max(w0, h0) > FRAME_MAX_DIM ? (FRAME_MAX_DIM / Math.max(w0, h0)) : 1;
    const w = Math.round(w0 * scale), h = Math.round(h0 * scale);

    // 抽帧时间戳:均匀分布 [0, effective)
    const count = Math.min(MAX_FRAMES, Math.max(1, Math.floor(effective * TARGET_FPS)));
    const step = effective / count;
    const timestamps = Array.from({length: count}, (_, i) => i * step);

    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");

    const frames = [];
    for (let i = 0; i < timestamps.length; i++) {
      const ts = timestamps[i];
      if (onProgress) onProgress({phase: "frames", current: i + 1, total: timestamps.length});
      try {
        await seekTo(video, ts);
        ctx.drawImage(video, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
        frames.push(dataUrl);
      } catch (e) {
        console.warn("抽帧失败 ts=", ts, e);
      }
    }

    URL.revokeObjectURL(url);

    // 简单检测 has_audio: webkitAudioDecodedByteCount > 0 / mozHasAudio / audioTracks
    let hasAudio = false;
    try {
      if (typeof video.mozHasAudio !== "undefined") hasAudio = video.mozHasAudio;
      else if (video.webkitAudioDecodedByteCount > 0) hasAudio = true;
      else if (video.audioTracks && video.audioTracks.length > 0) hasAudio = true;
    } catch (e) {}

    return {
      frames,
      meta: {
        duration: Number(duration.toFixed(2)),
        effective_duration: Number(effective.toFixed(2)),
        width: w0,
        height: h0,
        frames_count: frames.length,
        truncated,
        has_audio: hasAudio,
      },
    };
  }

  function seekTo(video, ts) {
    return new Promise((resolve, reject) => {
      const onSeeked = () => {
        video.removeEventListener("seeked", onSeeked);
        resolve();
      };
      video.addEventListener("seeked", onSeeked);
      video.currentTime = Math.max(0, Math.min(ts, video.duration - 0.05));
      setTimeout(() => {
        video.removeEventListener("seeked", onSeeked);
        reject(new Error("seek 超时"));
      }, 5000);
    });
  }

  return { extract };
})();

/* ============================================
   图片压缩(浏览器版本 — EXIF orientation + 缩放)
   ============================================ */
window.M3ImageClient = (function () {
  const MAX_DIM = 1024;
  const JPEG_QUALITY = 0.85;

  async function compress(file) {
    // 用 createImageBitmap 自动处理 EXIF orientation
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (e) {
      // 兜底: <img> 加载
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      await new Promise((r, rej) => { img.onload = r; img.onerror = rej; });
      URL.revokeObjectURL(url);
      bitmap = img;
    }
    const w0 = bitmap.width, h0 = bitmap.height;
    const scale = Math.max(w0, h0) > MAX_DIM ? (MAX_DIM / Math.max(w0, h0)) : 1;
    const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);  // 透明通道转白底
    ctx.drawImage(bitmap, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  }

  return { compress };
})();