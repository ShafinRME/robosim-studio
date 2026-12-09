/** P-channel MOSFET BS250 (ADR 018): V_DSS 45 V, V_th −2.2 V, K 0.015 A/V² (≈ 9 Ω on at −10 V); 180 mA, 830 mW. */
import { mosfetPart } from "../mosfet-part";

export default mosfetPart({
  type: "mosfet.bs250",
  name: "P-MOSFET (BS250)",
  n: false,
  vth: 2.2,
  k: 0.015,
  lambda: 0.02,
  vdss: 45,
  maxCurrent: 0.18,
  powerRating: 0.83,
});
