/**
 * Datasheet links (ADR 023 §3): only real, numbered devices; HTTPS from an allow-list of
 * manufacturers; from our code only (a project file can never supply a link). Each link was checked
 * by hand to serve the PDF on Day 27.
 */
export interface Datasheet {
  readonly url: string;
  /** Who publishes it, shown next to the link. */
  readonly maker: string;
}

/** Manufacturer hosts a datasheet link may point to (a host or any subdomain of it). */
export const DATASHEET_HOSTS: readonly string[] = [
  "onsemi.com",
  "ti.com",
  "vishay.com",
  "diodes.com",
];

const DATASHEETS: Readonly<Record<string, Datasheet>> = {
  "diode.1n4007": { url: "https://www.onsemi.com/pdf/datasheet/1n4001-d.pdf", maker: "onsemi" },
  "diode.1n4148": { url: "https://www.vishay.com/docs/81857/1n4148.pdf", maker: "Vishay" },
  "diode.zener": { url: "https://www.vishay.com/docs/85816/1n4728a.pdf", maker: "Vishay (1N47xx)" },
  "transistor.2n3904": {
    url: "https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf",
    maker: "onsemi",
  },
  "transistor.2n3906": {
    url: "https://www.onsemi.com/pdf/datasheet/2n3906-d.pdf",
    maker: "onsemi",
  },
  "mosfet.2n7000": {
    url: "https://www.onsemi.com/download/data-sheet/pdf/2n7000-d.pdf",
    maker: "onsemi",
  },
  "mosfet.bs250": {
    url: "https://www.diodes.com/assets/Datasheets/BS250P.pdf",
    maker: "Diodes Inc.",
  },
  "opamp.lm358": { url: "https://www.ti.com/lit/ds/symlink/lm358.pdf", maker: "Texas Instruments" },
  "regulator.7805": {
    url: "https://www.ti.com/lit/ds/symlink/lm7800.pdf",
    maker: "Texas Instruments",
  },
};

// https://host/path with a plain host (letters, digits, dots, hyphens): no credentials, no port.
// Bounded and linear: no nested quantifiers (no ReDoS).
const SAFE_URL = /^https:\/\/([a-z0-9.-]{1,253})(\/[A-Za-z0-9._~%\/-]{0,500})?$/;

/** True for an HTTPS link to an allowed manufacturer host (no credentials, no port, no query). */
export function isSafeDatasheetUrl(url: string): boolean {
  const match = SAFE_URL.exec(url);
  const host = match?.[1];
  if (!host || host.startsWith(".") || host.endsWith(".") || host.includes("..")) return false;
  return DATASHEET_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

/** The datasheet of a part type, if it is a real device with a safe link. */
export function datasheetFor(type: string): Datasheet | undefined {
  const sheet = DATASHEETS[type];
  return sheet && isSafeDatasheetUrl(sheet.url) ? sheet : undefined;
}

/** Every part type with a datasheet (for tests and the manual). */
export const DATASHEET_TYPES: readonly string[] = Object.keys(DATASHEETS);
