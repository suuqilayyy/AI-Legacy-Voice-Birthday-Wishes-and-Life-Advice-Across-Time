import os
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from openai import AsyncOpenAI
from dotenv import load_dotenv

# Load .env.local from project root, regardless of current working directory.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
load_dotenv(PROJECT_ROOT / ".env.local")

app = FastAPI(title="AI 遗音 (EternalBond) Anti-Gravity Core")

# Enable CORS for Next.js frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configuration from environment
api_key = os.getenv("OPENAI_API_KEY")
base_url = os.getenv("OPENAI_BASE_URL") or "https://api.openai.com/v1"

# Static frontend assets (HTML/CSS/JS)
static_dir = os.path.join(os.path.dirname(__file__), "static")
app.mount("/static", StaticFiles(directory=static_dir), name="static")
index_path = os.path.join(static_dir, "index.html")

# Serve frontend entry at /
@app.get("/", include_in_schema=False)
async def root():
    if not os.path.exists(index_path):
        raise HTTPException(status_code=404, detail="Frontend index.html not found")
    return FileResponse(index_path)

# Initialize OpenAI Client
client = AsyncOpenAI(
    api_key=api_key or "DUMMY_KEY_IF_MISSING",
    base_url=base_url
)

class BlessingRequest(BaseModel):
    sender_name: str
    receiver_name: str
    occasion: str
    tone: str
    core_memories: str

@app.get("/api/v1/get_prompts")
async def get_prompts():
    """
    模块 A：引导式记忆萃取引擎 (Interview Prompting)
    """
    return {
        "status": "success",
        "data": [
            "你还记得你们一起经历过最惊险/有趣的一次旅行吗？",
            "Ta 身上最让你骄傲的一个特质是什么？请举个具体的例子。"
        ]
    }

@app.post("/api/v1/generate_blessing")
async def generate_blessing(req: BlessingRequest):
    """
    模块 B：防幻觉情感生成引擎 (Anti-Hallucination Generation)
    """
    if not api_key:
        # Demo mode: allow UI to work without OPENAI_API_KEY.
        # We only reuse user-provided input to avoid hallucinating details.
        core = (req.core_memories or "").strip().replace("\r\n", "\n")
        demo_text = (
            "演示模式：未配置 OPENAI_API_KEY，因此使用本地占位文本生成。\n\n"
            f"发送者 {req.sender_name} 想把这份{req.tone}的情感送给接收者 {req.receiver_name}。\n"
            f"触发时刻：{req.occasion}\n"
            f"核心记忆：{core}\n\n"
            "如果你想要真实 AI 寄语，请在项目根目录 `.env.local` 中填写 OPENAI_API_KEY。"
        ).strip()
        # Keep the text reasonably sized for UI/audio.
        if len(demo_text) > 900:
            demo_text = demo_text[:900] + "…"
        return {"status": "success", "data": {"generated_text": demo_text, "tokens_consumed": 0, "demo": True}}
        
    system_prompt = (
        "你是一个传递真实情感的代理。你只能基于用户提供的 core_memories 进行情感渲染。"
        "绝对禁止捏造任何未提及的人物、事件、时间线或物品。"
        "如果不确定如何延展，请保持克制与简短。"
    )
    
    user_prompt = f"""
发送者: {req.sender_name}
接收者: {req.receiver_name}
引发时刻: {req.occasion}
情感基调: {req.tone}
核心记忆: {req.core_memories}

请以上述设定和发送者的口吻，生成一段跨时空情感寄语（约150字左右），适合语音朗读。
"""
    
    try:
        response = await client.chat.completions.create(
            model="gpt-5.4",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            temperature=0.7,
            max_tokens=300
        )
        
        generated_text = response.choices[0].message.content.strip()
        tokens_consumed = response.usage.total_tokens if response.usage else 0
        
        return {
            "status": "success",
            "data": {
                "generated_text": generated_text,
                "tokens_consumed": tokens_consumed
            }
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"OpenAI Generation Error: {str(e)}")
