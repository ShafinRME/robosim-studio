# ADR 037 — Virtual devices: I2C, SPI, and an SSD1306 OLED

- Status: accepted (Day 42)
- Deciders: Claude (design, under the owner's industry-standard rules); owner (review)
- Builds on: ADR 007 (parts), ADR 028 and 029 (chip and circuit), ADR 034 (PWM), ADR 036 (timing)

## Context
Displays and many sensors talk to a microcontroller over I2C or SPI. Libraries drive the chip's own
bus hardware, so that hardware and the device behind it must behave as in their datasheets. Day 57
uses the same devices with the ESP32.

## Decision

### 1. A device is a register-level model; its wires and supply are in the circuit
`mcu/devices/` holds one model per chip (`VirtualDevice`: I2C side, power-up, own timing, supply
current, picture) and one table, `DEVICE_PARTS`, that joins a part to its model, bus pins and supply
range. Models know nothing of circuits, boards or the studio.

### 2. The bus goes byte by byte, not edge by edge
One OLED picture is ≈ 1100 bytes, or 20,000 edges at 400 kHz. Solving each edge in the circuit would
be far below real time (ADR 034: about a thousand PWM edges a second was the limit). So the chip's
I2C port hands whole bytes to the device, at the time they are on the wires. What a real bus needs
from the circuit is checked in the circuit instead. A device answers only when

- its SDA and SCL are on the same nets as the board's A4 and A5,
- its supply pins are wired and its supply is within range, now,
- its GND is within 0.5 V of the board's GND.

A START waits until both lines are HIGH, as on a real chip. When four calls in a row to one address
go unanswered, the Console says what is wrong: another address, SDA and SCL swapped, no power, no
wires. A scanner sketch (one call per address) causes no warning.

**The port is our own** (`avr-twi.ts`, from datasheet §21). avr8js's version finishes a START and a
byte in no time, interrupts after STOP, clears the interrupt flag by itself and lacks the
write-collision flag that `Wire` uses to wait for a repeated START.

Not modelled: the lines' waveforms (a scope shows them HIGH), a series resistor in a line, rise
times with weak pull-ups, the Uno as an I2C slave, two masters at once.

**SPI** (`spi-wiring.ts`) works the same way: avr8js's SPI port hands over each byte after its last
clock. The board's CS, DC and RES are ordinary outputs, so a device sees the level the program gives
them at that moment; a line no output drives has its voltage in the circuit. A resistor in a line is
allowed. A device listens only with CS wired and LOW, RES not LOW, DC wired, and power as above. After
24 bytes it did not take, the Console says why.

**Software SPI**, the default of many library examples, clocks the bits out on any pins: each rising
edge of CLK brings a bit. Solving the circuit at each of them took 58 s per simulated second. Pins
wired to nothing but a device's signal inputs are therefore *quiet*: the device hears every change,
the circuit only the last one of each step (3 s per second). With a scope, or anything else on the wire,
the circuit follows every edge again. MISO is not driven by any device yet.

### 3. The SSD1306
All commands of datasheet table 9-1, the three addressing modes, scrolling, and how the 128 × 64
glass is joined to the controller. A wrong set-up therefore looks as on the real module: upside
down, every other line missing, dark without the charge pump, noise in a memory nobody cleared.
Supply current: 10 µA asleep, 1 mA dark, up to 20 mA with every pixel lit at full contrast (typical
for a 0.96" module, not from the datasheet). It loads the circuit, at most 50 updates a second.

The picture travels in the snapshot as 1 bit per pixel and is drawn as one SVG path of lit runs.

### 4. Built-in program
*OLED text* is our own AVR code; its sketch uses only `Wire`. Compiled by the compile service, the
sketch draws the same pixels as the built-in program (checked 1.3 s into the run). *OLED text (SPI)*
stands beside a sketch that uses Adafruit SSD1306 and GFX. Checked with the real compiled files: that
sketch, and Adafruit's own `ssd1306_128x64_i2c` and `ssd1306_128x64_spi` examples, draw correctly.

### 5. The Adafruit libraries
Installed in the compile service at pinned versions: SSD1306 2.5.18 and GFX 2.0.1 (BSD), BusIO 1.17.4
(MIT). Nothing of them is in the repository. See ADR 031 §1 for the precompiled archives.

## Consequences
- An OLED costs no extra solver steps: in Node the example runs as fast as Blink.
- With the SPI example the chip runs ≈ 40 % slower than with an empty sketch: the library sends the
  whole picture 20 times a second.
- A new I2C or SPI device is one model, one table entry and one part file.
