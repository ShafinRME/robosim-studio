/**
 * avr8js's timer, run by events (ADR 039 §5). The library counts every tick of every timer: at the
 * Arduino core's clk / 64 that is 250 000 events a second for each, and the ATmega2560 has six, so
 * most of the time went into counting. Here a timer sleeps until a tick at which something happens:
 * a compare match that an output or an interrupt waits for, or the end of its period (where the
 * library also takes over new compare values). Reading or writing one of its registers first brings
 * it up to the present cycle, so a program sees the same counts, flags and edges at the same cycles.
 *
 * It also mends unit C (OCnC, the ATmega2560's 16-bit timers): avr8js 0.21.1 sets the outputs of
 * units A and B at the start of a fast-PWM period and forgets C, which then never goes HIGH.
 */
import { AVRTimer, type AVRTimerConfig, type CPU } from "avr8js";

/** What we use of the library's timer beyond its public face. */
type Inside = {
  count: (reschedule?: boolean, external?: boolean) => void;
  readonly divider: number;
  readonly lastCycle: number;
  readonly tcnt: number;
  readonly tcntUpdated: boolean;
  readonly updateDivider: boolean;
  readonly countingUp: boolean;
  readonly timerMode: number;
  readonly TOP: number;
  readonly ocrA: number;
  readonly ocrB: number;
  readonly ocrC: number;
  readonly compA: number;
  readonly compB: number;
  readonly compC?: number;
  updateCompPin(comp: number, unit: "C", bottom: boolean): void;
};

/** The library's timer modes. */
const PHASE_CORRECT = 1;
const FAST_PWM = 3;
const PHASE_FREQUENCY_CORRECT = 4;

export function startAvrTimer(cpu: CPU, config: AVRTimerConfig): void {
  const timer = new AVRTimer(cpu, config) as unknown as Inside;
  const count = timer.count;
  /** The cycle of the event that counts: another one waiting in the queue is out of date. */
  let due = 0;

  /** Ticks until something happens. */
  const ticks = (): number => {
    const { tcnt, TOP: top, timerMode: mode } = timer;
    if (top < 16 || tcnt > top) return 1;
    const enabled = cpu.data[config.TIMSK] ?? 0;
    const phase = mode === PHASE_CORRECT || mode === PHASE_FREQUENCY_CORRECT;
    const down = phase && !timer.countingUp;
    // To the turning point, or to TOP and from there to 0. Counting up only, also half way: the
    // library sees a new period by the count being lower than at its last look, so a whole one in a
    // single jump (or one tick more, when an instruction takes several) would go unseen.
    const half = top >> 1;
    let next = down ? tcnt : phase || tcnt >= half ? top - tcnt : half - tcnt;
    const match = (active: boolean, ocr: number) => {
      const distance = down ? tcnt - ocr : ocr - tcnt;
      if (active && distance > 0 && distance < next) next = distance;
    };
    match(timer.compA !== 0 || (enabled & config.OCIEA) !== 0, timer.ocrA);
    match(timer.compB !== 0 || (enabled & config.OCIEB) !== 0, timer.ocrB);
    if (config.OCRC) match(!!timer.compC || (enabled & config.OCIEC) !== 0, timer.ocrC);
    return Math.max(1, next);
  };
  const schedule = () => {
    if (!timer.divider) return; // stopped, or clocked by a pin
    due = timer.lastCycle + ticks() * timer.divider;
    cpu.addClockEvent(timer.count, due - cpu.cycles);
  };
  /** The library's own counting, up to the present cycle. */
  const catchUp = (external?: boolean) => {
    const before = timer.tcnt;
    count(false, external);
    if (timer.compC && timer.timerMode === FAST_PWM && timer.tcnt < before)
      timer.updateCompPin(timer.compC, "C", true);
  };

  timer.count = (reschedule = true, external = false) => {
    const changing = timer.updateDivider;
    if (reschedule && !changing && !timer.tcntUpdated && cpu.cycles < due) return; // out of date
    catchUp(external);
    if (changing) {
      // The library has queued the first tick at the new speed.
      due = timer.lastCycle + timer.divider;
      return;
    }
    if (reschedule) schedule();
  };

  // A write changes what is ahead: count up to now, write, look again.
  const registers = [
    ...[config.TCCRA, config.TCCRB, config.TCCRC, config.TIMSK, config.TIFR],
    ...[config.TCNT, config.OCRA, config.OCRB, config.OCRC, config.ICR].flatMap((register) =>
      register && config.bits === 16 ? [register, register + 1] : [register],
    ),
  ].filter((register) => register > 0);
  for (const register of registers) {
    const hook = cpu.writeHooks[register];
    cpu.writeHooks[register] = (value, oldValue, address, mask) => {
      timer.count(false);
      if (!hook?.(value, oldValue, address, mask)) cpu.data[address] = value;
      while (cpu.clearClockEvent(timer.count)); // also those out of date
      if (timer.updateDivider || timer.tcntUpdated) {
        due = cpu.cycles;
        cpu.addClockEvent(timer.count, 0);
      } else schedule();
      return true;
    };
  }
  // A program that polls the flags sees them as of now.
  cpu.readHooks[config.TIFR] = (address) => {
    timer.count(false);
    return cpu.data[address] ?? 0;
  };
}
