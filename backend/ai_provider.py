"""
M3 专家门诊 - AI Provider 适配层
支持多家: OpenAI / Anthropic / DeepSeek / Qwen / Moonshot / 自定义 OpenAI 兼容
+ Whisper 兼容 ASR(用于视频音轨转写)

策略:
- 文本/多模态对话: 优先 OpenAI 兼容协议,Anthropic 走自己的 Messages API
- ASR: OpenAI 兼容的 /audio/transcriptions 端点(OpenAI Whisper / 阿里通义 ASR / 自建都走这个)
- 多模态(vision)要求模型支持,不可用时降级为纯文本
"""

import os
import base64
import logging
from typing import List, Dict, Any, Optional, AsyncIterator
import httpx

logger = logging.getLogger("m3-ai")

PROVIDER = os.getenv("PROVIDER", "openai").lower()
API_KEY = os.getenv("API_KEY", "")
API_BASE = os.getenv("API_BASE", "https://api.openai.com/v1")
MODEL_NAME = os.getenv("MODEL_NAME", "gpt-4o-mini")

# ASR 独立配置(可与对话模型不同 — OpenAI 兼容即可)
ASR_PROVIDER = os.getenv("ASR_PROVIDER", "openai").lower()      # openai | qwen-asr | custom
ASR_API_KEY = os.getenv("ASR_API_KEY", "") or API_KEY            # 默认复用对话 key
ASR_API_BASE = os.getenv("ASR_API_BASE", "") or API_BASE
ASR_MODEL = os.getenv("ASR_MODEL", "whisper-1")                  # whisper-1 / paraformer-v1 / etc.
ASR_ENABLED = os.getenv("ASR_ENABLED", "true").lower() == "true"


def _has_vision_support() -> bool:
    """判断当前对话模型是否支持 vision"""
    vision_models = [
        "gpt-4o", "gpt-4-vision", "gpt-4-turbo",
        "claude-3", "claude-3-5", "claude-3.5",
        "qwen-vl", "qvq", "qwen2-vl", "qwen2.5-vl",
        "moonshot-v1-8k-vision", "moonshot-v1-32k-vision",
        "glm-4v", "cogvlm",
        "minimax-vl", "minimaxi-vl",
        "minimax-m3", "minimaxi-m3",
    ]
    m = MODEL_NAME.lower()
    return any(vm in m for vm in vision_models)


def encode_image_to_data_url(image_bytes: bytes, mime: str = "image/jpeg") -> str:
    """将图片字节编码为 data URL,供 vision API 使用"""
    b64 = base64.b64encode(image_bytes).decode("ascii")
    return f"data:{mime};base64,{b64}"


# =========================================================
# OpenAI 兼容协议 (Qwen / DeepSeek / Moonshot / 自建)
# =========================================================
async def call_openai_compatible(
    messages: List[Dict[str, Any]],
    stream: bool = True,
) -> AsyncIterator[str] | str:
    """调用 OpenAI 兼容的 /chat/completions 端点"""
    url = f"{API_BASE.rstrip('/')}/chat/completions"

    headers = {
        "Authorization": f"Bearer {API_KEY}",
        "Content-Type": "application/json",
    }

    payload = {
        "model": MODEL_NAME,
        "messages": messages,
        "stream": stream,
        "temperature": 0.5,
    }

    if stream:
        async def gen():
            async with httpx.AsyncClient(timeout=120.0) as client:
                async with client.stream("POST", url, json=payload, headers=headers) as resp:
                    if resp.status_code != 200:
                        body = await resp.aread()
                        raise RuntimeError(f"AI 接口错误 {resp.status_code}: {body.decode('utf-8', errors='replace')[:500]}")
                    async for line in resp.aiter_lines():
                        if not line.strip():
                            continue
                        if line.startswith("data:"):
                            data = line[5:].strip()
                            if data == "[DONE]":
                                break
                            try:
                                import json
                                obj = json.loads(data)
                                delta = obj.get("choices", [{}])[0].get("delta", {})
                                content = delta.get("content", "")
                                if content:
                                    yield content
                            except Exception:
                                pass
        return gen()
    else:
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
            if resp.status_code != 200:
                raise RuntimeError(f"AI 接口错误 {resp.status_code}: {resp.text[:500]}")
            data = resp.json()
            return data["choices"][0]["message"]["content"]


# =========================================================
# Anthropic Messages API
# =========================================================
async def call_anthropic(
    messages: List[Dict[str, Any]],
    stream: bool = True,
) -> AsyncIterator[str] | str:
    """调用 Anthropic 原生协议 /v1/messages"""
    url = "https://api.anthropic.com/v1/messages"

    system_parts = []
    chat_messages = []
    for m in messages:
        if m["role"] == "system":
            system_parts.append(m["content"])
        else:
            chat_messages.append(m)

    converted = []
    for m in chat_messages:
        content = m["content"]
        if isinstance(content, str):
            converted.append({"role": m["role"], "content": content})
        elif isinstance(content, list):
            new_content = []
            for item in content:
                if item.get("type") == "text":
                    new_content.append({"type": "text", "text": item["text"]})
                elif item.get("type") == "image_url":
                    url_str = item["image_url"]["url"]
                    if url_str.startswith("data:"):
                        header, b64 = url_str.split(",", 1)
                        media_type = header.split(":")[1].split(";")[0]
                        new_content.append({
                            "type": "image",
                            "source": {
                                "type": "base64",
                                "media_type": media_type,
                                "data": b64,
                            }
                        })
            converted.append({"role": m["role"], "content": new_content})

    headers = {
        "x-api-key": API_KEY,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
    }
    payload = {
        "model": MODEL_NAME,
        "max_tokens": 4096,
        "system": "\n\n".join(system_parts) if system_parts else "You are a helpful assistant.",
        "messages": converted,
        "stream": stream,
        "temperature": 0.5,
    }

    if stream:
        async def gen():
            async with httpx.AsyncClient(timeout=120.0) as client:
                async with client.stream("POST", url, json=payload, headers=headers) as resp:
                    if resp.status_code != 200:
                        body = await resp.aread()
                        raise RuntimeError(f"Anthropic 接口错误 {resp.status_code}: {body.decode('utf-8', errors='replace')[:500]}")
                    async for line in resp.aiter_lines():
                        if not line.strip():
                            continue
                        if line.startswith("data:"):
                            try:
                                import json
                                obj = json.loads(line[5:].strip())
                                if obj.get("type") == "content_block_delta":
                                    delta = obj.get("delta", {})
                                    if delta.get("type") == "text_delta":
                                        yield delta.get("text", "")
                            except Exception:
                                pass
        return gen()
    else:
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(url, json=payload, headers=headers)
            if resp.status_code != 200:
                raise RuntimeError(f"Anthropic 接口错误 {resp.status_code}: {resp.text[:500]}")
            data = resp.json()
            return "".join(c.get("text", "") for c in data.get("content", []) if c.get("type") == "text")


# =========================================================
# 路由 - 文本对话
# =========================================================
async def call_ai(messages: List[Dict[str, Any]], stream: bool = True):
    if PROVIDER == "anthropic":
        return await call_anthropic(messages, stream=stream)
    return await call_openai_compatible(messages, stream=stream)


# =========================================================
# ASR - Whisper 兼容协议
# =========================================================
async def transcribe_audio(
    audio_wav: bytes,
    language: str = "zh",
    prompt: str = "",
) -> str:
    """
    调 Whisper 兼容 /audio/transcriptions,识别 WAV 字节。
    兼容: OpenAI Whisper / 阿里通义 Paraformer(走兼容模式) / 自建代理
    """
    if not ASR_ENABLED:
        raise RuntimeError("ASR 未启用 (ASR_ENABLED=false)")
    if not audio_wav:
        return ""
    if not ASR_API_KEY:
        raise RuntimeError("ASR_API_KEY 未配置,无法转写音频")

    url = f"{ASR_API_BASE.rstrip('/')}/audio/transcriptions"
    headers = {"Authorization": f"Bearer {ASR_API_KEY}"}
    # multipart/form-data
    files = {
        "file": ("audio.wav", audio_wav, "audio/wav"),
    }
    data = {
        "model": ASR_MODEL,
        "language": language,
        "response_format": "json",
    }
    if prompt:
        data["prompt"] = prompt

    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(url, headers=headers, files=files, data=data)
            if resp.status_code != 200:
                logger.warning(f"ASR 失败 {resp.status_code}: {resp.text[:300]}")
                raise RuntimeError(f"ASR 接口错误 {resp.status_code}: {resp.text[:200]}")
            out = resp.json()
            # 兼容两种返回:OpenAI {"text": "..."} / 自建 {"data": {"text": "..."}}
            if isinstance(out, dict):
                if "text" in out and isinstance(out["text"], str):
                    return out["text"].strip()
                if "data" in out and isinstance(out["data"], dict) and "text" in out["data"]:
                    return str(out["data"]["text"]).strip()
            return ""
    except Exception as e:
        logger.warning(f"ASR 异常: {e}")
        raise


def asr_info() -> Dict[str, Any]:
    return {
        "enabled": ASR_ENABLED,
        "provider": ASR_PROVIDER,
        "model": ASR_MODEL,
        "api_base": ASR_API_BASE,
        "key_configured": bool(ASR_API_KEY and ASR_API_KEY != "sk-your-key-here"),
    }


# =========================================================
# 路由 - 服务商信息
# =========================================================
def provider_info() -> Dict[str, Any]:
    return {
        "provider": PROVIDER,
        "model": MODEL_NAME,
        "vision": _has_vision_support(),
        "api_base": API_BASE,
        "key_configured": bool(API_KEY and API_KEY != "sk-your-key-here"),
        "asr": asr_info(),
    }
