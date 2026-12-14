"use client";

import { useEffect, useState } from "react";

/**
 * What this phone can do for responder alerts, so the app can say exactly
 * what is missing (and never guess).
 *
 * iPhone rules (Apple): websites get lock-screen alerts only on iOS 16.4+, and
 * only when opened from the Home Screen icon; the permission prompt only
 * appears from a tap; once refused, only iPhone Settings can turn it back on.
 */
export interface Platform {
  ios: boolean;
  android: boolean;
  /** Opened from the Home Screen icon (installed web app). */
  standalone: boolean;
  /** iOS version, e.g. 17.4; 0 if unknown or not iOS. */
  iosVersion: number;
  /** On iPhone, a browser other than Safari (Chrome, Firefox, Edge, in-app browsers). */
  iosOtherBrowser: boolean;
}

const NO_PLATFORM: Platform = { ios: false, android: false, standalone: false, iosVersion: 0, iosOtherBrowser: false };

export function getPlatform(): Platform {
  // (Node has a global navigator too, so test for window.)
  if (typeof window === "undefined" || typeof navigator === "undefined") return NO_PLATFORM;
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const m = ua.match(/OS (\d+)[_.](\d+)/);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return {
    ios,
    android: /android/i.test(ua),
    standalone,
    iosVersion: ios && m ? Number(`${m[1]}.${m[2]}`) : 0,
    iosOtherBrowser: ios && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|Line\//i.test(ua),
  };
}

/**
 * granted / denied / default: the browser's answer so far.
 * needs-install: iPhone, not opened from the Home Screen icon.
 * old-ios: iPhone older than iOS 16.4.
 * unsupported: this browser has no lock-screen alerts at all.
 */
export type NotifState = "granted" | "denied" | "default" | "needs-install" | "old-ios" | "unsupported";

export function getNotifState(p = getPlatform()): NotifState {
  if (typeof window === "undefined") return "unsupported";
  if (p.ios && p.iosVersion && p.iosVersion < 16.4) return "old-ios";
  const ok = "serviceWorker" in navigator && "PushManager" in window && typeof Notification !== "undefined";
  if (!ok) return p.ios && !p.standalone ? "needs-install" : "unsupported";
  if (p.ios && !p.standalone) return "needs-install";
  return Notification.permission as NotifState;
}

export type LocState = "granted" | "denied" | "prompt" | "unknown";

/** Re-reads everything when the user comes back from Settings or another app. */
export function useReadiness() {
  const [platform, setPlatform] = useState<Platform>(NO_PLATFORM);
  const [notif, setNotif] = useState<NotifState>("default");
  const [location, setLocation] = useState<LocState>("unknown");
  /** False until the real values have been read in the browser. */
  const [known, setKnown] = useState(false);

  useEffect(() => {
    let stop = false;
    let permStatus: PermissionStatus | null = null;
    const read = () => {
      if (stop) return;
      const p = getPlatform();
      setPlatform(p);
      setNotif(getNotifState(p));
      setKnown(true);
    };
    read();
    navigator.permissions
      ?.query({ name: "geolocation" as PermissionName })
      .then((status) => {
        if (stop) return;
        permStatus = status;
        setLocation(status.state as LocState);
        status.onchange = () => setLocation(status.state as LocState);
      })
      .catch(() => undefined);
    const onVis = () => {
      if (document.visibilityState === "visible") read();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", read);
    const t = setInterval(read, 5_000);
    return () => {
      stop = true;
      if (permStatus) permStatus.onchange = null;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", read);
      clearInterval(t);
    };
  }, []);

  return { known, platform, notif, location, setLocation, refresh: () => setNotif(getNotifState(getPlatform())) };
}
