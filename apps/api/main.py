from fastapi import FastAPI, Depends, HTTPException, Header
import asyncio
from contextlib import asynccontextmanager
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
import os
from dotenv import load_dotenv
from strawberry.fastapi import GraphQLRouter
from graphql_api.schema import schema
from graphql_api.security import get_context

# Load environment variables
load_dotenv()

@asynccontextmanager
async def lifespan(app):
    from services.ingestion.embedding_worker import worker_enabled, run_worker
    stop=asyncio.Event()
    task=asyncio.create_task(run_worker(stop)) if worker_enabled() else None
    try:
        yield
    finally:
        if task:
            stop.set()
            try:
                await asyncio.wait_for(task,timeout=35)
            except asyncio.TimeoutError:
                task.cancel()

app = FastAPI(
    title="Smart Barangay AI Backend",
    description="FastAPI service for the RAG-enabled chatbot",
    version="1.0.0",
    lifespan=lifespan
)

# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.getenv("CORS_ALLOWED_ORIGINS", "https://barangay-resident-pwa.vercel.app,https://barangay-admin-portal-chis132060s-projects.vercel.app").split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

from routers import rag_router, tts_router, voice_router

graphql_app = GraphQLRouter(schema, context_getter=get_context)
app.include_router(graphql_app, prefix="/graphql")
app.include_router(rag_router.router, prefix="/api/v1")
app.include_router(tts_router.router, prefix="/api/v1")
app.include_router(voice_router.router, prefix="/api/v1")

@app.get("/")
async def root():
    return {"status": "ok", "message": "Smart Barangay AI Backend is running."}

@app.get("/health")
async def health_check():
    return {"status": "healthy"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
