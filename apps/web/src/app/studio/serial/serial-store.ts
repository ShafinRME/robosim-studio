"use client";

/**
 * Serial traffic of the boards (ADR 033 §2), outside React: the simulation worker sends, with each
 * snapshot, what every board's program sent since the previous one; this store appends it to one
 * log per project and board, and keeps what the Serial Monitor is set to for each board. The logs
 * stay when the circuit stops or restarts (as the Arduino IDE's monitor keeps its text) until the
 * person clears them. Components subscribe and redraw at most once per animation frame.
 */
import type { SerialPort } from "@robosim/core";
import { useSyncExternalStore } from "react";
import { CIRCUIT_MODEL, type HostSnapshot } from "../../../sim/sim-host";
import { SerialLog } from "./serial-log";

/** Baud rates the monitor offers, as the Arduino IDE's does. */
export const BAUD_RATES = [
  300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 74880, 115200, 230400, 250000,
] as const;
export const DEFAULT_BAUD = 9600;

export const LINE_ENDINGS = {
  none: "",
  nl: "\n",
  cr: "\r",
  both: "\r\n",
} as const;
export type LineEnding = keyof typeof LINE_ENDINGS;

export type MonitorSettings = {
  readonly baud: number;
  readonly ending: LineEnding;
  readonly timestamps: boolean;
  readonly autoscroll: boolean;
};

export const DEFAULT_SETTINGS: MonitorSettings = {
  baud: DEFAULT_BAUD,
  ending: "nl",
  timestamps: false,
  autoscroll: true,
};

/** Logs kept at most (projects × boards); the least recently used goes first. */
const MAX_LOGS = 32;

const key = (project: string, part: string) => `${project}\u0000${part}`;

let logs = new Map<string, SerialLog>();
let settings = new Map<string, MonitorSettings>();
/** The ports of the project being played: part → port (empty while nothing runs). */
let ports: { project: string | null; byPart: ReadonlyMap<string, SerialPort> } = {
  project: null,
  byPart: new Map(),
};
let version = 0;
const listeners = new Set<() => void>();

function changed() {
  version++;
  for (const listener of listeners) listener();
}

export function serialLog(project: string, part: string): SerialLog {
  const k = key(project, part);
  let log = logs.get(k);
  if (log) {
    logs.delete(k);
    logs.set(k, log);
    return log;
  }
  log = new SerialLog();
  logs.set(k, log);
  while (logs.size > MAX_LOGS) {
    const oldest = logs.keys().next().value;
    if (oldest === undefined) break;
    logs.delete(oldest);
  }
  return log;
}

export function monitorSettings(project: string, part: string): MonitorSettings {
  return settings.get(key(project, part)) ?? DEFAULT_SETTINGS;
}

export function setMonitorSettings(
  project: string,
  part: string,
  change: Partial<MonitorSettings>,
): void {
  const was = monitorSettings(project, part);
  settings = new Map(settings).set(key(project, part), { ...was, ...change });
  if (change.baud !== undefined && change.baud !== was.baud) {
    const log = serialLog(project, part);
    log.breakLine(log.partialTime);
  }
  changed();
}

export function clearSerial(project: string, part: string): void {
  serialLog(project, part).clear();
  changed();
}

/** The port of a board while its circuit runs, or null. */
export function serialPort(project: string, part: string): SerialPort | null {
  return ports.project === project ? (ports.byPart.get(part) ?? null) : null;
}

/** Called with every snapshot from the worker (and the project being played). */
export function receiveSerial(snapshot: HostSnapshot, circuitProject: string | null): void {
  const circuit = snapshot.circuit;
  // Stopped: the chips are back at reset and nothing runs, so no port is open.
  if (
    snapshot.model !== CIRCUIT_MODEL ||
    !circuit ||
    !circuitProject ||
    snapshot.state === "stopped"
  ) {
    if (ports.project !== null) {
      ports = { project: null, byPart: new Map() };
      changed();
    }
    return;
  }
  const byPart = new Map(circuit.serialPorts.map((port) => [port.part, port]));
  const portsChanged =
    ports.project !== circuitProject ||
    byPart.size !== ports.byPart.size ||
    [...byPart].some(([part, port]) => {
      const was = ports.byPart.get(part);
      return was?.baud !== port.baud || was?.receiving !== port.receiving;
    });
  if (portsChanged) ports = { project: circuitProject, byPart };
  for (const chunk of circuit.serial) {
    const log = serialLog(circuitProject, chunk.part);
    const baud = byPart.get(chunk.part)?.baud ?? null;
    log.append(chunk.bytes, chunk.times, monitorSettings(circuitProject, chunk.part).baud, baud);
    log.noteLost(chunk.dropped, chunk.times.at(-1) ?? circuit.time);
  }
  if (portsChanged || circuit.serial.length > 0) changed();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Re-renders when any serial log, port or monitor setting changes (read the parts you need). */
export function useSerialVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}

/** For tests. */
export function resetSerialStore(): void {
  logs = new Map();
  settings = new Map();
  ports = { project: null, byPart: new Map() };
  changed();
}
