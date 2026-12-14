import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, Big_Shoulders_Display } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { PrefsApplier } from "@/components/PrefsApplier";
import { ResponderWatcher } from "@/components/ResponderWatcher";

// Big Shoulders Display: condensed civic-signage letters, so big step titles read like emergency signs and fit a phone.
const shoulders = Big_Shoulders_Display({ subsets: ["latin"], weight: ["800"], variable: "--font-shoulders", display: "swap", preload: true });
// Atkinson Hyperlegible: made by the Braille Institute so letters can't be confused, for reading in panic or low light.
const atkinson = Atkinson_Hyperlegible({ subsets: ["latin"], weight: ["400", "700"], variable: "--font-atkinson", display: "swap" });

export const metadata: Metadata = {
  title: "FREX: first aid, guided by voice",
  description:
    "What’s the emergency? FREX guides anyone through it step by step, gets 767 / 112 called, alerts the nearest trained volunteers, and lets anyone practise first.",
  manifest: "/manifest.webmanifest",
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192", type: "image/png" }], apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d1012",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={`${shoulders.variable} ${atkinson.variable}`}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <PrefsApplier />
        {children}
        <ResponderWatcher />
      </body>
    </html>
  );
}
