import { Logo } from "@robosim/ui/components/logo";
import { ThemeSwitcher } from "@robosim/ui/components/theme-switcher";
import type { Metadata } from "next";
import Link from "next/link";
import { Esp32Preview } from "./esp32-preview";

// A test page for the work on the virtual ESP32 (ADR 045); nothing links to it.
export const metadata: Metadata = {
  title: "ESP32 preview · RoboSim Studio",
  robots: { index: false },
};

export default function Esp32PreviewPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between border-b px-6 py-3">
        <Link href="/" aria-label="RoboSim Studio home">
          <Logo />
        </Link>
        <ThemeSwitcher />
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">ESP32 preview</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Ready-made Arduino sketches on the virtual ESP32, in this browser. It imitates what the
            ESP32&apos;s functions do, not each of its clock cycles: waiting times are exact, the
            time a calculation takes is an estimate.
          </p>
        </div>
        <Esp32Preview />
      </main>
    </div>
  );
}
