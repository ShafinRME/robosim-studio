/**
 * Prints the reference circuits as SPICE decks for `scripts/spice-reference.mjs` (ADR 024 §2), as
 * one line "SPICE_DECKS_JSON:{…}". Runs only when SPICE_DECKS=1; in a normal `pnpm test` it is
 * skipped. (Core is framework-free: no file system here.)
 */
import { describe, it } from "vitest";
import { exportSpice } from "./export";
import { REFERENCE_CIRCUITS } from "./reference-circuits";

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;

describe.skipIf(env?.SPICE_DECKS !== "1")("SPICE reference decks", () => {
  it("prints one deck and a node map per reference circuit", () => {
    const decks = REFERENCE_CIRCUITS.map((ref) => {
      // Batch run: solve the operating point and print every node voltage by name.
      const nodes = exportSpice(ref.input, { title: ref.title }).nodes.filter((n) => n !== "0");
      const deck = exportSpice(ref.input, {
        title: ref.title,
        analyses: [
          // Tight convergence: with ngspice's defaults (RELTOL 1e-3) the reference itself is only
          // good to about 0.1 %.
          ".options RELTOL=1e-6 VNTOL=1e-9 ABSTOL=1e-15",
          ".control",
          "op",
          ...nodes.map((n) => `print v(${n})`),
          "quit",
          ".endc",
        ],
      });
      return { id: ref.id, text: deck.text, netOf: Object.fromEntries(deck.netOf) };
    });
    (globalThis as { console?: { log(text: string): void } }).console?.log(
      `SPICE_DECKS_JSON:${JSON.stringify(decks)}`,
    );
  });
});
