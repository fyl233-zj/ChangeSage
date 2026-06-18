from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from database import engine, Base
from routers import users, monitors, payments
from services.scheduler import start_scheduler, stop_scheduler
from services.fetcher import close_client
from config import CORS_ORIGINS

@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    start_scheduler()
    yield
    stop_scheduler()
    await close_client()

app = FastAPI(title="ChangeSage API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(users.router, prefix="/api/auth", tags=["auth"])
app.include_router(monitors.router, prefix="/api/monitors", tags=["monitors"])
app.include_router(payments.router, prefix="/api/payments", tags=["payments"])
