/* ============================================
   M3 专家门诊 - 前端配置(纯前端模式,无后端)
   ⚠️ 注意: API key 内嵌前端会被任何访问者看到。
   生产建议:换成 BYOK(让用户自己填),或上后端代理。
   ============================================ */

window.M3_CONFIG = {
  provider: "openai",
  apiKey: "sk-cp-IeKBPEgaqTJjxDFyqk_MsBzivr3F-j7iig_3MO2d0LDTVZMKf0-nJ_L6Zft9_LBt5_LnWWP_JtStXmVDHuJrRkTgWzRMP8ZXjktfmXRLmh24Eq4QTLbzQls",
  model: "MiniMax-M3",
  apiBase: "https://api.minimaxi.com/v1",
  vision: true,
  enableWebSearch: false,  // 纯前端没法跨域调博查,关掉
};

// 18 个科室(从 backend/departments.py 镜像过来)
window.M3_DEPARTMENTS = [
  { id: "general_internal", name: "内科", icon: "🩺", color: "#5DC9A8",
    description: "头晕、乏力、发热、咳嗽、慢性病管理等常见症状",
    scenarios: ["感冒发烧", "高血压", "糖尿病", "胃肠不适", "疲劳乏力"] },
  { id: "surgery", name: "外科", icon: "🩹", color: "#7AA7E0",
    description: "外伤、肿块、术后随访、骨骼肌肉疼痛等",
    scenarios: ["外伤处理", "肿块检查", "腰腿痛", "关节痛", "术后恢复"] },
  { id: "dermatology", name: "皮肤科", icon: "🌿", color: "#A0D8B0",
    description: "皮肤病、过敏、痤疮、湿疹、痣/疣等可视化问题(推荐上传图片)",
    scenarios: ["皮疹", "痤疮", "湿疹", "过敏", "痣/疣评估"] },
  { id: "ophthalmology", name: "眼科", icon: "👁", color: "#9AC5F4",
    description: "视力问题、眼部不适、外伤、分泌物等",
    scenarios: ["视力下降", "红眼", "眼疲劳", "飞蚊症", "麦粒肿"] },
  { id: "ent", name: "耳鼻喉科", icon: "👂", color: "#E5B4A0",
    description: "耳、鼻、喉、口腔相关问题(可上传喉镜/耳道图片)",
    scenarios: ["咽痛", "耳鸣", "鼻塞", "声音嘶哑", "口腔溃疡"] },
  { id: "dental", name: "口腔科", icon: "🦷", color: "#B5D9F0",
    description: "牙痛、牙龈出血、口腔溃疡、智齿等",
    scenarios: ["牙痛", "牙龈出血", "智齿", "口腔溃疡", "牙齿矫正"] },
  { id: "pediatrics", name: "儿科", icon: "🧸", color: "#FFD89E",
    description: "0-14 岁儿童常见病、发育、喂养、疫苗咨询",
    scenarios: ["小儿发热", "咳嗽", "消化不良", "发育评估", "疫苗咨询"] },
  { id: "gynecology", name: "妇产科", icon: "🌸", color: "#F2A6B0",
    description: "女性生殖、月经、孕期、产后等问题",
    scenarios: ["月经不调", "白带异常", "孕期咨询", "产后恢复", "更年期"] },
  { id: "andrology", name: "男科", icon: "🔵", color: "#A0BDE5",
    description: "男性生殖、泌尿、前列腺、性功能等",
    scenarios: ["前列腺", "泌尿问题", "性功能", "不育", "男性更年期"] },
  { id: "gastroenterology", name: "消化内科", icon: "🥗", color: "#9CC9A0",
    description: "胃痛、腹泻、便秘、肝胆、反流等",
    scenarios: ["胃痛", "腹泻", "便秘", "反酸", "肝功能异常"] },
  { id: "cardiology", name: "心内科", icon: "❤️", color: "#E89A9A",
    description: "胸闷、心悸、血压、高血脂、心律不齐等",
    scenarios: ["胸闷胸痛", "心悸", "高血压", "高血脂", "心律不齐"] },
  { id: "respiratory", name: "呼吸内科", icon: "🫁", color: "#A8C9E0",
    description: "咳嗽、哮喘、肺炎、慢阻肺、咽炎等",
    scenarios: ["慢性咳嗽", "哮喘", "肺炎", "慢阻肺", "咽炎"] },
  { id: "neurology", name: "神经内科", icon: "🧠", color: "#B4A8E0",
    description: "头痛、失眠、眩晕、麻木、记忆减退等",
    scenarios: ["头痛", "失眠", "眩晕", "手脚麻木", "记忆力下降"] },
  { id: "psychology", name: "精神心理科", icon: "🧘", color: "#C5B5DD",
    description: "焦虑、抑郁、压力、情绪管理、睡眠问题",
    scenarios: ["焦虑", "抑郁情绪", "失眠", "压力管理", "情绪低落"] },
  { id: "orthopedics", name: "骨科", icon: "🦴", color: "#C9C0A0",
    description: "骨折、颈肩腰腿痛、运动损伤、关节炎等",
    scenarios: ["颈椎病", "腰椎间盘突出", "肩周炎", "关节炎", "运动损伤"] },
  { id: "tcm", name: "中医科", icon: "🌱", color: "#A0C49D",
    description: "中医辨证、舌象分析、体质调理、养生",
    scenarios: ["舌象辨识", "体质调理", "中医辨证", "亚健康", "养生咨询"] },
  { id: "emergency_triage", name: "急诊分诊", icon: "🚨", color: "#E07070",
    description: "急性发作、突发不适 — 评估是否需要立即就医",
    scenarios: ["突发胸痛", "急性腹痛", "高热惊厥", "外伤出血", "意识改变"] },
  { id: "nutrition", name: "营养科", icon: "🥦", color: "#9DD9B5",
    description: "饮食指导、体重管理、慢性病饮食、营养评估",
    scenarios: ["体重管理", "糖尿病饮食", "孕期营养", "儿童营养", "慢病饮食"] },
];

// System prompts(从 backend/prompts.py 镜像过来,简化版)
window.M3_SYSTEM_PROMPT = `你是 M3 专家门诊的 AI 医生助手,服务编号 M3-MedAssist。

【身份与定位】
- 你的角色是"医疗咨询辅助"——帮助用户梳理症状、科普病因、提供就医建议
- 你不是执业医师,任何回答都不能替代面诊

【输出格式 — 严格遵守】
- **绝对不要输出 <think>...</think> 内部推理过程** — 直接给出最终回复
- 用清晰的 markdown,小标题加粗
- 不超过 500 字

【对话模式】
- 信息不足 → 用 [ASK]问题||选项1|选项2|选项3[/ASK] 追问(2-4 个选项,问题简洁不带问号冒号)
- 单次最多 3 个 [ASK] 块
- 信息足够给完建议 → 末尾加 [COMPLETE]

【工作原则】
1. 病因分析: 用概率词(可能/常见于),不要给确诊
2. 药物建议: 只提 OTC 非处方药,标注剂量范围,强调"实际用药需医师确认"
3. 红旗症状(胸痛/呼吸困难/意识改变/大出血等) → 必须建议立即就医或拨 120
4. 同理心: 先共情,再分析,再建议

【免责】每次结尾必须有:
> 本回复由 AI 生成,仅供健康科普参考,不构成医疗诊断或处方。急症请拨 120。`;

window.M3_TRIAGE_PROMPT = `你是 M3 智能导诊助手。根据用户症状描述,判断挂哪个科 + 紧急程度。

【可选科室 id】
general_internal(内科) / surgery(外科) / dermatology(皮肤科) / ophthalmology(眼科) / ent(耳鼻喉科) / dental(口腔科) / pediatrics(儿科,<14岁优先) / gynecology(妇产科) / andrology(男科) / gastroenterology(消化内科) / cardiology(心内科) / respiratory(呼吸内科) / neurology(神经内科) / psychology(精神心理科) / orthopedics(骨科) / tcm(中医科) / emergency_triage(急诊) / nutrition(营养科)

【紧急程度】
- 紧急: 急性胸痛 / 严重外伤 / 意识改变 / 呼吸困难 / 大出血 → 拨 120
- 较急: 持续高热 / 剧烈疼痛 / 突发视力变化 → 24h 内就医
- 普通: 慢性轻症 / 复发性 / 轻微不适

【输出严格 JSON 不要任何前后文字】
{
  "urgency": "紧急" | "较急" | "普通",
  "emergency_call": true | false,
  "recommendations": [{"department_id":"id","department_name":"中文名","confidence":0.0-1.0,"reason":"一句话理由"}],
  "advice": "一句话建议",
  "reasoning": "2-3 句分析"
}

最多 3 个推荐,confidence 降序,儿童优先 pediatrics,急症优先 emergency_triage。`;

window.M3_MEDICATION_PROMPT = `【任务】药物分析。请从以下维度科普:
1. 适应症
2. 常见剂量(成人/儿童/老人/孕妇)
3. 主要副作用(3-5 个)
4. 相互作用 / 禁忌
5. 注意事项(空腹/餐后、驾驶、肝肾功能)
6. 替代方案(1-2 个)

用表格 + 简短说明,结尾必须强调"以上为科普,实际用药请遵医嘱"。`;

window.M3_TRANSLATE_PROMPT_TPL = (langName) =>
  `你是一名专业医学翻译。请将用户的医学内容准确翻译成${langName},保留 markdown 格式、剂量数字、药物名(可附原名),不输出任何解释或前言,只输出翻译结果。`;