# EternalBond 数字人接入说明

## 产品定位

数字人不是一个装饰头像，而是「未来信使」的最终载体：用户留下真实记忆、人生建议、祝福文本和一张纪念照，系统生成声音，再驱动照片成为可播放、可下载的视频。核心原则仍然是防幻觉、尊重真实记忆、让未来某个时刻收到的人感到被认真陪伴。

## 技术链路

1. `POST /api/v1/generate_blessing` 使用 OpenAI 生成克制、可朗读的寄语。
2. `POST /api/v1/digital_human/render` 接收正脸照片和寄语文本。
3. 可选上传声音样本并建立声音档案；Chatterbox 可用时执行零样本声音克隆，否则明确回退到系统声线。
4. `AVATAR_ENGINE=auto` 优先选择 MuseTalk 1.5，其次 SadTalker，最后使用 FFmpeg 兼容视频保底。
5. 前端优先通过 `WS /ws/digital-human/{job_id}` 接收实时进度，同时保留 REST 轮询兜底。

SadTalker 是当前本机稳定成片链路；MuseTalk 使用常驻 worker，第一次加载模型后不再为每条消息重复加载，适合后续低延迟对话式数字人。相关适配来自 MIT 许可的 `PunithVT/ai-avatar-system`，详见根目录 `THIRD_PARTY_NOTICES.md`。

## 环境变量

复制 `.env.local.example` 为 `.env.local`，至少设置：

```env
OPENAI_API_KEY=sk-your-key
OPENAI_BASE_URL=https://api.openai.com/v1
OPENAI_TEXT_MODEL=gpt-5.4
OPENAI_TTS_MODEL=gpt-4o-mini-tts
OPENAI_TTS_VOICE=alloy

AVATAR_ENGINE=auto
MUSETALK_DIR=third_party/MuseTalk
MUSETALK_PYTHON=
MUSETALK_FLOAT16=true

SADTALKER_DIR=third_party/SadTalker
SADTALKER_PYTHON=third_party/SadTalker/.venv/Scripts/python.exe
SADTALKER_CHECKPOINT_DIR=third_party/SadTalker/checkpoints
SADTALKER_CPU=false
MEDIA_ROOT=generated
```

## 安装 SadTalker

Windows:

```powershell
.\scripts\setup_sadtalker.ps1
```

CPU-only:

```powershell
.\scripts\setup_sadtalker.ps1 -CpuOnly
```

macOS / Linux:

```bash
bash scripts/setup_sadtalker.sh
```

SadTalker 依赖 PyTorch、ffmpeg 和模型权重，首次安装会比较久。脚本会克隆 OpenTalker/SadTalker、创建独立虚拟环境、下载 checkpoints，并把路径写回 `.env.local`。

## 可选安装 MuseTalk 与声音克隆

Windows 安装 MuseTalk 1.5（模型约数 GB，建议 NVIDIA GPU）：

```powershell
.\scripts\setup_musetalk.ps1 -Python python
```

安装 Chatterbox 声音克隆：

```powershell
pip install -r requirements-avatar.txt
```

这两项没有安装时产品仍可运行：`auto` 会使用 SadTalker，声音会使用 OpenAI TTS 或 Windows SAPI。接口返回的 `active_engine`、`voice_cloned` 和回退原因是答辩时判断真实运行状态的依据。

## 启动

后端：

```bash
pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

前端：

```bash
cd web
npm install
npm run dev
```

浏览器访问 `http://localhost:3000`。

## 接口速查

- `GET /api/v1/health`：后端、OpenAI、SadTalker 状态。
- `GET /api/v1/digital_human/config`：数字人配置。
- `GET/POST /api/v1/voice_profiles`：列出或上传声音档案。
- `DELETE /api/v1/voice_profiles/{profile_id}`：删除声音档案。
- `POST /api/v1/generate_blessing`：生成寄语文本。
- `POST /api/v1/generate_speech`：只生成 TTS 音频。
- `POST /api/v1/digital_human/render`：上传照片并创建数字人任务。
- `GET /api/v1/digital_human/jobs/{job_id}`：查询任务进度和媒体链接。
- `WS /ws/digital-human/{job_id}`：实时推送任务变化。

## 交付物路径

生成资产默认写入：

```text
generated/digital_humans/{job_id}/
```

声音档案默认写入 `generated/voice_profiles/{profile_id}/`。任务目录中的 `job.json` 会记录请求引擎、实际引擎、声音克隆是否生效以及回退原因；`digital_human.mp4` 是最终可交付视频。
