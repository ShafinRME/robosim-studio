/**
 * The time of an emulated RP2040 (ADR 041 §3), told by its processor's cycle counter: rp2040js's own
 * clock has to be moved on after every instruction, this one is simply read. Alarms (timers, PWM,
 * USB, ADC) are kept in the order they are due.
 *
 * `ticks` run at the 125 MHz the board starts with and never change pace, so they are the time the
 * circuit goes by; the processor's cycles are shorter once a program sets `machine.freq`.
 */
import type { RP2040 } from "rp2040js";

/** What rp2040js asks of a clock (`IClock`, not exported by the package). */
type Clock = NonNullable<ConstructorParameters<typeof RP2040>[0]>;

export const TICK_HZ = 125_000_000;
const NANOS_PER_TICK = 1e9 / TICK_HZ;

class Alarm {
  due = 0;
  set = false;
  constructor(
    private readonly clock: CycleClock,
    readonly ring: () => void,
  ) {}
  schedule(deltaNanos: number): void {
    this.setTo(this.clock.nanos + deltaNanos);
  }
  /** Rings at this cycle of the processor, as long as its rate stays the same. */
  scheduleAt(cycle: number): void {
    this.setTo(this.clock.nanosAt(cycle));
  }
  private setTo(due: number): void {
    if (this.set) this.clock.remove(this);
    this.due = due;
    this.clock.insert(this);
  }
  cancel(): void {
    if (this.set) this.clock.remove(this);
  }
}

export class CycleClock implements Clock {
  /** Set once the chip exists. */
  private core: { cycles: number } | null = null;
  private alarms: Alarm[] = [];
  /** The time `core.cycles` had when the clock rate was set last. */
  private sinceNanos = 0;
  private sinceCycles = 0;
  private nanosPerCycle = NANOS_PER_TICK;
  /** While an alarm rings: the moment it was due, which may lie within the last instruction. */
  private ringing: number | null = null;
  /** An alarm was set or cancelled: `nextAlarm` has to be asked again. */
  changed = false;

  attach(core: { cycles: number }): void {
    this.sinceNanos = this.nanos;
    this.core = core;
    this.sinceCycles = core.cycles;
  }

  get nanos(): number {
    if (this.ringing !== null) return this.ringing;
    if (!this.core) return this.sinceNanos;
    return this.sinceNanos + (this.core.cycles - this.sinceCycles) * this.nanosPerCycle;
  }

  get ticks(): number {
    return this.nanos / NANOS_PER_TICK;
  }

  /** The processor cycle it is now; while an alarm rings, the one it was due at. */
  get cycle(): number {
    if (this.ringing === null) return this.core?.cycles ?? 0;
    return this.sinceCycles + (this.ringing - this.sinceNanos) / this.nanosPerCycle;
  }

  nanosAt(cycle: number): number {
    return this.sinceNanos + (cycle - this.sinceCycles) * this.nanosPerCycle;
  }

  /** The processor runs at `hz` from now on. */
  setRate(hz: number): void {
    this.sinceNanos = this.nanos;
    this.sinceCycles = this.core?.cycles ?? 0;
    this.nanosPerCycle = 1e9 / hz;
    this.changed = true;
  }

  /** The processor cycle at `ticks`, rounded up. */
  cycleAt(ticks: number): number {
    return this.cycleAtNanos(ticks * NANOS_PER_TICK);
  }

  private cycleAtNanos(nanos: number): number {
    // A billionth of a cycle: sums of 8 ns must not round up to one more.
    return this.sinceCycles + Math.ceil((nanos - this.sinceNanos) / this.nanosPerCycle - 1e-6);
  }

  createAlarm(callback: () => void): Alarm {
    return new Alarm(this, callback);
  }

  insert(alarm: Alarm): void {
    let i = this.alarms.length;
    while (i > 0 && this.alarms[i - 1]!.due > alarm.due) i--;
    this.alarms.splice(i, 0, alarm);
    alarm.set = true;
    this.changed = true;
  }

  remove(alarm: Alarm): void {
    const i = this.alarms.indexOf(alarm);
    if (i >= 0) this.alarms.splice(i, 1);
    alarm.set = false;
    this.changed = true;
  }

  /** The processor cycle the next alarm is due at; infinite when none is set. */
  nextAlarm(): number {
    const next = this.alarms[0];
    return next ? this.cycleAtNanos(next.due) : Number.POSITIVE_INFINITY;
  }

  /** Rings every alarm due by now, in order. */
  ring(): void {
    for (;;) {
      const next = this.alarms[0];
      if (!next || this.cycleAtNanos(next.due) > (this.core?.cycles ?? 0)) return;
      this.alarms.shift();
      next.set = false;
      this.changed = true;
      this.ringing = next.due;
      try {
        next.ring();
      } finally {
        this.ringing = null;
      }
    }
  }
}
