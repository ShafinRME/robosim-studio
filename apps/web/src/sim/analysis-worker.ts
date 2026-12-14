/// <reference lib="webworker" />
/**
 * Analysis Web Worker (ADR 011 §4, ADR 024 §5): solves the DC operating point, DC sweeps and AC
 * analyses off the main thread. The input comes from another thread, so it is untrusted: the core
 * solvers check it with the circuit schema (via `buildNetlist`) and their options themselves, and
 * answer bad input with an issue, never with a crash.
 */
import {
  componentFor,
  solveCircuitAc,
  solveCircuitDc,
  solveCircuitDcSweep,
  type AcOptions,
  type AcResult,
  type CircuitInput,
  type DcResult,
  type DcSweepOptions,
  type DcSweepResult,
} from "@robosim/core";
import { expose } from "comlink";

export type AnalysisHost = {
  /** Solves one request; `seq` comes back so the caller can drop answers that are out of date. */
  solveDc(seq: number, input: CircuitInput): { seq: number; result: DcResult };
  solveSweep(
    seq: number,
    input: CircuitInput,
    options: DcSweepOptions,
  ): { seq: number; result: DcSweepResult };
  solveAc(seq: number, input: CircuitInput, options: AcOptions): { seq: number; result: AcResult };
};

const host: AnalysisHost = {
  solveDc(seq, input) {
    return { seq, result: solveCircuitDc(input, componentFor) };
  },
  solveSweep(seq, input, options) {
    return { seq, result: solveCircuitDcSweep(input, componentFor, options) };
  },
  solveAc(seq, input, options) {
    return { seq, result: solveCircuitAc(input, componentFor, options) };
  },
};

expose(host);
