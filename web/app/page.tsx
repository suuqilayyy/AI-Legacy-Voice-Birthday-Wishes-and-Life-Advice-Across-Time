"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Mic,
  Shield,
  FastForward,
  Play,
  RefreshCw,
  Sparkles,
  Send,
  Heart,
  Clock,
  Lock,
} from "lucide-react";

const tones = ["温暖", "庄重", "幽默", "自豪"];

const buildDemoText = (data: {
  sender_name: string;
  receiver_name: string;
  occasion: string;
  core_memories: string;
}) => {
  const memory = data.core_memories || "那些一起仰望星空的夜晚";
  return `亲爱的${data.receiver_name}：\n\n当你读到这段文字时，应该正站在${data.occasion}的门槛上。还记得${memory}吗？无论未来多远，我都希望你带着温柔和勇气继续前行。\n\n永远爱你的，\n${data.sender_name}`;
};

export default function Home() {
  const [view, setView] = useState<"landing" | "form" | "loading" | "wow">(
    "landing",
  );
  const [formData, setFormData] = useState({
    sender_name: "爸爸",
    receiver_name: "小周",
    occasion: "18岁成人礼",
    tone: "温暖",
    core_memories: "",
  });
  const [loadingText, setLoadingText] = useState("正在生成情感文字…");
  const [generatedText, setGeneratedText] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [isDemo, setIsDemo] = useState(false);

  const displayText = generatedText || buildDemoText(formData);

  const handleStart = () => {
    setIsDemo(false);
    setView("form");
  };

  const handleDemo = () => {
    setIsDemo(true);
    setGeneratedText(buildDemoText(formData));
    setView("loading");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsDemo(false);
    setView("loading");
    setErrorMessage("");

    try {
      const res = await fetch("http://localhost:8000/api/v1/generate_blessing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        throw new Error("API request failed");
      }

      const raw = await res.json();
      if (raw.status !== "success") {
        throw new Error(raw.detail || "Generation failed");
      }

      setGeneratedText(raw.data.generated_text);
    } catch (err: any) {
      console.error(err);
      setErrorMessage(
        "生成失败，请检查后端服务与 API 密钥。已为你展示示例文本。",
      );
      setGeneratedText(buildDemoText(formData));
    }
  };

  useEffect(() => {
    if (view === "loading") {
      const timer1 = setTimeout(() => {
        setLoadingText("正在进行端到端加密…");
      }, 1600);
      const timer2 = setTimeout(() => {
        setLoadingText("已封存至记忆胶囊");
      }, 3200);
      return () => {
        clearTimeout(timer1);
        clearTimeout(timer2);
      };
    }
    setLoadingText("正在生成情感文字…");
  }, [view]);

  const handlePlayVoice = () => {
    if (!window.speechSynthesis) {
      alert("当前浏览器不支持语音合成功能");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(displayText);
    utterance.lang = "zh-CN";
    utterance.rate = 0.92;
    utterance.pitch = 1.0;
    window.speechSynthesis.speak(utterance);
  };

  const handleReset = () => {
    window.speechSynthesis?.cancel();
    setGeneratedText("");
    setErrorMessage("");
    setIsDemo(false);
    setView("landing");
  };

  const containerVariants = {
    hidden: { opacity: 0, y: 24 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.6, ease: "easeOut" },
    },
    exit: {
      opacity: 0,
      y: -16,
      transition: { duration: 0.4, ease: "easeIn" },
    },
  };

  const heroVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.12 },
    },
  };

  const fadeUp = {
    hidden: { opacity: 0, y: 28 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { duration: 0.6, ease: "easeOut" },
    },
  };

  return (
    <main className="relative min-h-screen overflow-hidden text-slate-900 selection:bg-[#f2d8b6] selection:text-slate-900">
      <div className="absolute inset-0">
        <motion.div
          animate={{ y: [0, -20, 0], x: [0, 10, 0] }}
          transition={{ duration: 12, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -top-48 right-[-10%] h-[520px] w-[520px] rounded-full bg-[radial-gradient(circle_at_center,_rgba(196,122,44,0.25),_transparent_60%)] blur-3xl"
        />
        <motion.div
          animate={{ y: [0, 24, 0], x: [0, -12, 0] }}
          transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
          className="absolute -bottom-56 left-[-15%] h-[560px] w-[560px] rounded-full bg-[radial-gradient(circle_at_center,_rgba(15,23,42,0.18),_transparent_60%)] blur-3xl"
        />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(15,23,42,0.06)_1px,transparent_1px),linear-gradient(rgba(15,23,42,0.06)_1px,transparent_1px)] bg-[size:120px_120px] opacity-25" />
        <div className="absolute inset-0 grain opacity-40" />
      </div>

      <div className="relative z-10 flex min-h-screen items-center justify-center px-6 py-12">
        <AnimatePresence mode="wait">
          {view === "landing" && (
            <motion.section
              key="landing"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="w-full max-w-6xl"
            >
              <motion.div
                variants={heroVariants}
                initial="hidden"
                animate="visible"
                className="grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]"
              >
                <div className="space-y-8">
                  <motion.div
                    variants={fadeUp}
                    className="inline-flex items-center gap-3 rounded-full border border-white/80 bg-white/70 px-4 py-2 text-[11px] tracking-[0.28em] text-slate-500 shadow-sm"
                  >
                    <span className="h-2 w-2 rounded-full bg-[#c47a2c]" />
                    AI 遗音 · EternalBond
                  </motion.div>
                  <motion.h1
                    variants={fadeUp}
                    className="font-display text-4xl leading-tight text-slate-900 md:text-6xl"
                  >
                    把爱留给
                    <span className="text-[#c47a2c]">未来某一天</span>
                  </motion.h1>
                  <motion.p
                    variants={fadeUp}
                    className="max-w-xl text-lg text-slate-600"
                  >
                    为家人预留一段语音与文字，让它在他们最需要你的时刻准时抵达。
                  </motion.p>
                  <motion.div
                    variants={fadeUp}
                    className="flex flex-col gap-3 sm:flex-row"
                  >
                    <button
                      onClick={handleStart}
                      className="group relative inline-flex items-center justify-center gap-2 rounded-full bg-slate-900 px-7 py-3 text-sm font-semibold text-white shadow-[0_30px_80px_-40px_rgba(15,23,42,0.9)] transition-all hover:-translate-y-0.5 hover:shadow-[0_30px_90px_-45px_rgba(15,23,42,1)]"
                    >
                      <span className="absolute inset-0 rounded-full bg-[linear-gradient(120deg,rgba(196,122,44,0.9),rgba(255,255,255,0))] opacity-0 transition-opacity group-hover:opacity-100" />
                      <span className="relative flex items-center gap-2">
                        <Sparkles className="h-4 w-4" />
                        创建情感胶囊
                      </span>
                    </button>
                    <button
                      onClick={handleDemo}
                      className="inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-white/70 px-7 py-3 text-sm font-semibold text-slate-700 transition-all hover:-translate-y-0.5 hover:border-slate-300 hover:bg-white"
                    >
                      观看演示
                    </button>
                  </motion.div>
                  <motion.div
                    variants={fadeUp}
                    className="flex flex-wrap gap-5 text-sm text-slate-600"
                  >
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-[#c47a2c]" />
                      端到端加密
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-[#c47a2c]" />
                      定时触达
                    </div>
                    <div className="flex items-center gap-2">
                      <Mic className="h-4 w-4 text-[#c47a2c]" />
                      语音合成
                    </div>
                  </motion.div>
                </div>

                <motion.div variants={fadeUp} className="relative">
                  <motion.div
                    animate={{ y: [0, -10, 0] }}
                    transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
                    className="absolute -top-6 right-0 h-24 w-24 rounded-full bg-[#c47a2c]/20 blur-2xl"
                  />
                  <motion.div
                    animate={{ y: [0, 12, 0] }}
                    transition={{ duration: 8, repeat: Infinity, ease: "easeInOut" }}
                    className="absolute -bottom-10 left-0 h-32 w-32 rounded-full bg-slate-900/10 blur-2xl"
                  />
                  <motion.div
                    animate={{ y: [0, -8, 0] }}
                    transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
                    className="relative rounded-[36px] border border-white/80 bg-white/70 p-8 backdrop-blur-2xl shadow-[0_40px_120px_-60px_rgba(15,23,42,0.55)]"
                  >
                    <div className="flex items-center justify-between text-[11px] tracking-[0.22em] text-slate-500">
                      <span>MEMORY CAPSULE</span>
                      <span className="flex items-center gap-1 text-[10px] tracking-normal">
                        <Lock className="h-3 w-3" />
                        已加密
                      </span>
                    </div>
                    <div className="mt-6 space-y-2">
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-400">
                        触发时刻
                      </p>
                      <h3 className="font-display text-3xl text-slate-900">
                        {formData.occasion}
                      </h3>
                    </div>
                    <div className="mt-6 space-y-4">
                      <div className="flex items-center gap-3">
                        <div className="grid h-10 w-10 place-items-center rounded-full bg-slate-900 text-sm font-semibold text-white">
                          {formData.sender_name.slice(0, 1) || "你"}
                        </div>
                        <div>
                          <p className="text-sm text-slate-800">
                            来自 {formData.sender_name}
                          </p>
                          <p className="text-xs text-slate-500">
                            收件人 {formData.receiver_name}
                          </p>
                        </div>
                      </div>
                      <p className="text-sm leading-relaxed text-slate-600">
                        “
                        {formData.core_memories ||
                          "那年夏天，我们一起仰望星空的时刻。"}
                        ”
                      </p>
                    </div>
                    <div className="mt-8 flex items-center justify-between text-xs text-slate-500">
                      <span>语气：{formData.tone}</span>
                      <span>语音可播放</span>
                    </div>
                  </motion.div>
                </motion.div>
              </motion.div>
            </motion.section>
          )}

          {view === "form" && (
            <motion.section
              key="form"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="w-full max-w-6xl"
            >
              <div className="grid items-start gap-10 lg:grid-cols-[0.9fr_1.1fr]">
                <div className="space-y-6">
                  <div className="flex items-center gap-3 text-xs uppercase tracking-[0.3em] text-slate-500">
                    <span className="h-px w-10 bg-slate-300" />
                    封存记忆
                  </div>
                  <h2 className="font-display text-3xl text-slate-900 md:text-4xl">
                    封存一段情感记忆
                  </h2>
                  <p className="max-w-md text-base leading-relaxed text-slate-600">
                    选择触发时刻与语气，让它在最重要的那一天抵达。
                  </p>
                  <div className="space-y-3 text-sm text-slate-600">
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-[#c47a2c]" />
                      数据端到端加密，只有收件人可读
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-[#c47a2c]" />
                      支持自定义触发时刻
                    </div>
                    <div className="flex items-center gap-2">
                      <Mic className="h-4 w-4 text-[#c47a2c]" />
                      文字可一键生成语音
                    </div>
                  </div>
                </div>

                <div className="rounded-[32px] border border-white/80 bg-white/80 p-8 backdrop-blur-2xl shadow-[0_30px_90px_-60px_rgba(15,23,42,0.6)]">
                  <h3 className="flex items-center gap-2 text-xl font-semibold text-slate-900">
                    <Heart className="h-5 w-5 text-[#c47a2c]" />
                    情感胶囊内容
                  </h3>
                  <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        发送者姓名
                      </label>
                      <input
                        required
                        type="text"
                        value={formData.sender_name}
                        onChange={(e) =>
                          setFormData({ ...formData, sender_name: e.target.value })
                        }
                        className="w-full rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 focus:ring-[#c47a2c]/30"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        接收者姓名
                      </label>
                      <input
                        required
                        type="text"
                        value={formData.receiver_name}
                        onChange={(e) =>
                          setFormData({
                            ...formData,
                            receiver_name: e.target.value,
                          })
                        }
                        className="w-full rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 focus:ring-[#c47a2c]/30"
                        placeholder="例如：小周"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        触发时刻
                      </label>
                      <div className="relative">
                        <Clock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <select
                          value={formData.occasion}
                          onChange={(e) =>
                            setFormData({ ...formData, occasion: e.target.value })
                          }
                          className="w-full appearance-none rounded-2xl border border-slate-200/70 bg-white/70 py-3 pl-10 pr-4 text-sm text-slate-900 transition focus:outline-none focus:ring-2 focus:ring-[#c47a2c]/30"
                        >
                          <option>18岁成人礼</option>
                          <option>大学毕业典礼</option>
                          <option>结婚纪念日</option>
                          <option>人生低谷日</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        情感语气
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {tones.map((tone) => (
                          <button
                            key={tone}
                            type="button"
                            onClick={() => setFormData({ ...formData, tone })}
                            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                              formData.tone === tone
                                ? "bg-slate-900 text-white shadow"
                                : "border border-slate-200 bg-white/60 text-slate-600 hover:bg-white"
                            }`}
                          >
                            {tone}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-semibold text-slate-700">
                        想说的话
                      </label>
                      <textarea
                        required
                        value={formData.core_memories}
                        onChange={(e) =>
                          setFormData({ ...formData, core_memories: e.target.value })
                        }
                        className="h-32 w-full resize-none rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 transition focus:outline-none focus:ring-2 focus:ring-[#c47a2c]/30"
                        placeholder="分享一个你们共同的难忘瞬间…"
                      />
                    </div>
                    <button
                      type="submit"
                      className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-6 py-4 text-sm font-semibold text-white shadow-[0_20px_60px_-35px_rgba(15,23,42,0.9)] transition hover:-translate-y-0.5"
                    >
                      <Send className="h-4 w-4" />
                      生成专属情感资产
                    </button>
                    <p className="text-xs text-slate-500">
                      提交后系统将自动封存并在指定时刻触达收件人。
                    </p>
                  </form>
                </div>
              </div>
            </motion.section>
          )}

          {view === "loading" && (
            <motion.section
              key="loading"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="flex flex-col items-center justify-center text-center"
            >
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
                className="mb-8"
              >
                <div className="relative grid h-28 w-28 place-items-center rounded-full border border-white/80 bg-white/70 shadow-[0_30px_80px_-50px_rgba(15,23,42,0.6)] backdrop-blur-2xl">
                  <Shield className="h-10 w-10 text-slate-900" />
                </div>
              </motion.div>
              <motion.p
                key={loadingText}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="text-lg font-medium text-slate-700"
              >
                {loadingText}
              </motion.p>
              <div className="mt-6 h-1 w-40 overflow-hidden rounded-full bg-slate-200/70">
                <motion.div
                  className="h-full w-1/2 rounded-full bg-[#c47a2c]"
                  animate={{ x: ["-40%", "120%"] }}
                  transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
                />
              </div>
              {loadingText === "已封存至记忆胶囊" && (
                <motion.button
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.4 }}
                  onClick={() => setView("wow")}
                  className="mt-10 flex items-center gap-2 rounded-full bg-[#c47a2c] px-6 py-3 text-sm font-semibold text-white shadow-[0_20px_60px_-35px_rgba(196,122,44,0.8)] transition hover:-translate-y-0.5"
                >
                  快进到未来
                  <FastForward className="h-4 w-4" />
                </motion.button>
              )}
            </motion.section>
          )}

          {view === "wow" && (
            <motion.section
              key="wow"
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="w-full max-w-md"
            >
              {errorMessage && (
                <div className="mb-4 rounded-2xl border border-red-200 bg-red-50/90 p-3 text-xs text-red-700 shadow">
                  {errorMessage}
                </div>
              )}
              <div className="relative overflow-hidden rounded-[2.8rem] border border-white/10 bg-[#0b0f14] p-6 shadow-[0_40px_120px_-60px_rgba(2,6,23,0.8)]">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(196,122,44,0.18),_transparent_55%)]" />
                <div className="relative z-10 flex h-[600px] flex-col pt-10">
                  <div className="text-center">
                    <p className="text-[10px] uppercase tracking-[0.35em] text-slate-400">
                      EternalBond
                    </p>
                    <h3 className="font-display text-5xl text-white">09:41</h3>
                    <p className="mt-2 text-sm text-slate-300">
                      收到一条来自未来的消息
                    </p>
                  </div>

                  <div className="mt-8 flex-1 rounded-[26px] border border-white/10 bg-white/10 p-5 backdrop-blur-xl">
                    <div className="mb-4 flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#c47a2c] text-sm font-bold text-white">
                        {formData.sender_name.slice(0, 1) || "你"}
                      </div>
                      <div>
                        <h4 className="text-sm font-medium text-white">
                          来自：{formData.sender_name}
                        </h4>
                        <p className="text-xs text-slate-400">刚刚</p>
                      </div>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                      {displayText}
                    </p>
                  </div>

                  <div className="mt-6 flex gap-3">
                    <button
                      onClick={handlePlayVoice}
                      className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-[0_20px_60px_-40px_rgba(255,255,255,0.6)] transition hover:-translate-y-0.5"
                    >
                      <Play className="h-4 w-4 fill-slate-900" />
                      播放语音
                    </button>
                    <button
                      onClick={handleReset}
                      className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition hover:bg-white/20"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}
