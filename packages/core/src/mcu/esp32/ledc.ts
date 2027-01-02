/**
 * The ESP32's PWM hardware, LEDC (ADR 046; ESP32 datasheet 4.1.x "LED PWM", ESP-IDF's LEDC documentation):
 * 16 channels, two of them to a timer. A timer counts from 0 to 2^resolution − 1 at its frequency; a channel
 * is HIGH from 0 until its duty. A new duty counts from the next period on, as on the chip.
 *
 * It lives in simulated time: `next` is when a level may change, and `advance` makes the changes due. Each
 * edge has its own exact time, computed from the timer's start, so nothing drifts.
 */
export const LEDC_CHANNELS = 16;
const TIMERS = LEDC_CHANNELS / 2;
/** The clocks a timer can count, Hz: the fast one whenever it can. */
const CLOCKS = [80_000_000, 1_000_000] as const;
/** The divider has 10 bits before the point and 8 behind it. */
const DIVIDER_ONE = 256;
const DIVIDER_MAX = 2 ** 18 - 1;
export const MAX_BITS = 20;
/**
 * Faster waves (Hz) are drawn slower, by a whole number of times and with the same duty: a circuit cannot
 * follow millions of edges a second. Means, and what a person sees, stay right; a ripple looks larger.
 */
export const MAX_DRAWN_HZ = 100_000;
/** tone() counts to 1024. */
const TONE_BITS = 10;
/** Tones with a duration that wait for their turn. */
const MAX_TONES = 128;

type Timer = {
  /** What was asked for. */
  readonly asked: number;
  readonly bits: number;
  /** What the divider really gives, Hz. */
  readonly hz: number;
  /** As drawn: longer than the real one above MAX_DRAWN_HZ. */
  readonly periodUs: number;
  /** When its first period began. */
  readonly start: number;
};

type Channel = {
  readonly pins: Set<number>;
  duty: number;
  /** The duty written, until the next period begins. */
  wanted: number | null;
  fade: { from: number; to: number; start: number; us: number } | null;
  level: 0 | 1;
  /** Number of the period that begins at `rise`. */
  period: number;
  /** When a period begins that changes something, and when the pulse ends. */
  rise: number;
  fall: number;
};

/** What a sketch did that cannot work, in words; each once. */
export type PwmProblem = { readonly key: string; readonly message: string };

/** What a channel drives now, for the Inspector. */
export type PwmOutput = {
  readonly pin: number;
  readonly tone: boolean;
  readonly frequency: number;
  /** Share of the time the pin is HIGH. */
  readonly duty: number;
  readonly value: number;
  readonly top: number;
};

/** The real frequency (Hz) for one asked for, or null when no clock and divider give it. */
export function timerFrequency(frequency: number, bits: number): number | null {
  if (!(frequency > 0) || !Number.isInteger(bits) || bits < 1 || bits > MAX_BITS) return null;
  const counts = 2 ** bits;
  for (const clock of CLOCKS) {
    const divider = Math.round((clock * DIVIDER_ONE) / (frequency * counts));
    if (divider >= DIVIDER_ONE && divider <= DIVIDER_MAX) {
      return (clock * DIVIDER_ONE) / divider / counts;
    }
  }
  return null;
}

const idle = (): Channel => ({
  pins: new Set(),
  duty: 0,
  wanted: null,
  fade: null,
  level: 0,
  period: 0,
  rise: Number.POSITIVE_INFINITY,
  fall: Number.POSITIVE_INFINITY,
});

export class Ledc {
  private readonly timers: (Timer | null)[] = new Array<Timer | null>(TIMERS).fill(null);
  private readonly channels: Channel[] = Array.from({ length: LEDC_CHANNELS }, idle);
  private readonly found = new Map<string, PwmProblem>();
  /** Pins whose ledcAttach failed: what follows from it is not said again. */
  private readonly failed = new Set<number>();
  /** Inverted pins. */
  private readonly inverted = new Set<number>();
  /** The pin tone() plays on, when its tone ends, and the tones after it. */
  private tonePin: number | null = null;
  private toneEnd = Number.POSITIVE_INFINITY;
  private tones: { pin: number; frequency: number; ms: number }[] = [];

  /** `changed` is told of each pin whose level may be another now, and when a pin leaves its channel. */
  constructor(
    private readonly changed: (pin: number) => void,
    private readonly left: (pin: number) => void,
  ) {}

  /** When something happens next, in µs; Infinity when all levels stay. */
  get next(): number {
    let next = this.toneEnd;
    for (const { rise, fall } of this.channels) next = Math.min(next, rise, fall);
    return next;
  }

  get problems(): readonly PwmProblem[] {
    return [...this.found.values()];
  }

  /** Notes what cannot work; gives false, the answer of the function that failed. */
  refuse(key: string, message: string): false {
    if (!this.found.has(key)) this.found.set(key, { key, message });
    return false;
  }

  /** Makes every change that is due at `now`, in order. */
  advance(now: number): void {
    for (;;) {
      const at = this.next;
      if (!(at <= now)) return;
      for (const channel of this.channels) {
        if (channel.fall === at) {
          channel.fall = Number.POSITIVE_INFINITY;
          this.setLevel(channel, 0);
        } else if (channel.rise === at) this.begin(channel, at);
      }
      if (this.toneEnd === at) this.nextTone(at);
    }
  }

  /** The level of a pin that has a channel; null for any other pin. */
  level(pin: number): 0 | 1 | null {
    const channel = this.of(pin);
    if (!channel) return null;
    return this.inverted.has(pin) ? (channel.level ? 0 : 1) : channel.level;
  }

  bits(pin: number): number {
    return this.timerOf(this.of(pin))?.bits ?? 0;
  }

  frequency(pin: number): number {
    return this.timerOf(this.of(pin))?.hz ?? 0;
  }

  read(pin: number): number {
    const channel = this.of(pin);
    return channel ? (channel.fade ? channel.duty : (channel.wanted ?? channel.duty)) : 0;
  }

  /** Gives a pin a channel: `asked`, or any (null), at best one whose timer nobody else uses. */
  attach(pin: number, frequency: number, bits: number, asked: number | null, now: number): boolean {
    const call = asked === null ? "ledcAttach" : "ledcAttachChannel";
    if (!this.possible(call, pin, frequency, bits)) {
      this.failed.add(pin);
      return false;
    }
    if (asked !== null && asked >= LEDC_CHANNELS) {
      return this.refuse(
        `channel:${asked}`,
        `there is no PWM channel ${asked}: the ESP32 has 16, numbered 0 to 15.`,
      );
    }
    this.release(pin);
    const index = asked ?? this.free(frequency, bits);
    if (index === null) {
      if (this.channels.every(({ pins }) => pins.size > 0)) {
        return this.refuse(
          "channels",
          `no PWM channel is left for GPIO ${pin}: all 16 of the ESP32 are in use. Free one with ledcDetach() or detach().`,
        );
      }
      return this.refuse(
        "timers",
        `no PWM timer is left for GPIO ${pin}: the ESP32 has 8 timers for its 16 channels, so at most 8 different frequencies. Give some pins the same frequency and resolution.`,
      );
    }
    const channel = this.channels[index]!;
    const first = channel.pins.size === 0;
    channel.pins.add(pin);
    if (first) {
      const timer = this.timers[index >> 1];
      if (!timer || timer.asked !== frequency || timer.bits !== bits || !this.used(index ^ 1)) {
        this.setTimer(index >> 1, frequency, bits, now);
      }
    }
    this.changed(pin);
    return true;
  }

  /** Takes a pin off its channel; false when it has none. */
  detach(pin: number): boolean {
    if (!this.of(pin)) return false;
    this.release(pin);
    this.left(pin);
    return true;
  }

  write(pin: number, duty: number, now: number): boolean {
    const channel = this.of(pin);
    if (!channel) {
      if (this.failed.has(pin)) return false;
      return this.refuse(
        `write:${pin}`,
        `ledcWrite(${pin}, …) does nothing: GPIO ${pin} has no PWM. Call ledcAttach(${pin}, 5000, 8) first. In old sketches the first number is a channel; since version 3.0 it is the pin.`,
      );
    }
    this.setDuty(channel, duty, now);
    return true;
  }

  writeChannel(index: number, duty: number, now: number): boolean {
    const channel = this.channels[index];
    if (!channel || channel.pins.size === 0) return false;
    this.setDuty(channel, duty, now);
    return true;
  }

  /** Another frequency and resolution; the duty stays the same number. Gives the real frequency, or 0. */
  change(pin: number, frequency: number, bits: number, now: number): number {
    const channel = this.of(pin);
    if (!channel || !this.possible("ledcChangeFrequency", pin, frequency, bits)) return 0;
    const index = this.channels.indexOf(channel) >> 1;
    this.setTimer(index, frequency, bits, now);
    return this.timers[index]!.hz;
  }

  invert(pin: number, on: boolean): boolean {
    if (!this.of(pin)) return false;
    if (on) this.inverted.add(pin);
    else this.inverted.delete(pin);
    this.changed(pin);
    return true;
  }

  /** From one duty to another in `ms`, by itself; a duty written meanwhile counts after it. */
  fade(pin: number, from: number, to: number, ms: number, now: number): boolean {
    const channel = this.of(pin);
    const timer = this.timerOf(channel);
    if (!channel || !timer) return false;
    const full = 2 ** timer.bits;
    this.wake(channel, now);
    channel.wanted = null;
    channel.fade = {
      from: Math.min(from, full),
      to: Math.min(to, full),
      start: channel.rise,
      us: Math.max(0, ms) * 1000,
    };
    return true;
  }

  tone(pin: number, frequency: number, ms: number, now: number): void {
    if (this.tonePin !== null && this.tonePin !== pin) {
      this.refuse(
        `tone:${pin}`,
        `tone(${pin}, …) is silent: an ESP32 plays one tone at a time, and GPIO ${this.tonePin} still has it. Call noTone(${this.tonePin}) first.`,
      );
      return;
    }
    if (this.toneEnd !== Number.POSITIVE_INFINITY) {
      // A tone with a duration plays to its end; the next one waits.
      if (this.tones.length < MAX_TONES) this.tones.push({ pin, frequency, ms });
      return;
    }
    this.play(pin, frequency, ms, now);
  }

  noTone(pin: number): void {
    if (this.tonePin !== pin) return;
    this.detach(pin);
  }

  outputs(): PwmOutput[] {
    return this.channels.flatMap((channel) => {
      const timer = this.timerOf(channel);
      if (!timer) return [];
      const full = 2 ** timer.bits;
      if (channel.duty <= 0 || channel.duty >= full) return [];
      return [...channel.pins].map((pin) => ({
        pin,
        tone: pin === this.tonePin,
        frequency: timer.hz,
        duty: this.inverted.has(pin) ? 1 - channel.duty / full : channel.duty / full,
        value: channel.duty,
        top: full - 1,
      }));
    });
  }

  /** As after a reset: no pin has a channel. Problems found stay known. */
  reset(): void {
    this.timers.fill(null);
    for (const channel of this.channels) Object.assign(channel, idle());
    this.inverted.clear();
    this.stopTones();
  }

  private of(pin: number): Channel | undefined {
    return this.channels.find(({ pins }) => pins.has(pin));
  }

  private timerOf(channel: Channel | undefined): Timer | null {
    if (!channel || channel.pins.size === 0) return null;
    return this.timers[this.channels.indexOf(channel) >> 1] ?? null;
  }

  private used(index: number): boolean {
    return this.channels[index]!.pins.size > 0;
  }

  private free(frequency: number, bits: number): number | null {
    for (let i = 0; i < LEDC_CHANNELS; i += 2) if (!this.used(i) && !this.used(i + 1)) return i;
    for (let i = 0; i < LEDC_CHANNELS; i++) {
      const timer = this.timers[i >> 1];
      if (!this.used(i) && timer?.asked === frequency && timer.bits === bits) return i;
    }
    return null;
  }

  private possible(call: string, pin: number, frequency: number, bits: number): boolean {
    if (timerFrequency(frequency, bits) !== null) return true;
    let most = 0;
    for (let n = 1; n <= MAX_BITS; n++) if (timerFrequency(frequency, n) !== null) most = n;
    const why =
      bits < 1 || bits > MAX_BITS
        ? `the resolution goes from 1 to ${MAX_BITS} bits`
        : most === 0
          ? `the ESP32 cannot make ${frequency} Hz`
          : most < bits
            ? `at ${frequency} Hz its 80 MHz clock can count at most ${most} bits. Use fewer bits or a lower frequency`
            : `${frequency} Hz is too slow for ${bits} bits. Use more bits`;
    return this.refuse(
      `set:${frequency}:${bits}`,
      `${call}(${pin}, ${frequency}, ${bits}) fails, and GPIO ${pin} gets no PWM: ${why}.`,
    );
  }

  private setTimer(index: number, frequency: number, bits: number, now: number): void {
    const hz = timerFrequency(frequency, bits)!;
    const before = this.timers[index];
    const both = [this.channels[index * 2]!, this.channels[index * 2 + 1]!];
    if (before && before.asked !== frequency && both.every(({ pins }) => pins.size > 0)) {
      const [a, b] = both.map(({ pins }) => [...pins][0]!);
      this.shared(index, a!, b!, frequency);
    }
    const slower = Math.ceil(hz / MAX_DRAWN_HZ);
    if (slower > 1) {
      this.refuse(
        "drawn",
        `PWM at ${frequency} Hz is too fast to follow edge by edge: the circuit gets ${Math.round(hz / slower)} Hz with the same duty. Brightness and mean voltage are right; do not measure the frequency or a ripple here.`,
      );
    }
    this.timers[index] = { asked: frequency, bits, hz, periodUs: (slower * 1e6) / hz, start: now };
    for (const channel of both) {
      if (channel.pins.size === 0) continue;
      channel.period = 0;
      this.begin(channel, now);
    }
  }

  private shared(index: number, a: number, b: number, frequency: number): void {
    this.refuse(
      `shared:${index}`,
      `GPIO ${a} and GPIO ${b} now both have ${frequency} Hz: their PWM channels ${index * 2} and ${index * 2 + 1} share one timer. For two frequencies use channels of different pairs (0 and 2), or ledcAttach(), which takes care of it.`,
    );
  }

  private release(pin: number): void {
    const channel = this.of(pin);
    if (!channel) return;
    if (this.tonePin === pin) this.stopTones();
    channel.pins.delete(pin);
    this.inverted.delete(pin);
    if (channel.pins.size === 0) Object.assign(channel, idle());
  }

  private setDuty(channel: Channel, duty: number, now: number): void {
    channel.wanted = Math.min(duty, 2 ** this.timerOf(channel)!.bits);
    this.wake(channel, now);
  }

  /** The channel looks at its next period, also when its level has been standing still. */
  private wake(channel: Channel, now: number): void {
    if (channel.rise !== Number.POSITIVE_INFINITY) return;
    const { start, periodUs } = this.timerOf(channel)!;
    channel.period = Math.floor((now - start) / periodUs + 1e-9) + 1;
    channel.rise = start + channel.period * periodUs;
  }

  /** A period of the channel begins. */
  private begin(channel: Channel, at: number): void {
    const { start, periodUs, bits } = this.timerOf(channel)!;
    const { fade } = channel;
    if (fade && at >= fade.start) {
      const share = fade.us > 0 ? (at - fade.start) / fade.us : 1;
      if (share >= 1) channel.fade = null;
      channel.duty = Math.round(fade.from + (fade.to - fade.from) * Math.min(1, share));
    } else if (!fade && channel.wanted !== null) {
      channel.duty = channel.wanted;
      channel.wanted = null;
    }
    const full = 2 ** bits;
    const pulse = channel.duty > 0 && channel.duty < full;
    channel.fall = pulse ? at + (channel.duty / full) * periodUs : Number.POSITIVE_INFINITY;
    channel.period += 1;
    channel.rise =
      pulse || channel.fade !== null || channel.wanted !== null
        ? start + channel.period * periodUs
        : Number.POSITIVE_INFINITY;
    this.setLevel(channel, channel.duty > 0 ? 1 : 0);
  }

  private setLevel(channel: Channel, level: 0 | 1): void {
    if (channel.level === level) return;
    channel.level = level;
    for (const pin of channel.pins) this.changed(pin);
  }

  private play(pin: number, frequency: number, ms: number, now: number): void {
    const begun =
      this.tonePin === pin
        ? frequency === 0 || this.change(pin, frequency, TONE_BITS, now) > 0
        : this.attach(pin, frequency || 1000, TONE_BITS, null, now);
    if (!begun) return;
    this.tonePin = pin;
    this.setDuty(this.of(pin)!, frequency === 0 ? 0 : 2 ** (TONE_BITS - 1), now);
    this.toneEnd = ms > 0 ? now + ms * 1000 : Number.POSITIVE_INFINITY;
  }

  /** The tone's time is over: silence, and the next one. */
  private nextTone(now: number): void {
    this.toneEnd = Number.POSITIVE_INFINITY;
    const channel = this.tonePin === null ? undefined : this.of(this.tonePin);
    if (channel) this.setDuty(channel, 0, now);
    const tone = this.tones.shift();
    if (tone) this.play(tone.pin, tone.frequency, tone.ms, now);
  }

  private stopTones(): void {
    this.tonePin = null;
    this.toneEnd = Number.POSITIVE_INFINITY;
    this.tones = [];
  }
}
