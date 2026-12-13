/**
 * Server configuration. Every integration is optional: a missing key puts
 * that one feature into demo mode and everything else keeps working.
 *
 * The 8 settings in .env.local are the same names as the first FREX build.
 * Supabase settings are optional extras, only needed for hosting on Vercel.
 */
const read = (name: string) => process.env[name]?.trim() || "";
/** First set value among the names, each tried as-is and with the FREX_ prefix. */
const first = (...names: string[]) => {
  for (const name of names) {
    const plain = read(name);
    if (plain) return plain;
    const prefixed = name.startsWith("NEXT_PUBLIC_") ? read(`NEXT_PUBLIC_FREX_${name.slice(12)}`) : read(`FREX_${name}`);
    if (prefixed) return prefixed;
  }
  return "";
};

export const env = {
  // Google Gemini (free tier) is used for AI answers when its key is set.
  geminiKey: () => read("GEMINI_API_KEY"),
  geminiModel: () => read("GEMINI_MODEL") || "gemini-flash-lite-latest",
  anthropicKey: () => read("ANTHROPIC_API_KEY"),
  anthropicModel: () => read("ANTHROPIC_MODEL") || "claude-opus-5-5",
  openaiKey: () => read("OPENAI_API_KEY"),
  twilioSid: () => read("TWILIO_ACCOUNT_SID"),
  twilioToken: () => read("TWILIO_AUTH_TOKEN"),
  twilioFrom: () => read("TWILIO_FROM_NUMBER"),
  rateLimitPerMinute: () => {
    const value = Number(read("RATE_LIMIT_PER_MINUTE"));
    return Number.isFinite(value) && value > 0 ? value : 10;
  },
  // Names as the Vercel Supabase integration sets them (older and newer key names).
  // The FREX_ prefix is what the Vercel integration added for this project.
  supabaseUrl: () => first("NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"),
  supabaseAnonKey: () => first("NEXT_PUBLIC_SUPABASE_ANON_KEY", "SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_PUBLISHABLE_KEY"),
  supabaseServiceKey: () => first("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"),
  // Geoapify: map tiles and nearby places. Server-side only (tiles are proxied).
  geoapifyKey: () => read("GEOAPIFY_API_KEY"),
  /** Optional: signing key for lock-screen alerts. Without it one is derived from the Supabase service key. */
  vapidPrivateKey: () => read("VAPID_PRIVATE_KEY"),
  /**
   * DEMO setting, on by default for judging day: an SOS alerts every phone that is
   * on call, even far away or with no location yet. Set DEMO_ALERT_ALL=off to go
   * back to the real rule (the 3 nearest within 10 km).
   */
  demoAlertAll: () => !["0", "off", "false", "no"].includes(read("DEMO_ALERT_ALL").toLowerCase()),
};

export function integrations() {
  return {
    ai: Boolean(env.geminiKey() || env.anthropicKey()),
    transcription: Boolean(env.openaiKey()),
    sms: Boolean(env.twilioSid() && env.twilioToken() && env.twilioFrom()),
    supabase: Boolean(env.supabaseUrl() && env.supabaseAnonKey() && env.supabaseServiceKey()),
    maps: Boolean(env.geoapifyKey()),
    push: Boolean(env.vapidPrivateKey() || env.supabaseServiceKey()),
  };
}

/** True on serverless hosts (Vercel), where in-memory state is not shared. */
/** Which AI answers live questions: Gemini first, then Claude, else demo. */
export function aiProvider(): "gemini" | "anthropic" | null {
  if (env.geminiKey()) return "gemini";
  if (env.anthropicKey()) return "anthropic";
  return null;
}

/** Model name shown in settings. */
export function aiModelName() {
  const provider = aiProvider();
  if (provider === "gemini") return env.geminiModel();
  if (provider === "anthropic") return env.anthropicModel();
  return "demo";
}

export function isServerless() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}
