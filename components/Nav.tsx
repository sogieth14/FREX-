"use client";

import { useOnline } from "@/lib/client/pwa";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GraduationCap, House, MapPin, Radio, SlidersHorizontal } from "lucide-react";
import { useConfig } from "@/lib/client/live";

const LINKS = [
  { href: "/", label: "Help now", Icon: House },
  { href: "/nearby", label: "Nearby", Icon: MapPin },
  { href: "/academy", label: "Academy", Icon: GraduationCap },
  { href: "/responder", label: "Responder", Icon: Radio },
  { href: "/settings", label: "Settings", Icon: SlidersHorizontal },
];

/** FREX mark: an open compression ring with a heartbeat dot in the opening. */
export function FrexLogo({ size = 28, color = "#D92D3A", className }: { size?: number; color?: string; className?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden focusable="false" className={className}>
      <path d="M 89.507 43.743 A 40 40 0 1 1 56.257 10.493" fill="none" stroke={color} strokeWidth="16" strokeLinecap="round" />
      <circle cx="78.284" cy="21.716" r="9" fill={color} />
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="FREX home">
      <FrexLogo size={26} />
      <span className="brand-name">FREX</span>
    </Link>
  );
}

function ModeChip() {
  const config = useConfig();
  const online = useOnline();
  if (!online)
    return (
      <span className="mode-chip offline" title="No connection. Guides, steps and instruction clips still work.">
        <i aria-hidden />
        Offline
      </span>
    );
  if (!config) return null;
  const ai = config.integrations.ai;
  return (
    <span className={`mode-chip ${ai ? "on" : ""}`} title={ai ? "AI answers are on" : "No API key: built-in answers"}>
      <i aria-hidden />
      {ai ? "AI on" : "Demo mode"}
    </span>
  );
}

export function Nav() {
  const path = usePathname();
  return (
    <nav className="tabbar" aria-label="Main">
      {LINKS.map(({ href, label, Icon }) => {
        const on = path === href || (href === "/academy" && path === "/practice");
        return (
        <Link key={href} href={href} className={on ? "tab tab-on" : "tab"} aria-current={on ? "page" : undefined}>
          <Icon aria-hidden strokeWidth={1.9} />
          {label}
        </Link>
        );
      })}
    </nav>
  );
}

export function Page({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <div className="page">
      <header className="topbar">
        <Brand />
        {title && <span className="topbar-title">{title}</span>}
        <ModeChip />
      </header>
      <main id="main" className="page-main">
        {children}
      </main>
      <Nav />
    </div>
  );
}
