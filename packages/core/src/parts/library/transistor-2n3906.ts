/** PNP transistor 2N3906 (ADR 018): IS, BR and VAF from its published SPICE model; 200 mA, 625 mW. */
import { bjtPart } from "../bjt-part";

export default bjtPart({
  type: "transistor.2n3906",
  name: "PNP transistor (2N3906)",
  npn: false,
  is: 1.41e-15,
  br: 4.977,
  vaf: 18.7,
  maxCurrent: 0.2,
  powerRating: 0.625,
});
