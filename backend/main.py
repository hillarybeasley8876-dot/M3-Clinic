"""
M3 专家门诊 - FastAPI 主入口 (v2.0)
提供:
- 科室列表 / 多模态诊断 / 药物分析 / 智能导诊 / 多轮对话
"""
import os
import sys
import re
import json
import time
import uuid
import asyncio
import logging
import shutil
from contextlib import asynccontextmanager
from typing import List, Optional, Dict, Any
from pathlib import Path

# 让 backend/ 能作为包 import
sys.path.insert(0, str(Path(__file__).parent))

from dotenv import load_dotenv
load_dotenv(Path(__file__).parent.parent / ".env")

from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request, Query
from fastapi.responses import StreamingResponse, JSONResponse, FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from departments import DEPARTMENTS, get_department
from prompts import (
    SYSTEM_PROMPT_BASE,
    get_diagnosis_prompt,
    MEDICATION_ANALYSIS_PROMPT,
    TRIAGE_PROMPT,
)
from ai_provider import call_ai, transcribe_audio, encode_image_to_data_url, provider_info
from web_search import maybe_search_and_enhance
from video_utils import extract_video, MAX_DURATION_SEC
from image_utils import compress_image
from session_store import SessionStore

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
)
logger = logging.getLogger("m3-main")

# =========================================================
# 配置
# =========================================================
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "50"))
UPLOAD_DIR = Path(__file__).parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
FRONTEND_DIR = Path(__file__).parent.parent / "frontend"
DATA_DIR = Path(__file__).parent.parent / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
STORE_DB_PATH = Path(os.getenv("STORE_DB_PATH", str(DATA_DIR / "sessions.db")))

# =========================================================
# 会话存储
#   内存 SESSIONS 保留为 hot cache(快速读 / 流式写),
#   持久化走 SessionStore(SQLite),双写。
#   启动时从 SQLite 加载未过期 session 到 SESSIONS,
#   关闭时 SESSIONS 仍在内存,下次启动再 load。
# =========================================================
SESSIONS: Dict[str, Dict[str, Any]] = {}
SESSION_TTL = int(os.getenv("SESSION_TTL", str(3600 * 6)))  # 6 小时
MAX_HISTORY = 20        # 最多保留 20 条历史消息(避免 token 爆炸)
store: Optional[SessionStore] = None  # lifespan 里初始化


def _gc_sessions():
    """定期清理过期 session(内存 + 持久化同步)"""
    global store
    now = time.time()
    expired_mem = [k for k, v in SESSIONS.items() if now - v["updated_at"] > SESSION_TTL]
    for k in expired_mem:
        SESSIONS.pop(k, None)
    expired_db = 0
    if store is not None:
        try:
            expired_db = store.gc(SESSION_TTL)
        except Exception:
            logger.exception("store.gc 失败")
    if expired_mem or expired_db:
        logger.info(f"GC 清理 内存 {len(expired_mem)} / 库 {expired_db} 个过期 session, 剩余内存 {len(SESSIONS)}")


def _safe_store_write(fn, *args, **kwargs):
    """持久化双写的容错包装:失败不阻塞主流程,只记 warn。"""
    global store
    if store is None:
        return None
    try:
        return fn(*args, **kwargs)
    except Exception as e:
        logger.warning(f"store 双写失败(不阻塞): {fn.__name__} → {e}")
        return None


def _trim_history(messages: List[Dict]) -> List[Dict]:
    """裁剪历史,保留 system + 最近 N 条"""
    if len(messages) <= MAX_HISTORY:
        return messages
    # 保留第一条 system, 加上最后 N-1 条
    system = messages[0] if messages and messages[0].get("role") == "system" else None
    tail = messages[-(MAX_HISTORY - 1):] if system else messages[-MAX_HISTORY:]
    return ([system] if system else []) + tail


# =========================================================
# App
# =========================================================
@asynccontextmanager
async def lifespan(app: FastAPI):
    """启动时初始化 SQLite store + 把未过期 session 加载回内存。"""
    global store, SESSIONS
    store = SessionStore(STORE_DB_PATH)
    logger.info(f"[store] SQLite 会话库: {STORE_DB_PATH}")
    try:
        SESSIONS.update(store.load_recent(SESSION_TTL))
        logger.info(f"[store] 启动恢复 {len(SESSIONS)} 个未过期 session 到内存")
    except Exception:
        logger.exception("[store] 启动加载失败,降级为纯内存模式")
    yield
    # 关闭时不需特别处理(双写已经实时落库)


app = FastAPI(
    title="M3 专家门诊",
    description="AI 辅助诊断 · 多模态分析 · 联网搜索 · 智能导诊",
    version="2.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# =========================================================
# 数据模型
# =========================================================
class DiagnoseRequest(BaseModel):
    department_id: str
    user_text: str
    user_context: Optional[dict] = None


class FollowupRequest(BaseModel):
    session_id: str
    user_text: str


class MedicationRequest(BaseModel):
    drug_name: str
    symptoms: Optional[str] = ""
    user_context: Optional[dict] = None


class ChatRequest(BaseModel):
    department_id: str
    user_text: str
    user_context: Optional[dict] = None


# =========================================================
# 工具
# =========================================================
def _save_upload(file: UploadFile, prefix: str) -> Path:
    """保存上传文件到 uploads 目录,返回路径"""
    suffix = Path(file.filename or "").suffix or ""
    name = f"{prefix}_{uuid.uuid4().hex[:8]}{suffix}"
    path = UPLOAD_DIR / name
    with open(path, "wb") as f:
        shutil.copyfileobj(file.file, f)
    return path


def _build_user_message(
    text: str,
    images: List[str] = None,
    video_frames: List[str] = None,
) -> dict:
    """构建多模态 user message"""
    content = []
    if video_frames:
        for url in video_frames:
            content.append({"type": "image_url", "image_url": {"url": url}})
    if images:
        for url in images:
            content.append({"type": "image_url", "image_url": {"url": url}})
    content.append({"type": "text", "text": text or "请基于上述图片/视频,帮我分析一下。"})
    return {"role": "user", "content": content}


def _build_text_message(text: str) -> dict:
    return {"role": "user", "content": text}


def _extract_json_from_text(text: str) -> Optional[Dict]:
    """从 AI 输出中提取 JSON(支持 markdown 代码块)"""
    # 尝试找 ```json ... ``` 或 ``` ... ```
    m = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if m:
        try:
            return json.loads(m.group(1))
        except Exception:
            pass
    # 尝试直接找 {}
    m = re.search(r"\{[\s\S]*\}", text)
    if m:
        try:
            return json.loads(m.group(0))
        except Exception:
            pass
    return None


# =========================================================
# 对话式追问 - [ASK] 解析
# =========================================================
# 格式:  [ASK]问题?||选项1|选项2|选项3[/ASK]
#        [ASK]患处能拍张照片吗?[/ASK]  (无选项,自由回答)
# 收尾:  [COMPLETE]
ASK_RE = re.compile(r"\[ASK\](.*?)\[/ASK\]", re.DOTALL)
COMPLETE_RE = re.compile(r"\[COMPLETE\]")


def _parse_asks(text: str) -> List[Dict[str, Any]]:
    """从 AI 输出提取 [ASK] 追问,返回 [{question, options|None}]"""
    asks: List[Dict[str, Any]] = []
    for m in ASK_RE.finditer(text):
        body = m.group(1).strip()
        if "||" in body:
            q, opts = body.split("||", 1)
            q = q.strip()
            options = [o.strip() for o in opts.split("|") if o.strip()]
        else:
            q, options = body, []
        # 截掉末尾的 ? 重复
        q = q.rstrip("?").strip() + ("?" if not q.endswith("?") and not q.endswith("?") else "")
        asks.append({"question": q, "options": options})
    return asks


def _strip_markers(text: str) -> str:
    """把 [ASK]..[/ASK] 和 [COMPLETE] 标记从展示文本中抹掉"""
    text = ASK_RE.sub("", text)
    text = COMPLETE_RE.sub("", text)
    return text.rstrip()


def _is_complete(text: str) -> bool:
    return bool(COMPLETE_RE.search(text))


# 内部推理块(M3 等模型会自带 chain-of-thought,前端不应展示)
THINK_RE = re.compile(r"<think>[\s\S]*?</think>", re.MULTILINE)


def _strip_think(text: str) -> str:
    """剥掉 <think>...</think> 内部推理块(流式 chunk 阶段)"""
    return THINK_RE.sub("", text)


# =========================================================
# 路由 - 健康 / 列表
# =========================================================
@app.get("/api/health")
async def health():
    info = provider_info()
    out = {
        "status": "ok",
        "service": "M3 专家门诊",
        "version": "2.1.0",
        "ai": info,
        "sessions": len(SESSIONS),
    }
    if store is not None:
        try:
            out["store"] = store.stats()
        except Exception:
            out["store"] = {"error": "stats failed"}
    return out


@app.get("/api/sessions")
async def list_sessions():
    """列出当前所有 session(诊断会话)— 用于调试/查看"""
    out = []
    now = time.time()
    for sid, sess in SESSIONS.items():
        out.append({
            "id": sid,
            "department_id": sess.get("department_id"),
            "user_context": sess.get("user_context", {}),
            "messages_count": len(sess.get("messages", [])),
            "files_count": len(sess.get("files_meta", [])),
            "created_at": sess.get("created_at"),
            "updated_at": sess.get("updated_at"),
            "age_sec": round(now - sess.get("updated_at", now), 1),
        })
    out.sort(key=lambda x: x.get("updated_at", 0), reverse=True)
    return {"count": len(out), "sessions": out}


@app.get("/api/sessions/{session_id}")
async def get_session(session_id: str):
    """查看某次问诊的完整对话历史"""
    sess = SESSIONS.get(session_id)
    if not sess:
        raise HTTPException(404, f"session {session_id} 不存在或已过期")
    return {
        "id": sess.get("id"),
        "department_id": sess.get("department_id"),
        "user_context": sess.get("user_context", {}),
        "messages": sess.get("messages", []),
        "files_meta": sess.get("files_meta", []),
        "created_at": sess.get("created_at"),
        "updated_at": sess.get("updated_at"),
    }


@app.post("/api/translate")
async def translate(req: dict):
    """把文本翻译成目标语言。复用对话模型,不走流式。"""
    info = provider_info()
    if not info["key_configured"]:
        raise HTTPException(503, "AI 服务未配置 API Key")

    text = (req.get("text") or "").strip()
    target = (req.get("target_lang") or "en-US").strip()
    if not text:
        raise HTTPException(400, "text 不能为空")

    lang_name = {"zh-CN": "简体中文", "en-US": "English", "ja-JP": "日本語", "ko-KR": "한국어"}.get(target, target)

    messages = [
        {"role": "system", "content": f"你是一名专业医学翻译。请将用户的医学内容准确翻译成{lang_name},保留 markdown 格式、剂量数字、药物名(可附原名),不输出任何解释或前言,只输出翻译结果。"},
        {"role": "user", "content": text},
    ]
    try:
        result = await call_ai(messages, stream=False)
        if hasattr(result, "__aiter__"):
            full = ""
            async for c in result:
                full += c
            return {"translated": _strip_think(full).strip(), "target_lang": target}
        return {"translated": _strip_think(str(result or "")).strip(), "target_lang": target}
    except Exception as e:
        logger.exception("翻译失败")
        raise HTTPException(500, f"翻译失败: {e}")


@app.get("/api/departments")
async def list_departments():
    return {"departments": DEPARTMENTS}


@app.get("/api/departments/{dept_id}")
async def department_detail(dept_id: str):
    d = get_department(dept_id)
    if not d:
        raise HTTPException(404, "科室不存在")
    return d


# =========================================================
# 智能导诊 (新)
# =========================================================
@app.post("/api/triage")
async def triage(user_text: str = Form(...)):
    """根据症状描述,智能推荐科室 + 紧急程度"""
    info = provider_info()
    if not info["key_configured"]:
        raise HTTPException(503, "AI 服务未配置 API Key")

    user_text = (user_text or "").strip()
    if not user_text:
        raise HTTPException(400, "请描述症状")

    # 联网增强(只对症状里有触发词时)
    search_ctx = await maybe_search_and_enhance(user_text)
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT_BASE + "\n\n" + TRIAGE_PROMPT},
    ]
    if search_ctx:
        messages.append({"role": "system", "content": search_ctx})
    messages.append({"role": "user", "content": f"我的症状:{user_text}"})

    # 调用 AI(非流式,要 JSON)
    try:
        result = await call_ai(messages, stream=False)
        # 兼容: stream=False 时直接是字符串
        if hasattr(result, "__aiter__"):
            full = ""
            async for chunk in result:
                full += chunk
            raw = full
        else:
            raw = result
    except Exception as e:
        logger.exception("导诊 AI 调用失败")
        raise HTTPException(500, f"AI 调用失败: {e}")

    parsed = _extract_json_from_text(raw or "")
    if not parsed:
        logger.warning(f"导诊 AI 返回非 JSON: {raw[:200]}")
        # 降级:用关键词匹配
        parsed = {
            "urgency": "普通",
            "emergency_call": False,
            "recommendations": _keyword_fallback_triage(user_text),
            "advice": "AI 暂时无法判断,建议咨询医生",
            "reasoning": "AI 返回格式异常,已使用关键词兜底",
        }

    # 校验并补全科室信息
    recs = []
    for r in parsed.get("recommendations", [])[:3]:
        dept = get_department(r.get("department_id", ""))
        if dept:
            recs.append({
                "department_id": dept["id"],
                "department_name": dept["name"],
                "icon": dept["icon"],
                "color": dept["color"],
                "confidence": float(r.get("confidence", 0.5)),
                "reason": r.get("reason", ""),
            })
        else:
            # 未知科室 id 也保留,前端可降级
            recs.append({
                "department_id": r.get("department_id", "general_internal"),
                "department_name": r.get("department_name", "内科"),
                "icon": "🩺",
                "color": "#5DC9A8",
                "confidence": float(r.get("confidence", 0.5)),
                "reason": r.get("reason", ""),
            })

    return {
        "urgency": parsed.get("urgency", "普通"),
        "emergency_call": bool(parsed.get("emergency_call", False)),
        "recommendations": recs,
        "advice": parsed.get("advice", ""),
        "reasoning": parsed.get("reasoning", ""),
    }


def _keyword_fallback_triage(text: str) -> List[Dict]:
    """AI 失效时,关键词兜底推荐科室"""
    t = text.lower()
    rules = [
        (["胸痛", "胸闷", "心悸", "心慌", "心跳", "血压"], ("cardiology", "心内科", "心脏相关症状")),
        (["头痛", "头晕", "偏头痛", "眩晕", "失眠", "麻木", "抽搐"], ("neurology", "神经内科", "神经系统症状")),
        (["咳嗽", "咳痰", "哮喘", "气喘", "肺炎", "咽炎", "喉咙"], ("respiratory", "呼吸内科", "呼吸系统症状")),
        (["胃痛", "腹痛", "腹泻", "便秘", "反酸", "烧心", "肝"], ("gastroenterology", "消化内科", "消化系统症状")),
        (["皮疹", "瘙痒", "痤疮", "痘痘", "湿疹", "过敏", "荨麻疹"], ("dermatology", "皮肤科", "皮肤问题")),
        (["尿频", "尿急", "尿痛", "腰痛", "前列腺"], ("andrology", "男科", "泌尿/男性问题")),
        (["月经", "白带", "怀孕", "孕妇", "妇科"], ("gynecology", "妇产科", "女性健康问题")),
        (["儿童", "小孩", "宝宝", "婴儿", "小儿"], ("pediatrics", "儿科", "儿童症状")),
        (["眼", "视力", "红眼", "麦粒肿", "飞蚊"], ("ophthalmology", "眼科", "眼部问题")),
        (["耳", "鼻", "喉", "咽", "声音嘶哑"], ("ent", "耳鼻喉科", "耳鼻喉问题")),
        (["牙", "蛀牙", "智齿", "牙龈"], ("dental", "口腔科", "口腔问题")),
        (["骨折", "扭伤", "腰腿痛", "颈椎", "腰椎", "关节"], ("orthopedics", "骨科", "骨骼肌肉问题")),
        (["焦虑", "抑郁", "情绪", "压力", "心情"], ("psychology", "精神心理科", "情绪心理问题")),
        (["外伤", "出血", "急性", "突发", "晕倒", "抽搐"], ("emergency_triage", "急诊分诊", "急症评估")),
    ]
    matches = []
    for kws, (dept_id, dept_name, reason) in rules:
        if any(k in t for k in kws):
            matches.append({
                "department_id": dept_id,
                "department_name": dept_name,
                "confidence": 0.7,
                "reason": reason,
            })
    if not matches:
        matches = [{
            "department_id": "general_internal",
            "department_name": "内科",
            "confidence": 0.5,
            "reason": "未明确匹配,先看内科",
        }]
    return matches[:3]


# =========================================================
# 多模态诊断 (核心) — 支持会话历史
# =========================================================
@app.post("/api/diagnose")
async def diagnose(
    department_id: str = Form(...),
    user_text: str = Form(""),
    age: str = Form(""),
    gender: str = Form(""),
    chronic: str = Form(""),
    drug_allergy: str = Form(""),
    session_id: str = Form(""),  # 空=新会话,非空=继续
    images: List[UploadFile] = File(default=[]),
    videos: List[UploadFile] = File(default=[]),
):
    """多模态诊断 — 支持图片/视频/文字 + 多轮对话"""
    _gc_sessions()

    dept = get_department(department_id)
    if not dept:
        raise HTTPException(400, f"未知科室: {department_id}")

    info = provider_info()
    if not info["key_configured"]:
        raise HTTPException(503, "AI 服务未配置 API Key,请先在 .env 中填入 API_KEY")

    has_image = len(images) > 0
    has_video = len(videos) > 0

    if (has_image or has_video) and not info["vision"]:
        raise HTTPException(
            400,
            f"当前模型 {info['model']} 不支持多模态(vision),请换用支持 vision 的模型(如 gpt-4o / qwen-vl-max / claude-3-5-sonnet)",
        )

    # 处理上传
    image_data_urls = []
    saved_paths = []
    files_meta = []
    video_metas = []
    audio_transcripts: List[str] = []
    try:
        for img in images:
            if not img.content_type or not img.content_type.startswith("image/"):
                raise HTTPException(400, f"非图片文件: {img.filename}")
            p = _save_upload(img, prefix="img")
            saved_paths.append(p)
            try:
                with open(p, "rb") as f:
                    raw_bytes = f.read()
                compressed_bytes, mime = compress_image(raw_bytes, mime=img.content_type)
                image_data_urls.append(encode_image_to_data_url(compressed_bytes, mime=mime))
                files_meta.append({"type": "image", "name": img.filename, "size": len(compressed_bytes)})
            except ValueError as ve:
                # 图片本身的问题(超限、HEIC 失败) — 友好提示
                raise HTTPException(400, f"图片 {img.filename} 处理失败: {ve}")
            except Exception:
                raise HTTPException(400, f"图片 {img.filename} 格式不支持或已损坏")

        for vid in videos:
            if not vid.content_type or not vid.content_type.startswith("video/"):
                raise HTTPException(400, f"非视频文件: {vid.filename}")
            p = _save_upload(vid, prefix="vid")
            saved_paths.append(p)
            try:
                # 新接口:抽帧 + 抽音频(异步,不阻塞事件循环)
                vresult = await extract_video(str(p))
            except ValueError as ve:
                raise HTTPException(400, f"视频 {vid.filename} 处理失败: {ve}")
            except RuntimeError as re:
                raise HTTPException(400, f"视频 {vid.filename} 不可读: {re}")
            except Exception:
                logger.exception("视频处理异常")
                raise HTTPException(500, f"视频 {vid.filename} 处理失败,可能格式不支持")

            frames = vresult["frames"]
            image_data_urls.extend(f["data_url"] for f in frames)
            video_metas.append(vresult["meta"])
            files_meta.append({
                "type": "video",
                "name": vid.filename,
                "frames": len(frames),
                "duration": round(vresult["meta"]["duration"], 1),
                "effective_duration": round(vresult["meta"]["effective_duration"], 1),
                "truncated": vresult["meta"]["truncated"],
                "width": vresult["meta"]["width"],
                "height": vresult["meta"]["height"],
                "has_audio": vresult["meta"]["has_audio"],
            })

            # 音频转写 (Whisper)
            if vresult.get("audio_wav") and provider_info()["asr"]["key_configured"]:
                try:
                    transcript = await transcribe_audio(
                        vresult["audio_wav"],
                        language="zh",
                        prompt="患者口述症状,可能包含医学术语:发烧、咳嗽、疼痛、头痛、呕吐、腹泻、胸闷、心悸、血压等",
                    )
                    if transcript:
                        audio_transcripts.append(f"《{vid.filename}》音轨转写: {transcript}")
                        logger.info(f"ASR 成功: {vid.filename} → {len(transcript)} 字")
                    else:
                        logger.info(f"ASR 返回空: {vid.filename}(可能音轨静音)")
                except Exception as e:
                    logger.warning(f"ASR 失败(不阻塞主流程): {vid.filename} → {e}")
            elif vresult.get("meta", {}).get("has_audio"):
                logger.info(f"视频含音轨但未配置 ASR: {vid.filename}")
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("媒体处理失败")
        for p in saved_paths:
            try: p.unlink()
            except: pass
        raise HTTPException(500, f"媒体处理失败: {e}")

    # 用户上下文
    context_lines = []
    if age: context_lines.append(f"年龄: {age}")
    if gender: context_lines.append(f"性别: {gender}")
    if chronic: context_lines.append(f"已知慢病/特殊情况: {chronic}")
    if drug_allergy: context_lines.append(f"药物过敏: {drug_allergy}")
    context_text = "\n".join(context_lines) if context_lines else "未提供额外信息"

    # 拼接:用户文字 + 视频音轨转写(如有)
    text_parts = []
    if user_text.strip():
        text_parts.append(user_text.strip())
    if audio_transcripts:
        text_parts.append("\n".join(audio_transcripts))
    combined_text = "\n\n".join(text_parts) if text_parts else ""

    # 视频元信息标注
    video_note = ""
    if video_metas:
        notes = []
        for vm in video_metas:
            note = f"{vm['width']}x{vm['height']}, {vm['frames_count']} 帧"
            if vm["truncated"]:
                note += f"(已截断: 原 {vm['duration']:.1f}s → 使用 {vm['effective_duration']:.1f}s)"
            if vm["has_audio"]:
                note += ", 含音轨"
            notes.append(note)
        video_note = f"\n视频: {'; '.join(notes)}"

    final_user_text = f"""【用户基本信息】
{context_text}

【主诉/症状描述】
{combined_text or '(未提供文字描述,请主要依据图片/视频/音轨转写分析)'}

【媒体】
图片: {sum(1 for f in files_meta if f["type"] == "image")} 张
视频: {sum(1 for f in files_meta if f["type"] == "video")} 段{video_note}

请开始分析。
"""

    # 构建或恢复会话(优先从内存读;内存没有再尝试从 SQLite 恢复)
    user_ctx = {
        "age": age, "gender": gender, "chronic": chronic, "drug_allergy": drug_allergy,
    }
    sess = SESSIONS.get(session_id) if session_id else None
    if sess is None and session_id and store is not None:
        # 内存没有但库有(冷启动后用户重新发 session_id 续问)
        try:
            persisted = store.get(session_id)
            if persisted and persisted["department_id"] == department_id:
                from session_store import _restore_message
                sess = {
                    "id": persisted["id"],
                    "department_id": persisted["department_id"],
                    "user_context": persisted["user_context"],
                    "title": persisted.get("title", ""),
                    "messages": [_restore_message(m) for m in persisted["messages"]],
                    "files_meta": [],
                    "created_at": persisted["created_at"],
                    "updated_at": persisted["updated_at"],
                }
                SESSIONS[session_id] = sess
                logger.info(f"从 SQLite 恢复 session {session_id}, {len(sess['messages'])} 条历史")
        except Exception:
            logger.exception("从 SQLite 恢复 session 失败")

    if sess is not None:
        if sess["department_id"] != department_id:
            raise HTTPException(400, f"该 session 属于 {sess['department_id']} 科室,无法切换到 {department_id}")
        messages = sess["messages"]
        logger.info(f"恢复会话 {session_id}, 历史 {len(messages)} 条")
    else:
        new_id = session_id or uuid.uuid4().hex[:16]
        dept_prompt = get_diagnosis_prompt(dept["name"], dept["description"], has_image, has_video)
        messages = [
            {"role": "system", "content": SYSTEM_PROMPT_BASE + "\n\n" + dept_prompt},
        ]
        sess = {
            "id": new_id,
            "department_id": department_id,
            "user_context": user_ctx,
            "title": "",
            "messages": messages,
            "files_meta": [],
            "created_at": time.time(),
            "updated_at": time.time(),
        }
        SESSIONS[new_id] = sess
        session_id = new_id
        # 持久化:建 session(只存元信息,system prompt 在 messages.append 时落库)
        _safe_store_write(
            store.get_or_create,
            new_id, department_id, user_ctx,
        )

    # 联网搜索
    if user_text:
        search_context = await maybe_search_and_enhance(user_text)
        if search_context:
            messages.append({"role": "system", "content": search_context})

    # 添加 user message
    if image_data_urls:
        user_msg = _build_user_message(final_user_text, images=image_data_urls)
    else:
        user_msg = _build_text_message(final_user_text)
    messages.append(user_msg)

    sess["updated_at"] = time.time()
    sess["files_meta"].extend(files_meta)
    # 持久化:user message 落库
    _safe_store_write(store.append_message, session_id, user_msg)
    _safe_store_write(store.touch, session_id)

    # 流式调用
    try:
        result = await call_ai(messages, stream=True)
    except Exception as e:
        logger.exception("AI 调用失败")
        for p in saved_paths:
            try: p.unlink()
            except: pass
        raise HTTPException(500, f"AI 调用失败: {e}")

    # 准备一个"ready" 事件:把视频元信息 + ASR 转写 + 文件清单发回前端
    ready_payload = {
        "type": "ready",
        "session_id": session_id,
        "files_meta": files_meta,
        "video_metas": video_metas,
        "audio_transcripts": audio_transcripts,
        "image_count": sum(1 for f in files_meta if f["type"] == "image"),
        "video_count": sum(1 for f in files_meta if f["type"] == "video"),
    }

    async def stream_gen():
        full_response = ""
        emitted_asks: List[Dict[str, Any]] = []  # 已推送过的追问
        complete_emitted = False
        try:
            # 先发 ready 事件,前端用于展示"已抽 N 帧 / 音轨转写 N 字"
            yield f"data: {json.dumps(ready_payload, ensure_ascii=False)}\n\n"
            async for chunk in result:
                if chunk:
                    # 兜底:流式阶段也剥 think(防止 AI 仍输出)
                    safe_chunk = _strip_think(chunk)
                    full_response += safe_chunk
                    yield f"data: {json.dumps({'chunk': safe_chunk, 'session_id': session_id}, ensure_ascii=False)}\n\n"

                    # 实时解析 [ASK] — 每收到一段就检查,新追问立刻推送
                    current_asks = _parse_asks(full_response)
                    for ask in current_asks:
                        if ask not in emitted_asks:
                            emitted_asks.append(ask)
                            yield f"data: {json.dumps({'ask': ask}, ensure_ascii=False)}\n\n"

                    # 实时检测 [COMPLETE]
                    if not complete_emitted and _is_complete(full_response):
                        complete_emitted = True
                        yield f"data: {json.dumps({'complete': True}, ensure_ascii=False)}\n\n"

            # 完成后保存到会话历史(再 strip 一次,保证存到 SESSIONS / SQLite 的也是干净版)
            full_response = _strip_think(full_response)
            if full_response:
                assistant_msg = {"role": "assistant", "content": full_response}
                messages.append(assistant_msg)
                sess["messages"] = _trim_history(messages)
                sess["updated_at"] = time.time()
                # 持久化:assistant 回复落库
                _safe_store_write(store.append_message, session_id, assistant_msg)
                _safe_store_write(store.touch, session_id)
                # 首问后自动起标题
                _safe_store_write(store.auto_title, session_id)

            # 收尾:把最终态的 asks + complete 一起发(以防中途有漏推的)
            final_asks = _parse_asks(full_response)
            final_complete = _is_complete(full_response)
            done_payload = {
                "done": True,
                "session_id": session_id,
                "asks": final_asks,
                "complete": final_complete,
            }
            yield f"data: {json.dumps(done_payload, ensure_ascii=False)}\n\n"
        finally:
            for p in saved_paths:
                try: p.unlink()
                except: pass

    return StreamingResponse(
        stream_gen(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


# =========================================================
# 多轮追问
# =========================================================
@app.post("/api/diagnose/followup")
async def diagnose_followup(req: FollowupRequest):
    """多轮对话追问(无媒体,仅文字)"""
    _gc_sessions()

    sess = SESSIONS.get(req.session_id)
    if not sess:
        raise HTTPException(404, "会话不存在或已过期,请重新发起问诊")

    info = provider_info()
    if not info["key_configured"]:
        raise HTTPException(503, "AI 服务未配置 API Key")

    user_text = (req.user_text or "").strip()
    if not user_text:
        raise HTTPException(400, "追问内容不能为空")

    messages = sess["messages"]

    # 联网搜索
    search_context = await maybe_search_and_enhance(user_text)
    if search_context:
        messages.append({"role": "system", "content": search_context})

    user_msg = _build_text_message(user_text)
    messages.append(user_msg)
    sess["updated_at"] = time.time()
    # 持久化:user message 落库
    _safe_store_write(store.append_message, req.session_id, user_msg)
    _safe_store_write(store.touch, req.session_id)

    # 调用 AI
    try:
        result = await call_ai(messages, stream=True)
    except Exception as e:
        logger.exception("追问 AI 调用失败")
        raise HTTPException(500, f"AI 调用失败: {e}")

    async def stream_gen():
        full_response = ""
        emitted_asks: List[Dict[str, Any]] = []
        complete_emitted = False
        try:
            async for chunk in result:
                if chunk:
                    safe_chunk = _strip_think(chunk)
                    full_response += safe_chunk
                    yield f"data: {json.dumps({'chunk': safe_chunk, 'session_id': req.session_id}, ensure_ascii=False)}\n\n"
                    # 实时解析 [ASK]
                    current_asks = _parse_asks(full_response)
                    for ask in current_asks:
                        if ask not in emitted_asks:
                            emitted_asks.append(ask)
                            yield f"data: {json.dumps({'ask': ask}, ensure_ascii=False)}\n\n"
                    # 实时检测 [COMPLETE]
                    if not complete_emitted and _is_complete(full_response):
                        complete_emitted = True
                        yield f"data: {json.dumps({'complete': True}, ensure_ascii=False)}\n\n"
            if full_response:
                assistant_msg = {"role": "assistant", "content": full_response}
                messages.append(assistant_msg)
                sess["messages"] = _trim_history(messages)
                sess["updated_at"] = time.time()
                # 持久化
                _safe_store_write(store.append_message, req.session_id, assistant_msg)
                _safe_store_write(store.touch, req.session_id)
            done_payload = {
                "done": True,
                "session_id": req.session_id,
                "asks": _parse_asks(full_response),
                "complete": _is_complete(full_response),
            }
            yield f"data: {json.dumps(done_payload, ensure_ascii=False)}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)}, ensure_ascii=False)}\n\n"

    return StreamingResponse(stream_gen(), media_type="text/event-stream")


@app.delete("/api/diagnose/session/{session_id}")
async def clear_session(session_id: str):
    """清空指定会话(内存 + 持久化)"""
    SESSIONS.pop(session_id, None)
    deleted_db = False
    if store is not None:
        deleted_db = bool(_safe_store_write(store.delete, session_id))
    return {"cleared": session_id, "persisted_deleted": deleted_db}


# =========================================================
# 历史会话 API (持久化)
# =========================================================
class TitleUpdateRequest(BaseModel):
    title: str


def _enrich_session_summary(s: Dict[str, Any]) -> Dict[str, Any]:
    """给 store.list() 的摘要补上科室展示信息(icon / color / name)。"""
    dept = get_department(s["department_id"]) or {}
    out = dict(s)
    out["department_name"] = dept.get("name", s["department_id"])
    out["department_icon"] = dept.get("icon", "🩺")
    out["department_color"] = dept.get("color", "#5DC9A8")
    return out


@app.get("/api/sessions")
async def list_sessions(
    limit: int = Query(50, ge=1, le=200),
    department_id: Optional[str] = Query(None),
):
    """列历史会话(按 updated_at 倒序),支持按科室过滤。"""
    if store is None:
        return {"sessions": [], "total": 0, "store": "disabled"}
    try:
        items = store.list(limit=limit, department_id=department_id)
    except Exception as e:
        logger.exception("list sessions 失败")
        raise HTTPException(500, f"读取历史失败: {e}")
    return {
        "sessions": [_enrich_session_summary(s) for s in items],
        "total": len(items),
        "ttl_seconds": SESSION_TTL,
    }


@app.get("/api/sessions/{session_id}")
async def get_session(session_id: str):
    """拿单条 session 的完整 messages 列表(瘦身后)。"""
    if store is None:
        raise HTTPException(503, "持久化未启用")
    sess = store.get(session_id)
    if not sess:
        raise HTTPException(404, "会话不存在或已过期")
    return _enrich_session_summary(sess)


@app.patch("/api/sessions/{session_id}")
async def rename_session(session_id: str, req: TitleUpdateRequest):
    """给 session 改标题(自动起的不满意可手动改)。"""
    if store is None:
        raise HTTPException(503, "持久化未启用")
    ok = store.update_title(session_id, (req.title or "").strip())
    if not ok:
        raise HTTPException(404, "会话不存在")
    # 内存也同步一下
    if session_id in SESSIONS:
        SESSIONS[session_id]["title"] = (req.title or "").strip()[:120]
    return {"id": session_id, "title": (req.title or "").strip()[:120]}


@app.delete("/api/sessions/{session_id}")
async def delete_session(session_id: str):
    """删除一条 session(等同于 /api/diagnose/session/{id} 的 DELETE)。"""
    if store is None:
        raise HTTPException(503, "持久化未启用")
    SESSIONS.pop(session_id, None)
    ok = store.delete(session_id)
    if not ok:
        raise HTTPException(404, "会话不存在")
    return {"deleted": session_id}


# =========================================================
# 药物分析
# =========================================================
@app.post("/api/medication")
async def medication(req: MedicationRequest):
    info = provider_info()
    if not info["key_configured"]:
        raise HTTPException(503, "AI 服务未配置 API Key")

    search_context = await maybe_search_and_enhance(req.drug_name) if req.drug_name else None

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT_BASE + "\n\n" + MEDICATION_ANALYSIS_PROMPT},
    ]
    if search_context:
        messages.append({"role": "system", "content": search_context})

    user_text = f"【药物名】{req.drug_name}\n"
    if req.symptoms:
        user_text += f"【患者症状】{req.symptoms}\n"
    if req.user_context:
        user_text += f"【患者情况】{json.dumps(req.user_context, ensure_ascii=False)}\n"
    user_text += "\n请给出该药物的科普分析。"

    messages.append(_build_text_message(user_text))

    try:
        result = await call_ai(messages, stream=True)
    except Exception as e:
        logger.exception("药物分析失败")
        raise HTTPException(500, f"调用失败: {e}")

    async def stream_gen():
        try:
            async for chunk in result:
                if chunk:
                    safe_chunk = _strip_think(chunk)
                    if safe_chunk:
                        yield f"data: {json.dumps({'chunk': safe_chunk}, ensure_ascii=False)}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)}, ensure_ascii=False)}\n\n"

    return StreamingResponse(stream_gen(), media_type="text/event-stream")


# =========================================================
# 文字问答(快通道,无媒体)
# =========================================================
@app.post("/api/chat")
async def chat(req: ChatRequest):
    info = provider_info()
    if not info["key_configured"]:
        raise HTTPException(503, "AI 服务未配置 API Key")

    dept = get_department(req.department_id)
    if not dept:
        raise HTTPException(400, f"未知科室: {req.department_id}")

    dept_prompt = get_diagnosis_prompt(dept["name"], dept["description"], False, False)
    search_context = await maybe_search_and_enhance(req.user_text)

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT_BASE + "\n\n" + dept_prompt},
    ]
    if search_context:
        messages.append({"role": "system", "content": search_context})

    user_text = req.user_text
    if req.user_context:
        ctx = "\n".join(f"{k}: {v}" for k, v in req.user_context.items() if v)
        if ctx:
            user_text = f"【用户信息】{ctx}\n\n{user_text}"

    messages.append(_build_text_message(user_text))

    try:
        result = await call_ai(messages, stream=True)
    except Exception as e:
        raise HTTPException(500, f"AI 调用失败: {e}")

    async def stream_gen():
        try:
            async for chunk in result:
                if chunk:
                    safe_chunk = _strip_think(chunk)
                    if safe_chunk:
                        yield f"data: {json.dumps({'chunk': safe_chunk}, ensure_ascii=False)}\n\n"
            yield "data: [DONE]\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)}, ensure_ascii=False)}\n\n"

    return StreamingResponse(stream_gen(), media_type="text/event-stream")


# =========================================================
# 前端静态文件 (放在最后,挂载根目录)
# =========================================================
if FRONTEND_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIR), html=True), name="frontend")
    logger.info(f"前端已挂载: {FRONTEND_DIR}")
else:
    logger.warning(f"前端目录不存在: {FRONTEND_DIR}")


# =========================================================
# 启动
# =========================================================
if __name__ == "__main__":
    import uvicorn
    host = os.getenv("HOST", "0.0.0.0")
    port = int(os.getenv("PORT", "8000"))
    logger.info(f"M3 专家门诊 v2.0 启动中: http://{host}:{port}")
    logger.info(f"AI Provider: {provider_info()}")
    uvicorn.run("main:app", host=host, port=port, reload=False, log_level="info")
