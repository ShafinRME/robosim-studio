/** 7805 linear regulator, 5 V 1.5 A, TO-220 (ADR 020 §2): 2 V dropout, 2.2 A limit, 35 V max in. */
import { REGULATOR_7805 } from "../../circuit/regulator";
import { regulatorPart } from "../regulator-part";

export default regulatorPart({
  type: "regulator.7805",
  name: "Voltage regulator 7805 (5 V)",
  label: "7805",
  description:
    "Makes a steady 5 V from 7–35 V (it needs about 2 V more on IN than on OUT). Up to 1.5 A; the rest becomes heat.",
  keywords: ["7805", "lm7805", "l7805", "ua7805", "5v", "5 v", "78xx"],
  model: REGULATOR_7805,
  maxInput: 35,
  ratedCurrent: 1.5,
  power: 2,
  dropout: 2,
});
