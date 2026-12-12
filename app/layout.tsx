import type { Metadata, Viewport } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { PrefsApplier } from "@/components/PrefsApplier";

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
  themeColor: "#d92d3a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-NG">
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
