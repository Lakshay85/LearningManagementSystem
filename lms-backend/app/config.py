from typing import Literal, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field

class Settings(BaseSettings):
    # Database Configuration
    DATABASE_HOST: str = "localhost"
    DATABASE_PORT: int = 5432
    DATABASE_USER: str = "postgres"
    DATABASE_PASSWORD: str = "root"
    DATABASE_NAME: str = "lms"

    # JWT Configuration
    JWT_ACCESS_SECRET: str = "your-access-secret-change-in-production"
    JWT_REFRESH_SECRET: str = "your-refresh-secret-change-in-production"

    # Server Configuration
    PORT: int = 3000
    NODE_ENV: str = "development"

    # Storage Configuration
    STORAGE_PROVIDER: str = "imagekit"
    STORAGE_LOCAL_PATH: str = "uploads"
    STORAGE_BASE_URL: str = "http://localhost:3000"
    PRIVATE_FILES_PATH: str = "private_files"  # homework; never on the public CDN

    # ImageKit Configuration
    IMAGEKIT_PUBLIC_KEY: str = ""
    IMAGEKIT_PRIVATE_KEY: str = ""
    IMAGEKIT_URL_ENDPOINT: str = ""

    # Razorpay (TEST mode only: keys must start with rzp_test_)
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    # Email. Without SMTP_HOST, emails are saved to EMAIL_OUTBOX instead of being sent (not in production)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_SECURITY: Literal["starttls", "ssl", "none"] = "starttls"
    EMAIL_FROM: str = ""
    EMAIL_FROM_NAME: str = "LMS Enterprise"
    EMAIL_OUTBOX: str = "outbox"
    FRONTEND_URL: str = "http://localhost:5173"  # where the links in emails lead
    NEW_LESSON_DELAY_SECONDS: int = 300  # lessons added within this time go into one message

    # CORS
    ALLOWED_ORIGINS: str = "http://localhost:5173,http://localhost:3000,http://localhost:8080,http://localhost:5174"

    # ==================== LLM Provider Configuration ====================
    LLM_PROVIDER: str = "groq"
    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: str = "qwen/qwen3.8-27b"

    OPENAI_API_KEY: Optional[str] = None
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_EMBEDDING_MODEL: str = "text-embedding-3-small"

    EMBEDDING_PROVIDER: str = "fastembed"
    NVIDIA_API_KEY: Optional[str] = None
    EMBEDDING_MODEL: str = "BAAI/bge-large-en-v1.5"

    GEMINI_API_KEY: Optional[str] = None
    GEMINI_EMBEDDING_MODEL: str = "models/gemini-embedding-001"
    EMBEDDING_DIMENSIONS: int = 1024

    # ==================== RAG Configuration ====================
    CHUNKING_STRATEGY: str = "RECURSIVE"
    CHUNK_SIZE: int = 500
    CHUNK_OVERLAP: int = 100
    MIN_CHUNK_SIZE: int = 100
    SENTENCE_OVERLAP: int = 2
    USE_STRUCTURED_PIPELINE: bool = True

    SEARCH_MODE: str = "hybrid"
    TOP_K: int = 10
    ENABLE_RERANKING: bool = True
    RERANK_TOP_K: int = 10

    SIMILARITY_THRESHOLD: float = 0.30
    FALLBACK_SIMILARITY_THRESHOLD: float = 0.20
    MIN_CONTEXT_LENGTH: int = 50
    MIN_QUERY_WORDS_FOR_REFINEMENT: int = 4

    # ==================== Queue & Intent Configuration ====================
    INGESTION_CONCURRENCY: int = 2
    MAX_FILE_SIZE_MB: int = 50

    USE_INTENT_DETECTION: bool = True
    INTENT_CACHE_TTL_MS: int = 300000
    INTENT_CACHE_MAX_SIZE: int = 1000
    INTENT_CONFIDENCE_THRESHOLD: float = 0.7
    MAX_QUERY_LENGTH: int = 5000
    CONVERSATION_HISTORY_SIZE: int = 10

    # ==================== Background worker, transcripts and study tools ====================
    RUN_WORKER: bool = True  # False when `python -m app.worker` runs as its own process
    WORKER_POLL_SECONDS: int = 15
    WORK_PATH: str = "work"  # audio of the video being transcribed; safe to delete while the app is stopped
    TRANSCRIPTION_MODEL: str = "whisper-large-v3"
    STUDY_MODEL: str = "openai/gpt-oss-120b"

    # Logging
    LOG_LEVEL: str = "info"
    JSON_LOGS: bool = False

    @property
    def async_database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.DATABASE_USER}:{self.DATABASE_PASSWORD}"
            f"@{self.DATABASE_HOST}:{self.DATABASE_PORT}/{self.DATABASE_NAME}"
        )

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

    def check_production_secrets(self) -> None:
        """Anyone can read the example secrets in the repository and forge a sign-in with them."""
        if self.NODE_ENV != "production":
            return
        for name in ("JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"):
            value = getattr(self, name)
            if len(value) < 32 or "change-in-production" in value:
                raise RuntimeError(f"Set {name} to a random value of at least 32 characters before running in production")

settings = Settings()
settings.check_production_secrets()

