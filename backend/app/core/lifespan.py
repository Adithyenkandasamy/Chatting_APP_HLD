from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.core.database import Base, engine
from app.core.redis import close_redis, init_redis
from app.ws.manager import manager


@asynccontextmanager
async def lifespan(_: FastAPI):
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await init_redis()
    try:
        yield
    finally:
        await manager.close()
        await close_redis()
        await engine.dispose()
"""
Now we are using the Async Context Manager to manage this application. That is fine; this is just a decorator.
We are mainly using the lifespan here. When the application is started, this function will be called once. This async is for the engine.begin. Then async will access the engine and start the engine. The connection will be the database connection.
Await connection.run_sync means we need to stop the whole program here because we need the database connection and we need to create the tables. If the tables are not created and we get any error, we need to stop the whole code here.
Here we are using the engine, which is an async thing, and here using run_sync, it is synchronous. So the whole code will stop, and then the await will be done. Then the init error will be executed. Then this will also be fully executed, and then the thing will come here.
Then here in the try, yield will go to the function, and the whole FastAPI application will execute. """