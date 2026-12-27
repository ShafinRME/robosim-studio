/** OLED display module on SPI: seven pins, a 10 kΩ pull-up on RES (ADR 037 §3). */
import { oledModule } from "../oled-module";

export default oledModule({
  type: "display.oled-ssd1306-spi",
  name: "OLED display 128×64 (SPI)",
  description:
    "The same graphic display (SSD1306) on SPI: more wires than I2C, but 20 times faster pictures.",
  keywords: ["spi"],
  // Pins on the left, in the order of pins 8 to 13 on the right side of an Uno.
  side: "left",
  top: -400,
  bottom: 400,
  pins: [
    { id: "gnd", y: 300, text: "GND", name: "Ground (GND)" },
    { id: "vcc", y: -300, text: "VCC", name: "Supply, 3.3–5 V (VCC)" },
    { id: "clk", y: 200, text: "CLK", name: "SPI clock (CLK or D0)" },
    { id: "mosi", y: 100, text: "MOSI", name: "SPI data (MOSI or D1)" },
    { id: "res", y: -200, text: "RES", name: "Reset (RES)", pullUp: 10_000 },
    { id: "dc", y: -100, text: "DC", name: "Data or command (DC)" },
    { id: "cs", y: 0, text: "CS", name: "Chip select (CS)" },
  ],
});
