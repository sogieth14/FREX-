"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Bandage, GraduationCap, HeartPulse, Mic, PhoneCall, Radio, Siren, WifiOff } from "lucide-react";
import { CallButtons, Disclaimer } from "@/components/CallButtons";
import { FrexLogo, Page } from "@/components/Nav";
import { usePrefs } from "@/lib/client/prefs";
import { unlockAudio } from "@/lib/client/voice";

export default function Home() {
  const router = useRouter();
  const { prefs, ready } = usePrefs();
  const practised = prefs.practice.completedAt;

  return (
    <Page>
      <section className="hero">
        <div className="hero-copy enter">
          <span className="eyebrow">Lagos · voice-guided first aid</span>
          <h1 className="display">
            Someone collapsed? <em>I&rsquo;ll talk you through it.</em>
          </h1>
          <p className="lead">No training needed. FREX speaks every step, gets 767 called and alerts trained volunteers nearby.</p>
        </div>

        <svg className="ecg" viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden>
          <path className="ecg-base" d="M0 40 H600" />
          <path d="M0 40 H190 L208 40 L222 14 L238 62 L252 6 L268 52 L280 40 H600" />
        </svg>

        <div className="sos-wrap">
          <button
            className="sos"
            onClick={() => {
              // Unlock sound and speech inside this tap, then go straight into guidance.
              unlockAudio();
              router.push("/emergency");
            }}
          >
            <span className="sos-pulse" aria-hidden />
            <span className="sos-pulse two" aria-hidden />
            <FrexLogo size={250} color="#ffffff" className="sos-arc" />
            <span className="sos-label">
              <Siren aria-hidden strokeWidth={2} />
              <strong>Someone collapsed</strong>
              <small>Tap. FREX speaks every step.</small>
            </span>
          </button>
        </div>

        <div className="meta-row">
          <span>
            <Mic aria-hidden /> Answer by voice
          </span>
          <span>
            <WifiOff aria-hidden /> Works with no API key
          </span>
          <span>
            <PhoneCall aria-hidden /> 767 &amp; 112 built in
          </span>
        </div>

        <CallButtons />
      </section>

      <section className="rows" aria-label="More">
        <Link href="/other" className="row-link" onClick={() => unlockAudio()}>
          <span className="row-num">01</span>
          <span className="row-body">
            <strong>Other emergency</strong>
            <small>Bleeding, burn, choking, seizure. Describe it or add a photo.</small>
          </span>
          <span className="row-arrow" aria-hidden>
            <ArrowUpRight />
          </span>
        </Link>
        <Link href="/practice" className="row-link" onClick={() => unlockAudio()}>
          <span className="row-num">02</span>
          <span className="row-body">
            <strong>{ready && practised ? "Practise again" : "Practise before it happens"}</strong>
            <small>
              {ready && practised
                ? `Last practice ${new Date(practised).toLocaleDateString()} · quiz ${prefs.practice.quizScore ?? 0}/5`
                : "The same collapse scenario in 3 minutes, with CPR rhythm feedback."}
            </small>
          </span>
          <span className="row-arrow" aria-hidden>
            <ArrowUpRight />
          </span>
        </Link>
        <Link href="/responder" className="row-link">
          <span className="row-num">03</span>
          <span className="row-body">
            <strong>Be a responder</strong>
            <small>Trained? Go on call and get alerted when someone near you collapses.</small>
          </span>
          <span className="row-arrow" aria-hidden>
            <ArrowUpRight />
          </span>
        </Link>
      </section>

      <section className="panel">
        <span className="label">What happens when you tap</span>
        <div className="steps-strip">
          <div className="strip-item">
            <span className="badge-icon red">
              <Mic aria-hidden />
            </span>
            <strong>FREX speaks, you answer</strong>
            <p>Safety and response check, out loud. Say &ldquo;yes&rdquo; or &ldquo;no&rdquo;, or tap the big buttons.</p>
          </div>
          <div className="strip-item">
            <span className="badge-icon red">
              <Radio aria-hidden />
            </span>
            <strong>Help is called</strong>
            <p>One tap for 767 or 112. FREX alerts the 3 nearest volunteers, widening from 500 m to 10 km until one accepts.</p>
          </div>
          <div className="strip-item">
            <span className="badge-icon red">
              <HeartPulse aria-hidden />
            </span>
            <strong>CPR to the beat</strong>
            <p>Hands-only CPR with a beat and coaching. Ask questions any time: &ldquo;what if they vomit?&rdquo;</p>
          </div>
          <div className="strip-item">
            <span className="badge-icon">
              <Bandage aria-hidden />
            </span>
            <strong>Handover</strong>
            <p>A timed summary to show the paramedic.</p>
          </div>
        </div>
        <Link href="/practice" className="btn btn-light" onClick={() => unlockAudio()}>
          <span className="btn-text">Try it safely first</span>
          <span className="btn-ico" aria-hidden>
            <GraduationCap />
          </span>
        </Link>
      </section>
      <Disclaimer />
    </Page>
  );
}
