"use client";

import { useEffect, useState } from "react";
import { CLIPS, type ClipId } from "@/lib/first-aid";

/**
 * Silent, captioned instruction clips. Drawn as animated SVG in the launch
 * film's look (white line figures, the logo red for the one thing to do), so
 * they ship inside the app, weigh a few KB and play offline with no sound.
 */
const W = "#edf2f6";
const R = "#D92D3A";
const DIM = "#4a5866";

const line = { stroke: W, strokeWidth: 7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
const thin = { ...line, strokeWidth: 4 };

/** Someone lying on their back, head on the left. */
function Lying({ x = 0, y = 0 }: { x?: number; y?: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle cx="62" cy="136" r="15" fill={W} />
      <path d="M84 140 H200 L286 146" {...line} />
      <path d="M108 142 L150 160" {...thin} />
    </g>
  );
}

function Ground() {
  return <path d="M18 168 H302" stroke={DIM} strokeWidth="3" strokeLinecap="round" />;
}

function Scene({ id }: { id: ClipId }) {
  switch (id) {
    case "safety":
      return (
        <>
          <Ground />
          <g className="ca-sweep" style={{ transformOrigin: "160px 150px" }}>
            <path d="M160 150 L96 40 A126 126 0 0 1 224 40 Z" fill={R} opacity="0.16" />
          </g>
          <path d="M160 58 L206 140 H114 Z" {...line} stroke={R} />
          <path d="M160 86 V112" {...line} stroke={R} />
          <circle cx="160" cy="126" r="4.5" fill={R} />
          <rect x="34" y="132" width="50" height="22" rx="7" {...thin} />
          <circle cx="46" cy="156" r="6" fill={W} />
          <circle cx="72" cy="156" r="6" fill={W} />
          <path d="M262 160 C246 138 270 128 262 108 C284 124 288 146 274 160 Z" {...thin} />
        </>
      );
    case "call":
      return (
        <>
          <circle cx="160" cy="100" r="44" stroke={R} strokeWidth="5" fill="none" className="ca-ring" />
          <circle cx="160" cy="100" r="44" stroke={R} strokeWidth="5" fill="none" className="ca-ring ca-delay" />
          <rect x="128" y="44" width="64" height="112" rx="12" {...line} fill="#0d1012" />
          <path d="M150 54 H170" {...thin} />
          <text x="160" y="98" textAnchor="middle" className="ca-num ca-num-a" fill={W}>767</text>
          <text x="160" y="98" textAnchor="middle" className="ca-num ca-num-b" fill={W}>112</text>
          <circle cx="160" cy="128" r="12" fill={R} />
        </>
      );
    case "breathing":
      return (
        <>
          <Ground />
          <Lying />
          <g className="ca-rise">
            <path d="M110 128 Q150 112 190 128" {...thin} stroke={R} />
          </g>
          <path d="M60 112 L74 80" {...line} />
          <rect x="42" y="110" width="34" height="12" rx="6" fill={W} />
          <path d="M80 150 L90 142" {...thin} stroke={R} />
          <circle cx="150" cy="78" r="22" stroke={W} strokeWidth="4" fill="none" />
          <path d="M150 64 V78 L160 84" {...thin} />
          <path d="M150 50 A28 28 0 1 1 122 78" stroke={R} strokeWidth="5" fill="none" strokeLinecap="round" className="ca-timer" />
        </>
      );
    case "cpr":
      return (
        <>
          <Ground />
          <Lying />
          <circle cx="130" cy="132" r="18" stroke={R} strokeWidth="5" fill="none" className="ca-ring ca-fast" />
          <g className="ca-press">
            <path d="M120 30 V108 M140 30 V108" {...line} />
            <rect x="112" y="104" width="36" height="16" rx="7" fill={W} />
            <rect x="114" y="96" width="32" height="12" rx="6" fill={R} />
          </g>
        </>
      );
    case "recovery":
      return (
        <>
          <Ground />
          <g className="ca-fade-out">
            <Lying />
          </g>
          <g className="ca-fade-in">
            <circle cx="70" cy="128" r="15" fill={W} />
            <path d="M90 132 C120 126 170 128 196 138" {...line} />
            <path d="M196 138 L230 112 L262 150" {...line} />
            <path d="M196 140 L240 156" {...line} />
            <path d="M104 130 L86 160 L122 160" {...thin} stroke={R} />
          </g>
          <path d="M150 70 A40 40 0 0 1 210 96" stroke={R} strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M210 96 L198 96 M210 96 L212 84" {...thin} stroke={R} />
        </>
      );
    case "bleeding":
      return (
        <>
          <path d="M20 128 H300" {...line} strokeWidth="26" stroke="#2a3542" />
          <ellipse cx="160" cy="128" rx="30" ry="10" fill={R} />
          <g className="ca-drip">
            <circle cx="152" cy="146" r="4" fill={R} />
          </g>
          <g className="ca-press ca-slow">
            <path d="M150 20 V90 M172 20 V90" {...line} />
            <rect x="126" y="92" width="68" height="22" rx="8" fill={W} />
          </g>
        </>
      );
    case "fracture":
      return (
        <>
          <path d="M30 120 L150 120 L162 108 L172 124 L290 124" {...line} strokeWidth="18" stroke="#2a3542" />
          <path d="M150 104 L160 118 L150 132 L162 144" {...thin} stroke={R} className="ca-blink" />
          <rect x="96" y="134" width="40" height="16" rx="8" fill={W} />
          <rect x="182" y="136" width="40" height="16" rx="8" fill={W} />
          <rect x="96" y="92" width="40" height="16" rx="8" fill={W} />
          <rect x="182" y="94" width="40" height="16" rx="8" fill={W} />
          <g className="ca-blink-slow">
            <path d="M110 58 A60 30 0 0 1 210 58" stroke={W} strokeWidth="4" fill="none" strokeDasharray="8 8" />
            <path d="M144 38 L176 70 M176 38 L144 70" {...line} stroke={R} />
          </g>
        </>
      );
    case "burn":
      return (
        <>
          <path d="M70 30 H150 V54" {...line} />
          <rect x="138" y="54" width="24" height="10" rx="3" fill={W} />
          <g className="ca-water">
            <path d="M150 74 V82 M144 92 V100 M156 96 V104 M150 112 V120" stroke="#8ccbf0" strokeWidth="5" strokeLinecap="round" />
          </g>
          <path d="M40 138 H260" {...line} strokeWidth="24" stroke="#2a3542" />
          <ellipse cx="150" cy="138" rx="26" ry="8" fill={R} opacity="0.85" />
          <circle cx="250" cy="70" r="30" stroke={DIM} strokeWidth="6" fill="none" />
          <circle cx="250" cy="70" r="30" stroke={R} strokeWidth="6" fill="none" className="ca-fill" pathLength={100} />
          <text x="250" y="78" textAnchor="middle" className="ca-small" fill={W}>20</text>
        </>
      );
    case "choking":
      return (
        <>
          <Ground />
          <circle cx="132" cy="62" r="15" fill={W} />
          <path d="M140 78 C160 100 168 120 170 166" {...line} />
          <path d="M150 96 L118 120" {...thin} />
          <g className="ca-hit">
            <circle cx="214" cy="56" r="13" fill={W} />
            <path d="M216 72 V166" {...line} />
            <path d="M214 94 L176 98" {...line} stroke={R} />
          </g>
          <text x="58" y="70" textAnchor="middle" className="ca-big" fill={R}>5</text>
          <text x="58" y="96" textAnchor="middle" className="ca-small" fill={W}>×</text>
        </>
      );
    case "shock":
      return (
        <>
          <Ground />
          <Lying />
          <path d="M100 126 H230 Q244 126 244 140 V152 H100 Z" fill={R} opacity="0.9" className="ca-breathe" />
          <path d="M230 70 C222 56 204 62 210 78 L230 96 L250 78 C256 62 238 56 230 70 Z" fill="none" stroke={W} strokeWidth="4" className="ca-beat" />
        </>
      );
    case "spine":
      return (
        <>
          <Ground />
          <Lying />
          <path d="M62 112 V160" stroke={R} strokeWidth="4" strokeDasharray="6 7" className="ca-blink" />
          <path d="M40 124 L28 92 M84 124 L96 92" {...line} />
          <rect x="32" y="122" width="13" height="28" rx="6.5" fill={W} />
          <rect x="79" y="122" width="13" height="28" rx="6.5" fill={W} />
          <path d="M150 52 L190 92 M190 52 L150 92" {...line} stroke={R} />
        </>
      );
    case "seizure":
      return (
        <>
          <Ground />
          <rect x="40" y="148" width="48" height="12" rx="6" fill={R} />
          <g className="ca-shake">
            <Lying />
          </g>
          <path d="M210 70 L250 50 M250 50 L238 48 M250 50 L246 62" {...thin} stroke={W} />
          <path d="M110 70 L70 50 M70 50 L82 48 M70 50 L74 62" {...thin} stroke={W} />
          <rect x="254" y="36" width="20" height="20" rx="3" fill={DIM} />
          <rect x="50" y="36" width="20" height="20" rx="3" fill={DIM} />
        </>
      );
    case "stay":
      return (
        <>
          <Ground />
          <Lying />
          <circle cx="250" cy="64" r="15" fill={W} />
          <path d="M248 80 L236 126 L262 140 V166 M236 126 L210 166" {...line} />
          <path d="M244 96 L196 130" {...thin} stroke={R} />
          <path d="M40 60 H70 L80 44 L92 78 L102 60 H140" stroke={R} strokeWidth="5" fill="none" strokeLinejoin="round" strokeLinecap="round" className="ca-draw" pathLength={100} />
        </>
      );
  }
}

/**
 * Steps that have a fuller Academy animation (captioned MP4, about 1 MB).
 * Shown in the full-size clip; the drawing above stays as the fallback when
 * the video can't load (offline before it was ever played, or an old phone).
 */
const VIDEOS: Partial<Record<ClipId, string>> = {
  cpr: "cpr",
  bleeding: "press",
  recovery: "recovery",
  spine: "headhold",
  choking: "backblow",
  burn: "cool",
  seizure: "seizure",
};

export function InstructionClip({ id, compact = false, autoplay = true }: { id: ClipId; compact?: boolean; autoplay?: boolean }) {
  const clip = CLIPS[id];
  const [i, setI] = useState(0);
  const [videoFailed, setVideoFailed] = useState<ClipId | null>(null);
  const video = !compact && VIDEOS[id] && videoFailed !== id ? VIDEOS[id] : null;
  useEffect(() => {
    setI(0);
    if (!autoplay || video) return;
    const t = setInterval(() => setI((n) => (n + 1) % clip.captions.length), 2600);
    return () => clearInterval(t);
  }, [id, autoplay, clip.captions.length, video]);

  return (
    <figure
      className={`clip ${compact ? "clip-compact" : ""} ${autoplay ? "" : "clip-paused"} ${video ? "clip-video" : ""}`}
      {...(compact ? { "aria-hidden": true } : { role: "img", "aria-label": `${clip.title}: ${clip.captions.join(". ")}` })}
    >
      {video ? (
        <video
          key={video}
          src={`/academy/videos/${video}-en.mp4`}
          muted
          playsInline
          autoPlay={autoplay}
          loop
          preload="auto"
          aria-hidden
          onError={() => setVideoFailed(id)}
        />
      ) : (
        <svg viewBox="0 0 320 190" aria-hidden>
          <Scene id={id} />
        </svg>
      )}
      {!compact && !video && (
        <figcaption>
          <span className="clip-caption" key={i}>{clip.captions[i]}</span>
          <span className="clip-dots" aria-hidden>
            {clip.captions.map((_, n) => (
              <i key={n} className={n === i ? "on" : ""} />
            ))}
          </span>
        </figcaption>
      )}
    </figure>
  );
}
