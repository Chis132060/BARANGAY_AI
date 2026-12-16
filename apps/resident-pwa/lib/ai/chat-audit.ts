// Audit writes use the authenticated resident client, never a service credential.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type AuditInput = {
  userId?: string | null; sessionId?: string | null; query: string; answer: string;
  citations: string[]; flagged?: boolean; flagReason?: string; modelUsed?: string;
  tokensPrompt?: number; tokensCompletion?: number; startedAt?: number;
};

export async function resolveAuditSessionId(db: any, userId: string, token?: string | null): Promise<string | null> {
  if (!UUID.test(userId) || typeof token !== "string" || !UUID.test(token)) return null;
  try {
    // The client token is NOT the database primary key. Resolve only the caller's own session.
    const {data,error} = await db.from("chat_sessions").select("id").eq("user_id", userId)
      .eq("session_token", token).maybeSingle();
    return !error && typeof data?.id === "string" && UUID.test(data.id) ? data.id : null;
  } catch { return null; }
}

export async function writeFallbackAudit(db: any, input: AuditInput): Promise<boolean> {
  if (!input.userId || !UUID.test(input.userId)) return false;
  const sessionId = await resolveAuditSessionId(db, input.userId, input.sessionId);
  const elapsed = typeof input.startedAt === "number" && Number.isFinite(input.startedAt)
    ? Math.max(1, Math.round(performance.now() - input.startedAt)) : null;
  const record = {
    user_id: input.userId, session_id: sessionId,
    query_text: input.query, response_text: input.answer, retrieved_chunk_ids: [],
    model_used: input.modelUsed ?? "local-policy-fallback",
    ...(input.tokensPrompt !== undefined ? {tokens_prompt:input.tokensPrompt}:{}),
    ...(input.tokensCompletion !== undefined ? {tokens_completion:input.tokensCompletion}:{}),
    latency_ms: elapsed, flagged: input.flagged ?? false,
    ...(input.flagReason ? {flag_reason:input.flagReason}:{}),
  };
  try {
    let result = await db.from("ai_audit_logs").insert(record);
    // A session may disappear after the owner-scoped lookup. Retry only this specific FK failure.
    if (sessionId && result.error?.code === "23503" && /ai_audit_logs_session_id_fkey/i.test(result.error.message ?? "")) {
      result = await db.from("ai_audit_logs").insert({...record, session_id:null});
    }
    if (result.error) console.warn("AI audit persistence failed", {code: typeof result.error.code === "string" && /^[A-Z0-9_]{1,20}$/.test(result.error.code) ? result.error.code : "unknown"});
    return !result.error;
  } catch {
    console.warn("AI audit persistence unavailable");
    return false;
  }
}
