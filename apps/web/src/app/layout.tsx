import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { ThemeProvider } from "@robosim/ui/components/theme-provider";
import { TooltipProvider } from "@robosim/ui/components/tooltip";
import "@robosim/ui/globals.css";
import { BrowserSupportNotice } from "../components/browser-support-notice";

// IBM Plex (SIL OFL 1.1, `fonts/OFL.txt`; ADR 002), Latin subset, stored in the repo: the studio never
// depends on reaching a font server, at build time or at run time (a failed Google Fonts download made
// next/font silently fall back to a wider system font and broke the layout, Day 17).
const plexSans = localFont({
  src: [
    { path: "./fonts/ibm-plex-sans-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/ibm-plex-sans-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-plex-sans",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});
const plexMono = localFont({
  src: [
    { path: "./fonts/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
  fallback: ["ui-monospace", "Cascadia Mono", "monospace"],
});

export const metadata: Metadata = {
  title: "RoboSim Studio",
  description: "A free, open-source robotics lab that runs in your browser.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    // suppressHydrationWarning: next-themes sets the theme class on <html> before React hydrates.
    <html
      lang="en"
      className={`${plexSans.variable} ${plexMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen font-sans">
        <ThemeProvider>
          <TooltipProvider>{children}</TooltipProvider>
          <BrowserSupportNotice />
        </ThemeProvider>
      </body>
    </html>
  );
}
