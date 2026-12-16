/** AMS1117-3.3 low-dropout regulator, 3.3 V 0.8 A, SOT-223 (ADR 020 §2): 1.1 V dropout, 15 V max in. */
import { REGULATOR_AMS1117_33 } from "../../circuit/regulator";
import { regulatorPart } from "../regulator-part";

export default regulatorPart({
  type: "regulator.ams1117-3v3",
  name: "Voltage regulator AMS1117-3.3",
  label: "AMS1117",
  description:
    "Makes a steady 3.3 V (for an ESP32) from 4.5–15 V; a low-dropout regulator, it needs only about 1.1 V more on IN. Up to 0.8 A.",
  keywords: ["ams1117", "1117", "ld1117", "3.3v", "3v3", "3.3 v", "ldo", "esp32"],
  model: REGULATOR_AMS1117_33,
  maxInput: 15,
  ratedCurrent: 0.8,
  power: 1.1,
  dropout: 1.1,
});
