import { ALERT_TIMEOUT_MS } from "@/lib/server/dispatch";
import { env, integrations, isServerless } from "@/lib/server/env";
import { json } from "@/lib/server/services";
import type { PublicConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

/** What the browser needs to know: which features are live and how to get realtime updates. */
export function GET() {
  const live = integrations();
  const body: PublicConfig = {
    realtime: live.supabase ? "supabase" : "sse",
    store: live.supabase ? "supabase" : "memory",
    ...(live.supabase ? { supabaseUrl: env.supabaseUrl(), supabaseAnonKey: env.supabaseAnonKey() } : {}),
    integrations: live,
    model: live.ai ? env.anthropicModel() : "demo",
    alertTimeoutMs: ALERT_TIMEOUT_MS,
    hostedWithoutDatabase: isServerless() && !live.supabase,
  };
  return json(body);
}
