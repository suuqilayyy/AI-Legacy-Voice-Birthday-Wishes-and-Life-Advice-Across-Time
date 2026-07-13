"use client";

import type { FormEvent } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Download,
  Heart,
  ImagePlus,
  Loader2,
  LockKeyhole,
  Mic2,
  Play,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Video,
  Wand2,
} from "lucide-react";

import { cn } from "@/lib/utils";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8001";

const tones = ["温暖", "庄重", "幽默", "自豪"];
const occasions = ["18岁成人礼", "大学毕业典礼", "结婚纪念日", "人生低谷日", "生日祝福", "给未来的一天"];
const voices = ["alloy", "verse", "nova", "shimmer", "echo", "fable", "onyx"];

type ViewMode = "home" | "compose" | "reveal";

type FormDataState = {
  sender_name: string;
  receiver_name: string;
  occasion: string;
  tone: string;
  core_memories: string;
};

type DigitalHumanConfig = {
  openai_configured: boolean;
  sadtalker_ready: boolean;
  sadtalker_face_weights_ready?: boolean;
  windows_tts_available?: boolean;
  ffmpeg_ready?: boolean;
  tts_provider?: string;
  text_model: string;
  default_voice: string;
  musetalk_ready?: boolean;
  chatterbox_ready?: boolean;
  requested_engine?: string;
  available_engines?: AvatarEngine[];
  voice_profiles?: VoiceProfile[];
};

type AvatarEngine = {
  id: "auto" | "musetalk" | "sadtalker" | "simple";
  name: string;
  ready: boolean;
  description: string;
};

type VoiceProfile = {
  id: string;
  name: string;
  sample_url: string;
  clone_ready: boolean;
};

type RenderJob = {
  id: string;
  status: "queued" | "synthesizing" | "rendering" | "completed" | "failed";
  stage: string;
  progress: number;
  source_image_url?: string;
  audio_url?: string | null;
  video_url?: string | null;
  error?: string | null;
  logs?: string[];
  requested_engine?: string;
  active_engine?: string;
  voice_cloned?: boolean;
  voice_fallback_reason?: string | null;
  engine_fallback_reason?: string | null;
  demo?: boolean;
};

const statusLabels: Record<RenderJob["status"], string> = {
  queued: "等待生成",
  synthesizing: "正在生成声音",
  rendering: "正在生成数字人",
  completed: "已生成",
  failed: "生成失败",
};

const buildFallbackText = (data: FormDataState) => {
  const memory = data.core_memories || "那些一起仰望星空的夜晚";
  return `亲爱的${data.receiver_name}：\n\n当你走到${data.occasion}这一天，请记得${memory}。我希望你知道，真正重要的不是每一次都赢，而是还能温柔、诚实、勇敢地往前走。\n\n永远爱你的，\n${data.sender_name}`;
};

const buildDemoText = (data: FormDataState) => {
  const memory = data.core_memories || "我们一起走过的那些普通日子";
  return `亲爱的${data.receiver_name}：\n\n当你走到${data.occasion}这一天，希望你还记得${memory}。愿你一直善良、勇敢，走好自己的路。\n\n${data.sender_name}永远爱你。`;
};

const resolveMediaUrl = (url?: string | null) => {
  if (!url) return "";
  if (url.startsWith("/demo/") || /^https?:\/\//.test(url)) return url;
  return `${API_BASE}${url}`;
};

const wait = (duration: number) => new Promise((resolve) => window.setTimeout(resolve, duration));

export default function Home() {
  const [view, setView] = useState<ViewMode>("home");
  const [formData, setFormData] = useState<FormDataState>({
    sender_name: "爸爸",
    receiver_name: "小周",
    occasion: "18岁成人礼",
    tone: "温暖",
    core_memories: "你牵着我第一次走进校园的那个清晨",
  });
  const [config, setConfig] = useState<DigitalHumanConfig | null>(null);
  const [portraitFile, setPortraitFile] = useState<File | null>(null);
  const [portraitPreview, setPortraitPreview] = useState("");
  const [generatedText, setGeneratedText] = useState("");
  const [job, setJob] = useState<RenderJob | null>(null);
  const [isGeneratingText, setIsGeneratingText] = useState(false);
  const [isSubmittingVideo, setIsSubmittingVideo] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [voice, setVoice] = useState("alloy");
  const [engine, setEngine] = useState<AvatarEngine["id"]>("auto");
  const [voiceProfiles, setVoiceProfiles] = useState<VoiceProfile[]>([]);
  const [voiceProfileId, setVoiceProfileId] = useState("");
  const [isUploadingVoice, setIsUploadingVoice] = useState(false);
  const [poseStyle, setPoseStyle] = useState(0);
  const [expressionScale, setExpressionScale] = useState(1);
  const [preprocess, setPreprocess] = useState("full");
  const [still, setStill] = useState(true);
  const [enhancer] = useState(false);
  const [size] = useState(256);
  const [isDemoMode, setIsDemoMode] = useState(true);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const previewText = generatedText || buildFallbackText(formData);
  const videoUrl = resolveMediaUrl(job?.video_url);
  const audioUrl = resolveMediaUrl(job?.audio_url);
  const stageImageUrl = isDemoMode ? "/demo/avatar-father.png" : portraitPreview;
  const sourceImageUrl = resolveMediaUrl(job?.source_image_url) || stageImageUrl;
  const displayEngine = job?.active_engine || (job?.status === "completed" ? "sadtalker" : engine);
  const ttsReady = Boolean(config?.windows_tts_available || config?.openai_configured);
  const selectedEngine = config?.available_engines?.find((item) => item.id === engine);
  const renderReady = Boolean(ttsReady && (selectedEngine?.ready ?? config?.sadtalker_ready));

  const steps = useMemo(
    () => [
      { label: "寄语", done: Boolean(generatedText), active: isGeneratingText },
      { label: "声音", done: Boolean(job?.audio_url), active: job?.status === "synthesizing" },
      { label: "口型", done: job?.status === "completed", active: job?.status === "rendering" },
      { label: "成片", done: job?.status === "completed", active: isSubmittingVideo || job?.status === "queued" },
    ],
    [generatedText, isGeneratingText, isSubmittingVideo, job],
  );

  const updateForm = (patch: Partial<FormDataState>) => {
    setFormData((current) => ({ ...current, ...patch }));
  };

  useEffect(() => {
    fetch(`${API_BASE}/api/v1/digital_human/config`)
      .then((res) => res.json())
      .then((raw) => {
        if (raw.status === "success") {
          setConfig(raw.data);
          setVoice(raw.data.default_voice || "alloy");
          setEngine((raw.data.requested_engine || "auto") as AvatarEngine["id"]);
          setVoiceProfiles(raw.data.voice_profiles || []);
        }
      })
      .catch(() => setConfig(null));
  }, []);

  useEffect(() => {
    if (!portraitFile) {
      setPortraitPreview("");
      return;
    }

    const url = URL.createObjectURL(portraitFile);
    setPortraitPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [portraitFile]);

  useEffect(() => {
    if (!job || job.status === "completed" || job.status === "failed") {
      return;
    }

    const wsBase = API_BASE.replace(/^http/, "ws");
    let socket: WebSocket | null = null;
    try {
      socket = new WebSocket(`${wsBase}/ws/digital-human/${job.id}`);
      socket.onmessage = (event) => {
        const raw = JSON.parse(event.data);
        if (raw.status === "success") setJob(raw.data);
      };
    } catch {
      socket = null;
    }
    const timer = window.setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/v1/digital_human/jobs/${job.id}`);
        const raw = await res.json();
        if (raw.status === "success") {
          setJob(raw.data);
        }
      } catch {
        setErrorMessage("无法刷新数字人任务状态。");
      }
    }, 1800);

    return () => {
      window.clearInterval(timer);
      socket?.close();
    };
  }, [job]);

  const uploadVoiceProfile = async (file: File | null) => {
    if (!file) return;
    setIsUploadingVoice(true);
    setErrorMessage("");
    const body = new FormData();
    body.append("sample", file);
    body.append("name", file.name.replace(/\.[^.]+$/, "") || "家人声线");
    try {
      const res = await fetch(`${API_BASE}/api/v1/voice_profiles`, { method: "POST", body });
      const raw = await res.json();
      if (!res.ok || raw.status !== "success") throw new Error(raw.detail || "声音样本保存失败");
      setVoiceProfiles((items) => [raw.data, ...items]);
      setVoiceProfileId(raw.data.id);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "声音样本保存失败");
    } finally {
      setIsUploadingVoice(false);
    }
  };

  const generateText = async () => {
    setErrorMessage("");
    setIsGeneratingText(true);

    try {
      const res = await fetch(`${API_BASE}/api/v1/generate_blessing`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const raw = await res.json();

      if (!res.ok || raw.status !== "success") {
        throw new Error(raw.detail || "文案生成失败");
      }

      const text = raw.data.generated_text as string;
      setGeneratedText(text);
      return text;
    } catch (error) {
      const fallback = buildFallbackText(formData);
      setGeneratedText(fallback);
      setErrorMessage(error instanceof Error ? error.message : "文案生成失败，已写入本地草稿。");
      return fallback;
    } finally {
      setIsGeneratingText(false);
    }
  };

  const handlePortraitChange = (file: File | null) => {
    setPortraitFile(file);
    setJob(null);
    setErrorMessage("");
  };

  const handleCreateCapsule = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");

    if (isDemoMode) {
      const text = generatedText.trim() || buildDemoText(formData);
      setGeneratedText(text);
      setIsSubmittingVideo(true);
      setView("reveal");

      const demoJob: RenderJob = {
        id: "demo",
        status: "queued",
        stage: "读取演示胶囊",
        progress: 8,
        source_image_url: "/demo/avatar-father.png",
        video_url: null,
        audio_url: null,
        active_engine: "sadtalker",
        requested_engine: "demo",
        voice_cloned: false,
        demo: true,
      };
      setJob(demoJob);
      await wait(520);
      setJob({ ...demoJob, status: "synthesizing", stage: "载入已生成语音", progress: 34 });
      await wait(620);
      setJob({ ...demoJob, status: "rendering", stage: "载入 SadTalker 口型成片", progress: 72 });
      await wait(760);
      setJob({
        ...demoJob,
        status: "completed",
        stage: "演示成片已就绪",
        progress: 100,
        video_url: "/demo/demo-avatar.mp4",
      });
      setIsSubmittingVideo(false);
      return;
    }

    if (config && !renderReady) {
      setErrorMessage(`“${selectedEngine?.name || "数字人"}”链路未就绪，请切换到可用引擎。`);
      return;
    }

    if (!portraitFile) {
      setErrorMessage("请上传一张正脸照片，数字人视频需要照片作为驱动对象。");
      return;
    }

    let text = generatedText.trim();
    if (!text) {
      text = await generateText();
    }

    const body = new FormData();
    body.append("portrait", portraitFile);
    body.append("text", text);
    body.append("voice", voice);
    body.append("engine", engine);
    if (voiceProfileId) body.append("voice_profile_id", voiceProfileId);
    body.append("language", "zh");
    body.append("pose_style", String(poseStyle));
    body.append("expression_scale", String(expressionScale));
    body.append("preprocess", preprocess);
    body.append("still", String(still));
    body.append("enhancer", String(enhancer));
    body.append("size", String(size));

    setIsSubmittingVideo(true);
    setJob(null);
    setView("reveal");

    try {
      const res = await fetch(`${API_BASE}/api/v1/digital_human/render`, {
        method: "POST",
        body,
      });
      const raw = await res.json();

      if (!res.ok || raw.status !== "success") {
        throw new Error(raw.detail || "数字人任务创建失败");
      }

      setJob(raw.data);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "数字人任务创建失败。");
      setView("compose");
    } finally {
      setIsSubmittingVideo(false);
    }
  };

  const handleGenerateDraft = async () => {
    if (isDemoMode) {
      setGeneratedText(buildDemoText(formData));
      return;
    }
    await generateText();
  };

  const handlePlay = () => {
    if (audioRef.current && audioUrl) {
      audioRef.current.play();
      return;
    }

    if (!window.speechSynthesis) {
      setErrorMessage("当前浏览器不支持语音播放。");
      return;
    }

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(previewText);
    utterance.lang = "zh-CN";
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
  };

  const resetReveal = () => {
    window.speechSynthesis?.cancel();
    setJob(null);
    setView("compose");
    setErrorMessage("");
  };

  const openCompose = () => {
    setJob(null);
    setView("compose");
    setErrorMessage("");
  };

  return (
    <main className="legacy-shell">
      <div className="legacy-noise" />

      {view === "home" && (
        <section className="legacy-hero">
          <div className="hero-copy">
            <div className="brand-pill">
              <span />
              AI 遗音 · EternalBond
            </div>
            <h1>
              把爱留给<span>未来某一天</span>
            </h1>
            <p className="hero-subtitle">为家人留下一段可播放的声音与影像，让爱在未来某个时刻被重新听见。</p>
            <div className="hero-actions">
              <button type="button" className="primary-action" onClick={openCompose}>
                <Wand2 className="size-4" />
                进入数字人工作台
              </button>
            </div>
            <div className="hero-proof">
              <span><LockKeyhole className="size-3.5" />本地任务存储</span>
              <span><Clock3 className="size-3.5" />未来场景设定</span>
              <span><Mic2 className="size-3.5" />语音合成</span>
              <span><Video className="size-3.5" />数字人视频</span>
            </div>
          </div>

          <motion.div
            className="memory-card-preview"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55 }}
          >
            <div className="memory-card-top">
              <span>MEMORY CAPSULE</span>
              <span>私密胶囊</span>
            </div>
            <p className="memory-label">触发时刻</p>
            <h2>{formData.occasion}</h2>
            <div className="sender-row">
              <span>{formData.sender_name.slice(0, 1)}</span>
              <div>
                <strong>来自 {formData.sender_name}</strong>
                <small>收件人 {formData.receiver_name}</small>
              </div>
            </div>
            <p className="memory-quote">“那年夏天，我们一起仰望星空的时刻。”</p>
            <div className="memory-card-bottom">
              <span>语气 · {formData.tone}</span>
              <span>语音可播放</span>
            </div>
          </motion.div>
        </section>
      )}

      {view === "compose" && (
        <section className="compose-screen">
          <div className="compose-copy">
            <div className="studio-heading">
              <div className="section-kicker">AVATAR STUDIO</div>
              <h2>让一张照片，替你把话说完</h2>
              <p>文案、声音与人物口型在同一条生成链路里完成。</p>
            </div>

            <div className="studio-stage">
              {stageImageUrl ? (
                <img src={stageImageUrl} alt={isDemoMode ? "演示数字人父亲形象" : "数字人舞台预览"} />
              ) : (
                <div className="stage-empty">
                  <span><ImagePlus className="size-6" /></span>
                  <strong>等待人物照片</strong>
                  <small>建议正脸、光线均匀、肩部以上构图</small>
                </div>
              )}
              <div className="stage-badge"><Radio className="size-3.5" /> {isDemoMode ? "DEMO · READY" : selectedEngine?.name || "智能选择"}</div>
              <div className="stage-caption">
                <span>TO · {formData.receiver_name || "收件人"}</span>
                <strong>{generatedText ? "寄语已准备" : "正在等待你的故事"}</strong>
              </div>
            </div>

            <div className="pipeline-strip">
              {steps.map((step, index) => (
                <div key={step.label} className={cn(step.done && "is-done", step.active && "is-active")}>
                  <span>{step.done ? <CheckCircle2 className="size-3.5" /> : String(index + 1).padStart(2, "0")}</span>
                  <small>{step.label}</small>
                </div>
              ))}
            </div>
          </div>

          <form className="capsule-form" onSubmit={handleCreateCapsule}>
            <div className="mode-picker" role="radiogroup" aria-label="生成模式">
              <button
                type="button"
                role="radio"
                aria-checked={isDemoMode}
                className={cn("mode-option", isDemoMode && "mode-option-active")}
                onClick={() => { setIsDemoMode(true); setJob(null); setErrorMessage(""); }}
              >
                <span>现场演示</span>
                <small>约 2 秒 · 保证可播放</small>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={!isDemoMode}
                className={cn("mode-option", !isDemoMode && "mode-option-active")}
                onClick={() => { setIsDemoMode(false); setJob(null); setErrorMessage(""); }}
              >
                <span>真实生成</span>
                <small>上传真人照片 · 需等待模型推理</small>
              </button>
            </div>

            <div className="form-title">
              <Heart className="size-4" />
              情感胶囊内容
            </div>

            <div className="form-grid">
              <Field label="发送者姓名">
                <input required value={formData.sender_name} onChange={(event) => updateForm({ sender_name: event.target.value })} className="capsule-input" />
              </Field>
              <Field label="接收者姓名">
                <input required value={formData.receiver_name} onChange={(event) => updateForm({ receiver_name: event.target.value })} className="capsule-input" />
              </Field>
            </div>

            <Field label="触发时刻">
              <select value={formData.occasion} onChange={(event) => updateForm({ occasion: event.target.value })} className="capsule-input">
                {occasions.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </Field>

            <Field label="情感语气">
              <div className="tone-row">
                {tones.map((tone) => (
                  <button
                    key={tone}
                    type="button"
                    onClick={() => updateForm({ tone })}
                    className={cn("tone-chip", formData.tone === tone && "tone-chip-active")}
                  >
                    {tone}
                  </button>
                ))}
              </div>
            </Field>

            <Field label="想说的话">
              <textarea
                required
                value={formData.core_memories}
                onChange={(event) => updateForm({ core_memories: event.target.value })}
                className="capsule-input capsule-textarea"
                placeholder="写下一个你们共同的难忘瞬间..."
              />
            </Field>

            <Field label="数字人照片">
              {isDemoMode ? (
                <div className="portrait-uploader demo-portrait">
                  <img src="/demo/avatar-father.png" alt="内置演示人物" />
                  <div>
                    <strong>内置演示人物 · 父亲</strong>
                    <small>虚构人物，仅用于答辩演示；成片由本项目 SadTalker 实际生成</small>
                  </div>
                  <CheckCircle2 className="demo-ready-icon size-5" />
                </div>
              ) : (
                <label className="portrait-uploader">
                  {portraitPreview ? (
                    <img src={portraitPreview} alt="照片预览" />
                  ) : (
                    <span><ImagePlus className="size-5" /></span>
                  )}
                  <div>
                    <strong>{portraitFile ? portraitFile.name : "上传正脸照片"}</strong>
                    <small>必须为清晰真人正脸，JPG / PNG，12MB 以内</small>
                  </div>
                  <input type="file" accept="image/png,image/jpeg" onChange={(event) => handlePortraitChange(event.target.files?.[0] ?? null)} />
                </label>
              )}
            </Field>

            <Field label="数字人引擎">
              {isDemoMode ? (
                <div className="demo-engine-proof">
                  <div><span>SadTalker</span><small>REAL OUTPUT</small></div>
                  <p>演示模式调用已经由当前机器真实生成并验证的 MP4，现场无需等待模型推理。</p>
                </div>
              ) : (
                <>
                  <div className="engine-row">
                    {(config?.available_engines || []).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={!item.ready && item.id !== "auto"}
                        className={cn("engine-chip", engine === item.id && "engine-chip-active")}
                        onClick={() => setEngine(item.id)}
                        title={item.description}
                      >
                        <span>{item.name}</span>
                        <small>{item.ready ? "READY" : "待安装"}</small>
                      </button>
                    ))}
                  </div>
                  <small className="field-note">{selectedEngine?.description || "系统会选择当前可用的最佳口型引擎。"}</small>
                </>
              )}
            </Field>

            {!isDemoMode && <Field label="声音档案（可选）">
              <div className="voice-lab">
                <select value={voiceProfileId} onChange={(event) => setVoiceProfileId(event.target.value)} className="capsule-input">
                  <option value="">使用系统声线 · {voice}</option>
                  {voiceProfiles.map((profile) => (
                    <option key={profile.id} value={profile.id}>{profile.name}{profile.clone_ready ? " · 可克隆" : " · 已保存"}</option>
                  ))}
                </select>
                <label className="voice-upload">
                  {isUploadingVoice ? <Loader2 className="size-4 animate-spin" /> : <Mic2 className="size-4" />}
                  录音样本
                  <input type="file" accept="audio/*" onChange={(event) => uploadVoiceProfile(event.target.files?.[0] ?? null)} />
                </label>
              </div>
              <small className="field-note">上传 10–60 秒清晰人声；安装 Chatterbox 后会零样本克隆，否则自动使用系统声线。</small>
            </Field>}

            {!isDemoMode && <details className="advanced-settings">
              <summary>数字人参数</summary>
              <div className="advanced-grid">
                <Field label="声线">
                  <select value={voice} onChange={(event) => setVoice(event.target.value)} className="capsule-input">
                    {voices.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </Field>
                <Field label="预处理">
                  <select value={preprocess} onChange={(event) => setPreprocess(event.target.value)} className="capsule-input">
                    <option value="full">full</option>
                    <option value="crop">crop</option>
                    <option value="resize">resize</option>
                    <option value="extfull">extfull</option>
                    <option value="extcrop">extcrop</option>
                  </select>
                </Field>
                <Field label="姿态编号">
                  <input type="number" min={0} max={45} value={poseStyle} onChange={(event) => setPoseStyle(Number(event.target.value))} className="capsule-input" />
                </Field>
                <Field label="表情幅度">
                  <input type="number" min={0.2} max={2.5} step={0.1} value={expressionScale} onChange={(event) => setExpressionScale(Number(event.target.value))} className="capsule-input" />
                </Field>
                <button type="button" className={cn("still-toggle", still && "still-toggle-on")} onClick={() => setStill((current) => !current)}>
                  全图模式
                  <span />
                </button>
              </div>
            </details>}

            {errorMessage && <Notice>{errorMessage}</Notice>}

            <div className="form-actions">
              <button type="button" className="ghost-action" onClick={handleGenerateDraft} disabled={isGeneratingText}>
                {isGeneratingText ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                先生成寄语
              </button>
              <button type="submit" className="submit-action" disabled={isSubmittingVideo}>
                {isSubmittingVideo ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                {isDemoMode ? "开始现场演示" : "生成专属数字人"}
              </button>
            </div>
            <p className="form-footnote">{isDemoMode ? "演示模式播放本机 SadTalker 的真实预生成结果；切换“真实生成”可上传照片重新推理。" : "提交后系统将真实生成语音，并用照片与音频驱动数字人视频。"}</p>
          </form>
        </section>
      )}

      {view === "reveal" && (
        <section className="reveal-screen">
          <motion.div
            className="result-visual"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          >
            <div className="result-visual-head">
              <span>ETERNALBOND · DIGITAL MEMORY</span>
              <span>{formData.occasion}</span>
            </div>
            <div className="result-media">
              {videoUrl ? (
                <video className="human-video" src={videoUrl} poster={sourceImageUrl || undefined} controls preload="metadata" />
              ) : sourceImageUrl ? (
                <img className="human-video" src={sourceImageUrl} alt="数字人照片预览" />
              ) : (
                <div className="human-placeholder">
                  {isSubmittingVideo || job ? <Loader2 className="size-8 animate-spin" /> : <Video className="size-8" />}
                  <span>{job?.stage || "等待数字人成片"}</span>
                </div>
              )}
              <div className="result-media-caption">
                <span>TO · {formData.receiver_name}</span>
                <strong>来自 {formData.sender_name} 的一段话</strong>
              </div>
              {job?.demo && <span className="demo-watermark">DEMO · SADTALKER 实际成片</span>}
            </div>

            {job && (
              <div className="result-progress">
                <div>
                  <span>{statusLabels[job.status]} · {displayEngine.toUpperCase()}</span>
                  <span>{Math.round(job.progress)}%</span>
                </div>
                <i style={{ width: `${job.progress}%` }} />
              </div>
            )}
          </motion.div>

          <motion.div
            className="result-copy"
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.45, delay: 0.08 }}
          >
            <div className="section-kicker">数字人寄语</div>
            <h2>{job?.status === "completed" ? (job.demo ? "演示链路已跑通，可以直接播放" : "这段记忆，已经可以被看见") : "正在把声音变成一段影像"}</h2>

            <div className="result-sender">
              <span>{formData.sender_name.slice(0, 1)}</span>
              <div>
                <small>FROM</small>
                <strong>{formData.sender_name} → {formData.receiver_name}</strong>
              </div>
            </div>

            <blockquote className="result-message">{previewText}</blockquote>

            {job?.status === "completed" && (
              <div className="result-proof">
                <span>口型引擎</span>
                <strong>{displayEngine}</strong>
                <span>声音</span>
                <strong>{job.voice_cloned ? "克隆声线已应用" : "系统声线"}</strong>
                <span>输出</span>
                <strong>MP4 · {Math.round(job.progress)}%</strong>
                <span>模式</span>
                <strong>{job.demo ? "预生成演示" : "实时推理"}</strong>
              </div>
            )}

            <div className="result-actions">
              {videoUrl && (
                <a className="download-video" href={videoUrl} download>
                  <Download className="size-4" />
                  下载成片
                </a>
              )}
              <button type="button" onClick={handlePlay}>
                <Play className="size-4" />
                只听声音
              </button>
              <button type="button" onClick={resetReveal}>
                <RefreshCw className="size-4" />
                重新创作
              </button>
            </div>
            {audioUrl && <audio ref={audioRef} src={audioUrl} controls className="hidden-audio" />}
            {(errorMessage || job?.error) && <Notice>{errorMessage || job?.error}</Notice>}
          </motion.div>
        </section>
      )}
    </main>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="form-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice">
      <AlertCircle className="size-4" />
      <span>{children}</span>
    </div>
  );
}
