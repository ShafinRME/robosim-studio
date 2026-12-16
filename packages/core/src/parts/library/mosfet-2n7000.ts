/** N-channel MOSFET 2N7000 (ADR 018): V_DSS 60 V, V_th 2.1 V, K 0.25 A/V² (≈ 1.7 Ω on at 4.5 V); 200 mA, 400 mW. */
import { mosfetPart } from "../mosfet-part";

export default mosfetPart({
  type: "mosfet.2n7000",
  name: "N-MOSFET (2N7000)",
  n: true,
  vth: 2.1,
  k: 0.25,
  lambda: 0.02,
  vdss: 60,
  maxCurrent: 0.2,
  powerRating: 0.4,
});
