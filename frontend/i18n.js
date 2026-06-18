/* ============================================
   M3 专家门诊 - 国际化 (i18n)
   支持: zh-CN (默认) / en-US
   用法:
     - HTML: <span data-i18n="home.title"></span>  (静态文案)
     - HTML: <input data-i18n-placeholder="search.placeholder" />
     - JS:   t('home.title')  返回当前语言文案
     - JS:   t('search.results', {n: 5})  支持 {n} 占位
     - JS:   setLang('en-US')  切换语言,触发 DOM 更新
   ============================================ */

const I18N = {
  "zh-CN": {
    // 通用
    "common.brand": "M3 专家门诊",
    "common.brand_sub": "AI 辅助诊断 · 多模态 · 智能导诊",
    "common.nav.home": "首页",
    "common.nav.triage": "🩺 智能导诊",
    "common.nav.medication": "💊 药物查询",
    "common.nav.history": "📋 历史",
    "common.nav.about": "关于",
    "common.theme.toggle": "切换暗色模式",
    "common.status.checking": "检测中…",
    "common.status.no_key": "未配置 API Key",
    "common.status.offline": "服务离线",
    "common.send": "发送",
    "common.copy": "📋 复制",
    "common.copied": "已复制到剪贴板",
    "common.copy_fail": "复制失败",
    "common.regen": "🔄 重新生成",
    "common.useful": "👍 有用",
    "common.thanks": "感谢反馈 ❤️",
    "common.required": "必填",
    "common.optional": "选填",
    "common.upload": "上传",
    "common.remove": "删除",
    "common.cancel": "取消",
    "common.confirm_delete": "删除这条记录?",
    "common.deleted": "已删除",
    "common.lang.zh": "中文",
    "common.lang.en": "EN",
    "common.thinking": "思考中…",

    // 首页
    "home.title": "选择科室 · 开始问诊",
    "home.subtitle": "18 个常见科室 · 图片/视频多模态 · AI 推理 + 联网搜索 · 多轮对话",
    "home.tag.depts": "🩺 18 科室",
    "home.tag.vision": "📷 多模态",
    "home.tag.chat": "💬 多轮对话",
    "home.tag.search": "🔍 联网搜索",
    "home.tag.triage": "🧠 智能导诊",
    "home.tag.drug": "💊 药物科普",
    "home.tag.privacy": "🛡 隐私保护",
    "home.alert.title": "紧急情况请直接拨打 120",
    "home.alert.body": "本服务是 AI 辅助,不能替代医生面诊。急性胸痛、严重外伤、呼吸困难、意识改变等,请立即就医。",
    "home.triage.title": "🧠 智能导诊",
    "home.triage.hint": "不知道挂哪科?用一句话描述症状,AI 帮你推荐",
    "home.triage.placeholder": "如:宝宝发烧 38.5℃ 两天了还咳嗽...",
    "home.triage.submit": "智能分析",
    "home.triage.analyzing": "AI 正在分析症状...",
    "home.search.placeholder": "搜索科室 (如 心脏 / 皮肤 / 儿童)",
    "home.dept.title": "科室导航",
    "home.dept.unit": "个",
    "home.dept.empty": "没找到相关科室,试试智能导诊?",
    "home.quick.fever": "🤒 发烧",
    "home.quick.cough": "🤧 咳嗽",
    "home.quick.headache": "🤕 头痛",
    "home.quick.chest": "🫁 胸闷",
    "home.quick.skin": "🩹 皮肤痒",
    "home.quick.stomach": "🤢 胃痛",
    "home.quick.baby": "👶 宝宝发烧",
    "home.quick.tooth": "🦷 牙痛",
    "home.welcome.hint": "已选 {dept} 承接本次上传(可在诊断页切换)",
    "home.drop.pasted": "📥 已粘贴 {n} 个文件",
    "home.drop.dropped": "📥 已拖入 {n} 个文件",

    // 智能导诊页
    "triage.title": "🧠 智能导诊",
    "triage.subtitle": "描述你的症状,AI 帮你判断:挂哪个科 + 紧急程度 + 是否需要立即就医",
    "triage.placeholder": "如:咳嗽 3 天有黄痰,38℃ 反复发烧...",
    "triage.submit": "分析",
    "triage.urgency.normal": "✅ 紧急程度: 普通",
    "triage.urgency.semi": "⚠️ 紧急程度: 较急",
    "triage.urgency.urgent": "🚨 紧急程度: 紧急",
    "triage.recommend": "推荐科室:",
    "triage.reasoning": "分析: {text}",
    "triage.emergency_toast": "⚠️ 检测到紧急症状,建议立即拨 120",

    // 诊断页
    "diag.scenarios": "常见症状 (可多选)",
    "diag.text.label": "症状描述",
    "diag.text.placeholder": "详细描述:什么时候开始?具体感受?持续多久?伴随症状?用药情况?\\n示例:3天前开始咳嗽,白天轻晚上重,有黄痰,体温 37.8℃,吃了川贝枇杷膏没明显好转...",
    "diag.media.label": "图片/视频",
    "diag.media.hint": "JPG / PNG / HEIC / WEBP / MP4 / MOV · 单文件 ≤ 50MB · 最多 5 个 · 视频超 30s 自动截断 · 视频音轨会自动转写",
    "diag.media.upload_zone": "点击 / 拖入 / 粘贴 上传图片或视频",
    "diag.privacy": "涉及隐私部位请放心上传。我们不识别、不审核、不存储图片内容 — 男科 / 妇产科 / 皮肤科的隐私部位图片和普通胸片、X 光一样处理,AI 仅基于医学维度分析,分析完成后立即删除。",
    "diag.basic.label": "患者基本信息",
    "diag.basic.hint": "选填 · 越完整,建议越准",
    "diag.age": "年龄",
    "diag.age.placeholder": "如 32 / 5岁",
    "diag.gender": "性别",
    "diag.gender.unspecified": "不填",
    "diag.gender.male": "男",
    "diag.gender.female": "女",
    "diag.chronic": "已知慢病 / 特殊情况",
    "diag.chronic.placeholder": "如 高血压 / 怀孕中 / 糖尿病",
    "diag.allergy": "药物过敏",
    "diag.allergy.placeholder": "如 青霉素 / 磺胺",
    "diag.submit": "✨ 开始 AI 问诊",
    "diag.clear": "清空",
    "diag.back": "← 返回",
    "diag.no_vision": "⚠️ 当前模型 {model} 不支持多模态,仅能处理文字",
    "diag.toast.no_input": "请描述症状或上传图片/视频",
    "diag.toast.no_vision": "当前模型不支持多模态,无法分析图片/视频",
    "diag.toast.no_key": "AI 服务未配置 API Key,请在 .env 中填入 API_KEY",
    "diag.toast.no_text": "请先描述症状",
    "diag.toast.over_size": "{name} 超过 {max}MB",
    "diag.toast.max_files": "最多 {n} 个文件",
    "diag.toast.wrong_type": "{name} 不是图片或视频",
    "diag.toast.video_truncate": "视频 {n}s 超过 30s,会被自动截断",
    "diag.followup.placeholder": "继续追问:可以问用药、剂量、什么时候去医院...",
    "diag.followup.send": "发送 ➤",
    "diag.translate": "🌐 翻译",
    "diag.transcript.head": "🎙 {file} · 音轨转写",
    "diag.processing.note": "{text}",
    "diag.drop.overlay.title": "松开鼠标,文件会被加入当前问诊",
    "diag.drop.overlay.hint": "支持图片 / 视频 · 视频超 30s 自动截断",
    "diag.history_label": "{dept} · 历史对话",
    "diag.complete_badge": "✅ 已收尾",
    "diag.aborted": "— 已中断 —",

    // 药物查询
    "med.title": "💊 药物科普查询",
    "med.subtitle": "查询常用药物的适应症、剂量、副作用、相互作用、注意事项。本服务仅供科普,实际用药请遵医嘱。",
    "med.name.label": "药物名称",
    "med.name.placeholder": "如 布洛芬 / Ibuprofen",
    "med.symptoms.label": "患者症状 (选填)",
    "med.symptoms.placeholder": "如:发热 38.5℃ 伴头痛 2 天",
    "med.context.label": "患者情况 (选填)",
    "med.age.placeholder": "如 65 / 8 岁",
    "med.special.placeholder": "如 孕妇 / 哺乳 / 慢病",
    "med.submit": "🔍 查询药物信息",
    "med.thinking": "药物查询 · 思考中",
    "med.searching": "AI 正在查询...",
    "med.disclaimer": "免责声明 · 药物信息由 AI 生成,仅供科普,不构成用药建议。实际用药请遵医嘱或咨询药师。",

    // 历史
    "history.title": "📋 问诊历史",
    "history.subtitle": "{n} 条对话 · 仅存储在本地浏览器",
    "history.subtitle_empty": "所有对话都保存在你的浏览器本地,不上传服务器",
    "history.empty": "还没有历史记录",
    "history.go_home_prefix": "去",
    "history.go_home_suffix": "开始第一次问诊",
    "history.go_home": "去 首页 开始第一次问诊",
    "history.view": "查看对话",
    "history.delete": "删除",
    "history.snippet_user": "问:",
    "history.snippet_ai": "答:",
    "history.messages_count": "{n} 条消息",

    // 关于页
    "about.title": "关于 M3 专家门诊",
    "about.subtitle": "AI 驱动的医疗咨询辅助工具 v2.2",
    "about.cap.title": "🎯 我们能做什么",
    "about.cap.1": "覆盖 <strong>18 个常见科室</strong>的症状分析与就医建议",
    "about.cap.2": "支持 <strong>图片 / 视频 / 文字</strong> 多模态问诊(需 vision 模型)",
    "about.cap.3": "<strong>多轮对话</strong> · 诊断后可继续追问用药、剂量、何时就医",
    "about.cap.4": "<strong>智能导诊</strong> · 描述症状自动推荐科室 + 紧急程度评估",
    "about.cap.5": "AI 推理 + <strong>联网搜索</strong> 双引擎(博查 / Tavily / SerpAPI)",
    "about.cap.6": "常用 <strong>药物科普</strong> 查询(适应症、剂量、副作用、相互作用)",
    "about.cap.7": "识别 <strong>红旗症状</strong>(red flags),自动高亮 + 顶部常驻急救按钮",
    "about.cap.8": "<strong>暗色模式</strong> · 保护视力,适合夜间使用",
    "about.cap.9": "支持 <strong>中英文双语</strong> · 界面 + AI 回复随时切换",
    "about.cant.title": "⚠️ 我们不能做什么",
    "about.cant.1": "<strong>不能确诊</strong> — AI 给的是\"可能原因\",不是诊断",
    "about.cant.2": "<strong>不能开方</strong> — 药物建议仅供参考,实际用药需医师/药师",
    "about.cant.3": "<strong>不能替代急诊</strong> — 急症请直接拨 120",
    "about.cant.4": "<strong>不存储医疗数据</strong> — 上传的图视频诊断后即删除",
    "about.cant.5": "<strong>不审核图片内容</strong> — 男科 / 妇产科 / 皮肤科隐私部位图片和普通胸片同等处理,不做任何\"违规\"识别",
    "about.status.title": "⚙️ 当前服务状态",
    "about.status.provider": "AI Provider:",
    "about.status.model": "模型:",
    "about.status.vision_yes": "✓ 已启用",
    "about.status.vision_no": "✗ 不支持",
    "about.status.key_yes": "✓ 已配置",
    "about.status.key_no": "✗ 未配置",
    "about.status.api_base": "API Base:",
    "about.quickstart.title": "🚀 快速开始",
    "about.quickstart.1": "1. 复制 <code>.env.example</code> 为 <code>.env</code>",
    "about.quickstart.2": "2. 填入你的 API Key (OpenAI / Qwen-VL / Claude / DeepSeek 等)",
    "about.quickstart.3": "3. 选择 <code>PROVIDER</code> 和 <code>MODEL_NAME</code>",
    "about.quickstart.4": "4. 启动服务:",
    "about.quickstart.5": "5. 打开 <a href=\"#/\">http://localhost:8000</a>",
    "about.disclaimer.title": "🛡 免责声明",
    "about.disclaimer.1": "M3 专家门诊是 AI 健康咨询工具,<strong>所有输出仅供科普参考</strong>。",
    "about.disclaimer.2": "本服务<strong>不构成医疗诊断、不出具处方</strong>。身体不适请前往医院就诊,急症请立即拨打 120。",

    // 通用错误
    "error.network": "网络错误,请重试",
    "error.server": "服务异常: {msg}",
    "error.timeout": "请求超时,请重试",

    // Footer
    "footer.disclaimer": "<strong>免责声明</strong> · M3 专家门诊是 AI 辅助工具,所有回答仅供健康科普参考,<strong>不构成医疗诊断或处方</strong>。身体不适请前往医院就诊,<strong>急症请拨 120</strong>。",
    "footer.meta": "© M3 Interactive Studio · 本服务不存储任何用户医疗数据",

    // 追问面板
    "ask.ask_free_hint": "👉 请在下方输入框回复,或上传图片/视频",
  },

  "en-US": {
    // Common
    "common.brand": "M3 Clinic",
    "common.brand_sub": "AI-Assisted Diagnosis · Multimodal · Smart Triage",
    "common.nav.home": "Home",
    "common.nav.triage": "🩺 Smart Triage",
    "common.nav.medication": "💊 Medications",
    "common.nav.history": "📋 History",
    "common.nav.about": "About",
    "common.theme.toggle": "Toggle dark mode",
    "common.status.checking": "Checking…",
    "common.status.no_key": "API key not configured",
    "common.status.offline": "Service offline",
    "common.send": "Send",
    "common.copy": "📋 Copy",
    "common.copied": "Copied to clipboard",
    "common.copy_fail": "Copy failed",
    "common.regen": "🔄 Regenerate",
    "common.useful": "👍 Useful",
    "common.thanks": "Thanks for the feedback ❤️",
    "common.required": "required",
    "common.optional": "optional",
    "common.upload": "Upload",
    "common.remove": "Remove",
    "common.cancel": "Cancel",
    "common.confirm_delete": "Delete this record?",
    "common.deleted": "Deleted",
    "common.lang.zh": "中文",
    "common.lang.en": "EN",
    "common.thinking": "Thinking…",

    // Home
    "home.title": "Choose a Department · Start Consultation",
    "home.subtitle": "18 common departments · Image/Video multimodal · AI reasoning + Web search · Multi-turn dialogue",
    "home.tag.depts": "🩺 18 depts",
    "home.tag.vision": "📷 Multimodal",
    "home.tag.chat": "💬 Multi-turn",
    "home.tag.search": "🔍 Web search",
    "home.tag.triage": "🧠 Triage",
    "home.tag.drug": "💊 Drug info",
    "home.tag.privacy": "🛡 Privacy",
    "home.alert.title": "For emergencies, call 120 (China) / 911 (US) immediately",
    "home.alert.body": "This service is an AI assistant, not a substitute for a doctor. Acute chest pain, severe trauma, breathing difficulty, altered consciousness — seek immediate care.",
    "home.triage.title": "🧠 Smart Triage",
    "home.triage.hint": "Not sure which department? Describe your symptoms in one sentence and AI will recommend",
    "home.triage.placeholder": "e.g. my baby has 38.5°C fever for 2 days with cough...",
    "home.triage.submit": "Analyze",
    "home.triage.analyzing": "AI is analyzing symptoms...",
    "home.search.placeholder": "Search department (e.g. heart / skin / pediatric)",
    "home.dept.title": "Departments",
    "home.dept.unit": "",
    "home.dept.empty": "No matching departments. Try smart triage?",
    "home.quick.fever": "🤒 Fever",
    "home.quick.cough": "🤧 Cough",
    "home.quick.headache": "🤕 Headache",
    "home.quick.chest": "🫁 Chest",
    "home.quick.skin": "🩹 Skin",
    "home.quick.stomach": "🤢 Stomach",
    "home.quick.baby": "👶 Baby fever",
    "home.quick.tooth": "🦷 Toothache",
    "home.welcome.hint": "Selected {dept} to handle this upload (you can switch on the consultation page)",
    "home.drop.pasted": "📥 Pasted {n} file(s)",
    "home.drop.dropped": "📥 Dropped {n} file(s)",

    // Triage page
    "triage.title": "🧠 Smart Triage",
    "triage.subtitle": "Describe your symptoms and AI will tell you: which department, urgency level, whether to seek immediate care",
    "triage.placeholder": "e.g. cough 3 days, yellow sputum, recurring 38°C fever...",
    "triage.submit": "Analyze",
    "triage.urgency.normal": "✅ Urgency: Normal",
    "triage.urgency.semi": "⚠️ Urgency: Semi-urgent",
    "triage.urgency.urgent": "🚨 Urgency: Urgent",
    "triage.recommend": "Recommended departments:",
    "triage.reasoning": "Analysis: {text}",
    "triage.emergency_toast": "⚠️ Emergency symptoms detected. Recommend calling emergency services immediately",

    // Diagnostic
    "diag.scenarios": "Common symptoms (multi-select)",
    "diag.text.label": "Symptom description",
    "diag.text.placeholder": "Detailed description: when did it start? how does it feel? how long? accompanying symptoms? medications tried?\\ne.g. cough started 3 days ago, worse at night, yellow sputum, 37.8°C, tried 川贝枇杷膏 no improvement...",
    "diag.media.label": "Image/Video",
    "diag.media.hint": "JPG / PNG / HEIC / WEBP / MP4 / MOV · ≤ 50MB each · max 5 files · videos over 30s auto-truncated · audio auto-transcribed",
    "diag.media.upload_zone": "Click / Drop / Paste to upload image or video",
    "diag.privacy": "Private body parts are safe to upload. We do not identify, audit, or store image content — urology / gynecology / dermatology images are treated exactly like X-rays. AI analyzes only medical features, files are deleted immediately after analysis.",
    "diag.basic.label": "Patient basic info",
    "diag.basic.hint": "Optional · more info = better advice",
    "diag.age": "Age",
    "diag.age.placeholder": "e.g. 32 / 5 yrs",
    "diag.gender": "Gender",
    "diag.gender.unspecified": "Prefer not to say",
    "diag.gender.male": "Male",
    "diag.gender.female": "Female",
    "diag.chronic": "Known chronic / special conditions",
    "diag.chronic.placeholder": "e.g. hypertension / pregnant / diabetes",
    "diag.allergy": "Drug allergies",
    "diag.allergy.placeholder": "e.g. penicillin / sulfa",
    "diag.submit": "✨ Start AI Consultation",
    "diag.clear": "Clear",
    "diag.back": "← Back",
    "diag.no_vision": "⚠️ Current model {model} does not support multimodal, text only",
    "diag.toast.no_input": "Please describe symptoms or upload images/videos",
    "diag.toast.no_vision": "Current model doesn't support multimodal",
    "diag.toast.no_key": "AI service not configured (missing API_KEY in .env)",
    "diag.toast.no_text": "Please describe symptoms first",
    "diag.toast.over_size": "{name} exceeds {max}MB",
    "diag.toast.max_files": "Max {n} files",
    "diag.toast.wrong_type": "{name} is not an image or video",
    "diag.toast.video_truncate": "Video {n}s exceeds 30s and will be truncated",
    "diag.followup.placeholder": "Follow-up: ask about dosage, when to see a doctor...",
    "diag.followup.send": "Send ➤",
    "diag.translate": "🌐 Translate",
    "diag.transcript.head": "🎙 {file} · audio transcript",
    "diag.processing.note": "{text}",
    "diag.drop.overlay.title": "Release to add files to current consultation",
    "diag.drop.overlay.hint": "Supports image / video · videos over 30s auto-truncated",
    "diag.history_label": "{dept} · history",
    "diag.complete_badge": "✅ Complete",
    "diag.aborted": "— aborted —",

    // Medications
    "med.title": "💊 Drug Information",
    "med.subtitle": "Look up common drugs: indications, dosage, side effects, interactions, precautions. Educational only, consult your doctor.",
    "med.name.label": "Drug name",
    "med.name.placeholder": "e.g. Ibuprofen / Tylenol",
    "med.symptoms.label": "Patient symptoms (optional)",
    "med.symptoms.placeholder": "e.g. 38.5°C fever with headache for 2 days",
    "med.context.label": "Patient context (optional)",
    "med.age.placeholder": "e.g. 65 / 8 yrs",
    "med.special.placeholder": "e.g. pregnant / nursing / chronic disease",
    "med.submit": "🔍 Search drug info",
    "med.thinking": "Drug search · thinking",
    "med.searching": "AI is searching...",
    "med.disclaimer": "Disclaimer · drug info is AI-generated, for education only, not medical advice. Consult a doctor or pharmacist.",

    // History
    "history.title": "📋 Consultation History",
    "history.subtitle": "{n} conversations · stored locally in your browser only",
    "history.subtitle_empty": "All conversations stored locally in your browser, not uploaded",
    "history.empty": "No history yet",
    "history.go_home_prefix": "Go to",
    "history.go_home_suffix": "to start your first consultation",
    "history.go_home": "Go to Home to start your first consultation",
    "history.view": "View",
    "history.delete": "Delete",
    "history.snippet_user": "Q:",
    "history.snippet_ai": "A:",
    "history.messages_count": "{n} messages",

    // About
    "about.title": "About M3 Clinic",
    "about.subtitle": "AI-powered medical consultation assistant v2.2",
    "about.cap.title": "🎯 What we can do",
    "about.cap.1": "Symptom analysis & care guidance across <strong>18 common departments</strong>",
    "about.cap.2": "<strong>Image / Video / Text</strong> multimodal consultation (requires vision model)",
    "about.cap.3": "<strong>Multi-turn dialogue</strong> · follow up on dosage, when to seek care",
    "about.cap.4": "<strong>Smart triage</strong> · symptom-based department + urgency recommendation",
    "about.cap.5": "AI reasoning + <strong>web search</strong> dual-engine (BochaAI / Tavily / SerpAPI)",
    "about.cap.6": "Common <strong>drug information</strong> lookup (indications, dosage, side effects, interactions)",
    "about.cap.7": "<strong>Red-flag detection</strong>, auto-highlighted + persistent emergency button",
    "about.cap.8": "<strong>Dark mode</strong> · eye-friendly for night use",
    "about.cap.9": "<strong>Bilingual EN/中文</strong> · switch UI and AI responses anytime",
    "about.cant.title": "⚠️ What we cannot do",
    "about.cant.1": "<strong>Cannot diagnose</strong> — AI provides \"possible causes\", not diagnosis",
    "about.cant.2": "<strong>Cannot prescribe</strong> — drug suggestions are references, real use needs doctor/pharmacist",
    "about.cant.3": "<strong>Cannot replace ER</strong> — emergencies call 120 / 911 immediately",
    "about.cant.4": "<strong>No medical data stored</strong> — uploaded images/videos deleted after analysis",
    "about.cant.5": "<strong>No content moderation</strong> — urology / gynecology / dermatology images treated identically to chest X-rays",
    "about.status.title": "⚙️ Service status",
    "about.status.provider": "AI Provider:",
    "about.status.model": "Model:",
    "about.status.vision_yes": "✓ Enabled",
    "about.status.vision_no": "✗ Not supported",
    "about.status.key_yes": "✓ Configured",
    "about.status.key_no": "✗ Not configured",
    "about.status.api_base": "API Base:",
    "about.quickstart.title": "🚀 Quick start",
    "about.quickstart.1": "1. Copy <code>.env.example</code> to <code>.env</code>",
    "about.quickstart.2": "2. Fill in your API Key (OpenAI / Qwen-VL / Claude / DeepSeek)",
    "about.quickstart.3": "3. Choose <code>PROVIDER</code> and <code>MODEL_NAME</code>",
    "about.quickstart.4": "4. Start the server:",
    "about.quickstart.5": "5. Open <a href=\"#/\">http://localhost:8000</a>",
    "about.disclaimer.title": "🛡 Disclaimer",
    "about.disclaimer.1": "M3 Clinic is an AI health consultation tool, <strong>all output is for educational reference only</strong>.",
    "about.disclaimer.2": "<strong>Not medical diagnosis or prescription</strong>. See a doctor if unwell; call 120 / 911 for emergencies.",

    // Errors
    "error.network": "Network error, please retry",
    "error.server": "Service error: {msg}",
    "error.timeout": "Request timeout, please retry",

    // Footer
    "footer.disclaimer": "<strong>Disclaimer</strong> · M3 Clinic is an AI assistant, all output is for health education only, <strong>not medical diagnosis or prescription</strong>. See a doctor if unwell, <strong>call emergency services for urgent cases</strong>.",
    "footer.meta": "© M3 Interactive Studio · This service stores no user medical data",

    // Ask panel
    "ask.ask_free_hint": "👉 Reply below or upload an image/video",
  },
};

// 当前语言(默认中文)
let _currentLang = "zh-CN";

function detectInitialLang() {
  const saved = localStorage.getItem("m3-lang");
  if (saved && I18N[saved]) return saved;
  const browser = (navigator.language || "zh-CN").toLowerCase();
  if (browser.startsWith("en")) return "en-US";
  return "zh-CN";
}

function setLang(lang) {
  if (!I18N[lang]) return;
  _currentLang = lang;
  localStorage.setItem("m3-lang", lang);
  document.documentElement.setAttribute("lang", lang);
  applyDomTranslations();
  // 触发自定义事件,让 app.js 重新渲染动态文案
  window.dispatchEvent(new CustomEvent("m3:lang-changed", { detail: { lang } }));
}

function getLang() { return _currentLang; }

function t(key, vars) {
  const bundle = I18N[_currentLang] || I18N["zh-CN"];
  let s = bundle[key] || I18N["zh-CN"][key] || key;
  if (vars) {
    for (const k of Object.keys(vars)) {
      s = s.replace(new RegExp(`\\{${k}\\}`, "g"), String(vars[k]));
    }
  }
  return s;
}

function applyDomTranslations() {
  // text content
  document.querySelectorAll("[data-i18n]").forEach(el => {
    el.textContent = t(el.getAttribute("data-i18n"));
  });
  // placeholder
  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
    el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder")));
  });
  // title (tooltip)
  document.querySelectorAll("[data-i18n-title]").forEach(el => {
    el.setAttribute("title", t(el.getAttribute("data-i18n-title")));
  });
  // aria-label
  document.querySelectorAll("[data-i18n-aria]").forEach(el => {
    el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria")));
  });
  // html (含标签的内嵌文本,如 footer.disclaimer / about.cap.*)
  document.querySelectorAll("[data-i18n-html]").forEach(el => {
    el.innerHTML = t(el.getAttribute("data-i18n-html"));
  });
}

// 自动初始化
(function initI18n() {
  _currentLang = detectInitialLang();
  document.documentElement.setAttribute("lang", _currentLang);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", applyDomTranslations);
  } else {
    applyDomTranslations();
  }
})();

// 导出到 window 便于全局访问
window.i18n = { t, setLang, getLang, applyDomTranslations };