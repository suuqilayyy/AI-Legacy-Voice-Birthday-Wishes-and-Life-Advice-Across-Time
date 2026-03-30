const $ = (id) => document.getElementById(id);

const tokensInfo = $("tokensInfo");
const promptsHint = $("promptsHint");
const promptPills = $("promptPills");
const errorBox = $("errorBox");
const aiMeta = $("aiMeta");

const senderName = $("senderName");
const receiverName = $("receiverName");
const occasion = $("occasion");
const tone = $("tone");
const coreMemories = $("coreMemories");

const generateBtn = $("generateBtn");
const resultBox = $("resultBox");
const speakBtn = $("speakBtn");
const stopBtn = $("stopBtn");

const overlay = $("overlay");
const overlayStatus = $("overlayStatus");

let currentUtterance = null;
let lastGeneratedText = "";

function setError(msg) {
  errorBox.textContent = msg || "";
}

function setOverlay(show, statusText = "") {
  overlay.classList.toggle("show", !!show);
  if (statusText) overlayStatus.textContent = statusText;
}

async function fetchPrompts() {
  try {
    promptsHint.textContent = "你可以点下面的提问词作为灵感。";
    const res = await fetch("/api/v1/get_prompts");
    const json = await res.json();
    const prompts = (json && json.data) ? json.data : [];
    promptPills.innerHTML = "";

    prompts.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pill";
      btn.textContent = p;
      btn.addEventListener("click", () => {
        // 追加到 textarea 尾部，方便用户继续补充
        if (!coreMemories.value) coreMemories.value = p;
        else coreMemories.value = `${coreMemories.value}\n${p}`;
        coreMemories.focus();
      });
      promptPills.appendChild(btn);
    });
  } catch (e) {
    promptsHint.textContent = "提示词加载失败（可跳过）。";
    console.warn(e);
  }
}

function validateInputs() {
  if (!senderName.value.trim()) return "请填写发送者昵称。";
  if (!receiverName.value.trim()) return "请填写接收者昵称。";
  if (!occasion.value.trim()) return "请填写触发时刻。";
  if (!tone.value.trim()) return "请选择情感基调。";
  if (!coreMemories.value.trim()) return "请填写核心记忆（越具体越好）。";
  return "";
}

async function generateBlessing() {
  setError("");
  aiMeta.textContent = "";

  const err = validateInputs();
  if (err) {
    setError(err);
    return;
  }

  generateBtn.disabled = true;
  speakBtn.disabled = true;
  stopBtn.disabled = true;

  setOverlay(true, "等待服务响应...");
  overlayStatus.textContent = "防幻觉情感生成引擎正在工作...";

  try {
    const payload = {
      sender_name: senderName.value.trim(),
      receiver_name: receiverName.value.trim(),
      occasion: occasion.value.trim(),
      tone: tone.value.trim(),
      core_memories: coreMemories.value.trim(),
    };

    const res = await fetch("/api/v1/generate_blessing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const json = await res.json();
    if (!res.ok || json.status !== "success") {
      throw new Error(json && json.detail ? json.detail : "生成失败，请稍后重试。");
    }

    lastGeneratedText = json.data.generated_text;
    const tokensConsumed = json.data.tokens_consumed ?? 0;
    const isDemo = !!json.data.demo;

    resultBox.textContent = lastGeneratedText;
    tokensInfo.textContent = `tokens: ${tokensConsumed}`;
    aiMeta.textContent = isDemo
      ? "已生成（演示模式，无需 OPENAI_API_KEY）。"
      : `已生成，tokens 消耗：${tokensConsumed}`;

    speakBtn.disabled = false;
    stopBtn.disabled = false;
    setOverlay(false);
  } catch (e) {
    setOverlay(false);
    setError(e.message || String(e));
  } finally {
    generateBtn.disabled = false;
  }
}

function speakText() {
  if (!lastGeneratedText) return;
  if (!("speechSynthesis" in window)) {
    setError("当前浏览器不支持 Web Speech API。");
    return;
  }

  // 停掉上一段，避免叠音
  try {
    window.speechSynthesis.cancel();
  } catch (_) {}

  currentUtterance = new SpeechSynthesisUtterance(lastGeneratedText);
  currentUtterance.lang = "zh-CN";
  currentUtterance.rate = 1.0;
  currentUtterance.pitch = 1.0;

  currentUtterance.onstart = () => setError("");
  currentUtterance.onerror = (evt) => {
    setError(`语音播放失败：${evt && evt.error ? evt.error : ""}`.trim());
  };

  window.speechSynthesis.speak(currentUtterance);
}

function stopSpeak() {
  try {
    window.speechSynthesis.cancel();
  } catch (_) {}
}

async function init() {
  setOverlay(false);
  setError("");
  resultBox.textContent = "这里会显示 AI 生成的寄语文本。";
  speakBtn.disabled = true;
  stopBtn.disabled = true;

  tokensInfo.textContent = "";
  promptsHint.textContent = "载入中...";
  await fetchPrompts();

  generateBtn.addEventListener("click", generateBlessing);
  speakBtn.addEventListener("click", speakText);
  stopBtn.addEventListener("click", stopSpeak);
}

window.addEventListener("DOMContentLoaded", init);

