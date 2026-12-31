/**
 * The RP2040's programmable pins (PIO, datasheet chapter 3) in the chip's own time (ADR 042 §6).
 * rp2040js executes their instructions, but by the browser's timers: a servo pulse or a tone then has
 * no defined length. Here each state machine keeps its time in processor cycles, and an alarm of the
 * chip's clock rings when its next instruction can be noticed from outside: a pin, a queue, an
 * interrupt. What lies between (counting and jumping) is worked out at once, and a counting loop in one
 * step, so a servo's 20 ms cost some ten steps instead of 2.5 million cycles.
 */
import { FIFO, type RP2040 } from "rp2040js";
import type { CycleClock } from "./clock";

type Block = RP2040["pio"][number];
type StateMachine = Block["machines"][number];

/** Registers (datasheet 3.7); each machine has six from `MACHINES` on. */
const CTRL = 0x000;
const INSTRUCTIONS = 0x048;
const MACHINES = 0x0c8;
const MACHINES_END = 0x128;
const MACHINE_BYTES = 0x18;
const SHIFT_CONTROL = 0x08;
const ADDRESS = 0x0c;
const INSTRUCTION = 0x10;
/** SHIFTCTRL: one queue takes the other's room; a change empties both (datasheet 3.5.5). */
const JOIN_TX = 1 << 30;
const JOIN_RX = 1 << 31;
const JOINED = JOIN_TX | JOIN_RX;
/** EXECCTRL: side-set drives directions; its top bit says whether it applies. */
const SIDE_DIRECTIONS = 1 << 29;
const SIDE_OPTIONAL = 1 << 30;
const GPIO_MASK = 0x3fffffff;
/** What rp2040js calls a machine that waits for room to PUSH, and for data to OUT. */
const WAITS_TO_PUSH = 2;
const WAITS_TO_OUT = 5;

/** Instructions looked ahead at most, so that no program can hold the emulator up. */
const LOOK_AHEAD = 4096;

/** A state machine `cycles` of its own later, before the instruction at `pc`. */
export interface Ahead {
  readonly pc: number;
  readonly x: number;
  readonly y: number;
  readonly cycles: number;
  /** That instruction is felt outside; none ever will be; or look again from there. */
  readonly next: "effect" | "never" | "more";
}

/** Jump conditions (datasheet 3.4.2.2). */
const X_ZERO = 1;
const X_COUNT = 2;
const Y_ZERO = 3;
const Y_COUNT = 4;
const X_NOT_Y = 5;
const PIN = 6;
const OSR_LEFT = 7;

/** Runs a machine in thought to its next noticeable instruction, or until `limit` of its cycles are over. */
export function lookAhead(block: Block, machine: StateMachine, limit: number): Ahead {
  const { instructions } = block;
  const { execCtrl, pinCtrl, wrapTop, wrapBottom } = machine;
  const sideCount = (pinCtrl >>> 29) & 7;
  const sideBase = (pinCtrl >>> 10) & 31;
  const optional = (execCtrl & SIDE_OPTIONAL) !== 0;
  const delayMask = (1 << (5 - sideCount)) - 1;
  const sidePins = Math.max(0, optional ? sideCount - 1 : sideCount);
  const sideMask = (((1 << sidePins) - 1) << sideBase) & GPIO_MASK;
  const sideState = execCtrl & SIDE_DIRECTIONS ? block.pinDirections : block.pinValues;

  let pc = machine.pc;
  let x = machine.x >>> 0;
  let y = machine.y >>> 0;
  let cycles = 0;
  const at = (next: Ahead["next"]): Ahead => ({ pc, x, y, cycles, next });

  // The round of a loop being watched: where it began, and which jumps it asked with what numbers.
  let head = -1;
  let headX = 0;
  let headY = 0;
  let headCycles = 0;
  /** So far in this round x and y have only been counted down. */
  let counting = false;
  const asked: { condition: number; x: number; y: number }[] = [];

  for (let n = 0; n < LOOK_AHEAD; n++) {
    if (cycles > limit) return at("more");
    const op = instructions[pc]!;
    const sideDelay = (op >> 8) & 31;
    if (sideCount > 0 && (!optional || sideDelay & 16)) {
      const side = (sideDelay >> (5 - sideCount)) << sideBase;
      if ((side ^ sideState) & sideMask) return at("effect");
    }
    const arg = op & 0xff;
    const kind = op >>> 13;
    let target = pc === wrapTop ? wrapBottom : (pc + 1) & 31;
    if (kind === 0) {
      const condition = arg >> 5;
      if (condition === PIN) return at("effect");
      let taken = true;
      const was = { condition, x, y };
      if (condition === X_ZERO) taken = x === 0;
      else if (condition === Y_ZERO) taken = y === 0;
      else if (condition === X_NOT_Y) taken = x !== y;
      else if (condition === X_COUNT) {
        taken = x !== 0;
        x = (x - 1) >>> 0;
      } else if (condition === Y_COUNT) {
        taken = y !== 0;
        y = (y - 1) >>> 0;
      } else if (condition === OSR_LEFT) taken = machine.outputShiftCount < machine.pullThreshold;
      if (condition !== 0 && condition !== OSR_LEFT) asked.push(was);
      if (taken) target = arg & 31;
    } else if (kind === 5) {
      // MOV to x or y from what is known; to anywhere else, or from the pins, is left to the machine.
      const to = arg >> 5;
      const turn = (arg >> 3) & 3;
      const from = arg & 7;
      if ((to !== 1 && to !== 2) || turn === 2 || from === 0 || from === 5) return at("effect");
      const read = [0, x, y, 0, 0, 0, machine.inputShiftReg, machine.outputShiftReg][from]!;
      const value = (turn === 1 ? ~read : read) >>> 0;
      if (to !== from || turn === 1) counting = false; // `nop` is MOV y, y
      if (to === 1) x = value;
      else y = value;
    } else if (kind === 7 && (arg >> 5 === 1 || arg >> 5 === 2)) {
      counting = false;
      if (arg >> 5 === 1) x = arg & 31;
      else y = arg & 31;
    } else return at("effect");
    cycles += 1 + (sideDelay & delayMask);

    const back = target <= pc;
    pc = target;
    if (!back) continue;
    if (pc === head && counting) {
      const dx = (headX - x) >>> 0;
      const dy = (headY - y) >>> 0;
      const length = cycles - headCycles;
      if (dx <= 1 && dy <= 1) {
        // The rounds that must go like this one, because no jump in them can turn yet, are taken at once.
        let rounds = Math.floor((limit - cycles) / length);
        for (const { condition, x: cx, y: cy } of asked) {
          // The number the jump compares with 0, and whether it comes one nearer in every round.
          let far: number;
          let nearer: boolean;
          if (condition === X_NOT_Y) {
            far = (dx > dy ? cx - cy : cy - cx) >>> 0;
            nearer = dx !== dy;
          } else if (condition === X_ZERO || condition === X_COUNT) {
            far = cx;
            nearer = dx === 1;
          } else {
            far = cy;
            nearer = dy === 1;
          }
          if (nearer) rounds = Math.min(rounds, far - 1);
        }
        if (rounds === Number.POSITIVE_INFINITY) return at("never");
        if (rounds > 0) {
          x = (x - rounds * dx) >>> 0;
          y = (y - rounds * dy) >>> 0;
          cycles += rounds * length;
        }
      }
    }
    head = pc;
    headX = x;
    headY = y;
    headCycles = cycles;
    counting = true;
    asked.length = 0;
  }
  return at("more");
}

/** Lets a state machine run by the chip's clock. */
function timed(block: Block, sm: StateMachine, clock: CycleClock, moment: { at: number | null }) {
  /** When its next instruction is due, in processor cycles; a divided clock gives fractions. */
  let due = 0;
  let ahead: Ahead | null = null;
  /** It is executing: what it waits for, and gets at once, is part of that instruction. */
  let busy = false;
  /** The instruction it stands at came from the processor; its own program counter stays. */
  let given = false;

  const divider = () => (sm.clockDivInt ? sm.clockDivInt + sm.clockDivFrac / 256 : 65_536);
  /** Its first own clock edge from now on. */
  const nextEdge = () => {
    const now = moment.at ?? clock.cycle;
    return due >= now ? due : due + Math.ceil((now - due) / divider() - 1e-9) * divider();
  };

  const alarm = clock.createAlarm(() => {
    if (goAhead() === "effect") step();
    plan();
  });
  const goAhead = (): Ahead["next"] => {
    if (!ahead) return "more";
    const { pc, x, y, cycles, next } = ahead;
    ahead = null;
    sm.pc = pc;
    sm.x = x;
    sm.y = y;
    due += cycles * divider();
    return next;
  };
  const plan = () => {
    alarm.cancel();
    ahead = null;
    if (sm.waiting) return;
    given = false;
    if (!sm.enabled) return;
    ahead = lookAhead(block, sm, Number.POSITIVE_INFINITY);
    if (ahead.next !== "never") alarm.scheduleAt(due + ahead.cycles * divider());
  };
  const step = () => {
    const outer = moment.at;
    const before = sm.cycles;
    moment.at = due;
    busy = true;
    sm.step();
    busy = false;
    block.checkChangedPins();
    moment.at = outer;
    due += (sm.cycles - before) * divider();
  };

  const checkWait = sm.checkWait.bind(sm);
  sm.checkWait = () => {
    if (!sm.waiting) return;
    const { cycles, pc } = sm;
    checkWait();
    if (sm.waiting) return;
    if (given) sm.pc = pc;
    if (busy) return;
    due = nextEdge() + (1 + sm.cycles - cycles) * divider();
    plan();
  };

  return {
    sm,
    plan,
    /** Everything it does until now is done. */
    catchUp() {
      if (!sm.enabled) return;
      const until = clock.cycle;
      while (!sm.waiting && due <= until) {
        ahead = lookAhead(block, sm, Math.floor((until - due) / divider()));
        if (goAhead() === "effect") step();
      }
      plan();
    },
    start() {
      due = clock.cycle;
    },
    /** An instruction from the processor goes before the one it stands at, even while that one waits. */
    execute(write: () => void) {
      if (sm.waiting) {
        // That one starts again afterwards, with what it had.
        if (sm.waitType === WAITS_TO_OUT) sm.outputShiftCount = 32;
        if (sm.waitType === WAITS_TO_PUSH) sm.inputShiftReg = sm.waitIndex;
        sm.waiting = false;
        due = nextEdge();
      }
      given = true;
      busy = true;
      write();
      busy = false;
    },
  };
}

/** Gives the chip's two blocks of state machines its time. */
export function runPioInChipTime(mcu: RP2040, clock: CycleClock): void {
  for (const block of mcu.pio) {
    const moment = { at: null as number | null };
    const machines = block.machines.map((sm) => timed(block, sm, clock, moment));
    const machineAt = (offset: number) =>
      offset >= MACHINES && offset < MACHINES_END
        ? machines[Math.floor((offset - MACHINES) / MACHINE_BYTES)]
        : undefined;

    block.run = () => {}; // the browser's timers have no part in it
    mcu.addClockListener(() => machines.forEach((machine) => machine.plan()));

    const read = block.readUint32.bind(block);
    block.readUint32 = (offset) => {
      const machine = machineAt(offset);
      const register = (offset - MACHINES) % MACHINE_BYTES;
      if (register === ADDRESS || register === INSTRUCTION) machine?.catchUp();
      const value = read(offset);
      block.checkChangedPins(); // room in a queue may have let a machine go on
      return value;
    };

    const write = block.writeUint32.bind(block);
    block.writeUint32 = (offset, value) => {
      const machine = machineAt(offset);
      const register = (offset - MACHINES) % MACHINE_BYTES;
      const program = offset >= INSTRUCTIONS && offset < MACHINES;
      const steers = machine !== undefined || program || offset === CTRL;
      if (steers) machines.forEach((each) => each.catchUp());
      const running = machines.map(({ sm }) => sm.enabled);
      if (machine && register === SHIFT_CONTROL) joinQueues(machine.sm, value);
      if (machine && register === INSTRUCTION) machine.execute(() => write(offset, value));
      else write(offset, value);
      block.checkChangedPins();
      if (!steers) return;
      machines.forEach((each, i) => {
        if (each.sm.enabled && !running[i]) each.start();
        each.plan();
      });
    };
  }
}

/** Changing how the two queues share their room empties them: the core's way to clear them. */
function joinQueues(machine: StateMachine, control: number): void {
  if (((machine.shiftCtrl ^ control) & JOINED) === 0) return;
  // rp2040js keeps these to itself, or read-only; it has queues of 4 and never clears them.
  const sm = machine as unknown as {
    txFIFO: FIFO;
    rxFIFO: FIFO;
    updateDMATx(): void;
    updateDMARx(): void;
  };
  const size = (own: number, other: number) => (control & other ? 0 : control & own ? 8 : 4);
  sm.txFIFO = new FIFO(size(JOIN_TX, JOIN_RX));
  sm.rxFIFO = new FIFO(size(JOIN_RX, JOIN_TX));
  sm.updateDMATx();
  sm.updateDMARx();
}
