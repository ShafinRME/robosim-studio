/** OLED display module on I2C: the usual four-pin module, 4.7 kΩ pull-ups on it (ADR 037 §3). */
import { oledModule } from "../oled-module";

export default oledModule({
  type: "display.oled-ssd1306",
  name: "OLED display 128×64 (I2C)",
  description:
    "A small graphic display (SSD1306) on two wires: SDA and SCL. An Arduino draws text and pictures on it.",
  keywords: ["i2c", "wire"],
  // Pins on the right: the I2C pins of an Uno are on its left side.
  side: "right",
  top: -400,
  bottom: 300,
  pins: [
    { id: "gnd", y: -200, text: "GND", name: "Ground (GND)" },
    { id: "vcc", y: -100, text: "VCC", name: "Supply, 3.3–5 V (VCC)" },
    { id: "scl", y: 0, text: "SCL", name: "I2C clock (SCL)", pullUp: 4700 },
    { id: "sda", y: 100, text: "SDA", name: "I2C data (SDA)", pullUp: 4700 },
  ],
  properties: [
    {
      kind: "choice",
      key: "address",
      label: "I2C address",
      options: ["0x3C", "0x3D"],
      default: "0x3C",
    },
  ],
});
