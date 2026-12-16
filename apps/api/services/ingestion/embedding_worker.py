"""Opt-in bounded durable embedding worker, using the existing ingestion_jobs table.

A single runner processes a batch at a time. The queue claims rows atomically
by status. Failures remain persisted and are retried on subsequent polling
cycles; this worker does not publish documents or create new services.
"""
import asyncio
import logging
import os

logger=logging.getLogger(__name__)

def worker_enabled():
    return os.getenv("KNOWLEDGE_EMBEDDING_WORKER_ENABLED","false").lower()=="true"

def poll_seconds():
    try:
        return max(15,min(300,int(os.getenv("KNOWLEDGE_EMBEDDING_POLL_SECONDS","60"))))
    except ValueError:
        return 60

def process_pending():
    from services.ai.embeddings import embedding_manager
    from services.ai.embeddings.queue import EmbeddingQueue
    EmbeddingQueue(embedding_manager).process_queue(max_batches=1)
    from services.ingestion.original_job_worker import process_original_job
    process_original_job()

async def run_worker(stop,process=process_pending,interval=None):
    delay=poll_seconds() if interval is None else max(0.01,interval)
    while not stop.is_set():
        try:
            await asyncio.to_thread(process)
        except Exception as error:
            logger.warning("Knowledge embedding worker cycle failed (%s)",type(error).__name__)
        try:
            await asyncio.wait_for(stop.wait(),timeout=delay)
        except asyncio.TimeoutError:
            pass
