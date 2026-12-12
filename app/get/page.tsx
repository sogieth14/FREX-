"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, CheckCircle2, Copy, Download, Phone, Share, Smartphone, SquarePlus, X } from "lucide-react";
import { useInstall } from "@/lib/client/pwa";
import { isNativeApp } from "@/lib/client/native";
import { qrPath } from "@/lib/qr";

type Device = "android" | "iphone";

const PUBLIC_URL = "https://first-responder-mu.vercel.app/get";

/** A small drawing of the screen the person will see, with the thing to tap lit up. */
function Screen({ children, caption }: { children: React.ReactNode; caption: string }) {
  return (
    <figure className="gx-shot">
      <div className="gx-screen" aria-hidden>
        {children}
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

function AndroidSteps({ canPrompt, install }: { canPrompt: boolean; install: () => Promise<boolean> }) {
  return (
    <>
      <a className="btn btn-red gx-big" href="/frex.apk" download="FREX.apk">
        <span className="btn-text">
          Download FREX
          <small>Android app, 3.8 MB</small>
        </span>
        <span className="btn-ico" aria-hidden>
          <Download />
        </span>
      </a>
      <p className="mute small">FREX isn&rsquo;t on the Play Store yet, so your phone will double-check with you. That&rsquo;s normal. Here&rsquo;s what you&rsquo;ll see:</p>
      <ol className="gx-steps">
        <li>
          <Screen caption="If Chrome asks, tap Download anyway.">
            <div className="gx-dialog">
              <b>File might be harmful</b>
              <span>Do you want to keep FREX.apk anyway?</span>
              <div className="gx-actions">
                <span>Cancel</span>
                <span className="gx-tap">Download anyway</span>
              </div>
            </div>
          </Screen>
        </li>
        <li>
          <Screen caption="Tap the finished download to open it. If your phone asks, tap Settings, switch on Allow from this source, then go back.">
            <div className="gx-settings">
              <b>Install unknown apps</b>
              <div className="gx-row">
                <span>Allow from this source</span>
                <i className="gx-switch gx-tap" />
              </div>
            </div>
          </Screen>
        </li>
        <li>
          <Screen caption="Tap Install. If Play Protect warns you, tap More details, then Install anyway.">
            <div className="gx-dialog">
              <b>Unsafe app blocked</b>
              <span>Play Protect doesn&rsquo;t recognise this app&rsquo;s developer.</span>
              <div className="gx-actions gx-col">
                <span>More details</span>
                <span className="gx-tap">Install anyway</span>
              </div>
            </div>
          </Screen>
        </li>
        <li>
          <Screen caption="Open FREX. It asks once for location, texts, calls and camera.">
            <div className="gx-home">
              <img src="/logo.svg" alt="" width={40} height={40} className="gx-tap-ring" />
              <span>FREX</span>
            </div>
          </Screen>
        </li>
      </ol>
      <p className="dim small">These screens look a little different on each phone brand. The words are the same.</p>
      {canPrompt && (
        <button className="btn btn-dark btn-sm" onClick={() => void install()}>
          <span className="btn-text">
            Or add the web version instead
            <small>No download. Can&rsquo;t send texts or call by itself.</small>
          </span>
          <span className="btn-ico" aria-hidden>
            <SquarePlus />
          </span>
        </button>
      )}
    </>
  );
}

function IphoneSteps({ inSafari }: { inSafari: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <p className="lead">There&rsquo;s no App Store version yet. Add FREX to your Home Screen from Safari and it opens like an app. Three taps.</p>
      {!inSafari && (
        <div className="note note-red">
          <span>
            <strong>Open this page in Safari first.</strong> Other browsers on iPhone can&rsquo;t add it to the Home Screen.
          </span>
          <button
            className="btn btn-light btn-sm"
            onClick={() => {
              void navigator.clipboard?.writeText(PUBLIC_URL).then(() => setCopied(true));
            }}
          >
            <span className="btn-text">{copied ? "Copied. Paste it in Safari" : "Copy the link"}</span>
            <span className="btn-ico" aria-hidden>
              {copied ? <Check /> : <Copy />}
            </span>
          </button>
        </div>
      )}
      <ol className="gx-steps">
        <li>
          <Screen caption="Tap the Share button at the bottom of Safari.">
            <div className="gx-safari">
              <span className="gx-url">first-responder-mu.vercel.app</span>
              <div className="gx-bar">
                <i />
                <i />
                <Share className="gx-tap-ring" />
                <i />
                <i />
              </div>
            </div>
          </Screen>
        </li>
        <li>
          <Screen caption="Scroll down and tap Add to Home Screen.">
            <div className="gx-sheet">
              <div className="gx-row">
                <span>Copy</span>
              </div>
              <div className="gx-row">
                <span>Add to Reading List</span>
              </div>
              <div className="gx-row gx-tap">
                <span>Add to Home Screen</span>
                <SquarePlus />
              </div>
            </div>
          </Screen>
        </li>
        <li>
          <Screen caption="Tap Add. FREX is now on your Home Screen.">
            <div className="gx-dialog">
              <div className="gx-actions">
                <span>Cancel</span>
                <b>Add to Home Screen</b>
                <span className="gx-tap">Add</span>
              </div>
              <div className="gx-home gx-inline">
                <img src="/logo.svg" alt="" width={30} height={30} />
                <span>FREX</span>
              </div>
            </div>
          </Screen>
        </li>
      </ol>
      <section className="panel">
        <h2 className="section-title">What FREX can do on iPhone</h2>
        <ul className="gx-can">
          <li className="yes">
            <CheckCircle2 aria-hidden /> All first-aid steps, moving pictures and voice, with no data once opened
          </li>
          <li className="yes">
            <CheckCircle2 aria-hidden /> SOS screen: who needs help, filming the scene, nearby FREX responders (these need data)
          </li>
          <li className="yes">
            <Phone aria-hidden /> One tap opens the call to 112 or 767, and opens your SOS text, with your location, ready to send
          </li>
          <li className="no">
            <X aria-hidden /> It can&rsquo;t call or send texts by itself. You tap Call, then Send. Apple doesn&rsquo;t allow web apps to do that; the Android app can.
          </li>
        </ul>
      </section>
    </>
  );
}

export default function GetPage() {
  const { installed, canPrompt, install } = useInstall();
  const [device, setDevice] = useState<Device>("android");
  const [phone, setPhone] = useState(true);
  const [inSafari, setInSafari] = useState(true);
  const [native, setNative] = useState(false);
  const qr = useMemo(() => qrPath(PUBLIC_URL), []);

  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    setDevice(ios ? "iphone" : "android");
    setPhone(ios || /android/i.test(ua));
    setInSafari(!/crios|fxios|edgios|opios|gsa\//i.test(ua));
    setNative(isNativeApp());
  }, []);

  if (native || installed)
    return (
      <div className="page">
        <h1>FREX is on this phone</h1>
        <p className="note note-green">
          <CheckCircle2 aria-hidden /> You&rsquo;re using the installed app. Nothing else to do.
        </p>
        <Link className="btn btn-light" href="/">
          <span className="btn-text">Back to FREX</span>
          <span className="btn-ico" aria-hidden>
            <ArrowLeft />
          </span>
        </Link>
      </div>
    );

  return (
    <div className="page gx">
      <h1>Get FREX on your phone</h1>

      {!phone && (
        <section className="gx-qr panel">
          <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="QR code for the FREX download page" shapeRendering="crispEdges">
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.path} fill="#000" />
          </svg>
          <div>
            <strong>Point your phone&rsquo;s camera here</strong>
            <p className="mute">Tap the link that pops up. It opens this page on your phone, with the right steps for Android or iPhone.</p>
            <p className="dim small">{PUBLIC_URL.replace("https://", "")}</p>
          </div>
        </section>
      )}

      <div className="gx-tabs" role="tablist" aria-label="Your phone">
        {(["android", "iphone"] as const).map((d) => (
          <button key={d} role="tab" aria-selected={device === d} onClick={() => setDevice(d)}>
            <Smartphone aria-hidden /> {d === "android" ? "Android" : "iPhone"}
          </button>
        ))}
      </div>

      {device === "android" ? <AndroidSteps canPrompt={canPrompt} install={install} /> : <IphoneSteps inSafari={inSafari} />}

      <Link className="mph-link gx-back" href="/">
        Not now, use FREX in the browser
      </Link>
    </div>
  );
}
