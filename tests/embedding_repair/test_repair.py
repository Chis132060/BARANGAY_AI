import unittest
from types import SimpleNamespace
from scripts.repair_knowledge_embeddings import repair
class RepairTests(unittest.TestCase):
    def test_dry_run_never_calls_queue(self):
        class DB:
            def table(self,*a): return self
            def select(self,*a): return self
            def eq(self,*a): return self
            def order(self,*a): return self
            def limit(self,*a): return self
            def execute(self): return SimpleNamespace(data=[{"id":"00000000-0000-4000-8000-000000000001","title":"Fixture","status":"active"}])
        self.assertEqual(repair(DB(),None)[0]["status"],"planned")
