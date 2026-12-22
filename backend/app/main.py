from fastapi import FastAPI

from app.api.router import api_router
from app.core.config import settings
from app.core.exceptions import register_exception_handlers
from app.core.lifespan import lifespan


def create_app() -> FastAPI:
    app = FastAPI(title=settings.app_name, lifespan=lifespan)

    register_exception_handlers(app)
    app.include_router(api_router)

   
    @app.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()

@app.get("/")
async def root() -> dict[str, str]:
    return {"message": "Welcome to the FastAPI Chat Backend!"}
