import { APP_VERSION, SUPPORTED_BROWSERS } from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import { Logo } from "@robosim/ui/components/logo";
import type { Metadata } from "next";
import Link from "next/link";
import { CHANGELOG_URL, ISSUES_URL, LICENSE_URL, MANUAL_URL, REPO_URL } from "../../lib/links";

/** Documentation hub (since Day 32, release v0.1): where to start, the manual, what's new, support. */
export const metadata: Metadata = {
  title: "Documentation · RoboSim Studio",
  description:
    "How to use RoboSim Studio: the User Manual, examples, supported browsers and what is new.",
};

const WHATS_NEW = [
  "Microcontroller Lab: Arduino Uno, Nano, Mega 2560, ESP32 and Raspberry Pi Pico run real programs in your circuit.",
  "Write Arduino C++ with 14 libraries, MicroPython on the Pico, or put blocks together that write the C++.",
  "Serial Monitor and Serial Plotter; a logic analyzer that shows every pin change and steps through them.",
  "Displays (OLED, 16×2 LCD), a servo motor and a passive buzzer; 43 parts in all.",
  "PWM, analogRead, interrupts, tone(), I2C and SPI as on the real chip, with warnings before a pin would burn.",
  "48 examples, from Ohm's law to a temperature alarm, each checked automatically.",
];

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="rounded-lg border bg-surface-1 p-6">
      <h2 id={id} className="mb-3 text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const external = { target: "_blank", rel: "noopener noreferrer" } as const;

export default function DocsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-4 px-6">
          <Link href="/" aria-label="RoboSim Studio home">
            <Logo />
          </Link>
          <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-sm">
            <Button size="sm" asChild>
              <Link href="/studio">Open the studio</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-6 py-10">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Documentation</h1>
          <p className="mt-2 text-muted-foreground">
            RoboSim Studio v{APP_VERSION}: a free, open-source robotics lab in your browser.
          </p>
        </div>

        <Section id="start" title="Start here">
          <ol className="list-decimal space-y-1.5 pl-5 text-sm">
            <li>
              <Link href="/studio" className="text-brand underline-offset-4 hover:underline">
                Open the studio
              </Link>{" "}
              — it runs in this browser, and your projects are saved here. Only when you compile C++
              is that sketch sent to our compile service, which keeps no copy of it.
            </li>
            <li>
              Open an{" "}
              <a href="/studio#examples" className="text-brand underline-offset-4 hover:underline">
                example
              </a>{" "}
              and follow its notes, or press <kbd className="font-mono">Ctrl + K</kbd> to find any
              command.
            </li>
            <li>Read the User Manual for every button and panel.</li>
          </ol>
        </Section>

        <Section id="manual" title="User Manual">
          <p className="mb-3 text-sm text-muted-foreground">
            Step by step, with screenshots: the workspace, drawing a schematic, simulating,
            instruments, the breadboard, programming the boards, export and the examples.
          </p>
          <Button variant="outline" asChild>
            <a href={MANUAL_URL} {...external}>
              User Manual (PDF)
            </a>
          </Button>
        </Section>

        <Section id="new" title={`What's new in v${APP_VERSION}`}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm">
            {WHATS_NEW.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm">
            <a
              href={CHANGELOG_URL}
              {...external}
              className="text-brand underline-offset-4 hover:underline"
            >
              Full changelog
            </a>
          </p>
        </Section>

        <Section id="browsers" title="What you need">
          <p className="text-sm">
            A desktop or laptop with {SUPPORTED_BROWSERS}. It stays smooth on 8 GB laptops; on
            slower computers switch on <strong>Low-end mode</strong> in the status bar.
          </p>
        </Section>

        <Section id="help" title="Help and feedback">
          <ul className="space-y-1.5 text-sm">
            <li>
              <a
                href={ISSUES_URL}
                {...external}
                className="text-brand underline-offset-4 hover:underline"
              >
                Report a problem or suggest an idea
              </a>{" "}
              (GitHub).
            </li>
            <li>
              <a
                href={REPO_URL}
                {...external}
                className="text-brand underline-offset-4 hover:underline"
              >
                Source code
              </a>{" "}
              —{" "}
              <a
                href={LICENSE_URL}
                {...external}
                className="text-brand underline-offset-4 hover:underline"
              >
                MIT licence
              </a>
              .
            </li>
          </ul>
        </Section>
      </main>
    </div>
  );
}
