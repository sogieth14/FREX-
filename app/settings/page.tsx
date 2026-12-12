"use client";

import { useEffect, useState } from "react";
import { Disclaimer } from "@/components/CallButtons";
import { Page } from "@/components/Nav";
import { useConfig } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { speak, sttSupported, ttsSupported, unlockAudio } from "@/lib/client/voice";

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export default function SettingsPage() {
  const { prefs, update } = usePrefs();
  const config = useConfig();
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [support, setSupport] = useState({ stt: true, tts: true });
  useEffect(() => setSupport({ stt: sttSupported(), tts: ttsSupported() }), []);

  const status = (on: boolean | undefined, live: string, demo: string) => (
    <span className={on ? "pill pill-on" : "pill"}>{on ? live : demo}</span>
  );

  return (
    <Page title="Settings">
      <section className="card">
        <h2>Voice</h2>
        <Toggle label="Speak every step aloud" checked={prefs.voice} onChange={(v) => update({ voice: v })} />
        <Toggle
          label="Listen for spoken answers"
          hint={support.stt ? "Say “yes”, “no”, “done”, or ask a question." : "Needs Chrome or Edge on this device."}
          checked={prefs.listen}
          onChange={(v) => update({ listen: v })}
        />
        <label className="field">
          Speaking speed: {prefs.speechRate.toFixed(1)}×
          <input
            type="range"
            min={0.7}
            max={1.3}
            step={0.1}
            value={prefs.speechRate}
            onChange={(e) => update({ speechRate: Number(e.target.value) })}
          />
        </label>
        <button
          className="btn btn-neutral"
          onClick={() => {
            unlockAudio();
            void speak("This is how FREX sounds. Push hard and fast in the centre of the chest.", prefs.speechRate);
          }}
          disabled={!support.tts}
        >
          🔊 Test voice
        </button>
      </section>

      <section className="card">
        <h2>Display</h2>
        <Toggle label="Larger text" checked={prefs.largeText} onChange={(v) => update({ largeText: v })} />
        <Toggle label="High contrast" checked={prefs.highContrast} onChange={(v) => update({ highContrast: v })} />
      </section>

      <section className="card">
        <h2>You and your emergency contacts</h2>
        <label className="field">
          Your first name (shown to responders and in texts)
          <input value={prefs.name} maxLength={40} onChange={(e) => update({ name: e.target.value })} placeholder="Optional" />
        </label>
        <ul className="contacts">
          {prefs.contacts.map((c, i) => (
            <li key={`${c.phone}-${i}`}>
              <span>
                {c.name} · {c.phone}
              </span>
              <button className="btn btn-small btn-ghost" onClick={() => update({ contacts: prefs.contacts.filter((_, j) => j !== i) })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        {prefs.contacts.length < 5 && (
          <form
            className="contact-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!contactName.trim() || contactPhone.replace(/\D/g, "").length < 7) return;
              update({ contacts: [...prefs.contacts, { name: contactName.trim(), phone: contactPhone.trim() }] });
              setContactName("");
              setContactPhone("");
            }}
          >
            <input value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Name" aria-label="Contact name" />
            <input
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="0803 123 4567"
              inputMode="tel"
              aria-label="Contact phone"
            />
            <button className="btn btn-small btn-primary">Add</button>
          </form>
        )}
        <p className="muted small">
          {config?.integrations.sms
            ? "Texts are sent through Twilio."
            : "No Twilio keys: FREX opens your own SMS app with the message ready."}
        </p>
      </section>

      <section className="card">
        <h2>Demo</h2>
        <Toggle
          label="Add simulated responders to each emergency"
          hint="Seven pretend volunteers around the scene so the nearest-responder alert can be shown anywhere. Real on-call responders are always included."
          checked={prefs.simulateResponders}
          onChange={(v) => update({ simulateResponders: v })}
        />
      </section>

      <section className="card">
        <h2>What is live on this server</h2>
        <ul className="status-list">
          <li>AI guidance and questions {status(config?.integrations.ai, `Claude (${config?.model})`, "Demo: built-in cards")}</li>
          <li>Voice notes to text {status(config?.integrations.transcription, "Whisper", "Browser speech only")}</li>
          <li>SMS to contacts {status(config?.integrations.sms, "Twilio", "Phone's SMS app")}</li>
          <li>Responder alerts {status(config?.store === "supabase", "Supabase realtime", "This server, live (SSE)")}</li>
        </ul>
        {config?.hostedWithoutDatabase && (
          <p className="warn">This hosted copy has no Supabase settings, so responder alerts are not shared between phones.</p>
        )}
      </section>

      <section className="card">
        <h2>Responsible AI and privacy</h2>
        <ul className="plain">
          <li>
            <strong>The core CPR guidance is fixed, not generated.</strong> The collapse steps follow published lay-rescuer guidance
            (ILCOR / Red Cross) and work with no AI and no internet once loaded. AI is only used to answer your questions and for
            &ldquo;other emergency&rdquo; guidance, and it falls back to built-in answers if it fails.
          </li>
          <li>AI answers can be wrong. If the ambulance call-taker tells you something different, follow them.</li>
          <li>Settings, contacts and practice results stay on this phone. FREX has no accounts.</li>
          <li>
            Your location is sent only when you raise an alert (to find responders) or while you are on call as a responder. Photos and
            descriptions are sent to the AI only when you ask for guidance, and are not stored.
          </li>
          <li>Simulated responders are clearly labelled &ldquo;demo&rdquo;.</li>
        </ul>
      </section>
      <Disclaimer />
    </Page>
  );
}
