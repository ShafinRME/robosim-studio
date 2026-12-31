/**
 * The I2C hardware of the ATmega328P and ATmega2560 ("TWI", datasheet §21) as a bus master (ADR 037 §2): what `Wire`
 * drives. Our own model instead of avr8js's, which completes a START and a byte in no time, raises
 * an interrupt after STOP and has no write-collision flag. Here every START, byte and STOP takes
 * the clock periods it takes on the wires, and the flag stays set until the program clears it.
 *
 * The bus is seen byte by byte: what is on it (`I2cBus`) answers with ACK or NACK. Not modelled:
 * the chip as an I2C slave, and arbitration between two masters.
 */
import type { CPU } from "avr8js";

/** What hangs on SDA and SCL, as the master sees it. */
export type I2cBus = {
  /** Both lines are HIGH (their pull-ups work, nothing holds them): a START is possible. */
  free(): boolean;
  start(): void;
  /** The address byte; true when a device acknowledges it. */
  address(address: number, read: boolean): boolean;
  /** A data byte to the addressed device; true when it acknowledges. */
  write(byte: number): boolean;
  /** A data byte from the addressed device; `ack`: the master wants another one. */
  read(ack: boolean): number;
  stop(): void;
};

/** Pins with nothing on them: no pull-up knowledge, so the lines count as free; nobody answers. */
export const EMPTY_BUS: I2cBus = {
  free: () => true,
  start: () => undefined,
  address: () => false,
  write: () => false,
  read: () => 0xff,
  stop: () => undefined,
};

/** Registers (data addresses). */
const TWBR = 0xb8;
const TWSR = 0xb9;
const TWDR = 0xbb;
export const TWCR = 0xbc;

const TWINT = 0x80;
const TWEA = 0x40;
const TWSTA = 0x20;
const TWSTO = 0x10;
const TWWC = 0x08;
const TWEN = 0x04;
const TWIE = 0x01;

/** Status codes (datasheet tables 21-3 and 21-4). */
const IDLE = 0xf8;
const STARTED = 0x08;
const RESTARTED = 0x10;
const SLAW_ACK = 0x18;
const SLAW_NACK = 0x20;
const SENT_ACK = 0x28;
const SENT_NACK = 0x30;
const SLAR_ACK = 0x40;
const SLAR_NACK = 0x48;
const GOT_ACKED = 0x50;
const GOT_NACKED = 0x58;

const INTERRUPT_FLAGS = {
  flagRegister: TWCR,
  flagMask: TWINT,
  enableRegister: TWCR,
  enableMask: TWIE,
  /** The flag is cleared by the program only (datasheet 21.9.2), not by entering the interrupt. */
  constant: true,
} as const;

/** Clock periods on the wire: START and STOP one each, a byte eight bits and its ACK. */
const EDGE_PERIODS = 1;
const BYTE_PERIODS = 9;
/** Clock periods between two looks at a bus that is held LOW. */
const RETRY_PERIODS = 10;

export type AvrTwi = {
  readonly enabled: boolean;
  /** SCL frequency (Hz) as TWBR and the prescaler set it. */
  readonly frequency: number;
  /** A START has been waiting for the lines to go HIGH. */
  readonly stuck: boolean;
};

export function createAvrTwi(
  cpu: CPU,
  clockHz: number,
  bus: () => I2cBus,
  onEnabled: () => void,
  /** Its vector (word address): it differs between chips. */
  address: number,
): AvrTwi {
  const INTERRUPT = { address, ...INTERRUPT_FLAGS };
  const { data } = cpu;
  /** Cycles of one SCL period (datasheet 21.5.2). */
  const period = () => 16 + 2 * (data[TWBR] ?? 0) * 4 ** ((data[TWSR] ?? 0) & 3);
  const status = () => (data[TWSR] ?? 0) & 0xf8;
  let pending: (() => void) | null = null;
  let stuck = false;
  /** Between a START and its STOP: a STOP or an abort then ends a transfer the devices know of. */
  let open = false;

  const setStatus = (code: number) => {
    data[TWSR] = ((data[TWSR] ?? 0) & 0x03) | code;
  };
  const after = (periods: number, action: () => void) => {
    const run = () => {
      pending = null;
      action();
    };
    pending = run;
    cpu.addClockEvent(run, periods * period());
  };
  const finish = (code: number) => {
    setStatus(code);
    cpu.setInterruptFlag(INTERRUPT);
  };

  const start = () => {
    after(EDGE_PERIODS, function attempt() {
      if (!bus().free()) {
        stuck = true;
        after(RETRY_PERIODS, attempt);
        return;
      }
      stuck = false;
      bus().start();
      const again = open;
      open = true;
      finish(again ? RESTARTED : STARTED);
    });
  };

  /** The program cleared TWINT: the next thing on the bus, by the present state. */
  const next = (control: number) => {
    if (control & TWSTO) {
      after(EDGE_PERIODS, () => {
        if (open) bus().stop();
        open = false;
        setStatus(IDLE);
        data[TWCR] = (data[TWCR] ?? 0) & ~TWSTO; // no interrupt after STOP
        if (control & TWSTA) start();
      });
      return;
    }
    if (control & TWSTA) {
      start();
      return;
    }
    const byte = data[TWDR] ?? 0;
    switch (status()) {
      case STARTED:
      case RESTARTED:
        after(BYTE_PERIODS, () => {
          const read = (byte & 1) === 1;
          const ack = bus().address(byte >> 1, read);
          finish(read ? (ack ? SLAR_ACK : SLAR_NACK) : ack ? SLAW_ACK : SLAW_NACK);
        });
        return;
      case SLAW_ACK:
      case SLAW_NACK:
      case SENT_ACK:
      case SENT_NACK:
        after(BYTE_PERIODS, () => finish(bus().write(byte) ? SENT_ACK : SENT_NACK));
        return;
      case SLAR_ACK:
      case GOT_ACKED:
        after(BYTE_PERIODS, () => {
          const ack = (control & TWEA) !== 0;
          data[TWDR] = bus().read(ack) & 0xff;
          finish(ack ? GOT_ACKED : GOT_NACKED);
        });
        return;
      default: // nothing to send or receive in this state
    }
  };

  setStatus(IDLE);
  data[TWDR] = 0xff;

  cpu.writeHooks[TWSR] = (value) => {
    data[TWSR] = status() | (value & 0x03); // the status bits are read-only
    return true;
  };
  cpu.writeHooks[TWDR] = (value) => {
    // Only while TWINT is set (datasheet 21.9.4): `Wire` waits for a repeated START this way.
    const ready = ((data[TWCR] ?? 0) & TWINT) !== 0;
    if (ready) data[TWDR] = value;
    data[TWCR] = ((data[TWCR] ?? 0) & ~TWWC) | (ready ? 0 : TWWC);
    return true;
  };
  cpu.writeHooks[TWCR] = (value) => {
    const before = data[TWCR] ?? 0;
    const clears = (value & TWINT) !== 0;
    data[TWCR] = (value & (TWEA | TWSTA | TWSTO | TWEN | TWIE)) | (before & (TWWC | TWINT));
    if (clears) cpu.clearInterrupt(INTERRUPT);
    cpu.updateInterruptEnable(INTERRUPT, value);
    if ((before ^ value) & TWEN) onEnabled();
    if (!(value & TWEN)) {
      // Switched off: whatever was going on ends at once (datasheet 21.9.2).
      if (pending) cpu.clearClockEvent(pending);
      pending = null;
      if (open) bus().stop();
      open = false;
      stuck = false;
      setStatus(IDLE);
      return true;
    }
    if (pending) return true;
    const idleStart = (value & TWSTA) !== 0 && status() === IDLE;
    if ((clears && (before & TWINT) !== 0) || idleStart || (clears && (value & TWSTO) !== 0)) {
      next(value);
    }
    return true;
  };

  return {
    get enabled() {
      return ((data[TWCR] ?? 0) & TWEN) !== 0;
    },
    get frequency() {
      return clockHz / period();
    },
    get stuck() {
      return stuck;
    },
  };
}
