import {
  buildProject as buildCore,
  writeArchive,
  type PlacedPartSpec,
  type Project,
  type PlacedWireSpec,
} from "@robosim/core";

/**
 * Builds a project file for a test without clicking: parts at fixed points (mils) and wires drawn
 * from pin to pin (the same builder as the example gallery, ADR 026 §1). Used where drawing by hand
 * would only test pixel positions, not the feature.
 */
export function buildProject(
  name: string,
  parts: readonly PlacedPartSpec[],
  wires: readonly PlacedWireSpec[],
  breadboard?: Project["breadboard"],
): Project {
  return buildCore(name, parts, wires, {
    now: new Date("2026-12-08T00:00:00Z"),
    ...(breadboard ? { breadboard } : {}),
  });
}

/** The project as a .rsim file for `setInputFiles`. */
export function rsimFile(project: Project) {
  return {
    name: `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.rsim`,
    mimeType: "application/zip",
    buffer: Buffer.from(writeArchive(project)),
  };
}

const V = "source.dc-voltage";

/** Day 22: an NPN switch lighting an LED. V1 5 V; RB 10 kΩ to the base; LED + 330 Ω to the collector. */
export function transistorSwitch(): Project {
  return buildProject(
    "Transistor switch",
    [
      { id: "v1", type: V, name: "V1", x: -1200, y: 200, props: { voltage: 5 } },
      { id: "rb", type: "resistor", name: "RB", x: -500, y: 400, props: { resistance: 10_000 } },
      { id: "d1", type: "led", name: "LED1", x: -300, y: -300 },
      { id: "r1", type: "resistor", name: "R1", x: 300, y: -300, props: { resistance: 330 } },
      { id: "q1", type: "transistor.2n3904", name: "Q1", x: 0, y: 400 },
      { id: "g1", type: "ground", name: "GND1", x: -1200, y: 800 },
      { id: "g2", type: "ground", name: "GND2", x: 100, y: 800 },
    ],
    [
      ["V1.+", "LED1.a", "vh"],
      ["LED1.k", "R1.1"],
      [
        "R1.2",
        "Q1.c",
        [
          [600, -300],
          [600, 200],
        ],
      ],
      ["RB.1", [-700, -300], "vh"],
      ["RB.2", "Q1.b"],
      ["V1.-", "GND1.1"],
      ["Q1.e", "GND2.1"],
    ],
  );
}

/** Day 22: LM358-type non-inverting amplifier, gain 1 + RF/RG = 11; V2 0.5 V in, V1 12 V supply. */
export function opampAmplifier(): Project {
  return buildProject(
    "Op-amp amplifier",
    [
      { id: "v2", type: V, name: "V2", x: -1200, y: 600, props: { voltage: 0.5 } },
      { id: "u1", type: "opamp.lm358", name: "U1", x: 0, y: 0 },
      { id: "rf", type: "resistor", name: "RF", x: 0, y: -500, props: { resistance: 100_000 } },
      {
        id: "rg",
        type: "resistor",
        name: "RG",
        x: -700,
        y: 500,
        rotation: 90,
        props: { resistance: 10_000 },
      },
      { id: "v1", type: V, name: "V1", x: 700, y: -100, props: { voltage: 12 } },
      { id: "g1", type: "ground", name: "GND1", x: -1200, y: 900 },
      { id: "g2", type: "ground", name: "GND2", x: -700, y: 900 },
      { id: "g3", type: "ground", name: "GND3", x: 0, y: 500 },
      { id: "g4", type: "ground", name: "GND4", x: 700, y: 300 },
    ],
    [
      ["V2.+", "U1.+", "vh"],
      [
        "U1.-",
        "RF.1",
        [
          [-700, -100],
          [-700, -500],
        ],
      ],
      [
        "RF.2",
        "U1.out",
        [
          [400, -500],
          [400, 0],
        ],
      ],
      ["RG.1", [-700, -100], "vh"],
      ["RG.2", "GND2.1"],
      ["V2.-", "GND1.1"],
      ["U1.v-", "GND3.1"],
      [
        "U1.v+",
        "V1.+",
        [
          [0, -300],
          [700, -300],
        ],
      ],
      ["V1.-", "GND4.1"],
    ],
  );
}

/** Day 23: a DC motor straight across a 6 V supply (the default 130-size hobby motor). */
export function motorDrive(): Project {
  return buildProject(
    "Motor drive",
    [
      { id: "v1", type: V, name: "V1", x: -600, y: 0, props: { voltage: 6 } },
      { id: "m1", type: "motor.dc", name: "M1", x: 200, y: 0 },
      { id: "g1", type: "ground", name: "GND1", x: -600, y: 600 },
    ],
    [
      ["V1.+", "M1.+"],
      ["V1.-", "M1.-"],
      ["V1.-", "GND1.1"],
    ],
  );
}

/** Day 23: an active buzzer across a 5 V supply. */
export function buzzerBeep(): Project {
  return buildProject(
    "Buzzer",
    [
      { id: "v1", type: V, name: "V1", x: -600, y: 0, props: { voltage: 5 } },
      { id: "bz1", type: "buzzer.active", name: "BZ1", x: 0, y: -300 },
      { id: "g1", type: "ground", name: "GND1", x: -600, y: 600 },
    ],
    [
      ["V1.+", "BZ1.+", "hv"],
      ["V1.-", "BZ1.-", "hv"],
      ["V1.-", "GND1.1"],
    ],
  );
}

/**
 * Day 23: SW1 switches relay K1's coil from 5 V (D1 the flyback diode); COM is fed from 12 V, NO
 * lights the green LED, NC the red one.
 */
export function relaySwitch(): Project {
  return buildProject(
    "Relay switch",
    [
      { id: "v1", type: V, name: "V1", x: -1400, y: 0, props: { voltage: 5 } },
      { id: "sw1", type: "switch.spst", name: "SW1", x: -1000, y: -200, props: { closed: false } },
      { id: "d1", type: "diode.1n4007", name: "D1", x: -700, y: 0 },
      { id: "k1", type: "relay.spdt", name: "K1", x: -200, y: 0 },
      { id: "v2", type: V, name: "V2", x: 400, y: 400, props: { voltage: 12 } },
      { id: "r1", type: "resistor", name: "R1", x: 300, y: -700, props: { resistance: 1000 } },
      { id: "led1", type: "led", name: "LED1", x: 800, y: -700, props: { color: "green" } },
      { id: "r2", type: "resistor", name: "R2", x: -300, y: -700, props: { resistance: 1000 } },
      {
        id: "led2",
        type: "led",
        name: "LED2",
        x: -800,
        y: -700,
        rotation: 180,
        props: { color: "red" },
      },
      { id: "g1", type: "ground", name: "GND1", x: -1400, y: 600 },
      { id: "g2", type: "ground", name: "GND2", x: 400, y: 900 },
      { id: "g3", type: "ground", name: "GND3", x: 1200, y: -300 },
      { id: "g4", type: "ground", name: "GND4", x: -1200, y: -300 },
      { id: "g5", type: "ground", name: "GND5", x: -400, y: 500 },
    ],
    [
      ["V1.+", "SW1.1"],
      ["SW1.2", "K1.a1"],
      ["D1.k", "K1.a1", "hv"],
      ["D1.a", "K1.a2", "vh"],
      ["V1.-", "GND1.1"],
      ["K1.a2", "GND5.1"],
      ["K1.com", "V2.+"],
      ["V2.-", "GND2.1"],
      ["K1.no", "R1.1"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND3.1", "hv"],
      ["K1.nc", "R2.2"],
      ["R2.1", "LED2.a"],
      ["LED2.k", "GND4.1", "hv"],
    ],
  );
}

/** Day 23: a common-cathode 7-segment display showing "7" (a, b, c through 220 Ω from 5 V). */
export function sevenSegmentDigit(): Project {
  return buildProject(
    "Digit 7",
    [
      { id: "v1", type: V, name: "V1", x: -1200, y: -300, props: { voltage: 5 } },
      { id: "ds1", type: "display.7seg", name: "DS1", x: 0, y: 0 },
      {
        id: "ra",
        type: "resistor",
        name: "RA",
        x: 100,
        y: -900,
        rotation: 90,
        props: { resistance: 220 },
      },
      {
        id: "rb",
        type: "resistor",
        name: "RB",
        x: 200,
        y: -900,
        rotation: 90,
        props: { resistance: 220 },
      },
      {
        id: "rc",
        type: "resistor",
        name: "RC",
        x: 100,
        y: 800,
        rotation: 90,
        props: { resistance: 220 },
      },
      { id: "g1", type: "ground", name: "GND1", x: -1200, y: 300 },
      { id: "g2", type: "ground", name: "GND2", x: 0, y: 700 },
    ],
    [
      ["V1.+", "RA.1", "vh"],
      ["RA.1", "RB.1"],
      ["RA.2", "DS1.a"],
      ["RB.2", "DS1.b"],
      ["RC.1", "DS1.c"],
      [
        "RC.2",
        "V1.+",
        [
          [100, 1100],
          [-1400, 1100],
          [-1400, -500],
        ],
      ],
      ["DS1.com", "GND2.1"],
      ["V1.-", "GND1.1"],
    ],
  );
}

/** Day 23: a common-cathode RGB LED with red and blue on (220 Ω each from 5 V): magenta. */
export function rgbMagenta(): Project {
  return buildProject(
    "RGB LED",
    [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 5 } },
      { id: "led1", type: "led.rgb", name: "LED1", x: 400, y: 0 },
      { id: "rr", type: "resistor", name: "RR", x: -200, y: -200, props: { resistance: 220 } },
      { id: "rb", type: "resistor", name: "RB", x: -200, y: 200, props: { resistance: 220 } },
      { id: "g1", type: "ground", name: "GND1", x: -800, y: 500 },
      { id: "g2", type: "ground", name: "GND2", x: 700, y: 300 },
    ],
    [
      ["V1.+", "RR.1"],
      ["RR.1", "RB.1", "vh"],
      ["RR.2", "LED1.r"],
      ["RB.2", "LED1.b"],
      ["LED1.com", "GND2.1", "vh"],
      ["V1.-", "GND1.1"],
    ],
  );
}

/** Day 24: a 3.3 V rail — 9 V battery → 7805 (5 V) → AMS1117-3.3 → 66 Ω load (50 mA). */
export function powerRail(): Project {
  return buildProject(
    "3.3 V rail",
    [
      { id: "bt1", type: "source.battery", name: "BT1", x: -1000, y: 0 },
      { id: "u1", type: "regulator.7805", name: "U1", x: -400, y: -200 },
      { id: "u2", type: "regulator.ams1117-3v3", name: "U2", x: 500, y: -200 },
      {
        id: "r1",
        type: "resistor",
        name: "R1",
        x: 1100,
        y: 0,
        rotation: 90,
        props: { resistance: 66 },
      },
      { id: "g1", type: "ground", name: "GND1", x: -400, y: 400 },
    ],
    [
      ["BT1.+", "U1.in"],
      ["U1.out", "U2.in"],
      ["U2.out", "R1.1"],
      ["BT1.-", "GND1.1", "vh"],
      ["U1.gnd", "GND1.1"],
      ["U2.gnd", [500, 400]],
      ["R1.2", [1100, 400]],
      ["GND1.1", [1100, 400]],
    ],
  );
}

/**
 * The 3.3 V rail with a 1 A fuse after the battery and a switch that shorts the 5 V rail through
 * 1 Ω (Day 24): closing it in Run blows the fuse.
 */
export function fusedRail(): Project {
  return buildProject(
    "Fused rail",
    [
      { id: "bt1", type: "source.battery", name: "BT1", x: -1400, y: 0 },
      { id: "f1", type: "fuse", name: "F1", x: -950, y: -200 },
      { id: "u1", type: "regulator.7805", name: "U1", x: -400, y: -200 },
      { id: "sw1", type: "switch.spst", name: "SW1", x: 50, y: 0, rotation: 90 },
      {
        id: "r2",
        type: "resistor",
        name: "R2",
        x: 50,
        y: 500,
        rotation: 90,
        props: { resistance: 1, powerRating: 25 },
      },
      { id: "u2", type: "regulator.ams1117-3v3", name: "U2", x: 500, y: -200 },
      {
        id: "r1",
        type: "resistor",
        name: "R1",
        x: 1100,
        y: 0,
        rotation: 90,
        props: { resistance: 66 },
      },
      { id: "g1", type: "ground", name: "GND1", x: -400, y: 800 },
    ],
    [
      ["BT1.+", "F1.1"],
      ["F1.2", "U1.in"],
      ["U1.out", "SW1.1"],
      ["SW1.1", "U2.in"],
      ["SW1.2", "R2.1"],
      ["U2.out", "R1.1"],
      ["BT1.-", "GND1.1", "vh"],
      ["U1.gnd", "GND1.1"],
      ["U2.gnd", [500, 800]],
      ["R2.2", [50, 800]],
      ["R1.2", [1100, 800]],
      ["GND1.1", [1100, 800]],
    ],
  );
}

/**
 * An LED circuit built only on the breadboard (Day 25): a 9 V battery on the top rails, 330 Ω from
 * the + rail down to c3, a red LED from d3 to d4, and a black jumper from a4 to the − rail with a
 * ground there. The schematic has the parts but no wires.
 */
export function breadboardLed(): Project {
  return buildProject(
    "Breadboard LED",
    [
      {
        id: "bt1",
        type: "source.battery",
        name: "BT1",
        x: -1000,
        y: 0,
        board: { x: 300, y: 200, rotation: 270 },
      },
      {
        id: "r1",
        type: "resistor",
        name: "R1",
        x: 0,
        y: -400,
        props: { resistance: 330 },
        board: { x: 400, y: 200, rotation: 90 },
      },
      {
        id: "led1",
        type: "led",
        name: "LED1",
        x: 1000,
        y: 0,
        board: { x: 400, y: 700, rotation: 0 },
      },
      {
        id: "g1",
        type: "ground",
        name: "GND1",
        x: 0,
        y: 800,
        board: { x: 600, y: 100, rotation: 0 },
      },
    ],
    [],
    {
      boards: [{ id: "bb1", size: "half", x: 0, y: 0 }],
      jumpers: [{ id: "j1", a: [500, 400], b: [500, 100], color: "black" }],
    },
  );
}

/**
 * View sync (ADR 022): the breadboard LED circuit, now also wired in the schematic (battery → R1 →
 * LED → ground), but on the board the black jumper from the LED's cathode column to the − rail is
 * missing: one connection to build.
 */
export function breadboardLedWired(): Project {
  const led = breadboardLed();
  return buildProject(
    "Breadboard LED wired",
    led.parts.map((p) => ({
      id: p.id,
      type: p.type,
      name: p.name,
      x: p.x,
      y: p.y,
      props: p.props,
      ...(p.board ? { board: p.board } : {}),
    })),
    [
      ["BT1.+", "R1.1", "vh"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND1.1", "vh"],
      ["BT1.-", "GND1.1", "vh"],
    ],
    { boards: [{ id: "bb1", size: "half", x: 0, y: 0 }], jumpers: [] },
  );
}

/** Day 28: an RC low-pass for the Bode plot. V1 drives R1 1 kΩ into C1 100 nF: corner 1.59 kHz. */
export function rcFilter(): Project {
  return buildProject(
    "RC filter",
    [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 1 } },
      { id: "r1", type: "resistor", name: "R1", x: -300, y: -400, props: { resistance: 1000 } },
      {
        id: "c1",
        type: "capacitor",
        name: "C1",
        x: 300,
        y: 0,
        rotation: 90,
        props: { capacitance: 100e-9 },
      },
      { id: "g1", type: "ground", name: "GND1", x: -800, y: 500 },
      { id: "g2", type: "ground", name: "GND2", x: 300, y: 500 },
    ],
    [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "C1.1"],
      ["V1.-", "GND1.1"],
      ["C1.2", "GND2.1"],
    ],
  );
}

/** Day 28: a 5.1 V Zener regulator for the DC sweep. V1 12 V, R1 470 Ω, DZ1 5.1 V, RL 1 kΩ load. */
export function zenerRegulator(): Project {
  return buildProject(
    "Zener regulator",
    [
      { id: "v1", type: V, name: "V1", x: -800, y: 0, props: { voltage: 12 } },
      { id: "r1", type: "resistor", name: "R1", x: -300, y: -400, props: { resistance: 470 } },
      {
        id: "dz1",
        type: "diode.zener",
        name: "DZ1",
        x: 300,
        y: 0,
        rotation: 270,
        props: { zenerVoltage: 5.1 },
      },
      {
        id: "rl",
        type: "resistor",
        name: "RL",
        x: 800,
        y: 0,
        rotation: 90,
        props: { resistance: 1000 },
      },
      { id: "g1", type: "ground", name: "GND1", x: -800, y: 500 },
      { id: "g2", type: "ground", name: "GND2", x: 300, y: 500 },
      { id: "g3", type: "ground", name: "GND3", x: 800, y: 500 },
    ],
    [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "DZ1.k"],
      ["RL.1", [300, -400], "vh"],
      ["V1.-", "GND1.1"],
      ["DZ1.a", "GND2.1"],
      ["RL.2", "GND3.1"],
    ],
  );
}

/**
 * Day 29: an LED indicator and a 10 k / 10 k divider on one 9 V supply — two equal resistors, so the
 * BOM groups them (R2, R3) while R1 and the LED get their own lines.
 */
export function ledIndicator(): Project {
  return buildProject(
    "LED indicator (Day 29)",
    [
      { id: "v1", type: V, name: "V1", x: -1200, y: 200, props: { voltage: 9 } },
      { id: "r1", type: "resistor", name: "R1", x: -400, y: -300, props: { resistance: 470 } },
      { id: "led1", type: "led", name: "LED1", x: 100, y: -300, props: { color: "red" } },
      {
        id: "r2",
        type: "resistor",
        name: "R2",
        x: -1800,
        y: 100,
        rotation: 90,
        props: { resistance: 10_000 },
      },
      {
        id: "r3",
        type: "resistor",
        name: "R3",
        x: -1800,
        y: 700,
        rotation: 90,
        props: { resistance: 10_000 },
      },
      { id: "g1", type: "ground", name: "GND1", x: -1200, y: 1100 },
      { id: "g2", type: "ground", name: "GND2", x: 500, y: 200 },
      { id: "g3", type: "ground", name: "GND3", x: -1800, y: 1100 },
    ],
    [
      ["V1.+", "R1.1", "vh"],
      ["R1.2", "LED1.a"],
      ["LED1.k", "GND2.1"],
      ["R2.1", [-1200, -300], "vh"],
      ["R2.2", "R3.1"],
      ["R3.2", "GND3.1"],
      ["V1.-", "GND1.1"],
    ],
  );
}

/** Day 31 editing frame budget (ADR 027 §3): twenty LED branches (330 Ω + red LED) on one 5 V supply, 62 parts and 61 wires. */
export function sixtyPartCircuit() {
  const parts: PlacedPartSpec[] = [
    { id: "v1", type: "source.dc-voltage", name: "V1", x: -1600, y: 0, props: { voltage: 5 } },
    { id: "g0", type: "ground", name: "GND0", x: -1600, y: 600 },
  ];
  const wires: PlacedWireSpec[] = [["V1.-", "GND0.1"]];
  for (let i = 0; i < 20; i++) {
    const n = i + 1;
    const y = -2000 + i * 400;
    parts.push(
      { id: `r${n}`, type: "resistor", name: `R${n}`, x: -500, y, props: { resistance: 330 } },
      { id: `d${n}`, type: "led", name: `LED${n}`, x: 300, y },
      { id: `g${n}`, type: "ground", name: `GND${n}`, x: 900, y: y + 300 },
    );
    // The supply goes up to R1, then down a rail at x = −1000 from pin to pin.
    wires.push(
      i === 0
        ? ["V1.+", `R${n}.1`, "vh"]
        : [
            `R${i}.1`,
            `R${n}.1`,
            [
              [-1000, y - 400],
              [-1000, y],
            ],
          ],
      [`R${n}.2`, `LED${n}.a`],
      [`LED${n}.k`, `GND${n}.1`],
    );
  }
  return buildProject("Sixty parts", parts, wires);
}

/** Day 34: A1 (Arduino Uno) D13 → R1 220 Ω → LED1 → A1 GND, as on a breadboard. */
export function arduinoBlink(program: "blink" | "file" = "blink"): Project {
  return buildProject(
    "Blink",
    [
      { id: "a1", type: "board.arduino-uno", name: "A1", x: 0, y: 0, props: { program } },
      {
        id: "r1",
        type: "resistor",
        name: "R1",
        x: 1300,
        y: 600,
        props: { resistance: 220 },
      },
      { id: "d1", type: "led", name: "LED1", x: 2100, y: 900, rotation: 90 },
    ],
    [
      ["A1.D13", "R1.1"],
      ["R1.2", "LED1.a"],
      [
        "LED1.k",
        "A1.GND",
        [
          [2100, 1300],
          [-900, 1300],
          [-900, 700],
        ],
      ],
    ],
  );
}

/**
 * Day 46: a Pico with an LED on GP15 (220 Ω) and, for the button program, a push button from GP14 to
 * GND.
 */
export function picoCircuit(program: "py-blink" | "py-button" | "none", name = "Pico"): Project {
  return buildProject(
    name,
    [
      { id: "a1", type: "board.raspberry-pi-pico", name: "A1", x: 0, y: 0, props: { program } },
      { id: "r1", type: "resistor", name: "R1", x: 1300, y: 500, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2000, y: 800, rotation: 90 },
      ...(program === "py-button"
        ? [{ id: "sw1", type: "switch.push-button", name: "SW1", x: 1300, y: 900 }]
        : []),
    ],
    [
      ["A1.GP15", "R1.1"],
      ["R1.2", "LED1.a"],
      [
        "LED1.k",
        "A1.GND",
        [
          [2000, 1200],
          [0, 1200],
        ],
      ],
      ...(program === "py-button"
        ? ([
            [
              "A1.GP14",
              "SW1.1",
              [
                [1000, 600],
                [1000, 900],
              ],
            ],
            ["SW1.2", [1500, 1200]],
          ] as const)
        : []),
    ],
  );
}

/**
 * Day 53: an ESP32 with an LED on GPIO 4 (220 Ω) and a push button from GPIO 13 to GND: the circuit of
 * both built-in programs.
 */
export function esp32Circuit(
  program: "esp-blink" | "esp-button" | "esp-fade" | "sketch",
  name = "ESP32",
): Project {
  return buildProject(
    name,
    [
      { id: "a1", type: "board.esp32-devkit", name: "A1", x: 0, y: 0, props: { program } },
      { id: "r1", type: "resistor", name: "R1", x: 1400, y: 300, props: { resistance: 220 } },
      { id: "led1", type: "led", name: "LED1", x: 2000, y: 700, rotation: 90 },
      { id: "sw1", type: "switch.push-button", name: "SW1", x: -1400, y: 600 },
    ],
    [
      ["A1.IO4", "R1.1"],
      ["R1.2", "LED1.a", [[2000, 300]]],
      [
        "LED1.k",
        "A1.GND",
        [
          [2000, 1100],
          [0, 1100],
        ],
      ],
      ["A1.IO13", "SW1.2"],
      [
        "SW1.1",
        [0, 1100],
        [
          [-1700, 600],
          [-1700, 1100],
        ],
      ],
    ],
  );
}
