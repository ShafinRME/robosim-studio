/**
 * The AVR chips the emulator runs (ADR 039 §1), as data: which registers, interrupt vectors and port
 * pins each peripheral has. `avr-chip.ts` builds a chip from it. ATmega328P: Microchip DS40002061B;
 * ATmega2560: DS40002211A. Interrupt addresses are in words, as avr8js counts them: two per vector.
 */
import {
  ADCMuxInputType,
  ADCReference,
  adcConfig,
  portAConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  portEConfig,
  portFConfig,
  portGConfig,
  portHConfig,
  portJConfig,
  portKConfig,
  portLConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  usart0Config,
  type ADCConfig,
  type ADCMuxInput,
  type AVRExternalInterrupt,
  type AVRPortConfig,
  type AVRTimerConfig,
  type SPIConfig,
} from "avr8js";

/** A pin of the chip: port and bit. */
export type PortPin = { readonly port: string; readonly bit: number };

export type UsartSpec = {
  readonly config: typeof usart0Config;
  readonly rx: PortPin;
  readonly tx: PortPin;
};

export type AvrChipSpec = {
  /** As on its datasheet, and in a board file's `mcu.part`. */
  readonly part: string;
  /** Registers beyond the first 0x100 addresses (the ATmega2560's SRAM starts at 0x200). */
  readonly extraRegisterBytes: number;
  readonly ports: Readonly<Record<string, AVRPortConfig>>;
  /** By the name a board file uses for them ("timer1"). */
  readonly timers: Readonly<Record<string, AVRTimerConfig>>;
  /** The first one is `Serial`, joined to the USB connector. */
  readonly usarts: readonly UsartSpec[];
  readonly spi: {
    readonly config: SPIConfig;
    readonly sck: PortPin;
    readonly mosi: PortPin;
    readonly miso: PortPin;
  };
  readonly i2c: { readonly interrupt: number; readonly sda: PortPin; readonly scl: PortPin };
  readonly adc: ADCConfig;
  /** External interrupts there are, as a mask of EIMSK. */
  readonly externalInterrupts: number;
  /** Vector of each pin-change group; its mask register is PCMSK0 + the group's number. */
  readonly pinChange: readonly number[];
};

const at = (port: string, bit: number): PortPin => ({ port, bit });

export const ATMEGA328P_CHIP: AvrChipSpec = {
  part: "ATmega328P",
  extraRegisterBytes: 0,
  ports: { B: portBConfig, C: portCConfig, D: portDConfig },
  timers: { timer0: timer0Config, timer1: timer1Config, timer2: timer2Config },
  usarts: [{ config: usart0Config, rx: at("D", 0), tx: at("D", 1) }],
  spi: { config: spiConfig, sck: at("B", 5), mosi: at("B", 3), miso: at("B", 4) },
  i2c: { interrupt: 0x30, sda: at("C", 4), scl: at("C", 5) },
  adc: adcConfig,
  externalInterrupts: 0b11,
  pinChange: [6, 8, 10],
};

// ─── ATmega2560 ──────────────────────────────────────────────────────────────────────────────────
const pinChange = (group: number, mask: number, offset: number) => ({
  PCIE: group,
  PCICR: 0x68,
  PCIFR: 0x3b,
  PCMSK: 0x6b + group,
  pinChangeInterrupt: 0x12 + 2 * group,
  mask,
  offset,
});
/** INT0–INT3 are set up in EICRA, INT4–INT7 in EICRB. */
const int = (index: number): AVRExternalInterrupt => ({
  EICR: index < 4 ? 0x69 : 0x6a,
  EIMSK: 0x3d,
  EIFR: 0x3c,
  index,
  iscOffset: 2 * (index % 4),
  interrupt: 2 + 2 * index,
});
const without = ({ PIN, DDR, PORT }: AVRPortConfig): AVRPortConfig => ({
  PIN,
  DDR,
  PORT,
  externalInterrupts: [],
});

/** A 16-bit timer: three compare units on bits `bits` of `port`. */
const timer16 = (
  n: 1 | 3 | 4 | 5,
  registers: number,
  firstVector: number,
  port: AVRPortConfig,
  bits: readonly [number, number, number],
  clock: { readonly port: AVRPortConfig; readonly pin: number },
): AVRTimerConfig => ({
  ...timer1Config,
  // Flags of the third unit, which the ATmega328P's timers do not have.
  OCFC: 8,
  OCIEC: 8,
  captureInterrupt: firstVector,
  compAInterrupt: firstVector + 2,
  compBInterrupt: firstVector + 4,
  compCInterrupt: firstVector + 6,
  ovfInterrupt: firstVector + 8,
  TIFR: 0x35 + n,
  TIMSK: 0x6e + n,
  TCCRA: registers,
  TCCRB: registers + 1,
  TCCRC: registers + 2,
  TCNT: registers + 4,
  ICR: registers + 6,
  OCRA: registers + 8,
  OCRB: registers + 10,
  OCRC: registers + 12,
  compPortA: port.PORT,
  compPinA: bits[0],
  compPortB: port.PORT,
  compPinB: bits[1],
  compPortC: port.PORT,
  compPinC: bits[2],
  externalClockPort: clock.port.PORT,
  externalClockPin: clock.pin,
});

const usart = (registers: number, firstVector: number): typeof usart0Config => ({
  rxCompleteInterrupt: firstVector,
  dataRegisterEmptyInterrupt: firstVector + 2,
  txCompleteInterrupt: firstVector + 4,
  UCSRA: registers,
  UCSRB: registers + 1,
  UCSRC: registers + 2,
  UBRRL: registers + 4,
  UBRRH: registers + 5,
  UDR: registers + 6,
});

const analogInput = (channel: number): ADCMuxInput => ({
  type: ADCMuxInputType.SingleEnded,
  channel,
});
const constant = (voltage: number): ADCMuxInput => ({ type: ADCMuxInputType.Constant, voltage });

export const ATMEGA2560_CHIP: AvrChipSpec = {
  part: "ATmega2560",
  extraRegisterBytes: 0x100,
  ports: {
    A: portAConfig,
    B: { ...without(portBConfig), pinChange: pinChange(0, 0xff, 0) },
    C: without(portCConfig),
    D: { ...without(portDConfig), externalInterrupts: [0, 1, 2, 3].map(int) },
    E: {
      ...portEConfig,
      pinChange: pinChange(1, 0b1, 0), // PCINT8
      externalInterrupts: [null, null, null, null, ...[4, 5, 6, 7].map(int)],
    },
    F: portFConfig,
    G: portGConfig,
    H: portHConfig,
    J: { ...portJConfig, pinChange: pinChange(1, 0x7f, 1) }, // PCINT9–15
    K: { ...portKConfig, pinChange: pinChange(2, 0xff, 0) },
    L: portLConfig,
  },
  timers: {
    timer0: {
      ...timer0Config,
      compAInterrupt: 0x2a,
      compBInterrupt: 0x2c,
      ovfInterrupt: 0x2e,
      compPortA: portBConfig.PORT,
      compPinA: 7,
      compPortB: portGConfig.PORT,
      compPinB: 5,
      externalClockPort: portDConfig.PORT,
      externalClockPin: 7,
    },
    timer1: timer16(1, 0x80, 0x20, portBConfig, [5, 6, 7], { port: portDConfig, pin: 6 }),
    timer2: {
      ...timer2Config,
      compAInterrupt: 0x1a,
      compBInterrupt: 0x1c,
      ovfInterrupt: 0x1e,
      compPortA: portBConfig.PORT,
      compPinA: 4,
      compPortB: portHConfig.PORT,
      compPinB: 6,
    },
    timer3: timer16(3, 0x90, 0x3e, portEConfig, [3, 4, 5], { port: portEConfig, pin: 6 }),
    timer4: timer16(4, 0xa0, 0x52, portHConfig, [3, 4, 5], { port: portHConfig, pin: 7 }),
    timer5: timer16(5, 0x120, 0x5c, portLConfig, [3, 4, 5], { port: portLConfig, pin: 2 }),
  },
  usarts: [
    { config: usart(0xc0, 0x32), rx: at("E", 0), tx: at("E", 1) },
    { config: usart(0xc8, 0x48), rx: at("D", 2), tx: at("D", 3) },
    { config: usart(0xd0, 0x66), rx: at("H", 0), tx: at("H", 1) },
    { config: usart(0x130, 0x6c), rx: at("J", 0), tx: at("J", 1) },
  ],
  spi: {
    config: { ...spiConfig, spiInterrupt: 0x30 },
    sck: at("B", 1),
    mosi: at("B", 2),
    miso: at("B", 3),
  },
  i2c: { interrupt: 0x4e, sda: at("D", 1), scl: at("D", 0) },
  adc: {
    ...adcConfig,
    adcInterrupt: 0x3a,
    numChannels: 16,
    muxInputMask: 0x3f,
    // ADC0–7 and, with the MUX5 bit, ADC8–15. The differential inputs read as 0 V.
    muxChannels: Object.fromEntries([
      ...Array.from({ length: 8 }, (_, i) => [i, analogInput(i)] as const),
      ...Array.from({ length: 8 }, (_, i) => [0x20 + i, analogInput(8 + i)] as const),
      [0x1e, constant(1.1)] as const,
      [0x1f, constant(0)] as const,
    ]),
    adcReferences: [
      ADCReference.AREF,
      ADCReference.AVCC,
      ADCReference.Internal1V1,
      ADCReference.Internal2V56,
    ],
  },
  externalInterrupts: 0xff,
  pinChange: [0x12, 0x14, 0x16],
};

const CHIPS: readonly AvrChipSpec[] = [ATMEGA328P_CHIP, ATMEGA2560_CHIP];

export const avrChipSpec = (part: string): AvrChipSpec | undefined =>
  CHIPS.find((chip) => chip.part === part);
