"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, MapPin, MessageSquareText, Phone, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Page } from "@/components/Nav";
import { usePrefs } from "@/lib/client/prefs";
import { isNativeApp, nativePermissions } from "@/lib/client/native";

/** Registration needs exactly this many emergency contacts. */
const REQUIRED_CONTACTS = 5;

type Perm = "granted" | "denied" | "prompt" | "prompt-with-rationale" | "unknown";

/**
 * First run: who you are, who to text in an emergency, and the permissions the
 * SOS needs, asked now so nothing pops up in the middle of an emergency.
 */
export default function SetupPage() {
  const router = useRouter();
  const { prefs, update, ready } = usePrefs();
  const [name, setName] = useState("");
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [error, setError] = useState("");
  const [native, setNative] = useState(false);
  const [perms, setPerms] = useState<{ sms: Perm; location: Perm; phone?: Perm }>({ sms: "unknown", location: "unknown", phone: "unknown" });

  useEffect(() => {
    if (!ready) return;
    setName(prefs.name);
    const n = isNativeApp();
    setNative(n);
    if (n) void nativePermissions(false).then((p) => p && setPerms(p));
    else
      navigator.permissions
        ?.query({ name: "geolocation" as PermissionName })
        .then((p) => setPerms((s) => ({ ...s, location: p.state as Perm })))
        .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  const addContact = () => {
    const phone = cPhone.trim();
    const digits = phone.replace(/\D/g, "");
    if (!cName.trim() || digits.length < 7) {
      setError("Enter a name and a full phone number.");
      return;
    }
    if (prefs.contacts.some((c) => c.phone.replace(/\D/g, "").slice(-10) === digits.slice(-10))) {
      setError("That number is already on your list. Add a different person.");
      return;
    }
    update({ contacts: [...prefs.contacts, { name: cName.trim(), phone }] });
    setCName("");
    setCPhone("");
    setError("");
  };

  const askPermissions = async () => {
    if (native) {
      const p = await nativePermissions(true);
      if (p) setPerms(p);
      return;
    }
    navigator.geolocation?.getCurrentPosition(
      () => setPerms((s) => ({ ...s, location: "granted" })),
      () => setPerms((s) => ({ ...s, location: "denied" })),
    );
  };

  const missing = REQUIRED_CONTACTS - prefs.contacts.length;
  const finish = () => {
    if (missing > 0) {
      setError(`Add ${missing} more emergency contact${missing === 1 ? "" : "s"}. FREX needs ${REQUIRED_CONTACTS}.`);
      return;
    }
    update({ name: name.trim(), onboarded: true });
    router.replace("/");
  };

  const ok = (p: Perm) => p === "granted";

  return (
    <Page title="Set up">
      <section className="stack enter">
        <h1 className="sos-head">Set up FREX</h1>
        <p className="lead">Two minutes now, so that in an emergency one tap does everything.</p>
      </section>

      <section className="panel">
        <span className="label">1. Your name</span>
        <label className="field">
          Name in your SOS text
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ada" maxLength={40} autoComplete="given-name" />
        </label>
      </section>

      <section className="panel">
        <span className="label">
          2. Emergency contacts ({prefs.contacts.length} of {REQUIRED_CONTACTS})
        </span>
        <p className="mute small">
          {native
            ? "When you press SOS, FREX texts them your location straight from your SIM. No data needed, no extra tap."
            : "When you press SOS, FREX opens a ready-to-send text to them with your location."}
        </p>
        {prefs.contacts.length > 0 && (
          <ul className="contacts">
            {prefs.contacts.map((c, i) => (
              <li key={`${c.phone}-${i}`}>
                <span className="grow">
                  <strong>{c.name}</strong> <span className="mute">{c.phone}</span>
                </span>
                <button className="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => update({ contacts: prefs.contacts.filter((_, j) => j !== i) })}>
                  <Trash2 aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        {prefs.contacts.length < REQUIRED_CONTACTS && (
          <>
            <label className="field">
              Contact name
              <input value={cName} onChange={(e) => setCName(e.target.value)} placeholder="e.g. Mum" maxLength={40} />
            </label>
            <label className="field">
              Phone number
              <input type="tel" inputMode="tel" value={cPhone} onChange={(e) => setCPhone(e.target.value)} placeholder="0803 123 4567" maxLength={24} />
            </label>
            <button className="btn btn-dark btn-sm" onClick={addContact}>
              <span className="btn-text">Add contact</span>
              <span className="btn-ico" aria-hidden>
                <Plus />
              </span>
            </button>
          </>
        )}
        {error && (
          <p className="note note-red">
            <TriangleAlert aria-hidden />
            {error}
          </p>
        )}
      </section>

      <section className="panel">
        <span className="label">3. Permissions</span>
        <ul className="perm-list">
          <li className={ok(perms.location) ? "on" : ""}>
            <MapPin aria-hidden />
            <span className="grow">
              <strong>Location</strong>
              <small>So your SOS text and responders know where you are. GPS works without data.</small>
            </span>
            {ok(perms.location) && <CheckCircle2 aria-label="Allowed" />}
          </li>
          {native && (
            <li className={ok(perms.sms) ? "on" : ""}>
              <MessageSquareText aria-hidden />
              <span className="grow">
                <strong>Send SMS</strong>
                <small>So FREX can text your contacts the moment you press SOS. Normal SMS charges apply.</small>
              </span>
              {ok(perms.sms) && <CheckCircle2 aria-label="Allowed" />}
            </li>
          )}
          {native && (
            <li className={ok(perms.phone ?? "unknown") ? "on" : ""}>
              <Phone aria-hidden />
              <span className="grow">
                <strong>Phone calls</strong>
                <small>So SOS can start the emergency call straight away.</small>
              </span>
              {ok(perms.phone ?? "unknown") && <CheckCircle2 aria-label="Allowed" />}
            </li>
          )}
        </ul>
        {!(ok(perms.location) && (!native || (ok(perms.sms) && ok(perms.phone ?? "unknown")))) && (
          <button className="btn btn-light" onClick={() => void askPermissions()}>
            <span className="btn-text">Allow {native ? "location, SMS and calls" : "location"}</span>
            <span className="btn-ico" aria-hidden>
              <CheckCircle2 />
            </span>
          </button>
        )}
        {(perms.sms === "denied" || perms.location === "denied") && (
          <p className="mute small">Blocked? Open your phone&rsquo;s Settings, then Apps, FREX, Permissions.</p>
        )}
      </section>

      <button className="btn btn-red" onClick={finish} aria-disabled={missing > 0}>
        <span className="btn-text">
          {missing > 0 ? `Add ${missing} more contact${missing === 1 ? "" : "s"} to finish` : "Done"}
          <small>{missing > 0 ? `FREX needs ${REQUIRED_CONTACTS} emergency contacts` : "You can change all of this in Settings"}</small>
        </span>
        <span className="btn-ico" aria-hidden>
          <ArrowRight />
        </span>
      </button>
    </Page>
  );
}
