"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Siren } from "lucide-react";
import { FrexLogo, Page } from "@/components/Nav";
import { usePrefs } from "@/lib/client/prefs";
import { unlockAudio } from "@/lib/client/voice";
import { haptic } from "@/lib/client/haptics";
import { isNativeApp } from "@/lib/client/native";

/**
 * Home is one thing only: the SOS button. Everything else lives in the tabs
 * or comes after SOS, so nothing competes for attention in a crisis.
 */
export default function Home() {
  const router = useRouter();
  const { prefs, ready } = usePrefs();
  useEffect(() => {
    if (ready && !prefs.onboarded) router.replace("/setup"); // first visit: onboarding
  }, [ready, prefs.onboarded, router]);

  return (
    <Page>
      <section className="hero hero-only">
        <div className="hero-copy enter">
          <h1 className="display">
            What&rsquo;s the emergency? Let me <em className="mark">guide you through</em> it.
          </h1>
          <p className="lead">
            A collapse, an accident or danger nearby. No training needed: FREX guides you step by step, gets 767 called and alerts trained
            volunteers nearby.
          </p>
        </div>

        <svg className="ecg" viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden>
          <path className="ecg-base" d="M0 40 H600" />
          <path d="M0 40 H190 L208 40 L222 14 L238 62 L252 6 L268 52 L280 40 H600" />
        </svg>

        <div className="sos-wrap">
          <button
            className="sos"
            onClick={() => {
              // Unlock sound and speech inside this tap, then the SOS protocol:
              // call, texts and responders start, then "Who needs help?".
              unlockAudio();
              haptic("sos");
              // In a phone browser the call starts with this same tap (browsers only allow
              // dialling from a tap), alongside the responder alert on the SOS screen.
              // The FREX app rings it itself. Demo mode never calls.
              if (!prefs.demoMode && !isNativeApp() && window.matchMedia("(pointer: coarse)").matches) {
                const a = document.createElement("a");
                a.href = `tel:${prefs.emergencyNumber || "112"}`;
                a.click();
              }
              router.push("/sos");
            }}
          >
            <FrexLogo size={250} color="#ffffff" className="sos-arc" />
            <span className="sos-label">
              <Siren aria-hidden strokeWidth={2} />
              <strong>SOS</strong>
              <small>Press for help</small>
            </span>
          </button>
        </div>
      </section>
    </Page>
  );
}
