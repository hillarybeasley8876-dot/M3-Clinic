/* ============================================
   M3 专家门诊 - 前端 SPA v2.0
   路由: #/ | #/triage | #/diagnose/<id> | #/medication | #/history | #/about
   能力: 多轮对话 / 智能导诊 / 暗色模式 / 科室搜索 / 红旗高亮
   ============================================ */

const API = "";  // 同源
const STORAGE_KEY = "m3-history-v1";
const THEME_KEY = "m3-theme";

let state = {
  departments: [],
  aiInfo: null,
  currentDept: null,
  sessionId: null,       // 多轮对话 ID
  messageStream: [],     // 当前问诊的对话流 [{role, content, files, time}]
  isStreaming: false,
  abortController: null,
};

// ============================================
// 工具函数
// ============================================
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function escapeHtml(s) {
  return String(s || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

function fileToMB(file) { return file.size / 1024 / 1024; }

function uuid() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
  });
}

function formatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toTimeString().slice(0, 5);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.toTimeString().slice(0, 5)}`;
}

function shadeColor(hex, percent) {
  let h = (hex || "#5DC9A8").replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  const num = parseInt(h, 16);
  let r = (num >> 16) + (percent / 100) * 255;
  let g = ((num >> 8) & 0x00FF) + (percent / 100) * 255;
  let b = (num & 0x0000FF) + (percent / 100) * 255;
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return "#" + (Math.round(r) << 16 | Math.round(g) << 8 | Math.round(b)).toString(16).padStart(6, "0");
}

// ============================================
// Toast 通知
// ============================================
function toast(msg, opts = {}) {
  const { type = "info", title, duration = 3000 } = opts;
  const container = $("#toastContainer");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = title
    ? `<div class="toast-title">${escapeHtml(title)}</div><div class="toast-msg">${escapeHtml(msg)}</div>`
    : `<div class="toast-msg">${escapeHtml(msg)}</div>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.animation = "toast-in 0.2s reverse";
    setTimeout(() => el.remove(), 200);
  }, duration);
}

// ============================================
// 暗色模式
// ============================================
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || "light";
  setTheme(saved);
  const btn = $("#themeToggle");
  if (btn) {
    btn.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") || "light";
      setTheme(cur === "light" ? "dark" : "light");
    });
  }
}

function setTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  localStorage.setItem(THEME_KEY, t);
}

// ============================================
// Markdown 渲染
// ============================================
function initMarkdown() {
  if (window.marked && window.hljs) {
    marked.setOptions({
      breaks: true,
      gfm: true,
      highlight: (code, lang) => {
        if (lang && hljs.getLanguage(lang)) {
          try { return hljs.highlight(code, { language: lang }).value; }
          catch (e) {}
        }
        try { return hljs.highlightAuto(code).value; }
        catch (e) { return escapeHtml(code); }
      },
    });
    state._renderMd = (md) => marked.parse(md || "");
  } else {
    // 降级: 极简 markdown
    state._renderMd = renderMarkdownFallback;
  }
}

function renderMarkdownFallback(md) {
  if (!md) return "";
  let html = escapeHtml(md);
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (m, lang, code) =>
    `<pre><code>${code.trim()}</code></pre>`);
  html = html.replace(/`([^`\n]+)`/g, "<code>$1</code>");
  html = html.replace(/^#### (.*$)/gim, "<h4>$1</h4>");
  html = html.replace(/^### (.*$)/gim, "<h3>$1</h3>");
  html = html.replace(/^## (.*$)/gim, "<h2>$1</h2>");
  html = html.replace(/^# (.*$)/gim, "<h1>$1</h1>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, "<em>$1</em>");
  html = html.replace(/^> (.*$)/gim, "<blockquote>$1</blockquote>");
  html = html.replace(/(^[-*] .+(\n[-*] .+)*)/gim, (block) => {
    const items = block.split("\n").map(l => l.replace(/^[-*] /, "").trim());
    return "<ul>" + items.map(i => `<li>${i}</li>`).join("") + "</ul>";
  });
  html = html.replace(/(^\d+\. .+(\n\d+\. .+)*)/gim, (block) => {
    const items = block.split("\n").map(l => l.replace(/^\d+\. /, "").trim());
    return "<ol>" + items.map(i => `<li>${i}</li>`).join("") + "</ol>";
  });
  html = html.replace(/^---+$/gim, "<hr/>");
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  html = html.split(/\n\n+/).map(p => {
    p = p.trim();
    if (!p) return "";
    if (/^<(h\d|ul|ol|pre|table|blockquote|hr)/.test(p)) return p;
    return `<p>${p.replace(/\n/g, "<br/>")}</p>`;
  }).join("\n");
  return html;
}

// 红旗高亮: 检测"红旗警告"、"⚠"、"急症"、"立即就医"、"120"等关键词
function highlightRedFlags(containerEl) {
  if (!containerEl) return;
  const patterns = [
    /[\s\S]*?(红旗警告|红旗[\s\S]{0,4}警告|⚠️[\s\S]{0,30}立即|拨\s*120|立即就医|紧急就医|急诊)[\s\S]{0,200}/g,
  ];
  // 简单做法:把"红旗警告"标题加红框
  containerEl.querySelectorAll("h2, h3, h4, blockquote, p, li").forEach(node => {
    const t = node.textContent || "";
    if (/红旗|⚠|急症|拨\s*120|立即就医|立即拨打|立即去医院|危及生命|呼吸困难|意识不清|大出血/.test(t)) {
      if (!node.closest(".red-flag-notice")) {
        // 仅包一层,原内容放里面
        const wrap = document.createElement("div");
        wrap.className = "red-flag-notice";
        wrap.innerHTML = `<span class="red-flag-notice-icon">🚨</span><div>${node.innerHTML}</div>`;
        node.replaceWith(wrap);
      }
    }
  });
}

function renderMd(md) {
  const html = state._renderMd(md || "");
  return `<div class="md">${html}</div>`;
}

// ============================================
// [ASK] / [COMPLETE] 客户端解析
// ============================================
const ASK_RE = /\[ASK\]([\s\S]*?)\[\/ASK\]/g;
const COMPLETE_RE = /\[COMPLETE\]/g;

function parseAsksClient(text) {
  const out = [];
  let m;
  ASK_RE.lastIndex = 0;
  while ((m = ASK_RE.exec(text)) !== null) {
    const body = m[1].trim();
    if (body.includes("||")) {
      const [q, opts] = body.split("||", 1)[0]
        ? body.split("||", 2)
        : [body, ""];
      const options = (opts || "").split("|").map(s => s.trim()).filter(Boolean);
      out.push({ question: q.trim(), options });
    } else {
      out.push({ question: body, options: [] });
    }
  }
  return out;
}

function stripAskMarkersClient(text) {
  return text
    .replace(ASK_RE, "")
    .replace(COMPLETE_RE, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isCompleteClient(text) {
  return COMPLETE_RE.test(text);
}

// 内部推理块(M3 等模型会自带 chain-of-thought,前端不应展示)
const THINK_RE = /<think>[\s\S]*?<\/think>/gi;
function stripThinkClient(text) {
  return (text || "").replace(THINK_RE, "").replace(/\n{3,}/g, "\n\n").trim();
}

// 每个 AI 消息的追问列表(按 bubble DOM 元素索引)
const _asksByBubble = new WeakMap();

// AI 回复翻译按钮 + 后端/或前端翻译路由 (2e)
function translateAiMessage(msg, originalText) {
  const bubble = msg.querySelector(".message-bubble");
  if (!bubble) return;
  // 已有翻译版?切换显示
  const existing = msg.querySelector(".translated-block");
  if (existing) {
    const visible = existing.style.display !== "none";
    existing.style.display = visible ? "none" : "";
    return;
  }

  const targetLang = i18n.getLang() === "zh-CN" ? "en-US" : "zh-CN";
  const langLabel = targetLang === "zh-CN" ? "中文" : "English";

  // 加 loading 占位
  const block = document.createElement("div");
  block.className = "translated-block";
  block.innerHTML = `<div class="translated-label">🌐 ${langLabel}</div><div class="translated-content"><span class="thinking-dots"><span></span><span></span><span></span></span></div>`;
  bubble.parentElement.insertBefore(block, msg.querySelector(".message-actions"));

  fetch("/api/translate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: originalText, target_lang: targetLang }),
  })
    .then(r => r.ok ? r.json() : Promise.reject(r))
    .then(data => {
      const content = block.querySelector(".translated-content");
      content.innerHTML = renderMd(data.translated);
      highlightRedFlags(content);
      if (window.hljs) content.querySelectorAll("pre code").forEach(b => { try { hljs.highlightElement(b); } catch (e) {} });
    })
    .catch(async e => {
      let msgText = "翻译失败";
      try { const j = await e.json(); msgText = j.detail || msgText; } catch {}
      block.querySelector(".translated-content").innerHTML =
        `<div style="color:var(--emergency)">❌ ${escapeHtml(msgText)}</div>`;
    });
}

function renderAskChips(bubbleEl) {
  const msg = bubbleEl.closest(".message");
  if (!msg) return;
  let panel = msg.querySelector(".ask-panel");
  const asks = _asksByBubble.get(bubbleEl) || [];
  if (!asks.length) {
    if (panel) panel.remove();
    return;
  }
  if (!panel) {
    panel = document.createElement("div");
    panel.className = "ask-panel";
    msg.querySelector(".message-body").appendChild(panel);
  }
  panel.innerHTML = asks.map((ask, i) => `
    <div class="ask-item" data-i="${i}">
      <div class="ask-q">💬 ${escapeHtml(ask.question)}</div>
      ${ask.options && ask.options.length
        ? `<div class="ask-options">${ask.options.map(opt =>
            `<button class="ask-chip" data-opt="${escapeHtml(opt)}">${escapeHtml(opt)}</button>`
          ).join("")}</div>`
        : `<div class="ask-free">👉 请在下方输入框回复,或上传图片/视频</div>`}
    </div>
  `).join("");

  // 绑定 chip 点击 — 填入追问栏并发送
  panel.querySelectorAll(".ask-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      const opt = chip.dataset.opt;
      chip.closest(".ask-item").classList.add("answered");
      // 自动填到 followup input 并发送
      if ($("#followupInput")) {
        $("#followupInput").value = opt;
        submitFollowup();
      } else {
        toast("当前没有追问栏,请先完成首次问诊", { type: "warn" });
      }
    });
  });
}

// ============================================
// 历史记录 (localStorage)
// ============================================
function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
  } catch { return []; }
}
function saveHistory(list) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 50)));
}
function addHistory(record) {
  const list = loadHistory();
  list.unshift(record);
  saveHistory(list);
}
function deleteHistory(id) {
  saveHistory(loadHistory().filter(h => h.id !== id));
}

// ============================================
// 启动
// ============================================
async function init() {
  initTheme();
  initMarkdown();
  initGlobalPasteAndDrop();
  initLangSwitcher();

  // 健康检查
  try {
    const r = await fetch("/api/health");
    const data = await r.json();
    state.aiInfo = data.ai;
    updateStatus(data.ai);
  } catch {
    updateStatusError();
  }

  // 加载科室
  try {
    const r = await fetch("/api/departments");
    const data = await r.json();
    state.departments = data.departments;
  } catch (e) {
    console.error("加载科室失败", e);
  }

  // 路由
  window.addEventListener("hashchange", handleRoute);
  handleRoute();
}

// ============================================
// 全局粘贴 + 全局拖入(任何页面都能用,不限于诊断页)
//  粘贴: 截图 / 复制图片 / 复制视频
//  拖入: 任意位置拖文件,自动跳到诊断页(或当前诊断页直接入队)
// ============================================
function initGlobalPasteAndDrop() {
  // 粘贴 — 只在当前页能接收媒体时拦截
  document.addEventListener("paste", (e) => {
    // 不要在 input/textarea 里触发(用户的复制粘贴文字流程)
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) {
      // 除非用户真的在粘贴图片(剪贴板里有文件)
      const hasFile = Array.from(e.clipboardData?.items || []).some(it => it.kind === "file");
      if (!hasFile) return;
    }
    const files = extractMediaFromClipboard(e.clipboardData);
    if (files && files.length) {
      e.preventDefault();
      handleIncomingFiles(files, { source: "paste" });
    }
  });

  // 拖入 — 全局拦截,防止浏览器直接打开图
  let dragCounter = 0;
  document.addEventListener("dragenter", (e) => {
    if (!hasFilesInDataTransfer(e.dataTransfer)) return;
    e.preventDefault();
    dragCounter++;
    showDropOverlay(true);
  });
  document.addEventListener("dragover", (e) => {
    if (!hasFilesInDataTransfer(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  document.addEventListener("dragleave", (e) => {
    if (!hasFilesInDataTransfer(e.dataTransfer)) return;
    dragCounter--;
    if (dragCounter <= 0) {
      dragCounter = 0;
      showDropOverlay(false);
    }
  });
  document.addEventListener("drop", (e) => {
    if (!hasFilesInDataTransfer(e.dataTransfer)) return;
    e.preventDefault();
    dragCounter = 0;
    showDropOverlay(false);
    const files = Array.from(e.dataTransfer.files || []);
    handleIncomingFiles(files, { source: "drop" });
  });
}

function hasFilesInDataTransfer(dt) {
  if (!dt) return false;
  // types 包含 "Files" 表示正在拖文件
  return Array.from(dt.types || []).includes("Files");
}

function extractMediaFromClipboard(clipboardData) {
  if (!clipboardData) return [];
  const files = [];
  for (const item of clipboardData.items || []) {
    if (item.kind !== "file") continue;
    const f = item.getAsFile();
    if (!f) continue;
    if (f.type.startsWith("image/") || f.type.startsWith("video/")) {
      // 复制来的图常没文件名,补一个
      if (!f.name) {
        const ext = (f.type.split("/")[1] || "bin").split(";")[0];
        f.name = `pasted-${Date.now()}.${ext}`;
      }
      files.push(f);
    }
  }
  return files;
}

// 拖入/粘贴的统一入口:跳到诊断页(若还没进)再入队
function handleIncomingFiles(files, { source }) {
  if (!files || !files.length) return;
  if (!state.currentDept) {
    const dept = state.departments.find(d => d.id === "general_internal") || state.departments[0];
    if (!dept) {
      toast(i18n.getLang() === "en-US" ? "Departments still loading, retry shortly" : "科室还没加载完,稍后再试", { type: "warn" });
      return;
    }
    toast(t("home.welcome.hint", {dept: dept.name}), { type: "info", duration: 3000 });
    location.hash = `#/diagnose/${dept.id}`;
  }
  Promise.resolve().then(() => addFiles(files));
  const key = source === "paste" ? "home.drop.pasted" : "home.drop.dropped";
  toast(t(key, {n: files.length}), { type: "success", duration: 1800 });
}

function showDropOverlay(show) {
  let el = document.getElementById("globalDropOverlay");
  if (show) {
    if (!el) {
      el = document.createElement("div");
      el.id = "globalDropOverlay";
      el.className = "global-drop-overlay";
      el.innerHTML = `
        <div class="global-drop-card">
          <div class="global-drop-icon">📥</div>
          <div class="global-drop-title" data-i18n="diag.drop.overlay.title">松开鼠标,文件会被加入当前问诊</div>
          <div class="global-drop-hint" data-i18n="diag.drop.overlay.hint">支持图片 / 视频 · 视频超 30s 自动截断</div>
        </div>`;
      document.body.appendChild(el);
      if (window.i18n) i18n.applyDomTranslations();
    }
    el.classList.add("show");
  } else if (el) {
    el.classList.remove("show");
  }
}

// 语言切换器
function initLangSwitcher() {
  // 标记 active
  const updateActive = () => {
    document.querySelectorAll(".lang-btn").forEach(b => {
      b.classList.toggle("active", b.dataset.lang === i18n.getLang());
    });
  };
  updateActive();
  document.querySelectorAll(".lang-btn").forEach(b => {
    b.addEventListener("click", () => {
      i18n.setLang(b.dataset.lang);
      updateActive();
      // 重新渲染当前页(动态文案都依赖 renderXxx 重新走)
      handleRoute();
    });
  });
  // 也响应 i18n 自己的事件(防止别处切语言没刷页面)
  window.addEventListener("m3:lang-changed", () => {
    updateActive();
    handleRoute();
  });
}

function updateStatus(ai) {
  const pill = $("#aiStatus");
  if (!ai || !ai.key_configured) {
    pill.className = "status-pill error";
    pill.querySelector(".text").textContent = t("common.status.no_key");
    return;
  }
  pill.className = "status-pill online" + (ai.vision ? " vision" : "");
  pill.querySelector(".text").textContent = `${ai.provider} · ${ai.model}`;
}

function updateStatusError() {
  const pill = $("#aiStatus");
  pill.className = "status-pill error";
  pill.querySelector(".text").textContent = t("common.status.offline");
}

// ============================================
// 路由
// ============================================
function handleRoute() {
  const hash = location.hash || "#/";
  const parts = hash.replace(/^#\/?/, "").split("/");
  const main = parts[0] || "";
  const arg = parts[1] || "";

  $$(".nav a").forEach(a => a.classList.remove("active"));
  if (main === "" || main === "home" || main === "diagnose") {
    document.querySelector('[data-nav="home"]')?.classList.add("active");
  } else {
    document.querySelector(`[data-nav="${main}"]`)?.classList.add("active");
  }

  if (main === "" || main === "home") renderHome();
  else if (main === "triage") renderTriage();
  else if (main === "diagnose" && arg) renderDiagnose(arg);
  else if (main === "medication") renderMedication();
  else if (main === "history") renderHistory();
  else if (main === "about") renderAbout();
  else renderHome();
}

// ============================================
// 首页 - 智能导诊 + 快捷症状 + 科室搜索
// ============================================
const QUICK_SYMPTOMS = [
  { label_key: "home.quick.fever", dept: "general_internal", text: "发烧" },
  { label_key: "home.quick.cough", dept: "respiratory", text: "咳嗽" },
  { label_key: "home.quick.headache", dept: "neurology", text: "头痛" },
  { label_key: "home.quick.chest", dept: "cardiology", text: "胸闷心悸" },
  { label_key: "home.quick.skin", dept: "dermatology", text: "皮肤瘙痒皮疹" },
  { label_key: "home.quick.stomach", dept: "gastroenterology", text: "胃痛反酸" },
  { label_key: "home.quick.baby", dept: "pediatrics", text: "宝宝发烧" },
  { label_key: "home.quick.tooth", dept: "dental", text: "牙痛" },
];

function renderHome() {
  state.currentDept = null;
  state.sessionId = null;
  state.messageStream = [];

  const app = $("#app");
  app.innerHTML = `
    <div class="container">
      <div class="hero">
        <h1 data-i18n="home.title">选择科室 · 开始问诊</h1>
        <p data-i18n="home.subtitle">18 个常见科室 · 图片/视频多模态 · AI 推理 + 联网搜索 · 多轮对话</p>
        <div class="hero-tags">
          <span class="hero-tag" data-i18n="home.tag.depts">🩺 18 科室</span>
          <span class="hero-tag" data-i18n="home.tag.vision">📷 多模态</span>
          <span class="hero-tag" data-i18n="home.tag.chat">💬 多轮对话</span>
          <span class="hero-tag" data-i18n="home.tag.search">🔍 联网搜索</span>
          <span class="hero-tag" data-i18n="home.tag.triage">🧠 智能导诊</span>
          <span class="hero-tag" data-i18n="home.tag.drug">💊 药物科普</span>
          <span class="hero-tag" data-i18n="home.tag.privacy">🛡 隐私保护</span>
        </div>
      </div>

      <div class="alert-bar">
        <span class="alert-icon">⚠️</span>
        <div>
          <strong data-i18n="home.alert.title">紧急情况请直接拨打 120</strong> · <span data-i18n="home.alert.body">本服务是 AI 辅助,不能替代医生面诊。急性胸痛、严重外伤、呼吸困难、意识改变等,请立即就医。</span>
        </div>
      </div>

      <!-- 智能导诊 -->
      <div class="triage-box">
        <div class="triage-box-title" data-i18n="home.triage.title">🧠 智能导诊</div>
        <div class="triage-box-hint" data-i18n="home.triage.hint">不知道挂哪科?用一句话描述症状,AI 帮你推荐</div>
        <div class="triage-input-row">
          <input type="text" class="triage-input" id="triageInput" data-i18n-placeholder="home.triage.placeholder" placeholder="如:宝宝发烧 38.5℃ 两天了还咳嗽..." />
          <button class="triage-submit" id="triageSubmit" data-i18n="home.triage.submit">智能分析</button>
        </div>
        <div class="quick-symptoms">
          ${QUICK_SYMPTOMS.map(s => `<div class="quick-symptom" data-text="${escapeHtml(s.text)}" data-dept="${s.dept}" data-i18n="${s.label_key}">${t(s.label_key)}</div>`).join("")}
        </div>
        <div id="triageResult"></div>
      </div>

      <!-- 科室搜索 -->
      <div class="search-box">
        <span class="search-icon">🔍</span>
        <input type="text" class="search-input" id="deptSearch" data-i18n-placeholder="home.search.placeholder" placeholder="搜索科室 (如 心脏 / 皮肤 / 儿童)" />
        <button class="search-clear" id="searchClear">×</button>
      </div>

      <div class="section-title">
        <span data-i18n="home.dept.title">科室导航</span>
        <span class="count" id="deptCount">${state.departments.length} <span data-i18n="home.dept.unit">个</span></span>
      </div>

      <div class="dept-grid" id="deptGrid">
        ${state.departments.map(d => `
          <div class="dept-card" data-dept="${d.id}" data-search="${(d.name + d.description + d.scenarios.join(" ")).toLowerCase()}" style="--dept-color: ${d.color}">
            <span class="dept-icon">${d.icon}</span>
            <div class="dept-name">${d.name}</div>
            <div class="dept-desc">${d.description}</div>
            <div class="dept-scenarios">
              ${d.scenarios.slice(0, 3).map(s => `<span class="dept-scenario">${s}</span>`).join("")}
            </div>
          </div>
        `).join("")}
      </div>
    </div>
  `;

  // 事件绑定
  $("#triageSubmit").addEventListener("click", runTriage);
  $("#triageInput").addEventListener("keydown", e => {
    if (e.key === "Enter") runTriage();
  });
  $$(".quick-symptom").forEach(q => {
    q.addEventListener("click", () => {
      $("#triageInput").value = q.dataset.text;
      runTriage();
    });
  });
  $("#deptSearch").addEventListener("input", filterDepartments);
  $("#searchClear").addEventListener("click", () => {
    $("#deptSearch").value = "";
    filterDepartments();
    $("#deptSearch").focus();
  });
  $$("#deptGrid .dept-card").forEach(card => {
    card.addEventListener("click", () => {
      location.hash = `#/diagnose/${card.dataset.dept}`;
    });
  });
}

function filterDepartments() {
  const q = ($("#deptSearch").value || "").toLowerCase().trim();
  const clear = $("#searchClear");
  clear.classList.toggle("show", !!q);
  const cards = $$("#deptGrid .dept-card");
  let shown = 0;
  cards.forEach(card => {
    const match = !q || (card.dataset.search || "").includes(q);
    card.style.display = match ? "" : "none";
    if (match) shown++;
  });
  $("#deptCount").textContent = `${shown} 个`;
  if (shown === 0) {
    if (!$("#deptGrid .dept-empty").length) {
      $("#deptGrid").insertAdjacentHTML("beforeend", `<div class="dept-empty">没找到相关科室,试试智能导诊?</div>`);
    }
  } else {
    $("#deptGrid .dept-empty")?.remove();
  }
}

async function runTriage() {
  const text = ($("#triageInput").value || "").trim();
  if (!text) {
    toast(t("diag.toast.no_text"), { type: "warn" });
    return;
  }
  const submit = $("#triageSubmit");
  submit.disabled = true;
  submit.textContent = t("common.thinking") || "...";

  const resultEl = $("#triageResult");
  resultEl.innerHTML = `<div class="triage-result"><div class="thinking-dots"><span></span><span></span><span></span></div> ${t("home.triage.analyzing")}</div>`;

  try {
    const fd = new FormData();
    fd.append("user_text", text);
    const resp = await fetch("/api/triage", { method: "POST", body: fd });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: resp.statusText }));
      throw new Error(err.detail || "请求失败");
    }
    const data = await resp.json();
    renderTriageResult(data);
  } catch (e) {
    resultEl.innerHTML = `<div class="triage-result" style="border-color: var(--emergency)">❌ ${escapeHtml(e.message)}</div>`;
    toast(e.message, { type: "error" });
  } finally {
    submit.disabled = false;
    submit.textContent = t("home.triage.submit");
  }
}

function renderTriageResult(data) {
  const resultEl = $("#triageResult");
  const urgencyClass = data.urgency === "紧急" || data.urgency === "Urgent" ? "urgent"
    : data.urgency === "较急" || data.urgency === "Semi-urgent" ? "semi" : "normal";
  const urgencyIcon = urgencyClass === "urgent" ? "🚨" : urgencyClass === "semi" ? "⚠️" : "✅";
  const urgencyKey = urgencyClass === "urgent" ? "triage.urgency.urgent"
    : urgencyClass === "semi" ? "triage.urgency.semi" : "triage.urgency.normal";

  resultEl.innerHTML = `
    <div class="triage-result">
      <div class="triage-urgency ${urgencyClass}">${urgencyIcon} ${t(urgencyKey).replace(/^[✅⚠️🚨]\s*/, "")}</div>
      ${data.advice ? `<div class="triage-advice">💡 ${escapeHtml(data.advice)}</div>` : ""}
      <div class="triage-recommend-title" data-i18n="triage.recommend">推荐科室:</div>
      <div class="triage-rec-list">
        ${data.recommendations.map(r => `
          <div class="triage-rec" data-dept="${r.department_id}" style="--dept-color: ${r.color || "#5DC9A8"}">
            <span class="triage-rec-icon">${r.icon || "🩺"}</span>
            <div class="triage-rec-info">
              <div class="triage-rec-name">${escapeHtml(r.department_name)}</div>
              <div class="triage-rec-reason">${escapeHtml(r.reason || "")}</div>
            </div>
            <div class="triage-rec-conf">${(r.confidence * 100).toFixed(0)}%</div>
          </div>
        `).join("")}
      </div>
      ${data.reasoning ? `<div style="margin-top:14px;font-size:12px;color:var(--text-3);line-height:1.6">${t("triage.reasoning", {text: escapeHtml(data.reasoning)})}</div>` : ""}
    </div>
  `;

  resultEl.querySelectorAll(".triage-rec").forEach(el => {
    el.addEventListener("click", () => {
      location.hash = `#/diagnose/${el.dataset.dept}`;
    });
  });

  if (data.emergency_call) {
    toast(t("triage.emergency_toast"), { type: "error", duration: 6000 });
  }
}

// ============================================
// 智能导诊页 (独立路由)
// ============================================
function renderTriage() {
  const app = $("#app");
  app.innerHTML = `
    <div class="container">
      <div class="hero" style="padding:30px 20px 20px">
        <h1 data-i18n="triage.title">🧠 智能导诊</h1>
        <p data-i18n="triage.subtitle">描述你的症状,AI 帮你判断:挂哪个科 + 紧急程度 + 是否需要立即就医</p>
      </div>

      <div class="triage-box" style="max-width:720px">
        <div class="triage-input-row">
          <input type="text" class="triage-input" id="triageInput2" data-i18n-placeholder="triage.placeholder" placeholder="如:咳嗽 3 天有黄痰,38℃ 反复发烧..." />
          <button class="triage-submit" id="triageSubmit2" data-i18n="triage.submit">分析</button>
        </div>
        <div class="quick-symptoms">
          ${QUICK_SYMPTOMS.map(s => `<div class="quick-symptom" data-text="${escapeHtml(s.text)}" data-i18n="${s.label_key}">${t(s.label_key)}</div>`).join("")}
        </div>
      </div>

      <div id="triageResult2"></div>
    </div>
  `;

  $("#triageSubmit2").addEventListener("click", () => runTriageOnPage("triageInput2", "triageResult2"));
  $("#triageInput2").addEventListener("keydown", e => {
    if (e.key === "Enter") runTriageOnPage("triageInput2", "triageResult2");
  });
  $$(".quick-symptom").forEach(q => {
    q.addEventListener("click", () => {
      $("#triageInput2").value = q.dataset.text;
      runTriageOnPage("triageInput2", "triageResult2");
    });
  });
}

async function runTriageOnPage(inputId, resultId) {
  const text = ($(`#${inputId}`).value || "").trim();
  if (!text) { toast(t("diag.toast.no_text"), { type: "warn" }); return; }
  const resultEl = $(`#${resultId}`);
  resultEl.innerHTML = `<div class="triage-result"><div class="thinking-dots"><span></span><span></span><span></span></div> ${t("home.triage.analyzing")}</div>`;
  resultEl.scrollIntoView({ behavior: "smooth", block: "center" });

  try {
    const fd = new FormData();
    fd.append("user_text", text);
    const resp = await fetch("/api/triage", { method: "POST", body: fd });
    if (!resp.ok) throw new Error((await resp.json()).detail || "请求失败");
    const data = await resp.json();
    // 复用渲染(临时换 resultId)
    const originalId = "triageResult";
    const orig = $("#" + originalId);
    const tmp = document.createElement("div");
    tmp.id = originalId;
    document.body.appendChild(tmp);
    renderTriageResult(data);
    const resultHtml = $("#" + originalId).outerHTML;
    tmp.remove();
    resultEl.outerHTML = resultHtml;
    // 重新绑定点击(因为 outerHTML 后原 listeners 没了)
    document.querySelectorAll(`#${resultId} .triage-rec`).forEach(el => {
      el.addEventListener("click", () => {
        location.hash = `#/diagnose/${el.dataset.dept}`;
      });
    });
    if (data.emergency_call) {
      toast(t("triage.emergency_toast"), { type: "error", duration: 6000 });
    }
  } catch (e) {
    resultEl.innerHTML = `<div class="triage-result" style="border-color: var(--emergency)">❌ ${escapeHtml(e.message)}</div>`;
    toast(e.message, { type: "error" });
  }
}

// ============================================
// 诊断页 - 多轮对话
// ============================================
function renderDiagnose(deptId) {
  const dept = state.departments.find(d => d.id === deptId);
  if (!dept) {
    location.hash = "#/";
    return;
  }
  state.currentDept = dept;
  state.sessionId = null;
  state.messageStream = [];

  const app = $("#app");
  app.innerHTML = `
    <div class="container">
      <div class="diagnose-header" style="--dept-color: ${dept.color}; --dept-color-dark: ${shadeColor(dept.color, -15)}">
        <div class="diagnose-header-icon">${dept.icon}</div>
        <div class="diagnose-header-info">
          <h2>${dept.name}</h2>
          <p>${dept.description}</p>
        </div>
        <button class="back-btn" id="backBtn" data-i18n="diag.back">← 返回</button>
      </div>

      <div class="diagnose-page">
        <!-- 表单(只在没有对话时显示) -->
        <div class="form-card" id="formCard">
          <div class="form-section">
            <div class="form-section-title">
              <span data-i18n="diag.scenarios">常见症状 (可多选)</span>
              <span class="badge opt" data-i18n="common.optional">选填</span>
            </div>
            <div class="symptom-chips" id="symptomChips">
              ${dept.scenarios.map(s => `<div class="symptom-chip" data-symptom="${escapeHtml(s)}">${escapeHtml(s)}</div>`).join("")}
            </div>
          </div>

          <div class="form-section">
            <div class="form-section-title">
              <span data-i18n="diag.text.label">症状描述</span>
              <span class="badge req" data-i18n="common.required">必填</span>
            </div>
            <div class="form-field">
              <textarea id="userText" data-i18n-placeholder="diag.text.placeholder" placeholder="详细描述:什么时候开始?具体感受?持续多久?伴随症状?用药情况?&#10;示例:3天前开始咳嗽,白天轻晚上重,有黄痰,体温 37.8℃,吃了川贝枇杷膏没明显好转..."></textarea>
            </div>
          </div>

          <div class="form-section">
            <div class="form-section-title">
              <span data-i18n="diag.media.label">图片/视频</span>
              <span class="badge opt" data-i18n="common.optional">选填</span>
            </div>
            <div class="upload-zone" id="uploadZone">
              <div class="upload-zone-icon">📎</div>
              <div class="upload-zone-text" data-i18n="diag.media.upload_zone">点击 / 拖入 / 粘贴 上传图片或视频</div>
              <div class="upload-zone-hint" data-i18n="diag.media.hint">JPG / PNG / HEIC / WEBP / MP4 / MOV · 单文件 ≤ 50MB · 最多 5 个 · 视频超 30s 自动截断 · 视频音轨会自动转写</div>
              <input type="file" id="fileInput" multiple accept="image/*,video/*" />
            </div>
            <div class="privacy-promise">
              <span class="privacy-icon">🛡</span>
              <div data-i18n="diag.privacy">涉及隐私部位请放心上传。我们不识别、不审核、不存储图片内容 — 男科 / 妇产科 / 皮肤科的隐私部位图片和普通胸片、X 光一样处理,AI 仅基于医学维度分析,分析完成后立即删除。</div>
            </div>
            <div class="preview-list" id="previewList"></div>
          </div>

          <div class="form-section">
            <div class="form-section-title">
              <span data-i18n="diag.basic.label">患者基本信息</span>
              <span class="badge opt" data-i18n="diag.basic.hint">选填 · 越完整,建议越准</span>
            </div>
            <div class="form-grid">
              <div class="form-field">
                <label data-i18n="diag.age">年龄</label>
                <input type="text" id="age" data-i18n-placeholder="diag.age.placeholder" placeholder="如 32 / 5岁" />
              </div>
              <div class="form-field">
                <label data-i18n="diag.gender">性别</label>
                <select id="gender">
                  <option value="" data-i18n="diag.gender.unspecified">不填</option>
                  <option value="男" data-i18n="diag.gender.male">男</option>
                  <option value="女" data-i18n="diag.gender.female">女</option>
                </select>
              </div>
              <div class="form-field">
                <label data-i18n="diag.chronic">已知慢病 / 特殊情况</label>
                <input type="text" id="chronic" data-i18n-placeholder="diag.chronic.placeholder" placeholder="如 高血压 / 怀孕中 / 糖尿病" />
              </div>
              <div class="form-field">
                <label data-i18n="diag.allergy">药物过敏</label>
                <input type="text" id="allergy" data-i18n-placeholder="diag.allergy.placeholder" placeholder="如 青霉素 / 磺胺" />
              </div>
            </div>
          </div>

          <div class="submit-row">
            <button class="btn-primary" id="submitBtn">
              <span data-i18n="diag.submit">✨ 开始 AI 问诊</span>
            </button>
            <button class="btn-secondary" id="clearBtn" data-i18n="diag.clear">清空</button>
            <span class="status-text" id="submitHint" style="margin-left:auto;color:var(--text-3);font-size:12px"></span>
          </div>
        </div>

        <!-- 消息流 -->
        <div id="messageStream" class="message-stream"></div>
      </div>
    </div>
  `;
  // 应用 i18n 到刚插入的 DOM
  if (window.i18n) i18n.applyDomTranslations();

  // 绑定
  $("#backBtn").addEventListener("click", () => location.hash = "#/");
  $("#clearBtn").addEventListener("click", clearDiagnoseForm);
  $("#submitBtn").addEventListener("click", submitDiagnose);
  $("#userText").addEventListener("input", e => autoResize(e.target));
  $("#userText").addEventListener("keydown", e => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submitDiagnose();
    }
  });

  // 症状 chip - 点击追加到 textarea
  $$("#symptomChips .symptom-chip").forEach(c => {
    c.addEventListener("click", () => {
      c.classList.toggle("active");
      const selected = $$("#symptomChips .symptom-chip.active").map(x => x.dataset.symptom);
      const ta = $("#userText");
      const base = ta.value.replace(/\n*【勾选症状】[^\n]*(\n【勾选症状】[^\n]*)*/g, "").trim();
      ta.value = base + (selected.length ? "\n【勾选症状】" + selected.join("、") : "");
      autoResize(ta);
    });
  });

  // 上传
  const uploadZone = $("#uploadZone");
  const fileInput = $("#fileInput");
  uploadZone.addEventListener("click", () => fileInput.click());
  uploadZone.addEventListener("dragover", e => { e.preventDefault(); uploadZone.classList.add("dragover"); });
  uploadZone.addEventListener("dragleave", () => uploadZone.classList.remove("dragover"));
  uploadZone.addEventListener("drop", e => {
    e.preventDefault();
    uploadZone.classList.remove("dragover");
    addFiles(e.dataTransfer.files);
  });
  fileInput.addEventListener("change", e => {
    addFiles(e.target.files);
    fileInput.value = "";
  });

  if (state.aiInfo && !state.aiInfo.vision) {
    $("#submitHint").textContent = `⚠️ 当前模型 ${state.aiInfo.model} 不支持多模态,仅能处理文字`;
  }
}

function autoResize(el) {
  el.style.height = "auto";
  el.style.height = Math.min(el.scrollHeight, 200) + "px";
}

function clearDiagnoseForm() {
  $("#userText").value = "";
  $("#age").value = "";
  $("#gender").value = "";
  $("#chronic").value = "";
  $("#allergy").value = "";
  $$("#symptomChips .symptom-chip").forEach(c => c.classList.remove("active"));
  state._currentFiles = [];
  renderPreviews();
  state.messageStream = [];
  state.sessionId = null;
  $("#messageStream").innerHTML = "";
  $("#formCard").style.display = "";
}

function addFiles(fileList) {
  state._currentFiles = state._currentFiles || [];
  const max = 5, maxSize = 50;
  for (const file of fileList) {
    if (state._currentFiles.length >= max) { toast(t("diag.toast.max_files", {n: max}), { type: "warn" }); break; }
    if (fileToMB(file) > maxSize) { toast(t("diag.toast.over_size", {name: file.name, max: maxSize}), { type: "warn" }); continue; }
    const isImage = file.type.startsWith("image/");
    const isVideo = file.type.startsWith("video/");
    if (!isImage && !isVideo) { toast(t("diag.toast.wrong_type", {name: file.name}), { type: "warn" }); continue; }
    const entry = {
      file, type: isImage ? "image" : "video",
      url: URL.createObjectURL(file), name: file.name,
    };
    state._currentFiles.push(entry);
    // 视频异步读 duration 用于前端展示
    if (isVideo) {
      _probeVideoDuration(file).then(d => {
        if (d != null) {
          entry._duration = d;
          renderPreviews();
          if (d > 30) {
            toast(t("diag.toast.video_truncate", {n: d.toFixed(1)}), { type: "info", duration: 4000 });
          }
        }
      });
    }
  }
  renderPreviews();
}

function renderPreviews() {
  const list = $("#previewList");
  if (!list) return;
  const files = state._currentFiles || [];
  if (!files.length) { list.innerHTML = ""; return; }
  list.innerHTML = files.map((f, i) => `
    <div class="preview-item ${f.type}">
      ${f.type === "image"
        ? `<img src="${f.url}" alt=""/><div class="preview-meta">${(f.file.size/1024/1024).toFixed(1)}MB</div>`
        : `<video src="${f.url}" muted></video><div class="preview-meta">${f._duration ? f._duration.toFixed(1)+'s · ' : ''}${(f.file.size/1024/1024).toFixed(1)}MB</div>`}
      <button class="remove" data-i="${i}">×</button>
    </div>
  `).join("");
  list.querySelectorAll(".remove").forEach(b => {
    b.addEventListener("click", e => {
      const i = parseInt(e.target.dataset.i);
      URL.revokeObjectURL(state._currentFiles[i].url);
      state._currentFiles.splice(i, 1);
      renderPreviews();
    });
  });
}

// 视频上传后,前端读 duration 用于显示
async function _probeVideoDuration(file) {
  return new Promise(resolve => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.src = URL.createObjectURL(file);
    v.onloadedmetadata = () => {
      const d = isFinite(v.duration) ? v.duration : null;
      URL.revokeObjectURL(v.src);
      resolve(d);
    };
    v.onerror = () => resolve(null);
  });
}

// ============================================
// 提交流程
// ============================================
async function submitDiagnose() {
  if (state.isStreaming) return;

  const text = ($("#userText").value || "").trim();
  const files = state._currentFiles || [];

  if (!text && files.length === 0) {
    toast(t("diag.toast.no_input"), { type: "warn" });
    return;
  }
  if (files.length && state.aiInfo && !state.aiInfo.vision) {
    toast(t("diag.toast.no_vision"), { type: "error" });
    return;
  }
  if (!state.aiInfo || !state.aiInfo.key_configured) {
    toast(t("diag.toast.no_key"), { type: "error" });
    return;
  }

  // 收起表单
  $("#formCard").style.display = "none";

  // 构造 user message
  const age = $("#age").value.trim();
  const gender = $("#gender").value;
  const chronic = $("#chronic").value.trim();
  const allergy = $("#allergy").value.trim();

  // 显示用户消息
  const userMsg = {
    role: "user",
    content: text,
    files: files.map(f => ({ type: f.type, url: f.url, name: f.name })),
    time: Date.now(),
  };
  appendUserMessage(userMsg);

  // AI 思考中占位
  const aiPlaceholder = appendAiPlaceholder();

  // 构建请求
  const formData = new FormData();
  formData.append("department_id", state.currentDept.id);
  formData.append("user_text", text);
  formData.append("age", age);
  formData.append("gender", gender);
  formData.append("chronic", chronic);
  formData.append("drug_allergy", allergy);
  if (state.sessionId) formData.append("session_id", state.sessionId);
  for (const f of files) {
    if (f.type === "image") formData.append("images", f.file, f.name);
    else formData.append("videos", f.file, f.name);
  }

  state.isStreaming = true;
  state.abortController = new AbortController();

  // 替换占位为可滚动内容
  let fullText = "";
  let aiMsg = { role: "ai", content: "", time: Date.now() };

  try {
    const resp = await fetch("/api/diagnose", {
      method: "POST", body: formData, signal: state.abortController.signal,
    });
    if (!resp.ok) {
      const err = await resp.json().catch(() => ({ detail: resp.statusText }));
      throw new Error(err.detail || "请求失败");
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let readyHandled = false;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") continue;
        try {
          const obj = JSON.parse(data);
          if (obj.type === "ready" && !readyHandled) {
            readyHandled = true;
            if (obj.session_id) state.sessionId = obj.session_id;
            // 把音轨转写挂到 user message 上去(可编辑显示)
            if (obj.audio_transcripts && obj.audio_transcripts.length) {
              userMsg.audioTranscripts = obj.audio_transcripts;
              _appendAudioTranscriptsToUserMsg(userMsg, obj.audio_transcripts);
            }
            // 用视频元信息更新 AI 占位(显示"已抽 N 帧 / 含音轨 / 截断 Ns")
            const note = _buildProcessingNote(obj);
            if (note) updateAiMetaNote(aiPlaceholder, note);
          } else if (obj.ask) {
            // 新追问 — 累加到当前 AI bubble
            const cur = _asksByBubble.get(aiPlaceholder) || [];
            if (!cur.find(a => a.question === obj.ask.question)) {
              cur.push(obj.ask);
              _asksByBubble.set(aiPlaceholder, cur);
              renderAskChips(aiPlaceholder);
            }
          } else if (obj.complete) {
            // 收尾标记 — 状态在 finalizeAiMessage 里统一处理
            aiMsg.complete = true;
          } else if (obj.chunk) {
            fullText += obj.chunk;
            if (obj.session_id) state.sessionId = obj.session_id;
            updateAiStreaming(aiPlaceholder, fullText);
          } else if (obj.error) {
            throw new Error(obj.error);
          } else if (obj.done && obj.session_id) {
            state.sessionId = obj.session_id;
            // 兜底:done 事件里带的最终 asks/complete
            if (obj.asks && obj.asks.length) {
              _asksByBubble.set(aiPlaceholder, obj.asks);
            }
            if (obj.complete) aiMsg.complete = true;
          }
        } catch (e) {
          if (e instanceof SyntaxError) continue;
          throw e;
        }
      }
    }
    // 完成
    finalizeAiMessage(aiPlaceholder, fullText);
    aiMsg.content = fullText;
    aiMsg.complete = aiMsg.complete || isCompleteClient(fullText);
    state.messageStream.push(userMsg, aiMsg);
    saveCurrentSession();
  } catch (e) {
    if (e.name === "AbortError") {
      finalizeAiMessage(aiPlaceholder, fullText + "\n\n" + t("diag.aborted"));
    } else {
      aiPlaceholder.innerHTML = `<div style="color:var(--emergency)">❌ ${escapeHtml(e.message)}</div>`;
      toast(e.message, { type: "error" });
    }
  } finally {
    state.isStreaming = false;
    state.abortController = null;
  }

  // 显示追问栏
  showFollowupBar();
  // 清空表单文件
  state._currentFiles = [];
}

function appendUserMessage(msg) {
  const stream = $("#messageStream");
  const el = document.createElement("div");
  el.className = "message user";
  const filesHtml = (msg.files || []).length
    ? `<div class="attachments">${msg.files.map(f =>
        f.type === "image"
          ? `<img class="attachment-thumb" src="${f.url}" alt=""/>`
          : `<video class="attachment-thumb" src="${f.url}" muted></video>`
      ).join("")}</div>`
    : "";
  const youLabel = i18n.getLang() === "en-US" ? "You" : "我";
  const meLabel = i18n.getLang() === "en-US" ? "Me" : "我";
  const mediaOnlyLabel = i18n.getLang() === "en-US" ? "(image/video only)" : "(仅图片/视频)";
  el.innerHTML = `
    <div class="message-body">
      <div class="message-meta">${youLabel} · ${formatTime(msg.time)}</div>
      <div class="message-bubble">
        ${filesHtml}
        ${escapeHtml(msg.content) || mediaOnlyLabel}
        <div class="audio-transcripts" data-host="user"></div>
      </div>
    </div>
    <div class="message-avatar">${meLabel}</div>
  `;
  stream.appendChild(el);
  el.scrollIntoView({ behavior: "smooth", block: "end" });
  return el;
}

// 音轨转写可视化(挂到对应 user message 的 bubble 里)
function _appendAudioTranscriptsToUserMsg(userMsg, transcripts) {
  const userBubbles = document.querySelectorAll("#messageStream .message.user");
  const last = userBubbles[userBubbles.length - 1];
  if (!last) return;
  const host = last.querySelector(".audio-transcripts");
  if (!host) return;
  host.innerHTML = transcripts.map(t => {
    // 拆分《文件名》前缀和内容
    const m = t.match(/^(《(.+?)》)(.*)$/s);
    const file = m ? m[2] : (i18n.getLang() === "en-US" ? "Audio" : "音轨");
    const body = m ? m[3].trim() : t;
    return `<div class="audio-transcript">
      <div class="audio-transcript-head">${t("diag.transcript.head", {file: escapeHtml(file)})}</div>
      <div class="audio-transcript-body">${escapeHtml(body)}</div>
    </div>`;
  }).join("");
}

// 根据 ready payload 生成 AI 思考中那条 meta 的"处理摘要"
function _buildProcessingNote(obj) {
  const parts = [];
  if (obj.image_count) parts.push(`📷 ${obj.image_count} 张`);
  if (obj.video_count) {
    const v = (obj.video_metas || [])[0] || {};
    let s = `🎬 ${obj.video_count} 段 / ${v.frames_count || 0} 帧`;
    if (v.truncated) s += ` / 已截断 ${v.duration}s → ${v.effective_duration}s`;
    if (v.has_audio) s += ` / 含音轨`;
    parts.push(s);
  }
  if (obj.audio_transcripts && obj.audio_transcripts.length) {
    const total = obj.audio_transcripts.join("").length;
    parts.push(`🎙 转写 ${total} 字`);
  }
  return parts.length ? parts.join(" · ") : "";
}

function updateAiMetaNote(bubbleEl, note) {
  const msg = bubbleEl.closest(".message");
  if (!msg) return;
  const meta = msg.querySelector(".message-meta");
  if (!meta) return;
  // 替换 thinking-dots,挂上处理摘要
  meta.innerHTML = `${state.currentDept ? state.currentDept.name : "AI"} · <span class="processing-note">${escapeHtml(note)}</span> <span class="thinking-dots"><span></span><span></span><span></span></span>`;
}

function appendAiPlaceholder() {
  const stream = $("#messageStream");
  const el = document.createElement("div");
  el.className = "message ai";
  const generating = i18n.getLang() === "en-US" ? "Generating response..." : "正在生成回复...";
  el.innerHTML = `
    <div class="message-avatar">AI</div>
    <div class="message-body">
      <div class="message-meta">
        ${state.currentDept ? state.currentDept.name : "AI"} · ${t("common.thinking")}
        <span class="thinking-dots"><span></span><span></span><span></span></span>
      </div>
      <div class="message-bubble"><span style="color:var(--text-3)">${generating}</span></div>
    </div>
  `;
  stream.appendChild(el);
  el.scrollIntoView({ behavior: "smooth", block: "end" });
  return el.querySelector(".message-bubble");
}

function updateAiStreaming(bubbleEl, text) {
  // 同步追问列表(从原始 text 解析,实时)
  const asks = parseAsksClient(text);
  if (asks.length) _asksByBubble.set(bubbleEl, asks);
  // 渲染: 先剥 think,再剥 [ASK]/[COMPLETE]
  const cleanText = stripAskMarkersClient(stripThinkClient(text));
  bubbleEl.innerHTML = renderMd(cleanText) + '<span class="typing-cursor"></span>';
  renderAskChips(bubbleEl);
  // 滚动
  const stream = $("#messageStream");
  if (stream) stream.scrollTop = stream.scrollHeight;
}

function finalizeAiMessage(bubbleEl, text) {
  const asks = parseAsksClient(text);
  if (asks.length) _asksByBubble.set(bubbleEl, asks);
  const cleanText = stripAskMarkersClient(stripThinkClient(text));
  const complete = isCompleteClient(text);
  bubbleEl.innerHTML = renderMd(cleanText);
  // 红旗高亮
  highlightRedFlags(bubbleEl);
  // 追问 chips
  renderAskChips(bubbleEl);
  // 替换 message meta
  const msg = bubbleEl.closest(".message");
  if (msg) {
    const meta = msg.querySelector(".message-meta");
    if (meta) {
      let html = `${state.currentDept ? state.currentDept.name : "AI"} · ${formatTime(Date.now())}`;
      if (complete) html += ` <span class="complete-badge">${t("diag.complete_badge")}</span>`;
      meta.innerHTML = html;
      if (complete) msg.classList.add("is-complete");
    }

    // 添加操作按钮
    const actions = document.createElement("div");
    actions.className = "message-actions";
    actions.innerHTML = `
      <button class="btn-ghost" data-act="copy">${t("common.copy")}</button>
      <button class="btn-ghost" data-act="regen">${t("common.regen")}</button>
      <button class="btn-ghost" data-act="useful">${t("common.useful")}</button>
      <button class="btn-ghost" data-act="translate">${t("diag.translate")}</button>
    `;
    actions.addEventListener("click", e => {
      const btn = e.target.closest("[data-act]");
      if (!btn) return;
      const act = btn.dataset.act;
      if (act === "copy") {
        navigator.clipboard.writeText(text).then(
          () => toast(t("common.copied"), { duration: 1500 }),
          () => toast(t("common.copy_fail"), { type: "error" })
        );
      } else if (act === "regen") {
        if (state.isStreaming) return;
        const lastUser = [...state.messageStream].reverse().find(m => m.role === "user");
        if (lastUser) {
          btn.disabled = true;
          resubmitWithText(lastUser.content);
        }
      } else if (act === "useful") {
        toast(t("common.thanks"), { duration: 1500 });
        btn.style.color = "var(--primary)";
      } else if (act === "translate") {
        translateAiMessage(msg, text);
      }
    });
    msg.querySelector(".message-body").appendChild(actions);
  }
  // 代码高亮(如果有)
  if (window.hljs) {
    bubbleEl.querySelectorAll("pre code").forEach(block => {
      try { hljs.highlightElement(block); } catch (e) {}
    });
  }
}

function resubmitWithText(text) {
  // 模拟"重新生成":用最后一条 user 文本重新走 /api/diagnose/followup
  // 这里简化:用 session_id 重新发起(没有 session 就建)
  if (!state.sessionId) return toast("需要先发起一次问诊", { type: "warn" });

  const userMsg = { role: "user", content: text + " (重新生成)", time: Date.now() };
  appendUserMessage(userMsg);
  const placeholder = appendAiPlaceholder();

  state.isStreaming = true;
  state.abortController = new AbortController();
  let fullText = "";

  (async () => {
    try {
      const resp = await fetch("/api/diagnose/followup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: state.sessionId, user_text: "(重新生成上一次回答)" }),
        signal: state.abortController.signal,
      });
      if (!resp.ok) throw new Error((await resp.json()).detail || "请求失败");
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const aiMsg = { role: "ai", content: "", time: Date.now() };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;
          try {
            const obj = JSON.parse(data);
            if (obj.ask) {
              const cur = _asksByBubble.get(placeholder) || [];
              if (!cur.find(a => a.question === obj.ask.question)) {
                cur.push(obj.ask);
                _asksByBubble.set(placeholder, cur);
                renderAskChips(placeholder);
              }
            } else if (obj.complete) {
              aiMsg.complete = true;
            } else if (obj.chunk) {
              fullText += obj.chunk;
              updateAiStreaming(placeholder, fullText);
            } else if (obj.done) {
              if (obj.asks && obj.asks.length) _asksByBubble.set(placeholder, obj.asks);
              if (obj.complete) aiMsg.complete = true;
            }
          } catch (e) { if (e instanceof SyntaxError) continue; throw e; }
        }
      }
      finalizeAiMessage(placeholder, fullText);
      aiMsg.content = fullText;
      aiMsg.complete = aiMsg.complete || isCompleteClient(fullText);
      state.messageStream.push(userMsg, aiMsg);
    } catch (e) {
      placeholder.innerHTML = `<div style="color:var(--emergency)">❌ ${escapeHtml(e.message)}</div>`;
    } finally {
      state.isStreaming = false;
      state.abortController = null;
    }
  })();
}

// ============================================
// 追问栏
// ============================================
function showFollowupBar() {
  if ($("#followupBar")) return;
  const stream = $("#messageStream");
  const bar = document.createElement("div");
  bar.id = "followupBar";
  bar.className = "followup-bar";
  bar.innerHTML = `
    <textarea class="followup-input" id="followupInput" data-i18n-placeholder="diag.followup.placeholder" placeholder="继续追问:可以问用药、剂量、什么时候去医院..." rows="1"></textarea>
    <button class="followup-send" id="followupSend" data-i18n="diag.followup.send">发送 ➤</button>
  `;
  stream.parentElement.appendChild(bar);
  if (window.i18n) i18n.applyDomTranslations();
  const input = $("#followupInput");
  input.focus();
  input.addEventListener("input", () => autoResize(input));
  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      $("#followupSend").click();
    }
  });
  $("#followupSend").addEventListener("click", submitFollowup);
}

async function submitFollowup() {
  if (state.isStreaming) return;
  const text = ($("#followupInput").value || "").trim();
  if (!text) return;
  if (!state.sessionId) {
    toast(i18n.getLang() === "en-US" ? "Session expired, please start a new consultation" : "会话已过期,请重新发起问诊", { type: "warn" });
    return;
  }

  const userMsg = { role: "user", content: text, time: Date.now() };
  appendUserMessage(userMsg);
  const placeholder = appendAiPlaceholder();

  $("#followupInput").value = "";
  autoResize($("#followupInput"));
  state.isStreaming = true;
  state.abortController = new AbortController();
  let fullText = "";

  try {
    const resp = await fetch("/api/diagnose/followup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: state.sessionId, user_text: text }),
      signal: state.abortController.signal,
    });
    if (!resp.ok) throw new Error((await resp.json()).detail || "请求失败");
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const aiMsg = { role: "ai", content: "", time: Date.now() };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") continue;
        try {
          const obj = JSON.parse(data);
          if (obj.ask) {
            const cur = _asksByBubble.get(placeholder) || [];
            if (!cur.find(a => a.question === obj.ask.question)) {
              cur.push(obj.ask);
              _asksByBubble.set(placeholder, cur);
              renderAskChips(placeholder);
            }
          } else if (obj.complete) {
            aiMsg.complete = true;
          } else if (obj.chunk) {
            fullText += obj.chunk;
            updateAiStreaming(placeholder, fullText);
          } else if (obj.error) {
            throw new Error(obj.error);
          } else if (obj.done) {
            if (obj.asks && obj.asks.length) _asksByBubble.set(placeholder, obj.asks);
            if (obj.complete) aiMsg.complete = true;
          }
        } catch (e) { if (e instanceof SyntaxError) continue; throw e; }
      }
    }
    finalizeAiMessage(placeholder, fullText);
    aiMsg.content = fullText;
    aiMsg.complete = aiMsg.complete || isCompleteClient(fullText);
    state.messageStream.push(userMsg, aiMsg);
    saveCurrentSession();
  } catch (e) {
    if (e.name === "AbortError") {
      finalizeAiMessage(placeholder, fullText + "\n\n— 已中断 —");
    } else {
      placeholder.innerHTML = `<div style="color:var(--emergency)">❌ ${escapeHtml(e.message)}</div>`;
      toast(e.message, { type: "error" });
    }
  } finally {
    state.isStreaming = false;
    state.abortController = null;
  }
}

function saveCurrentSession() {
  if (!state.sessionId || !state.currentDept || state.messageStream.length < 2) return;
  const firstUser = state.messageStream.find(m => m.role === "user");
  const firstAi = state.messageStream.find(m => m.role === "ai");
  if (!firstUser || !firstAi) return;
  addHistory({
    id: state.sessionId,
    department_id: state.currentDept.id,
    department_name: state.currentDept.name,
    department_icon: state.currentDept.icon,
    department_color: state.currentDept.color,
    user_snippet: firstUser.content.slice(0, 200),
    ai_snippet: firstAi.content.slice(0, 200),
    messages: state.messageStream,
    created_at: state.messageStream[0].time,
    updated_at: Date.now(),
  });
}

// ============================================
// 历史记录
// ============================================
function renderHistory() {
  const list = loadHistory();
  const app = $("#app");
  if (list.length === 0) {
    app.innerHTML = `
      <div class="container history-page">
        <div class="hero" style="padding:30px 20px 20px">
          <h1 data-i18n="history.title">📋 问诊历史</h1>
          <p data-i18n="history.subtitle_empty">所有对话都保存在你的浏览器本地,不上传服务器</p>
        </div>
        <div class="history-empty">
          <div style="font-size:48px;margin-bottom:12px">📭</div>
          <div data-i18n="history.empty">还没有历史记录</div>
          <div style="margin-top:8px;font-size:13px"><span data-i18n="history.go_home_prefix">去</span> <a href="#/" data-i18n="common.nav.home">首页</a> <span data-i18n="history.go_home_suffix">开始第一次问诊</span></div>
        </div>
      </div>
    `;
    if (window.i18n) i18n.applyDomTranslations();
    return;
  }
  app.innerHTML = `
    <div class="container history-page">
      <div class="hero" style="padding:30px 20px 20px;text-align:left">
        <h1 data-i18n="history.title">📋 问诊历史</h1>
        <p>${t("history.subtitle", {n: list.length})}</p>
      </div>
      <div>
        ${list.map(h => `
          <div class="history-card" data-id="${h.id}" style="--dept-color: ${h.department_color || "#5DC9A8"}">
            <div class="history-card-head">
              <span class="history-dept-badge" style="background:${h.department_color || "#5DC9A8"}">${h.department_icon || "🩺"} ${escapeHtml(h.department_name || "内科")}</span>
              <span class="history-time">${formatTime(h.updated_at)}</span>
            </div>
            <div class="history-snippet"><strong>${t("history.snippet_user")}</strong> ${escapeHtml(h.user_snippet)}</div>
            <div class="history-snippet" style="-webkit-line-clamp:2"><strong>${t("history.snippet_ai")}</strong> ${escapeHtml(h.ai_snippet)}</div>
            <div class="history-actions">
              <button class="btn-ghost" data-act="open" data-i18n="history.view">查看对话</button>
              <button class="btn-ghost" data-act="del" style="color:var(--emergency)" data-i18n="history.delete">删除</button>
            </div>
          </div>
        `).join("")}
      </div>
    </div>
  `;
  if (window.i18n) i18n.applyDomTranslations();
  $$(".history-card").forEach(card => {
    const id = card.dataset.id;
    card.querySelector('[data-act="open"]').addEventListener("click", () => {
      const rec = list.find(h => h.id === id);
      if (rec) renderHistoricalSession(rec);
    });
    card.querySelector('[data-act="del"]').addEventListener("click", () => {
      if (confirm(t("common.confirm_delete"))) {
        deleteHistory(id);
        renderHistory();
        toast(t("common.deleted"), { duration: 1500 });
      }
    });
  });
}

function renderHistoricalSession(rec) {
  const dept = state.departments.find(d => d.id === rec.department_id) || {
    id: rec.department_id, name: rec.department_name, icon: rec.department_icon, color: rec.department_color,
  };
  state.currentDept = dept;
  state.sessionId = rec.id;
  state.messageStream = rec.messages;
  const app = $("#app");
  app.innerHTML = `
    <div class="container">
      <div class="diagnose-header" style="--dept-color: ${dept.color}; --dept-color-dark: ${shadeColor(dept.color, -15)}">
        <div class="diagnose-header-icon">${dept.icon}</div>
        <div class="diagnose-header-info">
          <h2>${t("diag.history_label", {dept: dept.name})}</h2>
          <p>${formatTime(rec.created_at)} · ${t("history.messages_count", {n: rec.messages.length})}</p>
        </div>
        <button class="back-btn" id="backBtn" data-i18n="diag.back">← 返回</button>
      </div>
      <div class="message-stream" id="messageStream"></div>
    </div>
  `;
  if (window.i18n) i18n.applyDomTranslations();
  $("#backBtn").addEventListener("click", () => location.hash = "#/history");
  // 渲染历史消息
  rec.messages.forEach(m => {
    if (m.role === "user") appendUserMessage(m);
    else {
      const el = appendAiPlaceholder();
      finalizeAiMessage(el, m.content);
    }
  });
  showFollowupBar();
}

// ============================================
// 药物查询
// ============================================
function renderMedication() {
  const suggestions = ["布洛芬", "对乙酰氨基酚", "阿莫西林", "蒙脱石散", "氯雷他定", "奥美拉唑", "二甲双胍", "硝苯地平", "头孢克肟", "蒙牛酸钙"];
  const app = $("#app");
  app.innerHTML = `
    <div class="container medication-page">
      <div class="hero" style="padding:30px 20px 20px">
        <h1 data-i18n="med.title">💊 药物科普查询</h1>
        <p data-i18n="med.subtitle">查询常用药物的适应症、剂量、副作用、相互作用、注意事项。本服务仅供科普,实际用药请遵医嘱。</p>
      </div>

      <div class="form-card">
        <div class="form-section">
          <div class="form-section-title"><span data-i18n="med.name.label">药物名称</span> <span class="badge req" data-i18n="common.required">必填</span></div>
          <div class="form-field">
            <input type="text" id="drugName" data-i18n-placeholder="med.name.placeholder" placeholder="如 布洛芬 / Ibuprofen" />
          </div>
          <div class="drug-suggestions">
            ${suggestions.map(s => `<div class="drug-suggestion" data-drug="${escapeHtml(s)}">${escapeHtml(s)}</div>`).join("")}
          </div>
        </div>
        <div class="form-section">
          <div class="form-section-title" data-i18n="med.symptoms.label">患者症状 (选填)</div>
          <div class="form-field">
            <textarea id="medSymptoms" data-i18n-placeholder="med.symptoms.placeholder" placeholder="如:发热 38.5℃ 伴头痛 2 天" rows="2"></textarea>
          </div>
        </div>
        <div class="form-section">
          <div class="form-section-title" data-i18n="med.context.label">患者情况 (选填)</div>
          <div class="form-grid">
            <div class="form-field">
              <label data-i18n="diag.age">年龄</label>
              <input type="text" id="medAge" data-i18n-placeholder="med.age.placeholder" placeholder="如 65 / 8 岁" />
            </div>
            <div class="form-field">
              <label data-i18n="diag.basic.label">特殊状态</label>
              <input type="text" id="medSpecial" data-i18n-placeholder="med.special.placeholder" placeholder="如 孕妇 / 哺乳 / 慢病" />
            </div>
          </div>
        </div>
        <div class="submit-row">
          <button class="btn-primary" id="medSubmitBtn"><span data-i18n="med.submit">🔍 查询药物信息</span></button>
        </div>
      </div>

      <div id="medResult"></div>
    </div>
  `;
  if (window.i18n) i18n.applyDomTranslations();

  $$(".drug-suggestion").forEach(s => {
    s.addEventListener("click", () => {
      $("#drugName").value = s.dataset.drug;
      $("#drugName").focus();
    });
  });
  $("#medSubmitBtn").addEventListener("click", submitMedication);
  $("#drugName").addEventListener("keydown", e => { if (e.key === "Enter") submitMedication(); });
}

async function submitMedication() {
  if (state.isStreaming) return;
  const drug = ($("#drugName").value || "").trim();
  if (!drug) { toast(t("med.name.label") + " required", { type: "warn" }); return; }
  if (!state.aiInfo || !state.aiInfo.key_configured) {
    toast(t("diag.toast.no_key"), { type: "error" });
    return;
  }

  const medResult = $("#medResult");
  medResult.innerHTML = `
    <div class="message-stream" style="margin-top:18px">
      <div class="message ai">
        <div class="message-avatar">AI</div>
        <div class="message-body">
          <div class="message-meta">${t("med.thinking")} <span class="thinking-dots"><span></span><span></span><span></span></span></div>
          <div class="message-bubble" id="medBubble"><span style="color:var(--text-3)">${t("med.searching")}</span></div>
        </div>
      </div>
    </div>
  `;
  $("#medBubble").scrollIntoView({ behavior: "smooth", block: "center" });

  state.isStreaming = true;
  state.abortController = new AbortController();
  const bubble = $("#medBubble");
  let fullText = "";

  try {
    const resp = await fetch("/api/medication", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        drug_name: drug,
        symptoms: $("#medSymptoms").value.trim(),
        user_context: {
          age: $("#medAge").value.trim(),
          special: $("#medSpecial").value.trim(),
        },
      }),
      signal: state.abortController.signal,
    });
    if (!resp.ok) throw new Error((await resp.json()).detail || "请求失败");
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") continue;
        try {
          const obj = JSON.parse(data);
          if (obj.chunk) {
            fullText += obj.chunk;
            bubble.innerHTML = renderMd(fullText) + '<span class="typing-cursor"></span>';
            bubble.parentElement.parentElement.parentElement.scrollTop = 99999;
          } else if (obj.error) throw new Error(obj.error);
        } catch (e) { if (e instanceof SyntaxError) continue; throw e; }
      }
    }
    bubble.innerHTML = renderMd(fullText);
    highlightRedFlags(bubble);
    if (window.hljs) bubble.querySelectorAll("pre code").forEach(b => { try { hljs.highlightElement(b); } catch (e) {} });

    // 加免责声明
    bubble.insertAdjacentHTML("afterend", `
      <div class="result-disclaimer" style="margin-top:14px;padding:12px 16px;background:var(--bg);border-radius:8px;font-size:12px;color:var(--text-2);display:flex;gap:8px">
        <span>🛡</span><div>${t("med.disclaimer")}</div>
      </div>
    `);
  } catch (e) {
    if (e.name === "AbortError") {
      bubble.innerHTML = renderMd(fullText + "\n\n" + t("diag.aborted"));
    } else {
      bubble.innerHTML = `<div style="color:var(--emergency)">❌ ${escapeHtml(e.message)}</div>`;
      toast(e.message, { type: "error" });
    }
  } finally {
    state.isStreaming = false;
    state.abortController = null;
  }
}

// ============================================
// 关于页
// ============================================
function renderAbout() {
  const ai = state.aiInfo || {};
  const app = $("#app");
  app.innerHTML = `
    <div class="container about-page">
      <div class="hero" style="padding:30px 0 20px">
        <h1 data-i18n="about.title">关于 M3 专家门诊</h1>
        <p data-i18n="about.subtitle">AI 驱动的医疗咨询辅助工具 v2.2</p>
      </div>

      <div class="about-card">
        <h2 data-i18n="about.cap.title">🎯 我们能做什么</h2>
        <ul>
          <li data-i18n-html="about.cap.1">覆盖 <strong>18 个常见科室</strong>的症状分析与就医建议</li>
          <li data-i18n-html="about.cap.2">支持 <strong>图片 / 视频 / 文字</strong> 多模态问诊(需 vision 模型)</li>
          <li data-i18n-html="about.cap.3"><strong>多轮对话</strong> · 诊断后可继续追问用药、剂量、何时就医</li>
          <li data-i18n-html="about.cap.4"><strong>智能导诊</strong> · 描述症状自动推荐科室 + 紧急程度评估</li>
          <li data-i18n-html="about.cap.5">AI 推理 + <strong>联网搜索</strong> 双引擎(博查 / Tavily / SerpAPI)</li>
          <li data-i18n-html="about.cap.6">常用 <strong>药物科普</strong> 查询(适应症、剂量、副作用、相互作用)</li>
          <li data-i18n-html="about.cap.7">识别 <strong>红旗症状</strong>(red flags),自动高亮 + 顶部常驻急救按钮</li>
          <li data-i18n-html="about.cap.8"><strong>暗色模式</strong> · 保护视力,适合夜间使用</li>
          <li data-i18n-html="about.cap.9"><strong>中英文双语</strong> · 界面 + AI 回复随时切换</li>
        </ul>
      </div>

      <div class="about-card">
        <h2 data-i18n="about.cant.title">⚠️ 我们不能做什么</h2>
        <ul>
          <li data-i18n-html="about.cant.1"><strong>不能确诊</strong> — AI 给的是"可能原因",不是诊断</li>
          <li data-i18n-html="about.cant.2"><strong>不能开方</strong> — 药物建议仅供参考,实际用药需医师/药师</li>
          <li data-i18n-html="about.cant.3"><strong>不能替代急诊</strong> — 急症请直接拨 120</li>
          <li data-i18n-html="about.cant.4"><strong>不存储医疗数据</strong> — 上传的图视频诊断后即删除</li>
          <li data-i18n-html="about.cant.5"><strong>不审核图片内容</strong> — 男科 / 妇产科 / 皮肤科隐私部位图片和普通胸片同等处理,不做任何"违规"识别</li>
        </ul>
      </div>

      <div class="about-card">
        <h2 data-i18n="about.status.title">⚙️ 当前服务状态</h2>
        <p>${t("about.status.provider")} <code>${ai.provider || "未配置"}</code></p>
        <p>${t("about.status.model")} <code>${ai.model || "-"}</code></p>
        <p>Vision: <code>${ai.vision ? t("about.status.vision_yes") : t("about.status.vision_no")}</code></p>
        <p>API Key: <code>${ai.key_configured ? t("about.status.key_yes") : t("about.status.key_no")}</code></p>
        <p>${t("about.status.api_base")} <code>${ai.api_base || "-"}</code></p>
      </div>

      <div class="about-card">
        <h2 data-i18n="about.quickstart.title">🚀 快速开始</h2>
        <p data-i18n-html="about.quickstart.1">1. 复制 <code>.env.example</code> 为 <code>.env</code></p>
        <p data-i18n="about.quickstart.2">2. 填入你的 API Key (OpenAI / Qwen-VL / Claude / DeepSeek 等)</p>
        <p data-i18n-html="about.quickstart.3">3. 选择 <code>PROVIDER</code> 和 <code>MODEL_NAME</code></p>
        <p data-i18n="about.quickstart.4">4. 启动服务:</p>
        <pre style="background:var(--bg);padding:12px;border-radius:8px;margin:8px 0;overflow-x:auto;font-size:13px"><code>pip install -r requirements.txt
cd backend && python main.py</code></pre>
        <p data-i18n-html="about.quickstart.5">5. 打开 <a href="#/">http://localhost:8000</a></p>
      </div>

      <div class="about-card about-disclaimer">
        <h2 data-i18n="about.disclaimer.title">🛡 免责声明</h2>
        <p data-i18n-html="about.disclaimer.1">M3 专家门诊是 AI 健康咨询工具,<strong>所有输出仅供科普参考</strong>。</p>
        <p data-i18n-html="about.disclaimer.2">本服务<strong>不构成医疗诊断、不出具处方</strong>。身体不适请前往医院就诊,急症请立即拨打 120。</p>
      </div>
    </div>
  `;
  if (window.i18n) i18n.applyDomTranslations();
}

// 启动
init();
