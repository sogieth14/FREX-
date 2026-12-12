"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Brain, ChevronLeft, ChevronRight, Eye, Lock, MapPin, Mic2, Plus, ShieldCheck, Siren, Smartphone, Trash2, TriangleAlert, Users, Volume2, type LucideIcon } from "lucide-react";
import { Disclaimer } from "@/components/CallButtons";
import { Page } from "@/components/Nav";
import { InstallPanel } from "@/components/InstallPanel";
import { useConfig } from "@/lib/client/live";
import { usePrefs } from "@/lib/client/prefs";
import { canVibrate, haptic } from "@/lib/client/haptics";
import { LINES } from "@/lib/voice-lines";
import { STEPS } from "@/lib/scenario";
import { VOICE_LANGS, type VoiceLang } from "@/lib/native-voice";
import { setVoiceLang, speak, sttSupported, ttsSupported, unlockAudio } from "@/lib/client/voice";

const SECTIONS = ["sos-mode", "contacts", "voice", "display", "install", "about"] as const;
type Section = (typeof SECTIONS)[number];

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function SettingsPage() {
  const { prefs, update } = usePrefs();
  const config = useConfig();
  const [vibes, setVibes] = useState(true);
  useEffect(() => setVibes(canVibrate()), []);
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [support, setSupport] = useState({ stt: true, tts: true });
  useEffect(() => setSupport({ stt: sttSupported(), tts: ttsSupported() }), []);

  // One section per screen: the list, then the section the hash names (#contacts, #sos-mode, ...).
  const [section, setSection] = useState<Section | null>(null);
  useEffect(() => {
    const read = () => {
      const id = window.location.hash.slice(1) as Section;
      setSection(SECTIONS.includes(id) ? id : null);
      window.scrollTo({ top: 0 });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const status = (on: boolean | undefined, live: string, demo: string) => (
    <span className={on ? "pill pill-on" : "pill"}>{on ? live : demo}</span>
  );

  const sections: { id: Section; title: string; sub: string; Icon: LucideIcon }[] = [
    { id: "sos-mode", title: "When SOS is pressed", sub: prefs.demoMode ? "Demo mode is on: nothing is really called" : `Calls ${prefs.emergencyNumber} for real`, Icon: Siren },
    { id: "contacts", title: "You and your contacts", sub: prefs.contacts.length ? ` emergency contact${prefs.contacts.length === 1 ? "" : "s"}` : "No emergency contacts yet", Icon: Users },
    { id: "voice", title: "Voice", sub: prefs.voice ? `Speaks every step, ${VOICE_LANGS.find((l) => l.id === prefs.voiceLang)?.name ?? "English"}` : "Voice is off", Icon: Volume2 },
    { id: "display", title: "Display and vibration", sub: [prefs.largeText && "Larger text", prefs.highContrast && "High contrast", prefs.haptics !== false && "Vibration on"].filter(Boolean).join(", ") || "Standard", Icon: Eye },
    { id: "install", title: "Install the app", sub: "Android app, or add FREX to your home screen", Icon: Smartphone },
    { id: "about", title: "Privacy and how FREX works", sub: "AI, your data, and what is live", Icon: ShieldCheck },
  ];
  const open = sections.find((x) => x.id === section);

  return (
    <Page title="Settings">
      {!open ? (
        <>
          <h1 className="set-h1">Settings</h1>
          <ul className="set-menu">
            {sections.map(({ id, title, sub, Icon }) => (
              <li key={id}>
                <a href={`#${id}`} className="set-row">
                  <span className="set-ico" aria-hidden>
                    <Icon />
                  </span>
                  <span className="set-text">
                    <strong>{title}</strong>
                    <small>{sub}</small>
                  </span>
                  <ChevronRight aria-hidden className="set-chev" />
                </a>
              </li>
            ))}
          </ul>
          <Disclaimer />
        </>
      ) : (
        <>
          <a href="#" className="set-back" onClick={(e) => { e.preventDefault(); history.pushState(null, "", location.pathname); setSection(null); }}>
            <ChevronLeft aria-hidden />
            Settings
          </a>
          <h1 className="set-h1">{open.title}</h1>
          {section === "sos-mode" && (
            <>
      <section className="panel" id="sos-mode">
        <Toggle
          label="Demo mode"
          hint={
            prefs.demoMode
              ? `On: SOS does everything except ring ${prefs.emergencyNumber}. Texts to your contacts start with [FREX DEMO]. Use this for testing and demos.`
              : `Off: SOS really calls ${prefs.emergencyNumber} and texts your contacts.`
          }
          checked={prefs.demoMode}
          onChange={(v) => {
            if (!v && !window.confirm(`Turn off demo mode? From now on, pressing SOS really calls ${prefs.emergencyNumber}.`)) return;
            update({ demoMode: v });
          }}
        />
        <label className="field">
          Number SOS calls
          <select value={prefs.emergencyNumber} onChange={(e) => update({ emergencyNumber: e.target.value as "112" | "767" })}>
            <option value="112">112, national emergency line</option>
            <option value="767">767, Lagos State emergency line</option>
          </select>
        </label>
      </section>
      <section className="panel">
        <span className="label">Demo responders</span>
        <Toggle
          label="Add simulated responders to each emergency"
          hint="Seven pretend volunteers around the scene, so the nearest-responder alert can be shown anywhere. Real on-call responders are always included."
          checked={prefs.simulateResponders}
          onChange={(v) => update({ simulateResponders: v })}
        />
      </section>
            </>
          )}
          {section === "contacts" && (
      <section className="panel" id="contacts">
        <label className="field">
          Your first name (shown to responders and in texts)
          <input value={prefs.name} maxLength={40} onChange={(e) => update({ name: e.target.value })} placeholder="Optional" />
        </label>
        {prefs.contacts.length > 0 && (
          <ul className="contacts">
            {prefs.contacts.map((c, i) => (
              <li key={`${c.phone}-${i}`}>
                <span>
                  {c.name} <span className="mute num">{c.phone}</span>
                </span>
                <button
                  className="icon-btn"
                  aria-label={`Remove ${c.name}`}
                  onClick={() => update({ contacts: prefs.contacts.filter((_, j) => j !== i) })}
                >
                  <Trash2 aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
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
            <button className="icon-btn on" aria-label="Add contact">
              <Plus aria-hidden />
            </button>
          </form>
        )}
        <p className="dim small">
          {config?.integrations.sms ? "Texts are sent through Twilio." : "No Twilio keys: FREX opens your own SMS app with the message ready."}
        </p>
      </section>
          )}
          {section === "voice" && (
      <section className="panel">
        <Toggle label="Speak every step aloud" checked={prefs.voice} onChange={(v) => update({ voice: v })} />
        <Toggle
          label="Listen for spoken answers"
          hint={support.stt ? "Say “yes”, “no”, “done”, or ask a question." : "Needs Chrome or Edge on this device."}
          checked={prefs.listen}
          onChange={(v) => update({ listen: v })}
        />
        <label className="field">
          Language FREX speaks in
          <select
            value={prefs.voiceLang}
            onChange={(e) => {
              const lang = e.target.value as VoiceLang;
              setVoiceLang(lang);
              update({ voiceLang: lang });
            }}
          >
            {VOICE_LANGS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        {prefs.voiceLang !== "en" && (
          <p className="note note-plain">
            The collapse and CPR steps are spoken in this language; the screen stays in English. These translations are drafts waiting for a native speaker&rsquo;s check.
          </p>
        )}
        <label className="field">
          Browser voice speed: {prefs.speechRate.toFixed(1)}×
          <input
            type="range"
            min={0.7}
            max={1.3}
            step={0.1}
            value={prefs.speechRate}
            onChange={(e) => update({ speechRate: Number(e.target.value) })}
          />
        </label>
        <div className="btns-2">
          <button
            className="btn btn-dark btn-center"
            onClick={() => {
              unlockAudio();
              void speak(prefs.voiceLang === "en" ? LINES.voiceTest : STEPS.cpr.say, prefs.speechRate);
            }}
            disabled={!support.tts}
          >
            <Volume2 aria-hidden size={20} />
            <span className="btn-text">Test voice</span>
          </button>
          <Link className="btn btn-dark btn-center" href="/voice">
            <Mic2 aria-hidden size={20} />
            <span className="btn-text">Recordings</span>
          </Link>
        </div>
      </section>
          )}
          {section === "display" && (
      <section className="panel">
        <Toggle label="Larger text" checked={prefs.largeText} onChange={(v) => update({ largeText: v })} />
        <Toggle label="High contrast" checked={prefs.highContrast} onChange={(v) => update({ highContrast: v })} />
        <Toggle
          label="Vibration"
          hint={vibes ? "A short buzz when you press SOS, on each CPR push, and for right or wrong answers." : "This phone or browser can't vibrate (iPhones don't allow it for web apps)."}
          checked={prefs.haptics !== false}
          onChange={(v) => {
            update({ haptics: v });
            if (v) setTimeout(() => haptic("select"), 50);
          }}
        />
      </section>
          )}
          {section === "install" && <InstallPanel />}
          {section === "about" && (
            <>
      <section className="panel">
        <span className="label">Responsible AI and privacy</span>
        <ul className="plain">
          <li>
            <ShieldCheck aria-hidden />
            <span>
              <strong>The CPR guidance is fixed, not generated.</strong> The collapse steps follow published lay-rescuer guidance (ILCOR /
              Red Cross) and work with no AI. AI only answers your questions and writes &ldquo;other emergency&rdquo; guidance, and falls
              back to built-in answers if it fails.
            </span>
          </li>
          <li>
            <Brain aria-hidden />
            <span>AI answers can be wrong. If the ambulance call-taker tells you something different, follow them.</span>
          </li>
          <li>
            <Lock aria-hidden />
            <span>Settings, contacts and practice results stay on this phone. FREX has no accounts.</span>
          </li>
          <li>
            <MapPin aria-hidden />
            <span>
              Your location is sent only when you raise an alert or while you are on call. Photos and descriptions go to the AI only when you
              ask for guidance, and are not stored.
            </span>
          </li>
          <li>
            <Eye aria-hidden />
            <span>Simulated responders are always labelled &ldquo;demo&rdquo;.</span>
          </li>
        </ul>
        <Link className="btn btn-ghost" href="/voice">
          <span className="btn-text">Every line FREX speaks</span>
          <span className="btn-ico" aria-hidden>
            <ArrowUpRight />
          </span>
        </Link>
      </section>
      <section className="panel">
        <span className="label">What is live on this server</span>
        <ul className="status-list">
          <li>AI guidance and questions {status(config?.integrations.ai, config?.model?.startsWith("gemini") ? "Gemini" : "Claude", "Built-in cards")}</li>
          <li>Voice notes to text {status(config?.integrations.transcription, "Whisper", "Browser only")}</li>
          <li>SMS to contacts {status(config?.integrations.sms, "Twilio", "Phone's SMS app")}</li>
          <li>Responder alerts {status(config?.store === "supabase", "Supabase", "This server (SSE)")}</li>
        </ul>
        {config?.hostedWithoutDatabase && (
          <p className="note">
            <TriangleAlert aria-hidden />
            This hosted copy has no Supabase settings, so responder alerts are not shared between phones.
          </p>
        )}
      </section>
            </>
          )}
        </>
      )}
    </Page>
  );
}