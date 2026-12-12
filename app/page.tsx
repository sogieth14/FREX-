"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CallButtons, Disclaimer } from "@/components/CallButtons";
import { Page } from "@/components/Nav";
import { usePrefs } from "@/lib/client/prefs";
import { unlockAudio } from "@/lib/client/voice";

export default function Home() {
  const router = useRouter();
  const { prefs, ready } = usePrefs();
  const practised = prefs.practice.completedAt;

  return (
    <Page>
      <section className="hero">
        <p className="eyebrow">Untrained? That is fine. FREX talks you through it.</p>
        <button
          className="sos"
          onClick={() => {
            // Unlock sound and speech inside this tap, then go straight into guidance.
            unlockAudio();
            router.push("/emergency");
          }}
        >
          <span className="sos-ring" aria-hidden />
          <span className="sos-label">
            <strong>Someone collapsed</strong>
            <small>Tap. FREX speaks every step.</small>
          </span>
        </button>

        <CallButtons />

        <div className="home-grid">
          <Link href="/other" className="tile" onClick={() => unlockAudio()}>
            <span className="tile-icon" aria-hidden>
              🩹
            </span>
            <strong>Other emergency</strong>
            <small>Bleeding, burn, choking, seizure: describe it or take a photo.</small>
          </Link>
          <Link href="/practice" className="tile tile-learn" onClick={() => unlockAudio()}>
            <span className="tile-icon" aria-hidden>
              🎓
            </span>
            <strong>{ready && practised ? "Practise again" : "Practise before it happens"}</strong>
            <small>
              {ready && practised
                ? `Last practice ${new Date(practised).toLocaleDateString()} · quiz ${prefs.practice.quizScore ?? 0}/5`
                : "The same collapse scenario in 3 minutes, with CPR rhythm feedback."}
            </small>
          </Link>
        </div>
      </section>

      <section className="card how">
        <h2>What happens when you tap</h2>
        <ol>
          <li>
            <strong>Safety and response check</strong>, spoken aloud. Answer by voice (&ldquo;yes&rdquo;, &ldquo;no&rdquo;) or with the big
            buttons.
          </li>
          <li>
            <strong>Help is called:</strong> one tap for 767 or 112, and FREX alerts the 3 nearest trained volunteers, widening from 500 m
            to 10 km until one accepts.
          </li>
          <li>
            <strong>Hands-only CPR to the beat</strong>, with coaching. Ask questions out loud at any time (&ldquo;what if they
            vomit?&rdquo;).
          </li>
          <li>
            <strong>Handover summary</strong> to show the paramedic.
          </li>
        </ol>
      </section>
      <Disclaimer />
    </Page>
  );
}
