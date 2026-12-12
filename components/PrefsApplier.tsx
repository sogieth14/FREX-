"use client";

import { useEffect } from "react";
import { usePrefs } from "@/lib/client/prefs";

/** Applies large text / high contrast to the whole document. */
export function PrefsApplier() {
  const { prefs } = usePrefs();
  useEffect(() => {
    document.documentElement.dataset.large = prefs.largeText ? "1" : "";
    document.documentElement.dataset.contrast = prefs.highContrast ? "1" : "";
  }, [prefs.largeText, prefs.highContrast]);
  return null;
}
