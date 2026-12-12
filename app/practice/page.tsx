"use client";

import { useState } from "react";
import { GuidedFlow } from "@/components/GuidedFlow";
import { Page } from "@/components/Nav";
import { unlockAudio } from "@/lib/client/voice";

export default function PracticePage() {
  const [started, setStarted] = useState(false);
  if (started) return <GuidedFlow practice />;
  return (
    <Page title="Practise">
      <section className="card intro">
        <p className="eyebrow">Learn it before the day</p>
        <h1>Practise the collapse scenario</h1>
        <p>
          The exact same steps FREX speaks in a real emergency, so on the day it already feels familiar. About 3 minutes. Nothing is
          dialled and no alert is sent.
        </p>
        <ul className="checklist">
          <li>Put a firm cushion or folded towel on the floor.</li>
          <li>Kneel beside it like it is a person&rsquo;s chest.</li>
          <li>Turn your sound on. FREX will speak and play the CPR beat.</li>
          <li>On the CPR step, push the cushion and tap the circle (or press Space) on every push. FREX tells you faster or slower.</li>
        </ul>
        <button
          className="btn btn-primary btn-big"
          onClick={() => {
            unlockAudio();
            setStarted(true);
          }}
        >
          Start practice
        </button>
        <p className="muted">Never practise CPR on a real person.</p>
      </section>
    </Page>
  );
}
