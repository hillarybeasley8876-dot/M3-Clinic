"""
M3 专家门诊 - 会话持久化存储
SQLite 实现 — 启动时把所有未过期 session 加载到内存 dict,
后续写操作双写到 SQLite,重启后从 SQLite 恢复。

为什么是双写而不是纯 SQLite 直查:
- 现有 main.py 把 SESSIONS 当 dict 用,直查 SQLite 要改几十处
- 双写零侵入,后续如果量大了再切
- SQLite 用于"重启不丢"+"历史 API list/get/delete"

为什么不存 base64 图片:
- 单图 200KB~2MB base64,存 100 轮就是几百 MB
- 历史回看只要文字 + 文件名,恢复会话靠"文字 + files_meta"够用
- 真要回看原图,files_meta 里有 name,前端可去 uploads 找(虽然 uploads 是临时目录会清,这是后话)
"""
from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


# =========================================================
# 工具
# =========================================================
def _strip_message_for_storage(msg: Dict[str, Any]) -> Dict[str, Any]:
    """
    把 OpenAI 格式 message 瘦身后再存盘:
    - content 若是 list(多模态),只留 text 段,image_url 段改成 {type, file_name, size}
    - content 若是 str,直接保留
    - role 保留
    """
    role = msg.get("role", "user")
    content = msg.get("content")

    if isinstance(content, str):
        return {"role": role, "content_text": content, "files": []}

    if isinstance(content, list):
        texts: List[str] = []
        files: List[Dict[str, Any]] = []
        for part in content:
            if not isinstance(part, dict):
                continue
            ptype = part.get("type")
            if ptype == "text":
                texts.append(part.get("text", ""))
            elif ptype == "image_url":
                # 标记为图片占位,具体 base64 不入盘
                files.append({"type": "image", "placeholder": True})
            else:
                # 未知类型,留个标记
                files.append({"type": ptype, "placeholder": True})
        return {
            "role": role,
            "content_text": "\n".join(t for t in texts if t),
            "files": files,
        }

    return {"role": role, "content_text": str(content) if content else "", "files": []}


def _restore_message(stored: Dict[str, Any]) -> Dict[str, Any]:
    """
    从存储格式还原成 OpenAI 格式(给 AI 调用用):
    - 文字 -> 纯文本 message
    - 有图片占位但没有真实 base64 -> 降级为纯文字(恢复时不再带图)
    """
    role = stored.get("role", "user")
    text = stored.get("content_text", "")
    files = stored.get("files", []) or []
    has_image = any(f.get("type") == "image" for f in files)

    if has_image and not text:
        # 极端情况:原 message 纯图无文字
        return {"role": role, "content": "[历史图片消息,本次不再附带原图]"}
    if has_image and text:
        # 有图占位,补一句"历史有图"
        prefix = "[历史消息中含图片,本次追问请基于此前描述继续]"
        return {"role": role, "content": f"{prefix}\n{text}"}
    return {"role": role, "content": text or ""}


# =========================================================
# Store
# =========================================================
class SessionStore:
    """SQLite session 存储。

    表:
      sessions(id PK, department_id, user_context, title, created_at, updated_at)
      messages(id PK, session_id FK, role, content_text, files_json, created_at)
    """

    SCHEMA = """
    CREATE TABLE IF NOT EXISTS sessions (
        id              TEXT PRIMARY KEY,
        department_id   TEXT NOT NULL,
        user_context    TEXT NOT NULL DEFAULT '{}',
        title           TEXT NOT NULL DEFAULT '',
        created_at      REAL NOT NULL,
        updated_at      REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_updated_at
        ON sessions(updated_at DESC);

    CREATE TABLE IF NOT EXISTS messages (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id      TEXT NOT NULL,
        role            TEXT NOT NULL,
        content_text    TEXT NOT NULL DEFAULT '',
        files_json      TEXT NOT NULL DEFAULT '[]',
        created_at      REAL NOT NULL,
        FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_messages_session
        ON messages(session_id, id);
    """

    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        # check_same_thread=False 是因为 FastAPI 的 sync route 跑在 threadpool
        self._local = threading.local()
        self._init_schema()

    # -------- 内部 --------
    def _conn(self) -> sqlite3.Connection:
        """每线程一个连接,避免 sqlite3 跨线程问题。"""
        conn = getattr(self._local, "conn", None)
        if conn is None:
            conn = sqlite3.connect(
                str(self.db_path),
                check_same_thread=False,
                timeout=10.0,
            )
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            self._local.conn = conn
        return conn

    def _init_schema(self) -> None:
        with sqlite3.connect(str(self.db_path)) as c:
            c.executescript(self.SCHEMA)
            c.commit()

    # -------- session CRUD --------
    def get_or_create(
        self,
        session_id: Optional[str],
        department_id: str,
        user_context: Dict[str, Any],
    ) -> Tuple[str, bool]:
        """
        - session_id 空 / 不存在 -> 新建,返回 (新 id, True)
        - session_id 存在        -> 复用,返回 (id, False)
        """
        if session_id:
            row = self._conn().execute(
                "SELECT id, department_id FROM sessions WHERE id = ?",
                (session_id,),
            ).fetchone()
            if row:
                if row["department_id"] != department_id:
                    raise ValueError(
                        f"该 session 属于 {row['department_id']} 科室,无法切换到 {department_id}"
                    )
                return row["id"], False
        new_id = session_id or uuid.uuid4().hex[:16]
        now = time.time()
        self._conn().execute(
            "INSERT INTO sessions(id, department_id, user_context, title, created_at, updated_at) "
            "VALUES (?, ?, ?, '', ?, ?)",
            (new_id, department_id, json.dumps(user_context or {}, ensure_ascii=False), now, now),
        )
        self._conn().commit()
        return new_id, True

    def get(self, session_id: str) -> Optional[Dict[str, Any]]:
        row = self._conn().execute(
            "SELECT * FROM sessions WHERE id = ?", (session_id,),
        ).fetchone()
        if not row:
            return None
        msgs = self._conn().execute(
            "SELECT role, content_text, files_json, created_at FROM messages "
            "WHERE session_id = ? ORDER BY id ASC",
            (session_id,),
        ).fetchall()
        return {
            "id": row["id"],
            "department_id": row["department_id"],
            "user_context": json.loads(row["user_context"] or "{}"),
            "title": row["title"] or "",
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
            "messages": [
                {
                    "role": m["role"],
                    "content_text": m["content_text"],
                    "files": json.loads(m["files_json"] or "[]"),
                    "_stored_at": m["created_at"],
                }
                for m in msgs
            ],
        }

    def list(self, limit: int = 50, department_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """列出会话摘要(不含 messages 全量),按 updated_at 倒序。"""
        if department_id:
            rows = self._conn().execute(
                "SELECT s.id, s.department_id, s.title, s.created_at, s.updated_at, "
                "       (SELECT content_text FROM messages m "
                "         WHERE m.session_id = s.id AND m.role IN ('user','assistant') "
                "         ORDER BY m.id ASC LIMIT 1) AS first_user_text, "
                "       (SELECT content_text FROM messages m "
                "         WHERE m.session_id = s.id AND m.role = 'assistant' "
                "         ORDER BY m.id DESC LIMIT 1) AS last_ai_text, "
                "       (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS msg_count "
                "FROM sessions s WHERE s.department_id = ? "
                "ORDER BY s.updated_at DESC LIMIT ?",
                (department_id, limit),
            ).fetchall()
        else:
            rows = self._conn().execute(
                "SELECT s.id, s.department_id, s.title, s.created_at, s.updated_at, "
                "       (SELECT content_text FROM messages m "
                "         WHERE m.session_id = s.id AND m.role IN ('user','assistant') "
                "         ORDER BY m.id ASC LIMIT 1) AS first_user_text, "
                "       (SELECT content_text FROM messages m "
                "         WHERE m.session_id = s.id AND m.role = 'assistant' "
                "         ORDER BY m.id DESC LIMIT 1) AS last_ai_text, "
                "       (SELECT COUNT(*) FROM messages m WHERE m.session_id = s.id) AS msg_count "
                "FROM sessions s "
                "ORDER BY s.updated_at DESC LIMIT ?",
                (limit,),
            ).fetchall()
        out: List[Dict[str, Any]] = []
        for r in rows:
            first = (r["first_user_text"] or "").strip()
            last = (r["last_ai_text"] or "").strip()
            out.append({
                "id": r["id"],
                "department_id": r["department_id"],
                "title": r["title"] or "",
                "created_at": r["created_at"],
                "updated_at": r["updated_at"],
                "msg_count": r["msg_count"],
                "user_snippet": first[:120],
                "ai_snippet": last[:160],
            })
        return out

    def append_message(self, session_id: str, msg: Dict[str, Any]) -> None:
        thin = _strip_message_for_storage(msg)
        self._conn().execute(
            "INSERT INTO messages(session_id, role, content_text, files_json, created_at) "
            "VALUES (?, ?, ?, ?, ?)",
            (
                session_id,
                thin["role"],
                thin["content_text"],
                json.dumps(thin["files"], ensure_ascii=False),
                time.time(),
            ),
        )
        # 顺手 touch updated_at
        self._conn().execute(
            "UPDATE sessions SET updated_at = ? WHERE id = ?",
            (time.time(), session_id),
        )
        self._conn().commit()

    def touch(self, session_id: str) -> None:
        self._conn().execute(
            "UPDATE sessions SET updated_at = ? WHERE id = ?",
            (time.time(), session_id),
        )
        self._conn().commit()

    def update_title(self, session_id: str, title: str) -> bool:
        cur = self._conn().execute(
            "UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?",
            (title[:120], time.time(), session_id),
        )
        self._conn().commit()
        return cur.rowcount > 0

    def auto_title(self, session_id: str, max_len: int = 30) -> None:
        """基于首条 user 消息自动起标题(空标题时)。"""
        row = self._conn().execute(
            "SELECT title FROM sessions WHERE id = ?", (session_id,),
        ).fetchone()
        if not row or row["title"]:
            return
        first = self._conn().execute(
            "SELECT content_text FROM messages WHERE session_id = ? "
            "AND role = 'user' ORDER BY id ASC LIMIT 1",
            (session_id,),
        ).fetchone()
        if not first:
            return
        text = (first["content_text"] or "").strip().replace("\n", " ")
        if not text:
            return
        title = text[:max_len] + ("…" if len(text) > max_len else "")
        self._conn().execute(
            "UPDATE sessions SET title = ? WHERE id = ?", (title, session_id),
        )
        self._conn().commit()

    def delete(self, session_id: str) -> bool:
        cur = self._conn().execute("DELETE FROM sessions WHERE id = ?", (session_id,))
        self._conn().commit()
        return cur.rowcount > 0

    def gc(self, ttl_seconds: int) -> int:
        """清理 updated_at 早于 ttl_seconds 的 session(连同 messages)。"""
        threshold = time.time() - ttl_seconds
        cur = self._conn().execute(
            "DELETE FROM sessions WHERE updated_at < ?", (threshold,),
        )
        self._conn().commit()
        return cur.rowcount

    def load_recent(self, ttl_seconds: int) -> Dict[str, Dict[str, Any]]:
        """启动时把未过期的 session 全部加载出来,供 main.py 灌进 SESSIONS 内存 dict。"""
        threshold = time.time() - ttl_seconds
        rows = self._conn().execute(
            "SELECT id FROM sessions WHERE updated_at >= ?", (threshold,),
        ).fetchall()
        out: Dict[str, Dict[str, Any]] = {}
        for r in rows:
            sess = self.get(r["id"])
            if not sess:
                continue
            # 还原成 main.py 期待的格式
            out[sess["id"]] = {
                "id": sess["id"],
                "department_id": sess["department_id"],
                "user_context": sess["user_context"],
                "title": sess["title"],
                "messages": [_restore_message(m) for m in sess["messages"]],
                "files_meta": [],
                "created_at": sess["created_at"],
                "updated_at": sess["updated_at"],
            }
        return out

    def stats(self) -> Dict[str, Any]:
        s = self._conn().execute("SELECT COUNT(*) AS n FROM sessions").fetchone()
        m = self._conn().execute("SELECT COUNT(*) AS n FROM messages").fetchone()
        return {"sessions": s["n"], "messages": m["n"], "db_path": str(self.db_path)}
