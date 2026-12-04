/** NPN transistor 2N3904 (ADR 018): IS, BR and VAF from its published SPICE model; 200 mA, 625 mW. */
import { bjtPart } from "../bjt-part";

export default bjtPart({
  type: "transistor.2n3904",
  name: "NPN transistor (2N3904)",
  npn: true,
  is: 6.734e-15,
  br: 0.7371,
  vaf: 74.03,
  maxCurrent: 0.2,
  powerRating: 0.625,
});
