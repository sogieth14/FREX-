"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, HardDriveDownload } from "lucide-react";
import { saveForOffline, useInstall } from "@/lib/client/pwa";
import { isNativeApp } from "@/lib/client/native";

/** "Install FREX" plus "save voices for offline". Shown in Settings and, compact, on Home. */
export function InstallPanel({ compact = false }: { compact?: boolean }) {
  const { installed, canPrompt, ios, install } = useInstall();
  const [saving, setSaving] = useState<"" | "busy" | "done" | "none">("");
  const [controlled, setControlled] = useState(false);
  const [native, setNative] = useState(false);
  useEffect(() => {
    setNative(isNativeApp());
    setControlled(Boolean(navigator.serviceWorker?.controller));
    navigator.serviceWorker?.addEventListener("controllerchange", () => setControlled(true));
  }, []);

  const saveVoices = async () => {
    setSaving("busy");
    try {
      const res = await fetch("/api/voice");
      const data = (await res.json()) as { files?: Record<string, unknown> };
      const urls = Object.keys(data.files ?? {}).map((f) => `/api/voice/${f}`);
      const ok = await saveForOffline(urls, () => setSaving("done"));
      if (!ok) setSaving("none");
    } catch {
      setSaving("none");
    }
  };

  if (compact) {
    if (installed || (!canPrompt && !ios)) return null;
    return (
      <button className="install-chip" onClick={() => (canPrompt ? void install() : (location.href = "/settings#install"))}>
        <Download aria-hidden />
        Install FREX: works with no data
      </button>
    );
  }

  return (
    <section className="panel" id="install">
      <span className="label">App and offline</span>
      {installed ? (
        <p className="note note-green">
          <CheckCircle2 aria-hidden />
          FREX is installed on this phone.
        </p>
      ) : canPrompt ? (
        <button className="btn btn-red" onClick={() => void install()}>
          <span className="btn-text">
            Install FREX
            <small>Opens from your home screen like any app</small>
          </span>
          <span className="btn-ico" aria-hidden>
            <Download />
          </span>
        </button>
      ) : ios ? (
        <ol className="install-steps">
          <li>Tap the Share button in Safari.</li>
          <li>Tap &ldquo;Add to Home Screen&rdquo;.</li>
          <li>Open FREX from the new icon.</li>
        </ol>
      ) : (
        <p className="mute small">To install, open your browser menu and choose &ldquo;Install app&rdquo; or &ldquo;Add to Home screen&rdquo;.</p>
      )}
      {!native && (
        <a className="btn btn-light btn-sm" href="/frex.apk" download="FREX.apk">
          <span className="btn-text">
            Get the Android app
            <small>3.8 MB. Texts your contacts from the SIM when you press SOS, no data needed.</small>
          </span>
          <span className="btn-ico" aria-hidden>
            <Download />
          </span>
        </a>
      )}
      <p className="mute small">
        {controlled
          ? "Saved on this phone: every guide, the SOS checklist, the instruction clips, practice, and the call and text buttons. AI video reading and nearby search need data."
          : "Open FREX once with data and it saves itself for offline use."}
      </p>
      <button className="btn btn-dark btn-sm" onClick={saveVoices} disabled={saving === "busy" || !controlled}>
        <span className="btn-text">
          {saving === "done" ? "Voices saved for offline" : saving === "busy" ? "Saving voices…" : "Also save the Yoruba, Hausa, Igbo and Pidgin voices"}
          {saving === "none" && <small>Couldn&rsquo;t save now. Try again with data.</small>}
        </span>
        <span className="btn-ico" aria-hidden>
          {saving === "done" ? <CheckCircle2 /> : <HardDriveDownload />}
        </span>
      </button>
    </section>
  );
}
