import asyncio
import unittest
from unittest.mock import patch
from services.ingestion.embedding_worker import run_worker,worker_enabled,poll_seconds
from services.ai.embeddings.queue import EmbeddingQueue
from services.ai.rate_limiter import GeminiQuotaExceededError

class WorkerTests(unittest.IsolatedAsyncioTestCase):
    async def test_failure_recovers_and_worker_stops(self):
        stop=asyncio.Event()
        loop=asyncio.get_running_loop()
        calls=[]
        def process():
            calls.append(1)
            if len(calls)==1:
                raise RuntimeError("fixture transient error")
            loop.call_soon_threadsafe(stop.set)
        await asyncio.wait_for(run_worker(stop,process=process,interval=0.01),timeout=2)
        self.assertEqual(len(calls),2)
    async def test_no_work_after_stop(self):
        stop=asyncio.Event()
        stop.set()
        await run_worker(stop,process=lambda:self.fail("unexpected work"))
    def test_disabled_by_default_and_bounded_poll(self):
        with patch.dict("os.environ",{},clear=True):
            self.assertFalse(worker_enabled())
            self.assertEqual(poll_seconds(),60)
        with patch.dict("os.environ",{"KNOWLEDGE_EMBEDDING_WORKER_ENABLED":"true","KNOWLEDGE_EMBEDDING_POLL_SECONDS":"1"}):
            self.assertTrue(worker_enabled())
            self.assertEqual(poll_seconds(),15)

    def test_quota_cooldown_preserves_retries_instead_of_dead_lettering(self):
        updates = []
        class _Chain:
            def __init__(self, data=None):
                self._data = data or []
            def select(self, *_): return self
            def in_(self, *_): return self
            def eq(self, *_): return self
            def update(self, payload):
                updates.append(payload)
                return self
            def execute(self):
                class R: pass
                r = R()
                r.data = self._data
                return r
        class _FakeDB:
            def table(self, name):
                if name == "knowledge_chunks":
                    return _Chain([{"id": "c1", "content": "RA 9482 Anti-Rabies", "content_hash": "h"}])
                return _Chain([])
        class _Provider:
            name = "gemini"
            space_id = "gemini-embedding-2-v1"
            dimension = 3072
            def is_available(self): return True
        class _Mgr:
            providers = {"gemini": _Provider()}
            def get_primary_provider(self): return _Provider()
            def embed_for_space(self, *_):
                raise GeminiQuotaExceededError("cooldown", retry_after_seconds=45)
        with patch("services.ai.embeddings.queue.get_supabase_client", return_value=_FakeDB()):
            q = EmbeddingQueue(_Mgr())
            self.assertEqual(q.batch_size, 4)
            ok = q._execute_embedding("gemini-embedding-2-v1", [{"job_id": "j1", "chunk_id": "c1", "provider": "gemini", "retry_count": 4, "started_at": "now"}])
        self.assertFalse(ok)
        self.assertEqual(updates[-1]["status"], "RETRY_PENDING")
        self.assertEqual(updates[-1]["retry_count"], 4)
