"""
M3 专家门诊 - 科室配置
按人体系统 / 部位 / 场景三个维度组织,涵盖常见就诊需求
"""

DEPARTMENTS = [
    {
        "id": "general_internal",
        "name": "内科",
        "icon": "🩺",
        "color": "#5DC9A8",
        "description": "头晕、乏力、发热、咳嗽、慢性病管理等常见症状",
        "scenarios": ["感冒发烧", "高血压", "糖尿病", "胃肠不适", "疲劳乏力"],
    },
    {
        "id": "surgery",
        "name": "外科",
        "icon": "🩹",
        "color": "#7AA7E0",
        "description": "外伤、肿块、术后随访、骨骼肌肉疼痛等",
        "scenarios": ["外伤处理", "肿块检查", "腰腿痛", "关节痛", "术后恢复"],
    },
    {
        "id": "dermatology",
        "name": "皮肤科",
        "icon": "🌿",
        "color": "#A0D8B0",
        "description": "皮肤病、过敏、痤疮、湿疹、痣/疣等可视化问题(推荐上传图片)",
        "scenarios": ["皮疹", "痤疮", "湿疹", "过敏", "痣/疣评估"],
    },
    {
        "id": "ophthalmology",
        "name": "眼科",
        "icon": "👁",
        "color": "#9AC5F4",
        "description": "视力问题、眼部不适、外伤、分泌物等",
        "scenarios": ["视力下降", "红眼", "眼疲劳", "飞蚊症", "麦粒肿"],
    },
    {
        "id": "ent",
        "name": "耳鼻喉科",
        "icon": "👂",
        "color": "#E5B4A0",
        "description": "耳、鼻、喉、口腔相关问题(可上传喉镜/耳道图片)",
        "scenarios": ["咽痛", "耳鸣", "鼻塞", "声音嘶哑", "口腔溃疡"],
    },
    {
        "id": "dental",
        "name": "口腔科",
        "icon": "🦷",
        "color": "#B5D9F0",
        "description": "牙痛、牙龈出血、口腔溃疡、智齿等",
        "scenarios": ["牙痛", "牙龈出血", "智齿", "口腔溃疡", "牙齿矫正"],
    },
    {
        "id": "pediatrics",
        "name": "儿科",
        "icon": "🧸",
        "color": "#FFD89E",
        "description": "0-14 岁儿童常见病、发育、喂养、疫苗咨询",
        "scenarios": ["小儿发热", "咳嗽", "消化不良", "发育评估", "疫苗咨询"],
    },
    {
        "id": "gynecology",
        "name": "妇产科",
        "icon": "🌸",
        "color": "#F2A6B0",
        "description": "女性生殖、月经、孕期、产后等问题",
        "scenarios": ["月经不调", "白带异常", "孕期咨询", "产后恢复", "更年期"],
    },
    {
        "id": "andrology",
        "name": "男科",
        "icon": "🔵",
        "color": "#A0BDE5",
        "description": "男性生殖、泌尿、前列腺、性功能等",
        "scenarios": ["前列腺", "泌尿问题", "性功能", "不育", "男性更年期"],
    },
    {
        "id": "gastroenterology",
        "name": "消化内科",
        "icon": "🥗",
        "color": "#9CC9A0",
        "description": "胃痛、腹泻、便秘、肝胆、反流等",
        "scenarios": ["胃痛", "腹泻", "便秘", "反酸", "肝功能异常"],
    },
    {
        "id": "cardiology",
        "name": "心内科",
        "icon": "❤️",
        "color": "#E89A9A",
        "description": "胸闷、心悸、血压、高血脂、心律不齐等",
        "scenarios": ["胸闷胸痛", "心悸", "高血压", "高血脂", "心律不齐"],
    },
    {
        "id": "respiratory",
        "name": "呼吸内科",
        "icon": "🫁",
        "color": "#A8C9E0",
        "description": "咳嗽、哮喘、肺炎、慢阻肺、咽炎等",
        "scenarios": ["慢性咳嗽", "哮喘", "肺炎", "慢阻肺", "咽炎"],
    },
    {
        "id": "neurology",
        "name": "神经内科",
        "icon": "🧠",
        "color": "#B4A8E0",
        "description": "头痛、失眠、眩晕、麻木、记忆减退等",
        "scenarios": ["头痛", "失眠", "眩晕", "手脚麻木", "记忆力下降"],
    },
    {
        "id": "psychology",
        "name": "精神心理科",
        "icon": "🧘",
        "color": "#C5B5DD",
        "description": "焦虑、抑郁、压力、情绪管理、睡眠问题",
        "scenarios": ["焦虑", "抑郁情绪", "失眠", "压力管理", "情绪低落"],
    },
    {
        "id": "orthopedics",
        "name": "骨科",
        "icon": "🦴",
        "color": "#C9C0A0",
        "description": "骨折、颈肩腰腿痛、运动损伤、关节炎等",
        "scenarios": ["颈椎病", "腰椎间盘突出", "肩周炎", "关节炎", "运动损伤"],
    },
    {
        "id": "tcm",
        "name": "中医科",
        "icon": "🌱",
        "color": "#A0C49D",
        "description": "中医辨证、舌象分析、体质调理、养生",
        "scenarios": ["舌象辨识", "体质调理", "中医辨证", "亚健康", "养生咨询"],
    },
    {
        "id": "emergency_triage",
        "name": "急诊分诊",
        "icon": "🚨",
        "color": "#E07070",
        "description": "急性发作、突发不适 — 评估是否需要立即就医",
        "scenarios": ["突发胸痛", "急性腹痛", "高热惊厥", "外伤出血", "意识改变"],
    },
    {
        "id": "nutrition",
        "name": "营养科",
        "icon": "🥦",
        "color": "#9DD9B5",
        "description": "饮食指导、体重管理、慢性病饮食、营养评估",
        "scenarios": ["体重管理", "糖尿病饮食", "孕期营养", "儿童营养", "慢病饮食"],
    },
]


def get_department(dept_id: str):
    for d in DEPARTMENTS:
        if d["id"] == dept_id:
            return d
    return None
