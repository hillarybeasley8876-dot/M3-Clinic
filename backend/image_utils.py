"""
M3 专家门诊 - 图片处理工具
- EXIF orientation 修正(iPhone / 华为竖拍照方向)
- 透明通道转白底
- 缩放到合适尺寸,降低 vision token 消耗
- HEIC/HEIF 兜底
"""
import logging
import shutil
import subprocess
from io import BytesIO
from typing import Tuple, Optional

logger = logging.getLogger("m3-image")

MAX_DIM_DEFAULT = 1024   # 最长边缩放到这个尺寸
JPEG_QUALITY = 85        # JPEG 质量
MAX_FILE_SIZE = 8 * 1024 * 1024  # 8MB — 超过直接拒


def _heic_to_jpeg(image_bytes: bytes) -> Optional[bytes]:
    """HEIC/HEIF → JPEG,优先用 pillow-heif,失败回退到 ffmpeg"""
    # 1) pillow-heif (最快,装 pillow-heif 即可)
    try:
        from pillow_heif import register_heif_opener  # type: ignore
        from PIL import Image
        register_heif_opener()
        img = Image.open(BytesIO(image_bytes))
        buf = BytesIO()
        img.convert("RGB").save(buf, format="JPEG", quality=JPEG_QUALITY, optimize=True)
        return buf.getvalue()
    except ImportError:
        pass
    except Exception as e:
        logger.warning(f"pillow-heif 转换失败,试 ffmpeg: {e}")

    # 2) ffmpeg 兜底
    ffmpeg_bin = shutil.which("ffmpeg")
    if not ffmpeg_bin:
        return None
    try:
        proc = subprocess.run(
            [ffmpeg_bin, "-y", "-i", "pipe:0", "-f", "image2", "-vcodec", "mjpeg", "-q:v", "5", "pipe:1"],
            input=image_bytes,
            capture_output=True,
            timeout=30,
        )
        if proc.returncode == 0 and proc.stdout:
            return proc.stdout
    except Exception as e:
        logger.warning(f"ffmpeg HEIC 转换失败: {e}")
    return None


def compress_image(
    image_bytes: bytes,
    mime: str = "image/jpeg",
    max_dim: int = MAX_DIM_DEFAULT,
    quality: int = JPEG_QUALITY,
) -> Tuple[bytes, str]:
    """
    压缩图片到合适尺寸,返回 (压缩后字节, mime)
    - 始终转为 JPEG 以减少体积
    - 最长边 max_dim 像素
    - 自动修正 EXIF orientation
    - HEIC/HEIF 走转换兜底
    """
    if len(image_bytes) > MAX_FILE_SIZE:
        raise ValueError(f"图片超过 {MAX_FILE_SIZE // 1024 // 1024}MB,请压缩后重传")

    # HEIC/HEIF 优先转码
    is_heic = (
        image_bytes[:4] in (b"heic", b"heix", b"mif1", b"heim", b"heis", b"hevc", b"hevx")
        or (image_bytes[4:8] == b"ftyp" and image_bytes[:12].lower().find(b"heic") >= 0)
    )
    if is_heic or "heic" in (mime or "").lower() or "heif" in (mime or "").lower():
        converted = _heic_to_jpeg(image_bytes)
        if converted is None:
            raise ValueError("HEIC/HEIF 格式需要 pillow-heif 或系统 ffmpeg,转换失败")
        image_bytes = converted
        mime = "image/jpeg"
        logger.info("HEIC/HEIF → JPEG 转换完成")

    try:
        from PIL import Image, ImageOps
    except ImportError:
        logger.warning("Pillow 未安装,跳过图片处理,原样返回")
        return image_bytes, mime

    try:
        img = Image.open(BytesIO(image_bytes))
        # 关键:自动按 EXIF 旋转方向
        img = ImageOps.exif_transpose(img)
    except Exception as e:
        logger.warning(f"图片解码失败,原样返回: {e}")
        return image_bytes, mime

    # 透明通道处理 (RGBA/LA/P -> RGB 白底)
    if img.mode in ("RGBA", "LA"):
        bg = Image.new("RGB", img.size, (255, 255, 255))
        alpha = img.split()[-1]
        bg.paste(img, mask=alpha)
        img = bg
    elif img.mode == "P":
        img = img.convert("RGB")
    elif img.mode != "RGB":
        img = img.convert("RGB")

    # 缩放
    w, h = img.size
    if max(w, h) > max_dim:
        scale = max_dim / max(w, h)
        new_size = (int(w * scale), int(h * scale))
        img = img.resize(new_size, Image.LANCZOS)
        logger.info(f"图片缩放: {w}x{h} -> {new_size[0]}x{new_size[1]}")

    # 编码 JPEG
    buf = BytesIO()
    img.save(buf, format="JPEG", quality=quality, optimize=True)
    out = buf.getvalue()

    ratio = len(out) / max(1, len(image_bytes))
    logger.info(
        f"图片处理: {len(image_bytes)} -> {len(out)} bytes ({ratio:.0%}), 强制转 JPEG"
    )

    # 始终返回 JPEG (关键:即使压缩后更大,也用 JPEG 减小后续 token)
    return out, "image/jpeg"
