# M3 专家门诊 · AI 辅助诊断

> 一个支持图片 / 视频多模态分析、AI 推理 + 联网搜索、覆盖 18 个常见科室的医疗咨询辅助 Web 应用。
> 支持**中英双语**界面 + AI 回复一键翻译。

🌐 **在线 Demo**：<https://m3-clinic.vercel.app>（部署中）
📦 **GitHub**：<https://github.com/hillarybeasley8876-dot/M3-Clinic>

---

## ✨ 核心能力

- 🩺 **18 个科室** — 内、外、妇、儿、眼、皮肤、急诊、中医等
- 📷 **多模态问诊** — 上传图片 / 视频，AI 直接分析影像特征；视频自动抽帧（1 fps · 30s 截断）+ 音轨 ASR 转写
- 🧠 **AI 推理** — GPT-4o / Claude 3.5 / Qwen-VL / DeepSeek / MiniMax-M3 等多模型可选
- 🔍 **联网搜索** — 关键医学问题自动检索最新信息（博查 / Tavily / SerpAPI）
- 💊 **药物科普** — 适应症、剂量、副作用、相互作用、特殊人群注意事项
- 🚨 **红旗预警** — 识别急症，主动建议就医或拨 120
- 🎨 **医疗风 UI** — 薄荷绿 / 淡蓝 / 白，响应式，流畅动画
- 💬 **对话式问诊** — AI 主动追问 `[ASK]`、用户点 chip 一键回复；信息足够时 `[COMPLETE]` 收尾
- 🧷 **粘贴 + 全局拖入** — 任意位置截图粘贴、拖文件自动入队
- 🌍 **中英双语** — 顶部一键切换；AI 回复可点 🌐 翻译

---

## 🚀 快速开始（本地）

### 1. 准备环境
```bash
python --version  # Python >= 3.10
ffmpeg -version   # 视频抽帧需要
```

### 2. 安装依赖
```bash
cd M3-Clinic
pip install -r requirements.txt
```

### 3. 配置 API Key
```bash
cp .env.example .env       # macOS / Linux
copy .env.example .env     # Windows PowerShell
```
填入你的 key：
```env
PROVIDER=openai
API_KEY=sk-你的key
MODEL_NAME=gpt-4o
API_BASE=https://api.openai.com/v1
```

### 4. 启动
```bash
cd backend
python main.py
```
打开 <http://localhost:8000>

---

## 🌐 部署

### Vercel（前端）
前端是纯静态 SPA，部署到 Vercel 一键完成：
```bash
cd frontend
vercel --prod
```
详见 [`docs/DEPLOY.md`](docs/DEPLOY.md)。

### 后端
后端是 Python FastAPI，需要部署到支持长驻进程的平台（Railway / Render / Fly.io / 自建 VPS）。
推荐 **Railway** 免费额度。

---

## 🔌 支持的 AI 服务商

| Provider | 协议 | 文本模型 | 多模态模型 |
|----------|------|---------|-----------|
| `openai` | OpenAI 兼容 | gpt-4o-mini / gpt-4-turbo | **gpt-4o** / gpt-4-vision |
| `anthropic` | Anthropic Messages | claude-3-haiku | **claude-3-5-sonnet** |
| `qwen` | OpenAI 兼容 | qwen-plus | **qwen-vl-max** / qwen-vl-plus |
| `deepseek` | OpenAI 兼容 | deepseek-chat | ❌ 暂不支持 vision |
| `moonshot` | OpenAI 兼容 | moonshot-v1-8k | moonshot-v1-8k-vision-preview |
| `custom` | OpenAI 兼容 | 自填 | 自填 |

---

## 🛡 隐私与安全

### 数据处理
- 上传的图 / 视频**仅在服务端临时保存**，分析完成后**立即删除**
- 不存数据库、不留日志、不与第三方共享
- 音轨仅转写为文字，WAV 文件立即删除

### 内容审核
**M3 不审核、不识别、不屏蔽任何图片内容** — 无论是否涉及隐私部位。
男科 / 妇产科 / 皮肤科 / 肛肠科等隐私部位图片和普通胸片、X 光、皮肤镜图像**完全等同处理**。
AI 仅基于医学维度（部位、形态、颜色、范围、严重程度）分析。

---

## 🧩 项目结构

```
M3-Clinic/
├── backend/
│   ├── main.py            # FastAPI 主入口（API 路由 + 流式响应）
│   ├── ai_provider.py     # AI 接口适配（OpenAI / Anthropic / Whisper ASR）
│   ├── video_utils.py     # 视频抽帧（1 fps / 30s 截断 / 异步 / 音频抽取）
│   ├── image_utils.py     # 图片处理（EXIF / HEIC / 压缩）
│   ├── web_search.py      # 联网搜索增强（博查 / Tavily / SerpAPI）
│   ├── departments.py     # 18 个科室配置
│   ├── prompts.py         # 系统提示词 / [ASK] 追问 / [COMPLETE] 收尾
│   └── __init__.py
├── frontend/
│   ├── index.html         # SPA 主页面
│   ├── styles.css         # 医疗风 UI
│   ├── app.js             # 路由 / 上传 / 流式渲染 / 双语切换
│   └── i18n.js            # 中英双语字典 + t() API
├── uploads/               # 临时上传（gitignored）
├── vercel.json            # Vercel 部署配置
├── .env.example           # 配置模板
├── requirements.txt
└── README.md
```

---

## ⚠️ 重要免责声明

**M3 专家门诊是 AI 健康咨询辅助工具，不是医生。**
- 本服务所有输出**仅供健康科普参考**，**不构成医疗诊断或处方**
- 任何用药前请咨询医师 / 药师
- **急症（胸痛、严重外伤、呼吸困难、意识改变等）请立即拨 120 / 911**
- AI 可能在罕见 / 复杂情况下出错，务必以医生面诊为准

---

## 📜 License

MIT · 仅为技术演示，**不应应用于真实医疗场景**。