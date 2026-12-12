import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { PrefsApplier } from "@/components/PrefsApplier";

const manrope = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700", "800"], variable: "--font-manrope", display: "swap" });

export const metadata: Metadata = {
  title: "FREX · First aid, guided by voice",
  description:
    "FREX talks an untrained bystander through a collapse step by step, gets 767 / 112 called, alerts the nearest trained volunteers, and lets anyone practise first.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/app-icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0d1012",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG" className={manrope.variable}>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <PrefsApplier />
        {children}
      </body>
    </html>
  );
}
