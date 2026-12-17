"""Explicit, bounded repair of existing knowledge embeddings; no publication changes."""
import argparse
import json
from uuid import UUID

def repair(db,queue,limit=31,execute=False):
    docs=db.table("knowledge_docs").select("id,title,status").eq("status","active").order("id").limit(limit).execute().data or []
    report=[]
    for doc in docs:
        doc_id=str(UUID(str(doc["id"])))
        row={"id":doc_id,"title":doc["title"],"status":"planned"}
        if execute:
            try:
                queue.enqueue_document(doc_id,retry_failed=True)
                queue.process_queue(document_id=doc_id,max_batches=20)
                status=db.rpc("knowledge_index_status",{"p_doc_ids":[doc_id]}).execute().data or []
                index=status[0] if status else {}
                complete=bool(index.get("total_chunks")) and index.get("indexed_chunks")==index.get("total_chunks") and not index.get("pending_jobs") and not index.get("failed_jobs")
                row.update(status="indexed" if complete else "incomplete",index=status)
            except Exception as error:
                row.update(status="failed",error=type(error).__name__)
        report.append(row)
    return report

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--limit",type=int,default=31)
    parser.add_argument("--execute",action="store_true")
    parser.add_argument("--confirm-project")
    args=parser.parse_args()
    if not 1<=args.limit<=131:
        parser.error("Limit must be 1–131")
    from urllib.parse import urlparse
    from core.config import settings
    from services.supabase_service import get_supabase_client
    from services.ai.embeddings import embedding_manager
    from services.ai.embeddings.queue import EmbeddingQueue
    if args.execute:
        host=urlparse(settings.SUPABASE_URL).hostname
        if not host or args.confirm_project!=host.split(".")[0]:
            parser.error("Explicit project confirmation is required for writes")
        embedding_manager.get_primary_provider()
    db=get_supabase_client()
    queue=EmbeddingQueue(embedding_manager) if args.execute else None
    report=repair(db,queue,args.limit,args.execute)
    print(json.dumps({"mode":"execute" if args.execute else "dry-run","documents":report},default=str,indent=2))
    return int(any(r["status"] in {"failed","incomplete"} for r in report))

if __name__=="__main__":
    raise SystemExit(main())
