import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Supabase Admin client using the service role key.
 * ONLY use this in server actions / API routes — never expose to the client.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;

  if (!url || !serviceKey) {
    throw new Error("Missing Supabase service role environment variables.");
  }

  const endpoint = new URL(url);
  if (process.env.NODE_ENV === "production" && endpoint.protocol !== "https:") throw new Error("Invalid Supabase server endpoint.");
  // Reject pasted dotenv assignments, quotes, whitespace and invalid formats
  // before the SDK can construct a header or log the raw credential.
  if (serviceKey === process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      !/^(?:sb_secret_[A-Za-z0-9_-]+|[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.test(serviceKey)) {
    throw new Error("Invalid Supabase server credential format. Set a single server-only API key.");
  }
  if (!serviceKey.startsWith("sb_secret_")) {
    let claims: {role?: string; ref?: string; exp?: number};
    try { claims = JSON.parse(Buffer.from(serviceKey.split(".")[1], "base64url").toString("utf8")); }
    catch { throw new Error("Invalid Supabase server credential format."); }
    const projectRef = endpoint.hostname.endsWith(".supabase.co") ? endpoint.hostname.split(".")[0] : null;
    if (!claims || claims.role !== "service_role" || (projectRef && claims.ref !== projectRef) ||
        (typeof claims.exp === "number" && claims.exp <= Math.floor(Date.now()/1000))) {
      throw new Error("Invalid Supabase server credential role, project, or expiration.");
    }
  }
  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
