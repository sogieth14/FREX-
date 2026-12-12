"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Help now", icon: "🆘" },
  { href: "/practice", label: "Practise", icon: "🎓" },
  { href: "/responder", label: "Responder", icon: "🧑‍⚕️" },
  { href: "/settings", label: "Settings", icon: "⚙️" },
];

/** FREX mark: an open compression ring with a heartbeat dot in the opening. */
export function FrexLogo({ size = 28, color = "#D92D3A" }: { size?: number; color?: string }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden focusable="false">
      <path d="M 89.507 43.743 A 40 40 0 1 1 56.257 10.493" fill="none" stroke={color} strokeWidth="16" strokeLinecap="round" />
      <circle cx="78.284" cy="21.716" r="9" fill={color} />
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="FREX home">
      <span className="brand-mark" aria-hidden>
        <FrexLogo size={28} />
      </span>
      <span className="brand-name">FREX</span>
    </Link>
  );
}

export function Nav() {
  const path = usePathname();
  return (
    <nav className="tabbar" aria-label="Main">
      {LINKS.map((l) => (
        <Link key={l.href} href={l.href} className={path === l.href ? "tab tab-on" : "tab"} aria-current={path === l.href ? "page" : undefined}>
          <span aria-hidden>{l.icon}</span>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

export function Page({ children, title }: { children: React.ReactNode; title?: string }) {
  return (
    <div className="page">
      <header className="topbar">
        <Brand />
        {title && <span className="topbar-title">{title}</span>}
      </header>
      <main id="main" className="page-main">
        {children}
      </main>
      <Nav />
    </div>
  );
}
