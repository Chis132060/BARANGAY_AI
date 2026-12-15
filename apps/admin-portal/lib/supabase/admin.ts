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
  if (serviceKey === process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || serviceKey.startsWith("sb_publishable_")) throw new Error("Invalid Supabase server credential.");
  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
