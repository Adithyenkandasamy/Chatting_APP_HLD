from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    pass



# Create the asynchronous engine with tuned connection pool for concurrency
engine_kwargs: dict = {"echo": settings.debug, "future": True, "pool_pre_ping": True}
if not settings.database_url.startswith("sqlite"):
    engine_kwargs.update({"pool_size": 20, "max_overflow": 20})

engine = create_async_engine(settings.database_url, **engine_kwargs)
# we are using the create_async_engine function to create an asynchronous engine for SQLAlchemy. This allows us to perform database operations asynchronously, which is important for building scalable web applications that can handle many concurrent requests without blocking the event loop.
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
