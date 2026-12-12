import { advance, setPushSender } from "./dispatch";
import { pushResponder, vapid } from "./push";
import { env, integrations } from "./env";
import type { Store } from "./store";
import { MemoryStore } from "./store-memory";
import { SupabaseStore } from "./store-supabase";

export interface ChangeEvent {
  scope: string;
  id: string;
  at: number;
}
type Listener = (event: ChangeEvent) => void;

interface Runtime {
  store: Store;
  listeners: Set<Listener>;
  ticker?: ReturnType<typeof setInterval>;
}

const globalRef = globalThis as unknown as { __frex?: Runtime };

/**
 * One store per server process, kept on globalThis so every route (and dev
 * hot reloads) share it. Memory mode also runs a 1.5 s ticker so incidents
 * keep moving even when no browser is open.
 */
export function runtime(): Runtime {
  if (globalRef.__frex) return globalRef.__frex;
  const listeners = new Set<Listener>();
  const emit = (scope: string, id: string) => {
    const event = { scope, id, at: Date.now() };
    for (const listener of listeners) {
      try {
        listener(event);
      } catch {
        /* a broken stream must not break dispatch */
      }
    }
  };
  const store: Store = integrations().supabase
    ? new SupabaseStore(env.supabaseUrl(), env.supabaseServiceKey())
    : new MemoryStore(emit);
  const rt: Runtime = { store, listeners };
  if (vapid()) setPushSender(pushResponder);

  if (store.kind === "memory") {
    rt.ticker = setInterval(async () => {
      try {
        for (const incident of await store.listIncidents()) {
          if (incident.status === "searching" || incident.status === "accepted" || incident.status === "exhausted") {
            await withLock(incident.id, () => advance(store, incident.id));
          }
        }
      } catch (error) {
        console.error("[frex ticker]", (error as Error).message);
      }
    }, 1_500);
    rt.ticker.unref?.();
  }
  globalRef.__frex = rt;
  return rt;
}

export const store = () => runtime().store;

const locks = new Map<string, Promise<unknown>>();
/**
 * Runs `fn` after any earlier work on the same incident, so the ticker and a
 * browser tick never interleave on one incident in this process.
 */
export function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(fn);
  locks.set(key, next);
  next.finally(() => {
    if (locks.get(key) === next) locks.delete(key);
  }).catch(() => undefined);
  return next;
}
