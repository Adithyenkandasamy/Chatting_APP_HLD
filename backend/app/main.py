from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from redis.asyncio import Redis
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.router import api_router
from app.core.config import settings
from app.core.database import get_db
from app.core.exceptions import register_exception_handlers
from app.core.lifespan import lifespan
from app.core.redis import get_redis
from app.ws.handler import router as ws_router


def create_app() -> FastAPI:
    app = FastAPI(title=settings.app_name, lifespan=lifespan)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_exception_handlers(app)
    app.include_router(api_router)
    app.include_router(ws_router)
    return app


app = create_app()


@app.get("/", tags=["health"])
async def root() -> dict[str, str]:
    return {"message": "Welcome to the FastAPI Chat Backend!"}


@app.get("/health", tags=["health"])
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/readyz", tags=["health"])
async def readyz(
    db: AsyncSession = Depends(get_db),
    redis: Redis = Depends(get_redis),
) -> JSONResponse:
    # Check DB connection
    try:
        await db.execute(text("SELECT 1"))
    except Exception as e:
        return JSONResponse(
            status_code=503,
            content={"status": "error", "message": f"Database connection error: {e}"},
        )

    # Check Redis connection
    try:
        await redis.ping()
    except Exception as e:
        return JSONResponse(
            status_code=503,
            content={"status": "error", "message": f"Redis connection error: {e}"},
        )

    return JSONResponse(
        status_code=200,
        content={"status": "ok", "message": "Database and Redis connections are working."},
    )
