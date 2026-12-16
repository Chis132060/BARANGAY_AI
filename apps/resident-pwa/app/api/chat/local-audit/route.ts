import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { writeFallbackAudit } from "@/lib/ai/chat-audit";

export const runtime = "nodejs";
export async function POST(request: NextRequest) {
  const supabase = createClient();
  const {data:{user}} = await supabase.auth.getUser();
  if (!user) return NextResponse.json({auditRecorded:false},{status:401});
  let body: unknown;
  try { body=await request.json(); } catch { return NextResponse.json({auditRecorded:false},{status:400}); }
  if (!body || typeof body!=="object" || Array.isArray(body)) return NextResponse.json({auditRecorded:false},{status:400});
  const {formTitle,sessionId}=body as {formTitle?:unknown;sessionId?:unknown};
  if (typeof formTitle!=="string" || !formTitle.trim() || formTitle.length>180 || typeof sessionId!=="string" || !/^[0-9a-f-]{36}$/i.test(sessionId)) return NextResponse.json({auditRecorded:false},{status:400});
  // The shared audit endpoint budget cannot block local form navigation.
  const quota=await supabase.rpc("consume_chat_rate_limit",{p_limit:30,p_window_seconds:60});
  if (quota.error || quota.data!==true) return NextResponse.json({auditRecorded:false},{status:429});
  const {data,error}=await supabase.from("document_types").select("name").eq("name",formTitle).limit(2);
  const verified=!error && Array.isArray(data) && data.length===1 && data[0].name===formTitle;
  const title=verified?data[0].name:null;
  const auditRecorded=await writeFallbackAudit(supabase,{
    userId:user.id,sessionId,
    query:title?"Open "+title+" application":"LOCAL_FORM_NAVIGATION",
    answer:title?"Opened application navigation for "+title+". Requirements are loaded separately; no request submission is implied.":"Local application navigation reported; catalog title not verified.",
    citations:[],flagged:!verified,flagReason:verified?undefined:"Local form catalog title not verified",
    modelUsed:"local-form-navigation/no-llm",tokensPrompt:0,tokensCompletion:0,
    // Browser response latency was not measured by this later server event.
  });
  return NextResponse.json({auditRecorded},{status:auditRecorded?200:503});
}
