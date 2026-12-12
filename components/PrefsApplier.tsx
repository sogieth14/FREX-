"use client";

import { useEffect } from "react";
import { usePrefs } from "@/lib/client/prefs";
import { setVoiceLang } from "@/lib/client/voice";

/** Applies large text, high contrast and the voice language to the whole app. */
export function PrefsApplier() {
  const { prefs } = usePrefs();
  useEffect(() => {
    document.documentElement.dataset.large = prefs.largeText ? "1" : "";
    document.documentElement.dataset.contrast = prefs.highContrast ? "1" : "";
  }, [prefs.largeText, prefs.highContrast]);
  useEffect(() => setVoiceLang(prefs.voiceLang), [prefs.voiceLang]);
  return null;
}
