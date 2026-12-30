import { LogicRecording, PinTrace, type PinChunk } from "@robosim/core";
import { beforeEach, describe, expect, it } from "vitest";
import { CIRCUIT_MODEL, type HostSnapshot } from "../../../sim/sim-host";
import { logicRecording, recordingState, receivePins, resetLogicStore } from "./logic-store";
import {
  MAX_SPAN,
  MIN_SPAN,
  changeText,
  cursorText,
  moved,
  pinsInUse,
  pulseText,
  rowText,
  tickStep,
  timeLabel,
  windowOf,
  zoomed,
} from "./logic-view";

describe("the stretch on screen", () => {
  it("follows the present, and starts at 0 while the recording is short", () => {
    expect(windowOf({ span: 2, right: null }, 0.5)).toEqual({ from: 0, to: 2 });
    expect(windowOf({ span: 2, right: null }, 5)).toEqual({ from: 3.08, to: 5.08 });
    expect(windowOf({ span: 2, right: 4 }, 9)).toEqual({ from: 2, to: 4 });
  });

  it("zooms with the time under the pointer staying there; live, at the present", () => {
    const held = { span: 2, right: 4 };
    const closer = zoomed(held, 0.5, 0.25, 9); // 2.5 s is under the pointer
    const { from, to } = windowOf(closer, 9);
    expect(to - from).toBeCloseTo(1, 12);
    expect(from + 0.25 * (to - from)).toBeCloseTo(2.5, 12);
    expect(zoomed({ span: 2, right: null }, 0.5, 0.25, 9)).toEqual({ span: 1, right: null });
    expect(zoomed(held, 1e-9, 0.5, 9).span).toBe(MIN_SPAN);
    expect(zoomed(held, 1e9, 0.5, 9).span).toBe(MAX_SPAN);
  });

  it("moves between the start and the present, and holds", () => {
    expect(moved({ span: 2, right: null }, -1, 9)).toEqual({ span: 2, right: 8.08 });
    expect(moved({ span: 2, right: 8 }, 5, 9)).toEqual({ span: 2, right: 9.08 });
    expect(moved({ span: 2, right: 3 }, -5, 9)).toEqual({ span: 2, right: 2 });
  });
});

describe("words and numbers", () => {
  it("ticks at 1, 2 or 5, far enough apart, with labels that differ", () => {
    expect(tickStep(0.02, 600)).toBeCloseTo(0.005, 12);
    expect(tickStep(1, 1000)).toBeCloseTo(0.1, 12);
    for (const span of [2e-6, 3.3e-4, 0.02, 7, 120]) {
      const step = tickStep(span, 600);
      expect((step / span) * 600).toBeGreaterThanOrEqual(89.9);
      const first = Math.ceil(83.1234 / step);
      const labels = [0, 1, 2, 3].map((k) => timeLabel((first + k) * step, step));
      expect(new Set(labels).size, `${span}: ${labels.join()}`).toBe(4);
    }
    expect(timeLabel(0, 0.1)).toBe("0 s");
    expect(timeLabel(1.695, 0.005)).toBe("1.695 s");
  });

  const pwm = new PinTrace();
  for (let k = 0; k < 20; k++) {
    pwm.toggle(k * 0.002);
    pwm.toggle(k * 0.002 + 0.0005);
  }

  it("says what the pulse under the pointer is", () => {
    expect(pulseText("D9", pwm, 0.0042)).toBe(
      "D9 HIGH for 500 µs · period 2 ms · 500 Hz · 25 % HIGH",
    );
    expect(pulseText("D4", new PinTrace(), 1)).toBe("D4 LOW");
  });

  it("says frequency and duty of what is on screen, else the changes or the level", () => {
    expect(rowText(pwm, 0.001, 0.03)).toEqual({ text: "500 Hz · 25 %", measured: true });
    expect(rowText(pwm, 0.0001, 0.0006).text).toBe("1 change");
    expect(rowText(pwm, 0.0001, 0.0021).text).toBe("2 changes");
    expect(rowText(pwm, 0.0001, 0.0002).text).toBe("HIGH");
  });

  it("where a step to the next change stopped", () => {
    expect(changeText({ pin: "D9", level: true, time: 1.2345678 })).toBe(
      "D9 went HIGH at 1.234568 s",
    );
  });

  it("the time between the cursors, as a frequency too", () => {
    expect(cursorText(null, null, 1)).toBe("");
    expect(cursorText(1, null, 1)).toContain("A at 1 s");
    expect(cursorText(0.004, 0.002, 0.02)).toBe("A–B 2 ms · 500 Hz");
  });
});

const chunk = (until: number, change: Partial<PinChunk> = {}): PinChunk => ({
  part: "a1",
  until,
  start: "0".repeat(20),
  pins: [],
  times: [],
  modes: "i".repeat(20),
  lostFrom: null,
  ...change,
});

const snapshot = (time: number, pins: PinChunk[], state = "running") =>
  ({
    model: CIRCUIT_MODEL,
    state,
    circuit: { time, pins, parts: [{ id: "a1", type: "board.arduino-uno" }] },
  }) as unknown as HostSnapshot;

describe("the recordings of the boards", () => {
  beforeEach(resetLogicStore);

  it("grows with every snapshot, stays after Stop, and starts anew with Run", () => {
    receivePins(snapshot(0.1, [chunk(0.1, { pins: [13], times: [0.05] })]), "p1");
    receivePins(snapshot(0.2, [chunk(0.2, { start: `${"0".repeat(13)}1000000` })]), "p1");
    const first = logicRecording("p1", "a1")!;
    expect(first.until).toBe(0.2);
    expect(first.traces[13]!.changes).toBe(1);
    expect(recordingState("p1")).toBe("running");
    receivePins(snapshot(0.2, [chunk(0.2, { start: `${"0".repeat(13)}1000000` })], "paused"), "p1");
    expect(recordingState("p1")).toBe("paused");
    expect(logicRecording("p1", "a1")).toBe(first);

    receivePins(snapshot(0, [chunk(0)], "stopped"), "p1");
    expect(recordingState("p1")).toBe("stopped");
    expect(logicRecording("p1", "a1")).toBe(first);

    receivePins(snapshot(0.3, [chunk(0.3)]), "p1");
    const second = logicRecording("p1", "a1")!;
    expect(second).not.toBe(first);
    expect(second.traces[13]!.changes).toBe(0);
  });

  it("lists the pins in use: driven, pulled up, or changed", () => {
    expect(pinsInUse(null)).toEqual([]);
    const recording = new LogicRecording(["D0", "D1", "D2", "D3"]);
    recording.append(chunk(1, { start: "0000", modes: "ihpi", pins: [3], times: [0.5] }));
    expect(pinsInUse(recording)).toEqual(["D1", "D2", "D3"]);
    // A Pico after its reset: every pin pulled down, none in use.
    const pico = new LogicRecording(["GP0", "GP1", "GP2", "GP3"]);
    pico.append(chunk(1, { start: "0000", modes: "ddhd", pins: [3], times: [0.5] }));
    expect(pinsInUse(pico)).toEqual(["GP2", "GP3"]);
  });
});
