import { APP_VERSION, LABS, labAvailable, type LabId } from "@robosim/core";
import { Button } from "@robosim/ui/components/button";
import { Logo } from "@robosim/ui/components/logo";
import { ThemeSwitcher } from "@robosim/ui/components/theme-switcher";
import {
  Activity,
  Blocks,
  BookOpen,
  Boxes,
  CircuitBoard,
  CodeXml,
  Cpu,
  Grid3x3,
  LaptopMinimal,
  Link2,
  LockKeyhole,
  Scale,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { LICENSE_URL, REPO_URL } from "../lib/links";
import { KernelPreview } from "./kernel-preview";

/** One line per lab: what it lets you do (available or planned: see the phase badge). */
const LAB_TEXT: Record<LabId, string> = {
  circuit: "Build circuits on a breadboard and watch voltages and currents live.",
  microcontroller:
    "Program Arduino, ESP32 and Raspberry Pi Pico boards in C++, Python or blocks — without the hardware.",
  iot: "Connect ESP32 boards to dashboards and cloud services over Wi-Fi and MQTT.",
  sensors: "Ultrasonic, IR, IMU, motors and servos with realistic behaviour and noise.",
  "robotics-2d": "Line followers, maze solvers and mobile robots on a 2D field.",
  control: "Tune PID and state-space controllers and see the response instantly.",
  power: "Converters, motor drivers and batteries, from switching to heat.",
  "robotics-3d": "Robot arms and vehicles with real physics, kinematics and sensors.",
  ros: "Learn ROS 2 nodes, topics and navigation in the browser.",
  gesture: "Move simulated and real robots with your hands, using the webcam.",
};

/** Built and working in this version (each is in the User Manual). */
const TODAY: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: CircuitBoard,
    title: "Draw a circuit",
    text: "43 parts, from resistors and LEDs to displays and servo motors; wires join pins by themselves.",
  },
  {
    icon: Cpu,
    title: "Simulate it live",
    text: "Values while you draw; Run plays it in time, with switches and knobs you can use.",
  },
  {
    icon: CodeXml,
    title: "Program a board",
    text: "Arduino Uno, Nano and Mega, ESP32, Raspberry Pi Pico: your real program runs on an emulated chip.",
  },
  {
    icon: Blocks,
    title: "C++, Python or blocks",
    text: "An editor with 14 Arduino libraries, MicroPython, and blocks that write the C++ for you.",
  },
  {
    icon: Activity,
    title: "Measure it",
    text: "Multimeter, oscilloscope, logic analyzer, Serial Monitor and plotter; Bode plot.",
  },
  {
    icon: Grid3x3,
    title: "Build it on a breadboard",
    text: "A breadboard view that stays in step with the schematic.",
  },
  {
    icon: BookOpen,
    title: "48 checked examples",
    text: "From Ohm's law to a temperature alarm; export SVG, PNG, CSV and SPICE.",
  },
  {
    icon: Link2,
    title: "Saved and shared",
    text: "Projects are saved in your browser and in .rsim files; a share link carries the project itself.",
  },
];

const PRINCIPLES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: Scale,
    title: "Free and open source",
    text: "MIT licence. No accounts, no paid tiers, no licence fees for schools or students.",
  },
  {
    icon: LockKeyhole,
    title: "Private by default",
    text: "Your projects stay in your own browser. Only when you compile C++ is that sketch sent to our compile service, which keeps no copy of it.",
  },
  {
    icon: LaptopMinimal,
    title: "Made for ordinary laptops",
    text: "Designed for 8 GB of memory and integrated graphics — no install, no gaming PC.",
  },
];

export default function HomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-6">
          <Logo />
          <nav aria-label="Main" className="ml-auto flex items-center gap-1 text-sm">
            <Button variant="ghost" size="sm" asChild>
              <Link href="/docs">Docs</Link>
            </Button>
            <Button variant="ghost" size="sm" asChild>
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                GitHub
              </a>
            </Button>
            <Button size="sm" asChild>
              <Link href="/studio">Open the studio</Link>
            </Button>
          </nav>
          <ThemeSwitcher className="hidden md:flex" />
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="border-b bg-blueprint">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 md:py-24 lg:grid-cols-[1.15fr_1fr]">
            <div className="flex flex-col items-start gap-6">
              <p className="rounded-full border bg-surface-1 px-3 py-1 font-mono text-xs text-muted-foreground">
                Free · Open source · Runs in your browser
              </p>
              <h1 className="text-5xl font-bold tracking-tight md:text-6xl">RoboSim Studio</h1>
              <p className="max-w-2xl text-xl text-muted-foreground">
                A complete robotics lab in your browser: circuits, microcontrollers, sensors,
                control, robots in 2D and 3D, ROS 2 and gesture control — from your first LED to
                your final-year project.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button size="lg" asChild>
                  <Link href="/studio">Open the studio</Link>
                </Button>
                <Button size="lg" variant="outline" asChild>
                  {/* A full page load, so the studio sees #examples when it starts. */}
                  <a href="/studio#examples">Try an example</a>
                </Button>
                <Button size="lg" variant="ghost" asChild>
                  <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                    Source on GitHub
                  </a>
                </Button>
              </div>
              <p className="font-mono text-xs text-muted-foreground">
                v{APP_VERSION} ·{" "}
                {LABS.filter(labAvailable)
                  .map((lab) => lab.name)
                  .join(" and ")}{" "}
                ready; the {LABS.find((lab) => !labAvailable(lab))?.name} comes next.
              </p>
            </div>
            <KernelPreview />
          </div>
        </section>

        {/* What works today */}
        <section aria-labelledby="today" className="border-b">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 id="today" className="text-2xl font-semibold tracking-tight">
              Ready today
            </h2>
            <p className="mt-2 text-muted-foreground">
              The Circuit Lab and the Microcontroller Lab, in one workspace. Try them now in the
              studio.
            </p>
            <ul aria-label="Ready today" className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {TODAY.map(({ icon: Icon, title, text }) => (
                <li key={title} className="rounded-lg border bg-surface-1 p-5">
                  <Icon className="size-5 text-brand" aria-hidden />
                  <h3 className="mt-3 font-medium">{title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* The 10 labs */}
        <section aria-labelledby="labs" className="border-b bg-surface-1">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 id="labs" className="text-2xl font-semibold tracking-tight">
              The 10 labs
            </h2>
            <p className="mt-2 text-muted-foreground">
              In this order. Each lab arrives in its phase, fully tested and documented.
            </p>
            <ol aria-label="The 10 labs" className="mt-8 grid gap-3 md:grid-cols-2">
              {LABS.map((lab, i) => (
                <li key={lab.id} className="flex gap-4 rounded-lg border bg-background p-4">
                  <span className="font-mono text-sm text-brand">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <h3 className="flex flex-wrap items-baseline gap-x-2 font-medium">
                      {lab.name}
                      <span
                        className={
                          labAvailable(lab)
                            ? "font-mono text-xs font-normal text-brand"
                            : "font-mono text-xs font-normal text-muted-foreground"
                        }
                      >
                        Phase {lab.phase} · {labAvailable(lab) ? "available" : "planned"}
                      </span>
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">{LAB_TEXT[lab.id]}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Principles */}
        <section aria-labelledby="principles">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 id="principles" className="sr-only">
              Principles
            </h2>
            <ul aria-label="Principles" className="grid gap-8 md:grid-cols-3">
              {PRINCIPLES.map(({ icon: Icon, title, text }) => (
                <li key={title}>
                  <Icon className="size-6 text-brand" aria-hidden />
                  <h3 className="mt-3 font-medium">{title}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">{text}</p>
                </li>
              ))}
            </ul>
            <div className="mt-12 flex flex-col items-start gap-3 rounded-xl border bg-blueprint p-8 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="flex items-center gap-2 text-lg font-medium">
                  <Boxes className="size-5 text-brand" aria-hidden /> Start building
                </p>
                <p className="text-sm text-muted-foreground">
                  Nothing to install. Works on any desktop or laptop with a modern browser.
                </p>
              </div>
              <Button size="lg" asChild>
                <Link href="/studio">Open the studio</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-6 text-sm text-muted-foreground">
          <span className="font-mono">RoboSim Studio v{APP_VERSION}</span>
          <a
            href={LICENSE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground"
          >
            MIT licence
          </a>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground"
          >
            Source code
          </a>
          <Link href="/docs" className="hover:text-foreground">
            Documentation
          </Link>
          <Link href="/ui-kit" className="hover:text-foreground">
            UI kit
          </Link>
        </div>
      </footer>
    </div>
  );
}
