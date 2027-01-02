import { describe, expect, it } from "vitest";
import { Esp32Chip } from "./esp32-chip";
import { LEDC_CHANNELS, Ledc, timerFrequency } from "./ledc";
import { esp32Sketch } from "./testing";

/** The hardware alone, with a record of every level change. */
function ledc() {
  const edges: [pin: number, level: 0 | 1 | null, us: number][] = [];
  let now = 0;
  const last = new Map<number, 0 | 1 | null>();
  const note = (pin: number) => {
    const level = pwm.level(pin);
    if ((last.get(pin) ?? null) === level) return;
    last.set(pin, level);
    edges.push([pin, level, now]);
  };
  const pwm: Ledc = new Ledc(note, note);
  return {
    pwm,
    edges,
    /** Runs to `us`, edge by edge. */
    to(us: number) {
      while (pwm.next <= us) {
        now = pwm.next;
        pwm.advance(now);
      }
      now = us;
    },
    times: (pin: number, level: 0 | 1) =>
      edges.filter((e) => e[0] === pin && e[1] === level).map((e) => e[2]),
  };
}

describe("LEDC timers", () => {
  it("give what the 80 MHz clock and its divider can", () => {
    expect(timerFrequency(5000, 8)).toBe(5000);
    expect(timerFrequency(5000, 13)).toBeCloseTo(5000, -1);
    expect(timerFrequency(5000, 14)).toBeNull(); // 80 MHz / 2^14 = 4883 Hz
    expect(timerFrequency(40e6, 1)).toBe(40e6);
    expect(timerFrequency(20e6, 3)).toBeNull(); // the example of Espressif's documentation
    expect(timerFrequency(50, 16)).toBeCloseTo(50, 1);
    expect(timerFrequency(50, 8)).toBeCloseTo(50, 1); // with the slow clock
    expect(timerFrequency(1, 8)).toBeNull();
    for (const bits of [0, 21, 1.5]) expect(timerFrequency(100, bits)).toBeNull();
    expect(timerFrequency(0, 8)).toBeNull();
  });
});

describe("LEDC channels", () => {
  it("make exact pulses, and a new duty waits for the next period", () => {
    const { pwm, to, times } = ledc();
    expect(pwm.attach(4, 1000, 8, null, 0)).toBe(true);
    pwm.write(4, 64, 100);
    to(3100);
    pwm.write(4, 192, 3100); // inside the pulse of the period from 3000 on
    to(5500);
    expect(times(4, 1)).toEqual([1000, 2000, 3000, 4000, 5000]);
    expect(times(4, 0)).toEqual([0, 1250, 2250, 3250, 4750]);
    expect(pwm.outputs()).toEqual([
      { pin: 4, tone: false, frequency: 1000, duty: 0.75, value: 192, top: 255 },
    ]);
  });

  it("stand still at 0 and at full, and cost nothing then", () => {
    const { pwm, to } = ledc();
    pwm.attach(4, 5000, 8, null, 0);
    expect(pwm.next).toBe(Infinity);
    pwm.write(4, 256, 0);
    to(1000);
    expect([pwm.level(4), pwm.next]).toEqual([1, Infinity]);
    pwm.write(4, 9999, 1000);
    expect(pwm.read(4)).toBe(256);
    pwm.write(4, 0, 1000);
    to(2000);
    expect([pwm.level(4), pwm.next]).toEqual([0, Infinity]);
    pwm.write(4, 255, 2000); // one step short of full: still a wave
    expect(pwm.next).toBe(2200);
  });

  it("draw a very fast wave slower, with the same duty, and say so", () => {
    const { pwm, to, times } = ledc();
    pwm.attach(4, 40e6, 1, null, 0);
    pwm.write(4, 1, 0);
    to(1005);
    expect(times(4, 1)).toHaveLength(100);
    expect(times(4, 0)[1]! - times(4, 1)[0]!).toBeCloseTo(5, 6);
    expect(pwm.outputs()[0]!.frequency).toBe(40e6);
    expect(pwm.problems[0]!.message).toContain("gets 100000 Hz with the same duty");
  });

  it("do not drift in a minute", () => {
    const { pwm } = ledc();
    pwm.attach(4, 333, 10, null, 0);
    pwm.write(4, 512, 0);
    const hz = pwm.frequency(4);
    let edges = 0;
    let last = 0;
    while (pwm.next <= 60e6) {
      last = pwm.next;
      pwm.advance(last);
      edges++;
    }
    expect(edges / 2 / 60).toBeCloseTo(hz, 0);
    const halfPeriods = last / (5e5 / hz);
    expect(Math.abs(halfPeriods - Math.round(halfPeriods))).toBeLessThan(1e-4);
  });

  it("eight pins have timers of their own; more share one with the same settings", () => {
    const { pwm } = ledc();
    for (let pin = 12; pin < 20; pin++) expect(pwm.attach(pin, pin * 100, 8, null, 0)).toBe(true);
    expect(pwm.attach(21, 1200, 8, null, 0)).toBe(true);
    expect(pwm.frequency(12)).toBeCloseTo(1200, 0);
    expect(pwm.attach(22, 50, 8, null, 0)).toBe(false);
    expect(pwm.problems.map((p) => p.message)).toEqual([expect.stringContaining("8 timers")]);
    pwm.detach(13);
    expect(pwm.attach(22, 50, 8, null, 0)).toBe(true);
  });

  it("channels 0 and 1 share a timer, which changes both pins and is said", () => {
    const { pwm } = ledc();
    pwm.attach(4, 1000, 8, 0, 0);
    pwm.attach(5, 1000, 8, 1, 0);
    expect(pwm.problems).toEqual([]);
    pwm.attach(18, 2000, 8, 2, 0);
    expect(pwm.problems).toEqual([]);
    pwm.attach(5, 50, 8, 1, 0);
    expect(pwm.frequency(4)).toBeCloseTo(50, 1);
    expect(pwm.frequency(18)).toBe(2000);
    expect(pwm.problems[0]!.message).toBe(
      "GPIO 4 and GPIO 5 now both have 50 Hz: their PWM channels 0 and 1 share one timer. For two frequencies use channels of different pairs (0 and 2), or ledcAttach(), which takes care of it.",
    );
    expect(pwm.attach(19, 1000, 8, LEDC_CHANNELS, 0)).toBe(false);
  });

  it("two pins on one channel go together, one of them upside down", () => {
    const { pwm, to } = ledc();
    pwm.attach(4, 1000, 8, 3, 0);
    pwm.attach(5, 1000, 8, 3, 0);
    pwm.invert(5, true);
    pwm.writeChannel(3, 64, 0);
    to(1100);
    expect([pwm.level(4), pwm.level(5)]).toEqual([1, 0]);
    to(1500);
    expect([pwm.level(4), pwm.level(5)]).toEqual([0, 1]);
    expect(pwm.outputs().map((o) => o.duty)).toEqual([0.25, 0.75]);
    expect(pwm.writeChannel(7, 1, 0)).toBe(false);
  });

  it("fade by themselves, and take a duty written meanwhile afterwards", () => {
    const { pwm, to } = ledc();
    pwm.attach(4, 1000, 8, null, 0);
    expect(pwm.fade(4, 0, 200, 100, 0)).toBe(true);
    to(51_500);
    expect(pwm.read(4)).toBe(100);
    pwm.write(4, 20, 51_500);
    to(101_500);
    expect(pwm.read(4)).toBe(20);
    to(103_000);
    expect(pwm.outputs()[0]!.value).toBe(20);
    expect(pwm.fade(9, 0, 1, 1, 0)).toBe(false);
  });

  it("say what cannot be: too many bits, a duty for a pin without PWM", () => {
    const { pwm } = ledc();
    expect(pwm.attach(4, 5000, 16, null, 0)).toBe(false);
    expect(pwm.write(4, 128, 0)).toBe(false); // follows from it: not said again
    expect(pwm.write(0, 128, 0)).toBe(false);
    expect(pwm.change(4, 1000, 8, 0)).toBe(0);
    expect(pwm.problems.map((p) => p.message)).toEqual([
      "ledcAttach(4, 5000, 16) fails, and GPIO 4 gets no PWM: at 5000 Hz its 80 MHz clock can count at most 13 bits. Use fewer bits or a lower frequency.",
      "ledcWrite(0, …) does nothing: GPIO 0 has no PWM. Call ledcAttach(0, 5000, 8) first. In old sketches the first number is a channel; since version 3.0 it is the pin.",
    ]);
    pwm.attach(4, 1, 8, null, 0);
    pwm.attach(4, 100, 30, null, 0);
    expect(pwm.problems.slice(2).map((p) => p.message)).toEqual([
      expect.stringContaining("1 Hz is too slow for 8 bits"),
      expect.stringContaining("from 1 to 20 bits"),
    ]);
  });
});

describe("tone()", () => {
  it("plays half on, half off, and ends by itself", () => {
    const { pwm, to, times } = ledc();
    pwm.tone(4, 1000, 10, 0);
    to(5100);
    expect(pwm.outputs()).toMatchObject([{ pin: 4, tone: true, duty: 0.5 }]);
    expect(pwm.outputs()[0]!.frequency).toBeCloseTo(1000, 0);
    to(20_000);
    expect(times(4, 1).length).toBeGreaterThanOrEqual(9);
    expect(times(4, 1).length).toBeLessThanOrEqual(10);
    expect([pwm.level(4), pwm.next]).toEqual([0, Infinity]);
  });

  it("tones with a duration play one after the other; noTone() ends them all", () => {
    const { pwm, to } = ledc();
    pwm.tone(4, 500, 20, 0);
    pwm.tone(4, 800, 20, 0);
    to(10_000);
    expect(pwm.outputs()[0]!.frequency).toBeCloseTo(500, 0);
    to(30_000);
    expect(pwm.outputs()[0]!.frequency).toBeCloseTo(800, 0);
    pwm.noTone(4);
    expect([pwm.level(4), pwm.next]).toEqual([null, Infinity]);
  });

  it("only one pin at a time", () => {
    const { pwm } = ledc();
    pwm.tone(4, 440, 0, 0);
    pwm.tone(5, 440, 0, 0);
    expect(pwm.level(5)).toBeNull();
    expect(pwm.problems[0]!.message).toContain("noTone(4)");
    pwm.noTone(4);
    pwm.tone(5, 440, 0, 0);
    expect(pwm.level(5)).toBe(0);
  });
});

describe("the PWM functions of the core", () => {
  async function start(name: string) {
    let text = "";
    const edges: [number, 0 | 1 | null, number][] = [];
    const chip = new Esp32Chip(await esp32Sketch(name), {
      onSerial: (bytes) => (text += String.fromCharCode(...bytes)),
      onPin: (pin, level, us) => edges.push([pin, level, us]),
    });
    /** Mean level of a pin between two times. */
    const duty = (pin: number, from: number, to: number) => {
      let high = 0;
      let level = 0;
      let at = from;
      for (const [p, l, us] of edges) {
        if (p !== pin || us > to) continue;
        if (us > from) {
          high += level * (us - at);
          at = us;
        }
        level = l ?? 0;
      }
      return (high + level * (to - at)) / (to - from);
    };
    const rises = (pin: number, from: number, to: number) =>
      edges.filter(([p, l, us]) => p === pin && l === 1 && us >= from && us < to).map((e) => e[2]);
    return { chip, text: () => text.split("\r\n").join("\n"), edges, duty, rises };
  }

  it("ledcWrite, analogWrite, ledcFade: what they answer and what the pins do", async () => {
    const { chip, text, duty, rises } = await start("pwm");
    chip.runUntil(19_000);
    expect(rises(4, 10_000, 15_000)).toHaveLength(25); // 5 kHz
    expect(duty(4, 10_000, 15_000)).toBeCloseTo(0.25, 3);
    expect(rises(5, 10_000, 15_000)).toHaveLength(5);
    expect(duty(5, 10_000, 15_000)).toBeCloseTo(0.25, 3);
    expect(duty(18, 10_000, 15_000)).toBe(1); // analogWrite(…, 255) is always on
    chip.runUntil(400_000);
    expect(text()).toBe(
      [
        "attach 1",
        "duty 1024 at 5000 Hz",
        "too fine 0",
        "not attached 0",
        "now 2000 Hz",
        "half way 127",
        "end 256",
        "done",
        "",
      ].join("\n"),
    );
    expect(chip.modeOf(4)).toBe("input"); // detached
    expect(chip.pwmProblems.map((p) => p.key)).toEqual(["set:5000:16", "write:0", "digital:5"]);
  });

  it("the edges keep their times while the sketch computes", async () => {
    const { chip, rises } = await start("pwm");
    chip.runUntil(400_000);
    const at = rises(5, 300_000, 400_000);
    expect(at).toHaveLength(100);
    const first = at[0]!;
    at.forEach((us, i) => expect(Math.abs(us - first - i * 1000)).toBeLessThan(0.06));
  });

  it("tone() plays by itself, noTone() lets go", async () => {
    const { chip, text, rises } = await start("tone");
    chip.runUntil(400_000);
    expect(rises(4, 0, 100_000).length).toBeGreaterThanOrEqual(43);
    expect(rises(4, 0, 100_000).length).toBeLessThanOrEqual(44); // 440 Hz
    expect(rises(4, 101_000, 150_000)).toHaveLength(0);
    expect(rises(4, 150_000, 200_500)).toHaveLength(50); // 1 kHz for 50 ms
    expect(rises(4, 200_500, 250_000)).toHaveLength(0);
    expect(text()).toContain("a note: 523 Hz");
    expect(rises(5, 252_000, 300_000).length).toBeCloseTo(25, -1);
  });
});
