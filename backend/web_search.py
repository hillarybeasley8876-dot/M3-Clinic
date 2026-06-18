"""
M3 专家门诊 - 联网搜索增强
支持多家搜索服务: 博查 Bocha (中文) / Tavily (英文) / SerpAPI / mcp fallback
策略: 配置优先 -> 顺序尝试 -> 失败降级
"""
import os
import json
import logging
import asyncio
from typing import List, Dict, Any, Optional
import httpx

logger = logging.getLogger("m3-search")

ENABLE_WEB_SEARCH = os.getenv("ENABLE_WEB_SEARCH", "true").lower() == "true"

# 服务商配置 (从环境变量读)
BOCHA_API_KEY = os.getenv("BOCHA_API_KEY", "")        # https://bochaai.com
TAVILY_API_KEY = os.getenv("TAVILY_API_KEY", "")      # https://tavily.com
SERPAPI_API_KEY = os.getenv("SERPAPI_API_KEY", "")    # https://serpapi.com

# 简易中文医学同义词扩展,帮搜索召回更好
MEDICAL_SYNONYMS = {
    "药": "药物 药品 用药",
    "副作用": "不良反应",
    "剂量": "用法用量 服药量",
    "发烧": "发热",
    "拉肚子": "腹泻",
    "头疼": "头痛",
    "心慌": "心悸",
    "胸闷": "胸闷气短",
    "胃疼": "胃痛 上腹痛",
    "失眠": "睡不着 睡眠障碍",
}


def _expand_query(q: str) -> str:
    """扩展 query 的同义词,提升搜索质量"""
    out = q
    for k, v in MEDICAL_SYNONYMS.items():
        if k in out and v not in out:
            out = out + " " + v
    return out


# =========================================================
# 各家搜索实现
# =========================================================
async def _search_bocha(query: str, max_results: int) -> List[Dict[str, Any]]:
    """博查搜索 (中文医学信息)"""
    if not BOCHA_API_KEY:
        return []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                "https://api.bochaai.com/v1/web-search",
                headers={
                    "Authorization": f"Bearer {BOCHA_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "query": _expand_query(query),
                    "summary": True,
                    "count": max_results,
                    "freshness": "noLimit",
                },
            )
            if resp.status_code != 200:
                logger.warning(f"博查搜索失败 {resp.status_code}: {resp.text[:200]}")
                return []
            data = resp.json()
            results = []
            for item in (data.get("data", {}).get("webPages", {}).get("value", []) or []):
                results.append({
                    "title": item.get("name", ""),
                    "url": item.get("url", ""),
                    "snippet": item.get("summary", item.get("snippet", ""))[:400],
                })
            return results[:max_results]
    except Exception as e:
        logger.warning(f"博查搜索异常: {e}")
        return []


async def _search_tavily(query: str, max_results: int) -> List[Dict[str, Any]]:
    """Tavily 搜索 (英文医学信息)"""
    if not TAVILY_API_KEY:
        return []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                "https://api.tavily.com/search",
                json={
                    "api_key": TAVILY_API_KEY,
                    "query": _expand_query(query),
                    "max_results": max_results,
                    "include_answer": False,
                    "search_depth": "basic",
                },
            )
            if resp.status_code != 200:
                logger.warning(f"Tavily 搜索失败 {resp.status_code}: {resp.text[:200]}")
                return []
            data = resp.json()
            return [
                {
                    "title": r.get("title", ""),
                    "url": r.get("url", ""),
                    "snippet": r.get("content", "")[:400],
                }
                for r in data.get("results", [])[:max_results]
            ]
    except Exception as e:
        logger.warning(f"Tavily 搜索异常: {e}")
        return []


async def _search_serpapi(query: str, max_results: int) -> List[Dict[str, Any]]:
    """SerpAPI 搜索 (Google)"""
    if not SERPAPI_API_KEY:
        return []
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(
                "https://serpapi.com/search.json",
                params={
                    "api_key": SERPAPI_API_KEY,
                    "q": _expand_query(query),
                    "num": max_results,
                    "hl": "zh-cn",
                },
            )
            if resp.status_code != 200:
                return []
            data = resp.json()
            return [
                {
                    "title": r.get("title", ""),
                    "url": r.get("link", ""),
                    "snippet": r.get("snippet", "")[:400],
                }
                for r in data.get("organic_results", [])[:max_results]
            ]
    except Exception as e:
        logger.warning(f"SerpAPI 搜索异常: {e}")
        return []


async def _search_mcp(query: str, max_results: int) -> List[Dict[str, Any]]:
    """通过 mavis mcp 调 matrix web_search (兜底)"""
    try:
        proc = await asyncio.create_subprocess_exec(
            "mavis", "mcp", "call", "matrix", "web_search",
            f'{{"query": "{query}", "count": {max_results}}}',
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=20)
        if proc.returncode != 0:
            return []
        data = json.loads(stdout.decode("utf-8", errors="replace"))
        if isinstance(data, list):
            return [
                {
                    "title": r.get("title", ""),
                    "url": r.get("url", ""),
                    "snippet": r.get("snippet", r.get("content", ""))[:400],
                }
                for r in data[:max_results]
            ]
        if isinstance(data, dict) and "results" in data:
            return [
                {
                    "title": r.get("title", ""),
                    "url": r.get("url", ""),
                    "snippet": r.get("snippet", r.get("content", ""))[:400],
                }
                for r in data["results"][:max_results]
            ]
        return []
    except Exception as e:
        logger.warning(f"mcp 搜索异常: {e}")
        return []


# =========================================================
# 入口
# =========================================================
async def web_search(query: str, max_results: int = 5) -> List[Dict[str, Any]]:
    """
    联网搜索 — 顺序尝试各家,首个有结果即返回
    优先级: 博查 (中文) > Tavily (英文) > SerpAPI > mcp
    """
    if not ENABLE_WEB_SEARCH:
        return []

    # 1) 博查 - 中文医学内容召回最好
    results = await _search_bocha(query, max_results)
    if results:
        logger.info(f"✅ 博查搜索成功: {len(results)} 条")
        return results

    # 2) Tavily
    results = await _search_tavily(query, max_results)
    if results:
        logger.info(f"✅ Tavily 搜索成功: {len(results)} 条")
        return results

    # 3) SerpAPI
    results = await _search_serpapi(query, max_results)
    if results:
        logger.info(f"✅ SerpAPI 搜索成功: {len(results)} 条")
        return results

    # 4) mcp 兜底
    results = await _search_mcp(query, max_results)
    if results:
        logger.info(f"✅ mcp 搜索成功: {len(results)} 条")
        return results

    logger.info("⚠️ 所有搜索渠道均未返回结果,降级为 AI 自答")
    return []


# =========================================================
# 触发判断 + 增强
# =========================================================
SEARCH_TRIGGER_KEYWORDS = [
    "最新", "2024", "2025", "2026", "指南", "推荐", "治疗方案",
    "副作用", "禁忌", "剂量", "用药", "药物", "传染", "流行病",
    "新发现", "研究", "论文", "WHO", "CDC", "国家卫健委",
    "宝宝", "孕妇", "老人", "慢病",
]


def should_trigger_search(user_text: str) -> bool:
    """判断用户问题是否需要联网搜索"""
    text = user_text.lower()
    return any(kw.lower() in text for kw in SEARCH_TRIGGER_KEYWORDS)


async def maybe_search_and_enhance(user_text: str) -> Optional[str]:
    """如需联网,执行搜索并格式化为提示词注入"""
    if not should_trigger_search(user_text):
        return None
    try:
        results = await web_search(user_text, max_results=4)
        if not results:
            return None
        lines = ["【联网搜索参考信息】"]
        for i, r in enumerate(results, 1):
            title = r.get("title", "无标题")
            snippet = r.get("snippet", r.get("content", ""))
            url = r.get("url", "")
            lines.append(f"{i}. {title}")
            if snippet:
                lines.append(f"   摘要: {snippet[:300]}")
            if url:
                lines.append(f"   来源: {url}")
        lines.append("\n请基于以上信息回答(若有冲突,以权威医学指南为准)。")
        return "\n".join(lines)
    except Exception as e:
        logger.warning(f"联网搜索增强失败: {e}")
        return None
