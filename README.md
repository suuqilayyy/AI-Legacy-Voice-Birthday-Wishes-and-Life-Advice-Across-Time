# AI 遗音 (EternalBond) - 全栈 MVP 🚀

> 让爱在未来的重要时刻准时触达。一款跨越时光的情感胶囊，结合 AI 动态情感增强与基于浏览器的语音模拟，为用户打造数字遗产保存方案。

---

## 🏗️ 架构概览 (Anti-Gravity Core V1.0)
本系统采用完全解耦的架构，前端和后端职责分离：
- **后端 (核心引擎层)**: Python 3.10+ & FastAPI 
  - 通过预设护栏 (Guardrails) 和 System Prompt，与大语言模型 (默认: GPT-5.4 / GPT-4o) 对接，进行安全的情感文本生成。
- **前端 (交互与展示层)**: Next.js 14 & Tailwind CSS & Framer Motion
  - SPA 单页富交互体验，通过平滑动画实现情感寄语生成的全链路引导。
  - 内置 Web Speech API 模拟真人发音播报，完成情感包裹的“开箱时刻 (Wow Moment)”。

---

## 🛠️ 环境依赖
为了能顺利在本地跑通该项目，请确保你拥有以下基本环境：
- [Node.js](https://nodejs.org/) (用于运行 Next.js 前端，必须 v18 或以上版本)
- Python 3.10+ (如果你选择在本地原生运行后端)
- [Docker & Docker Compose](https://www.docker.com/) (推荐的后端运行方式)

---

## ⚙️ 第一步：配置环境变量

在项目**根目录**下（即与 `docker-compose.yml` 平级的目录），创建或确保已有配置文件 `.env.local`。你需要在这个文件中配置对接大模型的 API 密钥和地址：

```env
# 对接 OpenAI 兼容格式的模型接口
OPENAI_API_KEY=sk-你的API密钥
# 必须配置 BaseURL，通常是中转服务或者官方接口
OPENAI_BASE_URL=https://api.openai.com/v1
```

> **注意**：前端不需要直接配置这个 Key，请求会统一发往本地后端，由 FastAPI 核心引擎代理请求大模型，彻底避免密钥泄漏风险。

---

## 🚀 第二步：启动 API 核心后台 (2 选 1)

你可以使用 Docker 一键启动，或者使用本地 Python 原生启动。**服务将会运行在本地的 `8000` 端口。**

### 方案 A: 使用 Docker 启动配置 (推荐)
打开终端，进入项目根目录：
```bash
docker-compose up --build -d
```
> *启动后，你可以通过 `http://localhost:8000/docs` 访问 FastAPI 的自动化接口文档。*

### 方案 B: 使用原生 Python 启动 
如果你想方便地修改后端代码，可以用原生 Python：
```bash
# 1. 安装项目依赖
pip install -r requirements.txt

# 2. 启动服务 (带热更新)
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

---

## 🖥️ 第三步：启动前端沉浸式应用

核心后台成功启动后，打开一个新的终端窗口：

```bash
# 1. 进入前端目录
cd web

# 2. 安装全部 NPM 依赖 (已使用了 shadcn, framer-motion 等高颜 UI 库)
npm install

# 3. 启动开发服务器
npm run dev
```

启动完成后，请在浏览器中打开： **[http://localhost:3000](http://localhost:3000)**

---

## 💡 使用指南与体验流程

现在你可以开始体验这款数字遗产纪念系统的全流程：

1. **着陆页 (Landing)**：进入项目后，你将看到充满科技感和温暖元素的入口，点击“创建情感胶囊”。
2. **信息录入 (Form)**：
   - 填写发送者和接收人昵称
   - 选取“触发时刻”（例如18岁成年礼）
   - 选取“情感基调”（温暖 / 严厉 / 幽默，将会严格影响 AI 输出口吻）
   - 输入一段最刻骨铭心的核心记忆。这是引擎防幻觉系统运作的基础，AI 绝不会捏造任何未提及的人物或细节！
3. **处理与加密 (Loading)**：提交后会通过过渡动画提示用户进入处理、端到端加密状态。
4. **Wow Moment (未来视界)**：
   - 你将穿越到未来设定的某一天，看到一个拟真的“手机锁屏”消息界面。
   - 点击 **[播放语音]** 按钮，系统会调用基于浏览器 Web Speech API 的原生语音朗读寄语录音。
   - 享受超时空的感动吧。

---

> _“技术不仅要追求效率，更应该在某些时刻，抚慰人心。”_ - AI 遗音 MVP 研发组
