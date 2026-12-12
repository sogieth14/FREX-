"use client";

import { useState } from "react";
import { Info, Phone, ShieldCheck } from "lucide-react";

/**
 * Lagos emergency numbers, always one tap away. FREX's own alert is extra:
 * an ambulance must still be called.
 * In practice mode the buttons explain instead of dialling.
 */
export function CallButtons({
  practice = false,
  compact = false,
  onCall,
}: {
  practice?: boolean;
  compact?: boolean;
  onCall?: (number: "767" | "112") => void;
}) {
  const [note, setNote] = useState("");
  const click = (number: "767" | "112") => (event: React.MouseEvent) => {
    onCall?.(number);
    if (practice) {
      event.preventDefault();
      setNote(`Practice: in a real emergency this dials ${number}${number === "767" ? " (Lagos ambulance, LASAMBUS)" : " (national emergency)"}.`);
    }
  };
  return (
    <div className={compact ? "callbar callbar-compact" : "callbar"}>
      <a className="btn btn-light" href="tel:767" onClick={click("767")} aria-label="Call 767, Lagos ambulance">
        <span className="btn-text">
          Call 767
          {!compact && <small>Lagos ambulance</small>}
        </span>
        <span className="btn-ico" aria-hidden>
          <Phone strokeWidth={2.2} />
        </span>
      </a>
      <a className="btn btn-dark btn-112" href="tel:112" onClick={click("112")} aria-label="Call 112, national emergency">
        <span className="btn-text">
          112
          {!compact && <small>National</small>}
        </span>
        <span className="btn-ico" aria-hidden>
          <Phone strokeWidth={2.2} />
        </span>
      </a>
      {note && (
        <p className="practice-note" role="status">
          <Info aria-hidden />
          {note}
        </p>
      )}
    </div>
  );
}

export function Disclaimer() {
  return (
    <p className="disclaimer">
      <ShieldCheck aria-hidden />
      <span>
        FREX supports you, it does not replace emergency services. Always call <a href="tel:767">767</a> or <a href="tel:112">112</a>.
      </span>
    </p>
  );
}
