"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Play, RefreshCw } from "lucide-react";
import { Page } from "@/components/Nav";
import { VOICE_LINES, type VoiceGroup } from "@/lib/voice-lines";
import { loadRecordings, speak, stopSpeaking, unlockAudio } from "@/lib/client/voice";

/**
 * Recording checklist: every fixed line FREX speaks, the file name to save
 * it as, and whether a recording is already in public/voice.
 */
export default function VoicePage() {
  const [files, setFiles] = useState<Record<string, string> | null | undefined>(undefined);
  const [playing, setPlaying] = useState("");

  const refresh = () => void loadRecordings(true).then(setFiles);
  useEffect(refresh, []);
  useEffect(() => () => stopSpeaking(), []);

  const groups = useMemo(() => {
    const map = new Map<VoiceGroup, typeof VOICE_LINES>();
    for (const line of VOICE_LINES) map.set(line.group, [...(map.get(line.group) ?? []), line]);
    return [...map.entries()];
  }, []);

  const recorded = files ? VOICE_LINES.filter((l) => files[l.id]).length : 0;

  return (
    <Page title="Voice">
      <section className="stack enter">
        <span className="eyebrow">Human voice</span>
        <h1 className="display">Record FREX&rsquo;s lines.</h1>
        <p className="lead">
          Save each recording in <b>public/voice</b> with the file name shown, as .mp3 (or .m4a / .wav). FREX plays your recording
          and only uses the browser voice for lines that are missing.
        </p>
      </section>

      <section className="panel">
        <div className="row">
          <div className="grow stack" style={{ gap: "0.4rem" }}>
            <span className="label">
              {files === undefined ? "Checking…" : files === null ? "Can't list recordings on this host" : `${recorded} of ${VOICE_LINES.length} recorded`}
            </span>
            <div className="progress-bar">
              <i style={{ width: `${(recorded / VOICE_LINES.length) * 100}%` }} />
            </div>
          </div>
          <button className="icon-btn" onClick={refresh} aria-label="Check again">
            <RefreshCw aria-hidden />
          </button>
        </div>
        <p className="dim small">
          Tips: quiet room, phone 20 cm from your mouth, calm and steady like you are kneeling next to them. Leave half a second of silence
          at the start and end. Group 1 matters most.
        </p>
      </section>

      {groups.map(([group, lines]) => (
        <section className="panel" key={group}>
          <span className="label">{group}</span>
          <ul className="line-list">
            {lines.map((line) => {
              const has = Boolean(files?.[line.id]);
              return (
                <li className="line-item" key={line.id}>
                  <button
                    className={`icon-btn ${playing === line.id ? "on" : ""}`}
                    aria-label={`Play: ${line.text}`}
                    onClick={async () => {
                      unlockAudio();
                      setPlaying(line.id);
                      await speak(line.text);
                      setPlaying((p) => (p === line.id ? "" : p));
                    }}
                  >
                    <Play aria-hidden />
                  </button>
                  <span className="line-file">
                    {line.id}.mp3
                    <span className={has ? "pill pill-on" : "pill pill-off"}>
                      {has ? (
                        <>
                          <Check size={11} aria-hidden /> recorded
                        </>
                      ) : (
                        "browser voice"
                      )}
                    </span>
                  </span>
                  <span className="line-text">{line.text}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </Page>
  );
}
