/**
 * MicroPython's firmware for the Pico (ADR 041 §1): one file of this site, fetched when a circuit with a
 * Pico first runs, checked against its known checksum and kept until the page is closed.
 */
import { MICROPYTHON } from "@robosim/core";

let firmware: Promise<Uint8Array<ArrayBuffer>> | null = null;

async function load(): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(`/firmware/${MICROPYTHON.file}`);
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const sum = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (sum !== MICROPYTHON.sha256) throw new Error("the file arrived damaged");
  return bytes;
}

export function microPython(): Promise<Uint8Array<ArrayBuffer>> {
  firmware ??= load().catch((error: unknown) => {
    firmware = null; // the next Run tries again
    const why = error instanceof Error ? error.message : "unknown problem";
    throw new Error(
      `MicroPython for the Pico could not be loaded (${why}). Check your connection and press Run again.`,
    );
  });
  return firmware;
}
