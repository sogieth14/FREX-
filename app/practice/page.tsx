"use client";

import { useState } from "react";
import { ArrowRight, CircleCheck, Hand, Pointer, Volume2 } from "lucide-react";
import { GuidedFlow } from "@/components/GuidedFlow";
import { Page } from "@/components/Nav";
import { unlockAudio } from "@/lib/client/voice";

export default function PracticePage() {
  const [started, setStarted] = useState(false);
  if (started) return <GuidedFlow practice />;
  return (
    <Page title="Practise">
      <section className="stack enter">
        <span className="eyebrow">Learn it before the day</span>
        <h1 className="display">Practise the collapse scenario.</h1>
        <p className="lead">
          The exact steps FREX speaks in a real emergency, so on the day it already feels familiar. About 3 minutes. Nothing is dialled and
          no alert is sent.
        </p>
      </section>
      <section className="panel">
        <span className="label">Before you start</span>
        <ul className="checklist">
          <li>
            <CircleCheck aria-hidden />
            Put a firm cushion or folded towel on the floor.
          </li>
          <li>
            <Hand aria-hidden />
            Kneel beside it like it is a person&rsquo;s chest.
          </li>
          <li>
            <Volume2 aria-hidden />
            Turn your sound on. FREX speaks and plays the CPR beat.
          </li>
          <li>
            <Pointer aria-hidden />
            On the CPR step, push the cushion and tap the circle (or press Space) on every push. FREX tells you faster or slower.
          </li>
        </ul>
        <button
          className="btn btn-light"
          onClick={() => {
            unlockAudio();
            setStarted(true);
          }}
        >
          <span className="btn-text">Start practice</span>
          <span className="btn-ico" aria-hidden>
            <ArrowRight />
          </span>
        </button>
        <p className="dim small center">Never practise CPR on a real person.</p>
      </section>
    </Page>
  );
}
