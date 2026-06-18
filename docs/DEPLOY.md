# Deployment Guide

## 架构

```
┌─────────────────┐         ┌──────────────────┐
│   Vercel CDN    │  HTTPS  │  Railway/Render  │
│  (前端 SPA)     │ ──────> │  (Python FastAPI)│
│  index.html     │         │  main.py         │
│  app.js         │         │  + ffmpeg        │
│  styles.css     │         │  + Pillow        │
│  i18n.js        │         │  + httpx         │
└─────────────────┘         └──────────────────┘
```

---

## 1. 前端 → Vercel

前端是纯静态文件，部署极简：

### 方式 A：CLI（推荐）
```bash
cd frontend
vercel --prod
```
首次会让你选 scope（`hillarybeasley8876-8177`）和是否创建新 project，跟着选。

### 方式 B：GitHub 集成
1. 把代码推到 GitHub
2. 在 Vercel 控制台点 "New Project" → 选 `M3-Clinic`
3. **Root Directory** 填 `frontend`
4. 其他默认
5. 点 Deploy

### ⚠️ 必须配置 API 地址
前端默认请求同源（`/`）。Vercel 部署后域名是 `xxx.vercel.app`，要指向你的后端：

**方法 1：环境变量**（最简单）
在 `frontend/app.js` 顶部 `const API = "";` 改成：
```js
const API = "https://your-backend.railway.app";
```
**或** 在 `index.html` 加：
```html
<script>window.M3_API_BASE = "https://your-backend.railway.app";</script>
```
然后改 `app.js`：
```js
const API = window.M3_API_BASE || "";
```

**方法 2：Vercel 反代**
Vercel 配置 `vercel.json` rewrite `/api/*` 到后端。但 vercel serverless function 不支持流式 + 文件上传，不推荐。

---

## 2. 后端 → Railway

### 步骤
1. 访问 <https://railway.app> 用 GitHub 登录
2. New Project → Deploy from GitHub repo → 选 `M3-Clinic`
3. 配置：
   - **Root Directory**: `backend`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `python main.py`
4. 环境变量（Settings → Variables）：
   ```
   PROVIDER=openai
   API_KEY=sk-你的key
   MODEL_NAME=MiniMax-M3
   API_BASE=https://api.minimaxi.com/v1
   ENABLE_WEB_SEARCH=true
   PORT=8000
   ```
5. 部署后 Railway 会给一个域名：`https://xxx.up.railway.app`

### Railway 配置 Procfile（自动识别）
创建 `backend/Procfile`：
```
web: python main.py
```

### Railway 配置 nixpacks（自动识别 ffmpeg）
创建 `backend/nixpacks.toml`：
```toml
[phases.setup]
aptPkgs = ["ffmpeg"]
```

---

## 3. CORS 配置

后端 `main.py` 已 `allow_origins=["*"]`，本地 + 公网都能用。
**生产环境收紧**：
```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://m3-clinic.vercel.app",
        "https://your-custom-domain.com",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

---

## 4. 自定义域名

### Vercel 自定义域名
控制台 → Project → Settings → Domains → 输入你的域名 → 按提示加 DNS 记录。

### Railway 自定义域名
控制台 → Project → Settings → Networking → Custom Domain → 输入 → 按提示配 DNS。

---

## 5. 监控 & 日志

- Vercel: 控制台 → Deployments → 看 Runtime Logs
- Railway: 控制台 → Project → Logs（实时）

---

## 6. 回滚

- Vercel: Deployments → 选历史版本 → Promote to Production
- Railway: Deployments → 选历史 → Redeploy

---

## 💰 成本估算

| 服务 | 免费额度 | 超出后 |
|---|---|---|
| Vercel | 100 GB 带宽/月 | $20/月起 |
| Railway | $5/月额度 | 按用量 |
| OpenAI API | 无免费 | 按 token |
| MiniMax-M3 | 看套餐 | 看套餐 |

小流量 demo：基本都能跑在免费额度内。