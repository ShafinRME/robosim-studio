/**
 * Prints the reference circuits as SPICE decks for `scripts/spice-reference.mjs` (ADR 024 §2), as
 * one line "SPICE_DECKS_JSON:{…}". Runs only when SPICE_DECKS=1; in a normal `pnpm test` it is
 * skipped. (Core is framework-free: no file system here.)
 *
 * Three kinds: the operating point (`op`), a DC sweep (`dc`) and an AC analysis (`ac`). Each deck
 * prints one vector per `print`, so the script reads simple tables.
 */
import { describe, it } from "vitest";
import { exportSpice } from "./export";
import {
  ALL_REFERENCE_CIRCUITS,
  REFERENCE_AC,
  REFERENCE_SWEEPS,
  type ReferenceCircuit,
} from "./reference-circuits";

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;

/** Tight convergence: with ngspice's defaults (RELTOL 1e-3) the reference is only good to ~0.1 %. */
const OPTIONS = ".options RELTOL=1e-6 VNTOL=1e-9 ABSTOL=1e-15";

function byId(id: string): ReferenceCircuit {
  const found = ALL_REFERENCE_CIRCUITS.find((c) => c.id === id);
  if (!found) throw new Error(`no reference circuit ${id}`);
  return found;
}

function partId(ref: ReferenceCircuit, designator: string): string {
  const part = ref.input.parts.find((p) => p.designator === designator);
  if (!part) throw new Error(`${ref.id} has no ${designator}`);
  return part.id;
}

describe.skipIf(env?.SPICE_DECKS !== "1")("SPICE reference decks", () => {
  it("prints one deck and a node map per reference analysis", () => {
    const nodesOf = (ref: ReferenceCircuit) =>
      exportSpice(ref.input, { title: ref.title }).nodes.filter((n) => n !== "0");
    const decks = [
      ...ALL_REFERENCE_CIRCUITS.map((ref) => {
        const deck = exportSpice(ref.input, {
          title: ref.title,
          analyses: [
            OPTIONS,
            ".control",
            "op",
            ...nodesOf(ref).map((n) => `print v(${n})`),
            "quit",
            ".endc",
          ],
        });
        return { id: ref.id, kind: "op", text: deck.text, netOf: Object.fromEntries(deck.netOf) };
      }),
      ...REFERENCE_SWEEPS.map((sweep) => {
        const ref = byId(sweep.circuit);
        const deck = exportSpice(ref.input, {
          title: ref.title,
          analyses: [
            OPTIONS,
            ".control",
            "set numdgt=12",
            `dc ${sweep.source} ${sweep.start} ${sweep.stop} ${sweep.step}`,
            ...nodesOf(ref).map((n) => `print v(${n})`),
            "quit",
            ".endc",
          ],
        });
        return {
          id: `${sweep.circuit}--dc-${sweep.source}`,
          kind: "dc",
          text: deck.text,
          netOf: Object.fromEntries(deck.netOf),
        };
      }),
      ...REFERENCE_AC.map((ac) => {
        const ref = byId(ac.circuit);
        const deck = exportSpice(ref.input, {
          title: ref.title,
          acInput: partId(ref, ac.input),
          analyses: [
            OPTIONS,
            ".control",
            "set numdgt=12",
            `ac dec ${ac.pointsPerDecade} ${ac.start} ${ac.stop}`,
            ...nodesOf(ref).map((n) => `print vr(${n}) vi(${n})`),
            "quit",
            ".endc",
          ],
        });
        return {
          id: `${ac.circuit}--ac-${ac.input}`,
          kind: "ac",
          text: deck.text,
          netOf: Object.fromEntries(deck.netOf),
        };
      }),
    ];
    (globalThis as { console?: { log(text: string): void } }).console?.log(
      `SPICE_DECKS_JSON:${JSON.stringify(decks)}`,
    );
  });
});
