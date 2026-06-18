/* ============================================
   M3 - AI 直调层(替代后端 /api/* 接口)
   - 直接调 MiniMax(OpenAI 兼容)/chat/completions
   - 流式 SSE 解析
   - [ASK] / [COMPLETE] / <think> 处理
   ============================================ */

window.M3AI = (function () {
  const cfg = () => window.M3_CONFIG || {};

  function _url() {
    return cfg().apiBase.replace(/\/$/, "") + "/chat/completions";
  }
  function _headers() {
    return {
      "Authorization": "Bearer " + cfg().apiKey,
      "Content-Type": "application/json",
    };
  }

  /**
   * 流式 chat,通过回调推送每个 chunk
   * @param {Array<{role: string, content: string|Array}>} messages
   * @param {(chunk: string) => void} onChunk
   * @param {AbortSignal} signal
   * @returns {Promise<string>} 完整文本
   */
  async function streamChat(messages, onChunk, signal) {
    const resp = await fetch(_url(), {
      method: "POST",
      headers: _headers(),
      body: JSON.stringify({
        model: cfg().model,
        messages,
        stream: true,
        temperature: 0.5,
      }),
      signal,
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`AI API ${resp.status}: ${text.slice(0, 300)}`);
    }
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let fullText = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let lines = buffer.split("\n");
      buffer = lines.pop() || "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const data = trimmed.slice(5).trim();
        if (data === "[DONE]") continue;
        try {
          const obj = JSON.parse(data);
          const delta = obj.choices?.[0]?.delta?.content || "";
          if (delta) {
            fullText += delta;
            onChunk(delta);
          }
        } catch (e) {}
      }
    }
    return fullText;
  }

  /**
   * 非流式 chat,返回完整字符串
   */
  async function chat(messages) {
    const resp = await fetch(_url(), {
      method: "POST",
      headers: _headers(),
      body: JSON.stringify({
        model: cfg().model,
        messages,
        stream: false,
        temperature: 0.5,
      }),
    });
    if (!resp.ok) {
      const text = await resp.text();
      throw new Error(`AI API ${resp.status}: ${text.slice(0, 300)}`);
    }
    const data = await resp.json();
    return data.choices?.[0]?.message?.content || "";
  }

  /**
   * 健康检查 — 纯前端模式只看 config
   */
  function health() {
    const c = cfg();
    return {
      status: "ok",
      service: "M3 专家门诊 (Client Mode)",
      version: "2.2.0-client",
      ai: {
        provider: c.provider || "unknown",
        model: c.model || "-",
        vision: !!c.vision,
        api_base: c.apiBase || "-",
        key_configured: !!c.apiKey && c.apiKey !== "sk-your-key-here",
        asr: { enabled: false, provider: "n/a", model: "n/a", api_base: "-", key_configured: false },
      },
      sessions: 0,
      mode: "client",
    };
  }

  /**
   * 智能导诊 — 调 AI 拿 JSON
   */
  async function triage(userText) {
    const messages = [
      { role: "system", content: window.M3_SYSTEM_PROMPT + "\n\n" + window.M3_TRIAGE_PROMPT },
      { role: "user", content: `我的症状:${userText}` },
    ];
    const raw = await chat(messages);
    // 提取 JSON
    const parsed = _extractJson(raw);
    if (!parsed) {
      return {
        urgency: "普通",
        emergency_call: false,
        recommendations: _keywordFallback(userText),
        advice: "AI 暂时无法判断,建议咨询医生",
        reasoning: "AI 返回格式异常",
      };
    }
    // 补全科室信息
    const depts = window.M3_DEPARTMENTS || [];
    const recs = (parsed.recommendations || []).slice(0, 3).map(r => {
      const d = depts.find(x => x.id === r.department_id);
      return {
        department_id: d?.id || r.department_id || "general_internal",
        department_name: d?.name || r.department_name || "内科",
        icon: d?.icon || "🩺",
        color: d?.color || "#5DC9A8",
        confidence: Number(r.confidence ?? 0.5),
        reason: r.reason || "",
      };
    });
    return {
      urgency: parsed.urgency || "普通",
      emergency_call: !!parsed.emergency_call,
      recommendations: recs,
      advice: parsed.advice || "",
      reasoning: parsed.reasoning || "",
    };
  }

  function _extractJson(text) {
    let m = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
    if (m) { try { return JSON.parse(m[1]); } catch {} }
    m = text.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch {} }
    return null;
  }

  function _keywordFallback(text) {
    const t = (text || "").toLowerCase();
    const rules = [
      [["胸痛","胸闷","心悸","心慌","血压"], ["cardiology","心内科","心脏相关"]],
      [["头痛","头晕","失眠","麻木"], ["neurology","神经内科","神经系统"]],
      [["咳嗽","咳痰","哮喘","咽喉"], ["respiratory","呼吸内科","呼吸系统"]],
      [["胃痛","腹泻","便秘","反酸"], ["gastroenterology","消化内科","消化系统"]],
      [["皮疹","瘙痒","痤疮","湿疹","过敏"], ["dermatology","皮肤科","皮肤问题"]],
      [["月经","白带","怀孕","妇科"], ["gynecology","妇产科","女性健康"]],
      [["儿童","小孩","宝宝","婴儿","小儿"], ["pediatrics","儿科","儿童症状"]],
      [["眼","视力","红眼"], ["ophthalmology","眼科","眼部问题"]],
      [["牙","牙痛"], ["dental","口腔科","口腔问题"]],
      [["骨折","扭伤","腰","颈椎"], ["orthopedics","骨科","骨骼肌肉"]],
      [["焦虑","抑郁","情绪"], ["psychology","精神心理科","情绪问题"]],
      [["突发","急性","出血","晕倒"], ["emergency_triage","急诊分诊","急症"]],
    ];
    const matched = [];
    for (const [kws, val] of rules) {
      if (kws.some(k => t.includes(k))) {
        matched.push({ department_id: val[0], department_name: val[1], confidence: 0.7, reason: val[2] });
      }
    }
    if (!matched.length) {
      matched.push({ department_id: "general_internal", department_name: "内科", confidence: 0.5, reason: "未明确匹配,先看内科" });
    }
    return matched.slice(0, 3);
  }

  return { streamChat, chat, health, triage, _extractJson };
})();