"use client";

import { useState } from "react";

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
      setNote(`Practice: in a real emergency this button dials ${number}${number === "767" ? " (Lagos ambulance, LASAMBUS)" : " (national emergency)"}.`);
    }
  };
  return (
    <div className={compact ? "callbar callbar-compact" : "callbar"}>
      <a className="btn btn-call" href="tel:767" onClick={click("767")} aria-label="Call 767, Lagos ambulance">
        <span className="btn-call-icon" aria-hidden>
          📞
        </span>
        <span>
          <strong>Call 767</strong>
          {!compact && <small>Lagos ambulance</small>}
        </span>
      </a>
      <a className="btn btn-call-alt" href="tel:112" onClick={click("112")} aria-label="Call 112, national emergency">
        <span>
          <strong>112</strong>
          {!compact && <small>Emergency</small>}
        </span>
      </a>
      {note && (
        <p className="practice-note" role="status">
          {note}
        </p>
      )}
    </div>
  );
}

export function Disclaimer() {
  return (
    <p className="disclaimer">
      FREX supports you, it does not replace emergency services. Always call <a href="tel:767">767</a> or{" "}
      <a href="tel:112">112</a>.
    </p>
  );
}
