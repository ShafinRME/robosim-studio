/**
 * Reference circuits for the SPICE cross-check (ADR 024 §2): every part with an exact SPICE
 * equivalent, in circuits whose answers matter (dividers, LED drivers, regulators, switches, an
 * amplifier). ngspice solves the exported decks (`scripts/spice-reference.mjs`); our engine must
 * give the same node voltages.
 */
import type { CircuitInput } from "../circuit/netlist";
import { circuit } from "../circuit/testing";
import { EXAMPLES, exampleProject } from "../examples/examples";
import { connectivityOf } from "../schematic/connectivity";
import { exportSpice } from "./export";

export interface ReferenceCircuit {
  readonly id: string;
  readonly title: string;
  readonly input: CircuitInput;
}

export const REFERENCE_CIRCUITS: readonly ReferenceCircuit[] = [
  {
    id: "divider",
    title: "Voltage divider 10 V, 1 k / 2.2 k",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 10 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["R2", "resistor", { resistance: 2200 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "R2.1"],
        ["V1.-", "R2.2", "0"],
      ],
    ),
  },
  {
    id: "battery-led",
    title: "9 V battery, 330 ohm, red LED",
    input: circuit(
      [
        ["BT1", "source.battery"],
        ["R1", "resistor", { resistance: 330 }],
        ["LED1", "led", { color: "red" }],
      ],
      [
        ["BT1.+", "R1.1"],
        ["R1.2", "LED1.a"],
        ["LED1.k", "BT1.-", "0"],
      ],
    ),
  },
  {
    id: "blue-led-current-source",
    title: "Blue LED fed by a 15 mA current source",
    input: circuit(
      [
        ["I1", "source.dc-current", { current: 0.015 }],
        ["LED1", "led", { color: "blue" }],
      ],
      [
        ["I1.out", "LED1.a"],
        ["I1.in", "LED1.k", "0"],
      ],
    ),
  },
  {
    id: "rectifier-diodes",
    title: "1N4007 and 1N4148 in series, 5 V through 1 k",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["D1", "diode.1n4007"],
        ["D2", "diode.1n4148"],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "D1.a"],
        ["D1.k", "D2.a"],
        ["D2.k", "V1.-", "0"],
      ],
    ),
  },
  {
    id: "zener-regulator",
    title: "5.1 V Zener regulator: 12 V, 470 ohm, 1 k load",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 12 }],
        ["R1", "resistor", { resistance: 470 }],
        ["DZ1", "diode.zener", { zenerVoltage: 5.1 }],
        ["RL", "resistor", { resistance: 1000 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "DZ1.k", "RL.1"],
        ["V1.-", "DZ1.a", "RL.2", "0"],
      ],
    ),
  },
  {
    id: "npn-switch",
    title: "2N3904 switch: 5 V, 10 k base, 1 k collector",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["RB", "resistor", { resistance: 10_000 }],
        ["RC", "resistor", { resistance: 1000 }],
        ["Q1", "transistor.2n3904"],
      ],
      [
        ["V1.+", "RB.1", "RC.1"],
        ["RB.2", "Q1.b"],
        ["RC.2", "Q1.c"],
        ["V1.-", "Q1.e", "0"],
      ],
    ),
  },
  {
    id: "npn-active",
    title: "2N3904 in its active region: 12 V, 470 k base, 2.2 k collector",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 12 }],
        ["RB", "resistor", { resistance: 470_000 }],
        ["RC", "resistor", { resistance: 2200 }],
        ["Q1", "transistor.2n3904"],
      ],
      [
        ["V1.+", "RB.1", "RC.1"],
        ["RB.2", "Q1.b"],
        ["RC.2", "Q1.c"],
        ["V1.-", "Q1.e", "0"],
      ],
    ),
  },
  {
    id: "pnp-high-side",
    title: "2N3906 high-side switch driving 1 k",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 9 }],
        ["RB", "resistor", { resistance: 47_000 }],
        ["RL", "resistor", { resistance: 1000 }],
        ["Q1", "transistor.2n3906"],
      ],
      [
        ["V1.+", "Q1.e"],
        ["Q1.b", "RB.1"],
        ["Q1.c", "RL.1"],
        ["V1.-", "RB.2", "RL.2", "0"],
      ],
    ),
  },
  {
    id: "nmos-low-side",
    title: "2N7000 low-side switch: 12 V, 100 ohm, gate 5 V",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 12 }],
        ["V2", "source.dc-voltage", { voltage: 5 }],
        ["RL", "resistor", { resistance: 100 }],
        ["Q1", "mosfet.2n7000"],
      ],
      [
        ["V1.+", "RL.1"],
        ["RL.2", "Q1.d"],
        ["V2.+", "Q1.g"],
        ["V1.-", "V2.-", "Q1.s", "0"],
      ],
    ),
  },
  {
    id: "nmos-saturation",
    title: "2N7000 in saturation: gate 2.6 V, 12 V through 1 k",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 12 }],
        ["V2", "source.dc-voltage", { voltage: 2.6 }],
        ["RL", "resistor", { resistance: 1000 }],
        ["Q1", "mosfet.2n7000"],
      ],
      [
        ["V1.+", "RL.1"],
        ["RL.2", "Q1.d"],
        ["V2.+", "Q1.g"],
        ["V1.-", "V2.-", "Q1.s", "0"],
      ],
    ),
  },
  {
    id: "pmos-high-side",
    title: "BS250 high-side switch: 10 V, gate at 0 V, 470 ohm load",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 10 }],
        ["RL", "resistor", { resistance: 470 }],
        ["Q1", "mosfet.bs250"],
      ],
      [
        ["V1.+", "Q1.s"],
        ["Q1.d", "RL.1"],
        ["V1.-", "Q1.g", "RL.2", "0"],
      ],
    ),
  },
  {
    id: "opamp-noninverting",
    title: "Ideal op-amp, non-inverting gain 11, 0.5 V in",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 0.5 }],
        ["U1", "opamp.ideal"],
        ["RF", "resistor", { resistance: 10_000 }],
        ["RG", "resistor", { resistance: 1000 }],
        ["RL", "resistor", { resistance: 2000 }],
      ],
      [
        ["V1.+", "U1.+"],
        ["U1.-", "RF.2", "RG.1"],
        ["U1.out", "RF.1", "RL.1"],
        ["V1.-", "RG.2", "RL.2", "0"],
      ],
    ),
  },
  {
    id: "sensors-pot",
    title: "Potentiometer at 30 %, LDR at 100 lx, NTC at 40 °C",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 5 }],
        ["RV1", "resistor.potentiometer", { resistance: 10_000, position: 0.3 }],
        ["LDR1", "sensor.ldr", { light: 100 }],
        ["R1", "resistor", { resistance: 10_000 }],
        ["TH1", "sensor.ntc-thermistor", { temperature: 40 }],
        ["R2", "resistor", { resistance: 10_000 }],
      ],
      [
        ["V1.+", "RV1.1", "LDR1.1", "TH1.1"],
        ["LDR1.2", "R1.1"],
        ["TH1.2", "R2.1"],
        ["V1.-", "RV1.2", "R1.2", "R2.2", "0"],
      ],
    ),
  },
  {
    id: "switches-inductor",
    title: "Closed switch, released button, inductor winding at DC",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 6 }],
        ["SW1", "switch.spst", { closed: true }],
        ["L1", "inductor", { inductance: 0.01, seriesResistance: 2 }],
        ["R1", "resistor", { resistance: 100 }],
        ["SW2", "switch.push-button", {}],
        ["R2", "resistor", { resistance: 100 }],
      ],
      [
        ["V1.+", "SW1.1", "SW2.1"],
        ["SW1.2", "L1.1"],
        ["L1.2", "R1.1"],
        ["SW2.2", "R2.1"],
        ["V1.-", "R1.2", "R2.2", "0"],
      ],
    ),
  },
  {
    id: "generator-average",
    title: "Function generator (square, offset 2 V) into 1 k / capacitor at DC",
    input: circuit(
      [
        ["XFG1", "source.function-generator", { waveform: "square", amplitude: 1, offset: 2 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["C1", "capacitor", { capacitance: 1e-6 }],
        ["R2", "resistor", { resistance: 3000 }],
      ],
      [
        ["XFG1.+", "R1.1"],
        ["R1.2", "C1.1", "R2.1"],
        ["XFG1.-", "C1.2", "R2.2", "0"],
      ],
    ),
  },
];

/** Circuits for the AC cross-check (ADR 024 §5): filters, a resonance and a transistor amplifier. */
export const AC_CIRCUITS: readonly ReferenceCircuit[] = [
  {
    id: "rc-lowpass",
    title: "RC low-pass, 1 k / 100 nF (corner 1.59 kHz)",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 0 }],
        ["R1", "resistor", { resistance: 1000 }],
        ["C1", "capacitor", { capacitance: 100e-9 }],
      ],
      [
        ["V1.+", "R1.1"],
        ["R1.2", "C1.1"],
        ["V1.-", "C1.2", "0"],
      ],
    ),
  },
  {
    id: "rlc-bandpass",
    title: "Series RLC band-pass, 10 mH / 1 uF / 100 ohm (resonance 1.59 kHz)",
    input: circuit(
      [
        ["V1", "source.dc-voltage", { voltage: 0 }],
        ["L1", "inductor", { inductance: 0.01, seriesResistance: 1 }],
        ["C1", "capacitor", { capacitance: 1e-6 }],
        ["R1", "resistor", { resistance: 100 }],
      ],
      [
        ["V1.+", "L1.1"],
        ["L1.2", "C1.1"],
        ["C1.2", "R1.1"],
        ["V1.-", "R1.2", "0"],
      ],
    ),
  },
  {
    id: "npn-common-emitter",
    title: "2N3904 common-emitter amplifier, divider bias, bypassed emitter",
    input: circuit(
      [
        ["VCC", "source.dc-voltage", { voltage: 12 }],
        ["VIN", "source.dc-voltage", { voltage: 0 }],
        ["CIN", "capacitor", { capacitance: 10e-6 }],
        ["R1", "resistor", { resistance: 47_000 }],
        ["R2", "resistor", { resistance: 10_000 }],
        ["RC", "resistor", { resistance: 4700 }],
        ["RE", "resistor", { resistance: 1000 }],
        ["CE", "capacitor", { capacitance: 100e-6 }],
        ["COUT", "capacitor", { capacitance: 10e-6 }],
        ["RL", "resistor", { resistance: 10_000 }],
        ["Q1", "transistor.2n3904"],
      ],
      [
        ["VIN.+", "CIN.1"],
        ["CIN.2", "R1.2", "R2.1", "Q1.b"],
        ["VCC.+", "R1.1", "RC.1"],
        ["RC.2", "Q1.c", "COUT.1"],
        ["COUT.2", "RL.1"],
        ["Q1.e", "RE.1", "CE.1"],
        ["VCC.-", "VIN.-", "R2.2", "RE.2", "CE.2", "RL.2", "0"],
      ],
    ),
  },
];

/** A DC sweep checked against ngspice's `.dc` (a source stepped in equal steps). */
export interface ReferenceSweep {
  readonly circuit: string;
  readonly source: string;
  readonly start: number;
  readonly stop: number;
  readonly step: number;
}

export const REFERENCE_SWEEPS: readonly ReferenceSweep[] = [
  { circuit: "divider", source: "V1", start: 0, stop: 10, step: 1 },
  { circuit: "blue-led-current-source", source: "I1", start: 0, stop: 0.02, step: 0.001 },
  { circuit: "zener-regulator", source: "V1", start: 0, stop: 15, step: 0.5 },
  { circuit: "npn-switch", source: "V1", start: 0, stop: 5, step: 0.25 },
  { circuit: "nmos-saturation", source: "V2", start: 0, stop: 5, step: 0.25 },
  { circuit: "pmos-high-side", source: "V1", start: 0, stop: 10, step: 0.5 },
  { circuit: "opamp-noninverting", source: "V1", start: -1, stop: 1, step: 0.1 },
];

/** An AC analysis checked against ngspice's `.ac dec`. */
export interface ReferenceAc {
  readonly circuit: string;
  readonly input: string;
  readonly start: number;
  readonly stop: number;
  readonly pointsPerDecade: number;
}

export const REFERENCE_AC: readonly ReferenceAc[] = [
  { circuit: "rc-lowpass", input: "V1", start: 1, stop: 1e6, pointsPerDecade: 10 },
  { circuit: "rlc-bandpass", input: "V1", start: 10, stop: 1e7, pointsPerDecade: 10 },
  { circuit: "npn-common-emitter", input: "VIN", start: 1, stop: 1e7, pointsPerDecade: 10 },
  { circuit: "opamp-noninverting", input: "V1", start: 1, stop: 1e6, pointsPerDecade: 5 },
  { circuit: "zener-regulator", input: "V1", start: 10, stop: 1e4, pointsPerDecade: 2 },
  { circuit: "nmos-saturation", input: "V2", start: 10, stop: 1e4, pointsPerDecade: 2 },
  { circuit: "switches-inductor", input: "V1", start: 1, stop: 1e6, pointsPerDecade: 5 },
  { circuit: "example-active-low-pass", input: "V1", start: 10, stop: 1e5, pointsPerDecade: 10 },
];

/**
 * The gallery examples (ADR 026) whose every part has an exact SPICE card: their operating points
 * are checked against ngspice too. (Instruments, regulators and the LM358 are behavioural models
 * with no SPICE equivalent; their examples are checked by the textbook values only.)
 */
export const EXAMPLE_REFERENCE_CIRCUITS: readonly ReferenceCircuit[] = EXAMPLES.map((example) => ({
  id: `example-${example.id}`,
  title: `Example: ${example.title}`,
  input: connectivityOf(exampleProject(example)).input,
})).filter((ref) => exportSpice(ref.input, { title: ref.title }).skipped.length === 0);

/** Every circuit by id (the operating-point set, the AC set and the examples). */
export const ALL_REFERENCE_CIRCUITS: readonly ReferenceCircuit[] = [
  ...REFERENCE_CIRCUITS,
  ...AC_CIRCUITS,
  ...EXAMPLE_REFERENCE_CIRCUITS,
];
