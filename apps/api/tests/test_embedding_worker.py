import asyncio
import unittest
from unittest.mock import patch
from services.ingestion.embedding_worker import run_worker,worker_enabled,poll_seconds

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
