import json
import os
import threading
import httpx
import asyncio
from typing import List, Dict, Any, Optional, AsyncGenerator
from uuid import UUID
from fastapi import HTTPException
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from openai import AsyncOpenAI
from groq import AsyncGroq, RateLimitError
import google.generativeai as genai

from app.clock import start_of_month, start_of_today
from app.config import settings

class TokenUsage:
    def __init__(self, prompt_tokens: int, completion_tokens: int, total_tokens: int):
        self.promptTokens = prompt_tokens
        self.completionTokens = completion_tokens
        self.totalTokens = total_tokens

class LLMResponse:
    def __init__(self, content: str, usage: Optional[TokenUsage] = None, finish_reason: Optional[str] = None):
        self.content = content
        self.usage = usage
        self.finishReason = finish_reason

class StreamChunk:
    def __init__(self, content: str, done: bool, usage: Optional[TokenUsage] = None):
        self.content = content
        self.done = done
        self.usage = usage

# ==================== LLM Providers ====================

class GroqLLMProvider:
    provider = "groq"
    
    def __init__(self, config: dict):
        self.model = config.get("model") or getattr(settings, "GROQ_MODEL", None) or "qwen/qwen3.8-27b"
        self.api_key = config.get("apiKey") or settings.GROQ_API_KEY
        self.client = AsyncGroq(api_key=self.api_key)
        self.temperature = config.get("temperature", 0.4)
        self.max_tokens = config.get("maxTokens", 2048)

    async def generate(self, prompt: str, options: dict = None) -> LLMResponse:
        opts = options or {}
        model = opts.get("model") or self.model
        max_tokens = opts.get("maxTokens", self.max_tokens)
        
        # qwen/qwen3.8-27b has a hard limit of 1000 output tokens per minute on Groq
        if "qwen" in model.lower() and max_tokens > 1000:
            max_tokens = 1000

        fallback_models = ["openai/gpt-oss-120b", "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
        models_to_try = [model] + [m for m in fallback_models if m != model]

        last_error = None
        for current_model in models_to_try:
            current_max_tokens = 1000 if ("qwen" in current_model.lower() and max_tokens > 1000) else max_tokens
            try:
                chat_completion = await self.client.chat.completions.create(
                    model=current_model,
                    messages=[{"role": "user", "content": prompt}],
                    temperature=opts.get("temperature", self.temperature),
                    max_tokens=current_max_tokens
                )
                choice = chat_completion.choices[0]
                usage = None
                if chat_completion.usage:
                    usage = TokenUsage(
                        prompt_tokens=chat_completion.usage.prompt_tokens,
                        completion_tokens=chat_completion.usage.completion_tokens,
                        total_tokens=chat_completion.usage.total_tokens
                    )
                return LLMResponse(
                    content=choice.message.content or "",
                    usage=usage,
                    finish_reason=choice.finish_reason
                )
            except Exception as e:
                err_str = str(e)
                last_error = e
                # If rate limit or token limit exceeded, try fallback model
                if "429" in err_str or "rate_limit" in err_str.lower() or "limit" in err_str.lower():
                    print(f"Groq model {current_model} rate limited or exceeded limit, trying fallback...")
                    continue
                else:
                    print(f"Groq generation error with {current_model}: {err_str}")
                    break

        print(f"All Groq models failed. Last error: {str(last_error)}")
        raise Exception(f"Groq generation failed: {str(last_error)}")

    async def generate_stream(self, prompt: str, options: dict = None) -> AsyncGenerator[StreamChunk, None]:
        opts = options or {}
        try:
            stream = await self._open_stream(prompt, opts)
            async for chunk in stream:
                if not chunk.choices:
                    continue
                delta = chunk.choices[0].delta.content or ""
                done = chunk.choices[0].finish_reason is not None
                yield StreamChunk(content=delta, done=done)
        except Exception as e:
            print(f"Groq streaming error: {str(e)}")
            raise Exception(f"Groq streaming failed: {str(e)}")

    async def is_available(self) -> bool:
        try:
            await self.client.models.list()
            return True
        except Exception:
            return False

    def estimate_tokens(self, text: str) -> int:
        return -(-len(text) // 4)


    async def _open_stream(self, prompt: str, opts: dict):
        """Every model has a limit of its own, so another one can answer while the first is busy."""
        models = list(dict.fromkeys([opts.get("model") or self.model, "openai/gpt-oss-120b", "openai/gpt-oss-20b"]))
        for model in models:
            try:
                return await self.client.chat.completions.create(
                    model=model,
                    messages=[{"role": "user", "content": prompt}],
                    temperature=opts.get("temperature", self.temperature),
                    max_tokens=opts.get("maxTokens", self.max_tokens),
                    stream=True
                )
            except RateLimitError:
                if model == models[-1]:
                    raise
                print(f"Groq model {model} is busy, trying the next one")


class OpenAILLMProvider:
    provider = "openai"

    def __init__(self, config: dict):
        self.model = config.get("model") or "gpt-4o-mini"
        self.api_key = config.get("apiKey") or settings.OPENAI_API_KEY
        self.client = AsyncOpenAI(api_key=self.api_key)
        self.temperature = config.get("temperature", 0.4)
        self.max_tokens = config.get("maxTokens", 2048)

    async def generate(self, prompt: str, options: dict = None) -> LLMResponse:
        opts = options or {}
        try:
            chat_completion = await self.client.chat.completions.create(
                model=opts.get("model") or self.model,
                messages=[{"role": "user", "content": prompt}],
                temperature=opts.get("temperature", self.temperature),
                max_tokens=opts.get("maxTokens", self.max_tokens)
            )
            choice = chat_completion.choices[0]
            usage = None
            if chat_completion.usage:
                usage = TokenUsage(
                    prompt_tokens=chat_completion.usage.prompt_tokens,
                    completion_tokens=chat_completion.usage.completion_tokens,
                    total_tokens=chat_completion.usage.total_tokens
                )
            return LLMResponse(
                content=choice.message.content or "",
                usage=usage,
                finish_reason=choice.finish_reason
            )
        except Exception as e:
            print(f"OpenAI generation error: {str(e)}")
            raise Exception(f"OpenAI generation failed: {str(e)}")

    async def generate_stream(self, prompt: str, options: dict = None) -> AsyncGenerator[StreamChunk, None]:
        opts = options or {}
        try:
            stream = await self.client.chat.completions.create(
                model=opts.get("model") or self.model,
                messages=[{"role": "user", "content": prompt}],
                temperature=opts.get("temperature", self.temperature),
                max_tokens=opts.get("maxTokens", self.max_tokens),
                stream=True
            )
            async for chunk in stream:
                delta = chunk.choices[0].delta.content or ""
                done = chunk.choices[0].finish_reason is not None
                yield StreamChunk(content=delta, done=done)
        except Exception as e:
            print(f"OpenAI streaming error: {str(e)}")
            raise Exception(f"OpenAI streaming failed: {str(e)}")

    async def is_available(self) -> bool:
        try:
            await self.client.models.retrieve(self.model)
            return True
        except Exception:
            return False

    def estimate_tokens(self, text: str) -> int:
        return -(-len(text) // 4)

# ==================== Embedding Providers ====================

class OpenAIEmbeddingProvider:
    provider = "openai"

    def __init__(self, config: dict):
        self.model = config.get("model") or "text-embedding-3-small"
        self.dimensions = config.get("dimensions") or 1536
        self.api_key = config.get("apiKey") or settings.OPENAI_API_KEY
        self.client = AsyncOpenAI(api_key=self.api_key)

    async def embed(self, text: str) -> dict:
        try:
            response = await self.client.embeddings.create(
                model=self.model,
                input=text,
                dimensions=self.dimensions
            )
            return {
                "embedding": response.data[0].embedding,
                "usage": {"totalTokens": response.usage.total_tokens} if response.usage else None
            }
        except Exception as e:
            print(f"OpenAI embedding error: {str(e)}")
            raise Exception(f"OpenAI embedding failed: {str(e)}")

    async def embed_batch(self, texts: List[str]) -> dict:
        try:
            batch_size = 100
            all_embeddings = []
            total_tokens = 0
            
            for i in range(0, len(texts), batch_size):
                batch = texts[i : i + batch_size]
                response = await self.client.embeddings.create(
                    model=self.model,
                    input=batch,
                    dimensions=self.dimensions
                )
                all_embeddings.extend([d.embedding for d in response.data])
                if response.usage:
                    total_tokens += response.usage.total_tokens
                    
            return {
                "embeddings": all_embeddings,
                "usage": {"totalTokens": total_tokens}
            }
        except Exception as e:
            print(f"OpenAI batch embedding error: {str(e)}")
            raise Exception(f"OpenAI batch embedding failed: {str(e)}")

    async def is_available(self) -> bool:
        try:
            await self.embed("test")
            return True
        except Exception:
            return False


class GeminiEmbeddingProvider:
    provider = "gemini"

    def __init__(self, config: dict):
        self.model = config.get("model") or "models/gemini-embedding-001"
        self.dimensions = 3072
        self.api_key = config.get("apiKey") or settings.GEMINI_API_KEY
        genai.configure(api_key=self.api_key)

    async def embed(self, text: str) -> dict:
        try:
            loop = asyncio.get_event_loop()
            response = await loop.run_in_executor(
                None,
                lambda: genai.embed_content(
                    model=self.model,
                    content=text,
                    task_type="retrieval_document"
                )
            )
            return {
                "embedding": response["embedding"]
            }
        except Exception as e:
            print(f"Gemini embedding error: {str(e)}")
            raise Exception(f"Gemini embedding failed: {str(e)}")

    async def embed_batch(self, texts: List[str]) -> dict:
        try:
            loop = asyncio.get_event_loop()
            response = await loop.run_in_executor(
                None,
                lambda: genai.embed_content(
                    model=self.model,
                    content=texts,
                    task_type="retrieval_document"
                )
            )
            return {
                "embeddings": response["embedding"]
            }
        except Exception as e:
            print(f"Gemini batch embedding error: {str(e)}")
            raise Exception(f"Gemini batch embedding failed: {str(e)}")

    async def is_available(self) -> bool:
        try:
            await self.embed("test")
            return True
        except Exception:
            return False


class NvidiaEmbeddingProvider:
    provider = "nvidia"

    def __init__(self, config: dict):
        self.model = config.get("model") or "baai/bge-m3"
        self.dimensions = 1024
        self.api_key = config.get("apiKey") or settings.NVIDIA_API_KEY
        self.base_url = config.get("baseUrl") or "https://integrate.api.nvidia.com/v1"
        print("🟢 NVIDIA Embedding Provider initialized")

    async def embed(self, text: str) -> dict:
        return await self.embed_with_type(text, "query")

    async def embed_with_type(self, text: str, input_type: str) -> dict:
        try:
            headers = {
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json"
            }
            payload = {
                "input": [text],
                "model": self.model,
                "encoding_format": "float",
                "input_type": input_type
            }
            async with httpx.AsyncClient(timeout=60.0) as client:
                res = await client.post(f"{self.base_url}/embeddings", json=payload, headers=headers)
                if res.status_code != 200:
                    raise Exception(f"NVIDIA API error: {res.status_code} - {res.text}")
                
                data = res.json()
                embedding = data["data"][0]["embedding"]
                total_tokens = data.get("usage", {}).get("total_tokens")
                return {
                    "embedding": embedding,
                    "usage": {"totalTokens": total_tokens} if total_tokens else None
                }
        except Exception as e:
            print(f"NVIDIA embedding error: {str(e)}")
            raise Exception(f"NVIDIA embedding failed: {str(e)}")

    async def embed_batch(self, texts: List[str]) -> dict:
        try:
            batch_size = 50
            all_embeddings = []
            total_tokens = 0
            
            headers = {
                "Authorization": f"Bearer {self.api_key}",
                "Content-Type": "application/json"
            }
            
            for i in range(0, len(texts), batch_size):
                batch = texts[i : i + batch_size]
                payload = {
                    "input": batch,
                    "model": self.model,
                    "encoding_format": "float",
                    "input_type": "passage"
                }
                
                async with httpx.AsyncClient(timeout=60.0) as client:
                    res = await client.post(f"{self.base_url}/embeddings", json=payload, headers=headers)
                    if res.status_code != 200:
                        raise Exception(f"NVIDIA API error: {res.status_code} - {res.text}")
                    
                    data = res.json()
                    sorted_data = sorted(data["data"], key=lambda item: item["index"])
                    all_embeddings.extend([item["embedding"] for item in sorted_data])
                    
                    total_tokens += data.get("usage", {}).get("total_tokens", 0)

            return {
                "embeddings": all_embeddings,
                "usage": {"totalTokens": total_tokens}
            }
        except Exception as e:
            print(f"NVIDIA batch embedding error: {str(e)}")
class FastEmbedEmbeddingProvider:
    provider = "fastembed"

    _models: Dict[str, Any] = {}
    _load_lock = threading.Lock()

    def __init__(self, config: dict = None):
        cfg = config or {}
        model_name = cfg.get("model") or getattr(settings, "EMBEDDING_MODEL", None) or "BAAI/bge-large-en-v1.5"
        self.model_name = model_name
        self.dimensions = 1024 if "large" in self.model_name else (384 if "small" in self.model_name else 768)
        print(f"🟢 FastEmbed Embedding Provider ready ({self.model_name}, dim={self.dimensions}, loads on first use)")

    @property
    def model(self):
        """Loaded on first use and shared. It is over 1 GB, and starting the app must not wait for it.
        The cache is outside the temp folder, which gets cleaned and would mean downloading it again."""
        with self._load_lock:
            if self.model_name not in self._models:
                from fastembed import TextEmbedding
                cache_dir = os.getenv("FASTEMBED_CACHE_PATH") or os.path.join(os.path.expanduser("~"), ".cache", "fastembed")
                self._models[self.model_name] = TextEmbedding(model_name=self.model_name, cache_dir=cache_dir)
            return self._models[self.model_name]

    async def embed(self, text: str) -> dict:
        import asyncio
        loop = asyncio.get_event_loop()
        embeddings = await loop.run_in_executor(None, lambda: list(self.model.embed([text])))
        return {
            "embedding": embeddings[0].tolist(),
            "usage": None
        }

    async def embed_batch(self, texts: List[str]) -> dict:
        import asyncio
        loop = asyncio.get_event_loop()
        embeddings = await loop.run_in_executor(None, lambda: [e.tolist() for e in self.model.embed(texts)])
        return {
            "embeddings": embeddings,
            "usage": None
        }

    async def is_available(self) -> bool:
        return True

# ==================== Factory Helpers ====================

def create_llm_provider(config: dict):
    provider = config.get("provider")
    if provider == "openai":
        return OpenAILLMProvider(config)
    elif provider == "groq":
        return GroqLLMProvider(config)
    else:
        raise ValueError(f"Unknown LLM provider: {provider}")

def create_embedding_provider(config: dict):
    provider = config.get("provider")
    if provider == "openai":
        return OpenAIEmbeddingProvider(config)
    elif provider == "gemini":
        return GeminiEmbeddingProvider(config)
    elif provider == "nvidia":
        return NvidiaEmbeddingProvider(config)
    elif provider == "fastembed" or provider == "local":
        return FastEmbedEmbeddingProvider(config)
    else:
        # Fallback to FastEmbed
        return FastEmbedEmbeddingProvider(config)

# ==================== Provider Managers ====================

class LLMProviderManager:
    def __init__(self, primary_config: dict, fallback_config: dict = None):
        self.primary = create_llm_provider(primary_config)
        self.fallback = create_llm_provider(fallback_config) if fallback_config else None
        self.use_fallback = False
        self.consecutive_failures = 0
        self.max_failures = 3
        print(f"🤖 Primary LLM: {primary_config.get('provider')}/{primary_config.get('model')}")

    @property
    def current_provider(self):
        return self.fallback if (self.use_fallback and self.fallback) else self.primary

    async def generate(self, prompt: str, options: dict = None) -> LLMResponse:
        try:
            res = await self.current_provider.generate(prompt, options)
            self.consecutive_failures = 0
            return res
        except Exception as e:
            self.consecutive_failures += 1
            if self.consecutive_failures >= self.max_failures and self.fallback:
                print("🔄 Switching to fallback LLM provider")
                self.use_fallback = True
                self.consecutive_failures = 0
                return await self.fallback.generate(prompt, options)
            raise e

    async def generate_stream(self, prompt: str, options: dict = None) -> AsyncGenerator[StreamChunk, None]:
        try:
            async for chunk in self.current_provider.generate_stream(prompt, options):
                yield chunk
            self.consecutive_failures = 0
        except Exception as e:
            self.consecutive_failures += 1
            if self.consecutive_failures >= self.max_failures and self.fallback:
                print("🔄 Switching to fallback LLM provider for stream")
                self.use_fallback = True
                self.consecutive_failures = 0
                async for chunk in self.fallback.generate_stream(prompt, options):
                    yield chunk
            else:
                raise e


class EmbeddingProviderManager:
    def __init__(self, primary_config: dict, fallback_config: dict = None):
        self.primary = create_embedding_provider(primary_config)
        self.fallback = create_embedding_provider(fallback_config) if fallback_config else None
        self.use_fallback = False
        self.consecutive_failures = 0
        self.max_failures = 3
        print(f"📊 Primary embeddings: {primary_config.get('provider')}/{primary_config.get('model')}")

    @property
    def current_provider(self):
        return self.fallback if (self.use_fallback and self.fallback) else self.primary

    @property
    def dimensions(self) -> int:
        return self.current_provider.dimensions

    async def embed(self, text: str) -> dict:
        try:
            res = await self.current_provider.embed(text)
            self.consecutive_failures = 0
            return res
        except Exception as e:
            self.consecutive_failures += 1
            if self.consecutive_failures >= self.max_failures and self.fallback:
                print("🔄 Switching to fallback embedding provider")
                self.use_fallback = True
                self.consecutive_failures = 0
                return await self.fallback.embed(text)
            raise e

    async def embed_batch(self, texts: List[str]) -> dict:
        try:
            res = await self.current_provider.embed_batch(texts)
            self.consecutive_failures = 0
            return res
        except Exception as e:
            self.consecutive_failures += 1
            if self.consecutive_failures >= self.max_failures and self.fallback:
                print("🔄 Switching to fallback embedding provider for batch")
                self.use_fallback = True
                self.consecutive_failures = 0
                return await self.fallback.embed_batch(texts)
            raise e


class UsageTracker:
    """Logs LLM usage and enforces per-user quotas."""

    @staticmethod
    async def check_quota(user_id: Optional[str], db: AsyncSession) -> bool:
        """Returns True if user is within quota, raises 429 if exceeded."""
        if not user_id:
            return True
        try:
            uid = UUID(str(user_id))
        except (ValueError, TypeError):
            return True

        from app.models.models import User, LLMUsageLog

        user = await db.get(User, uid)
        if not user:
            return True

        # Check daily limit
        if user.llmDailyLimit is not None and user.llmDailyLimit > 0:
            today_start = start_of_today()
            daily_count = await db.execute(
                select(func.count(LLMUsageLog.id))
                .where(LLMUsageLog.userId == uid)
                .where(LLMUsageLog.createdAt >= today_start)
            )
            count = daily_count.scalar() or 0
            if count >= user.llmDailyLimit:
                raise HTTPException(
                    status_code=429,
                    detail=f"Daily LLM limit reached ({user.llmDailyLimit} calls/day). Please contact your administrator."
                )

        # Check monthly limit
        if user.llmMonthlyLimit is not None and user.llmMonthlyLimit > 0:
            month_start = start_of_month()
            monthly_count = await db.execute(
                select(func.count(LLMUsageLog.id))
                .where(LLMUsageLog.userId == uid)
                .where(LLMUsageLog.createdAt >= month_start)
            )
            count = monthly_count.scalar() or 0
            if count >= user.llmMonthlyLimit:
                raise HTTPException(
                    status_code=429,
                    detail=f"Monthly LLM limit reached ({user.llmMonthlyLimit} calls/month). Please contact your administrator."
                )

        return True

    @staticmethod
    async def log_usage(
        user_id: Optional[str],
        feature: str,
        model: Optional[str],
        usage: Optional[TokenUsage],
        db: AsyncSession
    ):
        """Record an LLM call in the usage log."""
        if not user_id:
            return
        try:
            uid = UUID(str(user_id))
        except (ValueError, TypeError):
            return

        from app.models.models import LLMUsageLog

        log = LLMUsageLog(
            userId=uid,
            feature=feature,
            model=model or "default",
            promptTokens=usage.promptTokens if usage else 0,
            completionTokens=usage.completionTokens if usage else 0,
            totalTokens=usage.totalTokens if usage else 0,
        )
        db.add(log)
        try:
            await db.commit()
        except Exception as e:
            await db.rollback()
            print(f"⚠️ Failed to record LLM usage: {str(e)}")

