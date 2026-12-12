import { integrations, isServerless } from "@/lib/server/env";
import { store } from "@/lib/server/runtime";
import { json } from "@/lib/server/services";

export const dynamic = "force-dynamic";

export function GET() {
  return json({
    ok: true,
    app: "FREX v2",
    store: store().kind,
    integrations: integrations(),
    warning:
      isServerless() && store().kind === "memory"
        ? "Hosted on serverless without Supabase: live responder alerts will not be shared between users. Add the Supabase settings."
        : undefined,
  });
}
