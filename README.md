# FREX v2: first aid, guided by voice

WaterBrook AI hackathon, Challenge 07 (First Responder).
**Goal:** an untrained person can act confidently when someone collapses, by being guided during the emergency and by practising before it.

> FREX supports you, it does not replace emergency services. Always call **767** (Lagos ambulance, LASAMBUS) or **112**.

## The one scenario, end to end

1. Home: tap the big red **Someone collapsed** button. FREX starts speaking at once.
2. **Is it safe?**: look for traffic, fire, wires.
3. **Do they respond?**: tap shoulders, shout. "No response" immediately alerts the 3 nearest FREX responders.
4. **Call 767 now**: big call buttons for 767 and 112, on speaker. Optional SMS to your own emergency contacts.
5. **Breathing check**: 10-second on-screen countdown. Gasping counts as not breathing.
6. **Hands-only CPR**: beat at 110/min with click, vibration and spoken coaching every 15-30 s ("swap at 2 minutes").
7. **Handover**: a timeline to show the paramedic (when it started, when CPR started, how long).

Answer every step **by voice** ("yes", "no", "done", "start", "breathing", "help has arrived") or with the big buttons. Ask a question out loud at any time ("what if they vomit?", "I'm tired", "is it okay if I break a rib?"): FREX answers in one or two spoken sentences.

**Practise** (`/practice`): the same script with nothing dialled. On the CPR step you push a cushion and tap the circle (or Space) on each push; FREX measures your rate and says "faster", "slow down" or "good rhythm". Ends with a 5-question check. Results stay on the phone.

**Secondary features:** other emergencies (`/other`: describe or photograph bleeding, burns, choking, seizures), responder mode (`/responder`), settings with privacy notes (`/settings`).

## Nearest-responder alert (GoodSAM style)

- Alert the **3 nearest** available responders.
- Start at **500 m**; if fewer than 3 are inside, widen: 1 km, 2 km, 5 km, up to **10 km** (rural).
- A **decline**, or no answer in **30 s**, sends the alert to the **next nearest** (widening again if needed).
- First accept wins, the rest are stood down. Nobody within 10 km: tell the user to rely on 767/112 and keep searching every 10 s.
- Nearest search: grid cells around the point (ride-hailing approach) in memory mode; PostGIS `ST_DWithin` + `<->` ordering in Supabase mode.
- Demo mode adds 7 clearly labelled simulated responders around each emergency so the rules can be shown anywhere: nearest declines, search widens to 2 km, next nearest accepts and "travels" to the scene on the map. Real on-call responders are always ranked in alongside them. Turn simulation off in Settings.

## Real time

| Where it runs | Data | Live updates |
| --- | --- | --- |
| Laptop (`npm start`), or laptop + Cloudflare tunnel | in memory on the laptop | Server-Sent Events (`/api/stream`) |
| Vercel + Supabase | Postgres + PostGIS | Supabase Realtime |

Browsers also "tick" each open incident every 2.5 s, which is what moves timeouts forward on serverless hosts.

## Settings

`.env.local` has the same 8 settings as the first FREX build, all blank. **Everything works without them (demo mode).**

| Setting | What it turns on | Without it |
| --- | --- | --- |
| `GEMINI_API_KEY` | Free key from Google AI Studio. Gemini answers spoken questions and writes "other emergency" guidance (used first when set) | Built-in answers and first-aid cards |
| `GEMINI_MODEL` | Gemini model (default `gemini-flash-lite-latest`, about 1 s per answer; `gemini-flash-latest` is smarter but took 15 to 27 s in testing) | default |
| `ANTHROPIC_API_KEY` | Claude answers spoken questions and writes "other emergency" guidance from a description/photo | Built-in answers and first-aid cards |
| `ANTHROPIC_MODEL` | Model to use (default `claude-opus-5-5`) | default |
| `OPENAI_API_KEY` | Whisper speech-to-text for browsers without built-in recognition | Browser speech only (Chrome/Edge) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` | SMS to your emergency contacts | Opens the phone's SMS app with the text ready |
| `RATE_LIMIT_PER_MINUTE` | AI requests per visitor per minute | 10 |
| `NEXT_LOW_MEM` | `1` = low-memory build for small laptops | normal |

Only for Vercel hosting (see `.env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

The core CPR guidance is fixed, published lay-rescuer guidance (ILCOR / Red Cross), not generated, so it cannot be wrong in new ways and works with no key.

## Run it on this laptop

Node.js is not installed system-wide. Install **Node.js 20 LTS** from nodejs.org (Windows installer), then in this folder:

```powershell
npm install
npm run build
npm start
```

Open http://localhost:3000. Tests: `npm test`. Low-memory laptop: set `NEXT_LOW_MEM=1` in `.env.local` before building.

## Share a link tonight (Cloudflare quick tunnel)

With `npm start` running, in a second window:

```powershell
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:3000
```

It prints an `https://….trycloudflare.com` link. HTTPS matters: phones only allow microphone and location on HTTPS. Everyone on the link shares the laptop's live data, so responder alerts work between phones. The link changes each time and stops when the laptop sleeps.

## Host it for Sunday (Vercel free + Supabase free)

1. Create a Supabase project. SQL Editor → paste `supabase/schema.sql` → Run.
2. Push this folder to a GitHub repo, import it in Vercel.
3. In Vercel → Settings → Environment Variables add the 3 Supabase settings (Project Settings → API) and any keys you want live.
4. Deploy. `/api/health` should say `"store":"supabase"`.

Without Supabase on Vercel the guided scenario, practice and AI still work, but responder alerts are not shared between phones (Settings shows a warning).

## Responsible AI and privacy

- AI never decides the life-saving steps for the collapse scenario; it answers side questions and other-emergency guidance, with a built-in fallback whenever it fails or refuses.
- AI answers are labelled as AI and can be wrong; the ambulance call-taker comes first.
- No accounts. Settings, contacts and practice results stay in the phone's local storage.
- Location is sent only when raising an alert or while on call as a responder. Responder actions require a device token (only its hash is stored).
- Demo Supabase policy lets anyone with the public key read incident and responder positions: tighten before real use.

## Project map

- `lib/scenario.ts`: the collapse script, voice keywords, CPR prompts, quiz
- `components/GuidedFlow.tsx`, `CprCoach.tsx`: the guided experience (real and practice)
- `lib/client/voice.ts`: text-to-speech, speech recognition, metronome
- `lib/server/dispatch.ts`: nearest-3, widening radius, decline → next nearest
- `lib/server/store-memory.ts` / `store-supabase.ts`, `supabase/schema.sql`
- `app/api/*`: triage, assist, alert (SMS), incidents, responders, stream (SSE), config, health
- `tests/dispatch.test.ts`: dispatch rules
- `docs/user-test.md`: 10-minute test script for a real person
